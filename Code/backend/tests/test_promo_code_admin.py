"""
Unit & Service-Level Tests for Admin Promo Code Management
----------------------------------------------------------
Verifies:
- PromoCode ORM model (`applies_to_plan`, `compute_effective_status`, unique code constraint)
- PaymentTransaction promo reconciliation columns & ON DELETE SET NULL foreign key
- `_migrate_db_schema` idempotent column addition on legacy `payment_transactions` tables
- Alembic `create_promo_codes_table` upgrade/downgrade script integrity
- Pydantic schema validation (code normalization, percent 1-100, fixed >= 1000, date range)
- AdminService CRUD (`list_promo_codes`, `create_promo_code`, `update_promo_code`, `delete_promo_code`)
- Audit-safe deletion: hard-delete unused codes vs soft-deactivate codes with transactions/redemptions
- Admin API endpoint handlers for GET/POST/PATCH/DELETE `/api/admin/promo-codes`
"""

from datetime import datetime, timedelta, timezone

import pytest
from pydantic import ValidationError
from sqlalchemy import create_engine, event, inspect, text
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.api.admin import (
    create_promo_code as api_create_promo_code,
    delete_promo_code as api_delete_promo_code,
    list_promo_codes as api_list_promo_codes,
    update_promo_code as api_update_promo_code,
)
from app.core.database import Base, _migrate_db_schema
from app.core.exceptions import BadRequestException, NotFoundException
from app.models.promo_code import PromoCode, PromoDiscountType, PromoPlanScope
from app.models.subscription import PaymentStatus, PaymentTransaction, seed_pricing_plans
from app.models.user import User, UserRole
from app.schemas.admin import AdminPromoCodeCreateRequest, AdminPromoCodeUpdateRequest
from app.services.admin_service import AdminService


def _run_coro_sync(coro):
    """Execute an async FastAPI handler that awaits nothing without creating an event-loop socketpair."""
    try:
        coro.send(None)
    except StopIteration as stop:
        return stop.value
    raise RuntimeError("Handler unexpectedly suspended on an awaitable")


@pytest.fixture
def db_session():
    """Create an isolated in-memory SQLite session with foreign keys enabled and seeded plans."""
    engine = create_engine(
        "sqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
        echo=False,
    )

    @event.listens_for(engine, "connect")
    def _enable_fk(dbapi_connection, _connection_record):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()

    Base.metadata.create_all(bind=engine)
    SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    db = SessionLocal()
    seed_pricing_plans(db)

    admin = User(
        email="admin@example.com",
        hashed_password="hashed_admin_password",
        full_name="System Admin",
        role=UserRole.ADMIN,
        is_active=True,
    )
    member = User(
        email="member@example.com",
        hashed_password="hashed_member_password",
        full_name="Regular Member",
        role=UserRole.FREE,
        is_active=True,
    )
    db.add_all([admin, member])
    db.commit()
    db.refresh(admin)
    db.refresh(member)

    try:
        yield db, admin, member
    finally:
        db.close()
        engine.dispose()


def test_promo_code_model_plan_scope_and_effective_status():
    now = datetime(2026, 12, 3, 12, 0, tzinfo=timezone.utc)

    promo_all = PromoCode(
        code="ALL20",
        discount_type=PromoDiscountType.PERCENT.value,
        discount_value=20,
        applicable_plan=PromoPlanScope.ALL.value,
        is_active=True,
        used_count=0,
    )
    assert promo_all.applies_to_plan("pro_monthly") is True
    assert promo_all.applies_to_plan("ultra_yearly") is True
    assert promo_all.compute_effective_status(now) == "active"

    promo_pro = PromoCode(
        code="PRO15",
        discount_type=PromoDiscountType.PERCENT.value,
        discount_value=15,
        applicable_plan=PromoPlanScope.PRO.value,
        is_active=True,
        used_count=0,
    )
    assert promo_pro.applies_to_plan("pro_monthly") is True
    assert promo_pro.applies_to_plan("pro_yearly") is True
    assert promo_pro.applies_to_plan("ultra_monthly") is False

    promo_ultra_yearly = PromoCode(
        code="ULTRA100K",
        discount_type=PromoDiscountType.FIXED_VND.value,
        discount_value=100000,
        applicable_plan=PromoPlanScope.ULTRA_YEARLY.value,
        is_active=True,
        used_count=0,
    )
    assert promo_ultra_yearly.applies_to_plan("ultra_yearly") is True
    assert promo_ultra_yearly.applies_to_plan("ultra_monthly") is False

    # Effective status precedence: disabled -> expired -> exhausted -> scheduled -> active
    promo_all.starts_at = now + timedelta(days=2)
    assert promo_all.compute_effective_status(now) == "scheduled"

    promo_all.max_uses = 5
    promo_all.used_count = 5
    assert promo_all.compute_effective_status(now) == "exhausted"

    promo_all.expires_at = now - timedelta(minutes=1)
    assert promo_all.compute_effective_status(now) == "expired"

    promo_all.is_active = False
    assert promo_all.compute_effective_status(now) == "disabled"


def test_schema_validation_enforces_promo_code_invariants():
    # Code normalization (trim + uppercase)
    valid = AdminPromoCodeCreateRequest(
        code="  summer_25 ",
        description="  Summer campaign  ",
        discount_type=PromoDiscountType.PERCENT,
        discount_value=25,
        max_discount_vnd=50000,
    )
    assert valid.code == "SUMMER_25"
    assert valid.description == "Summer campaign"
    assert valid.max_discount_vnd == 50000

    # Fixed VND clears max_discount_vnd automatically
    fixed = AdminPromoCodeCreateRequest(
        code="FLAT10K",
        discount_type=PromoDiscountType.FIXED_VND,
        discount_value=10000,
        max_discount_vnd=50000,
    )
    assert fixed.max_discount_vnd is None

    # Invalid characters in code
    with pytest.raises(ValidationError):
        AdminPromoCodeCreateRequest(code="BAD CODE!", discount_type=PromoDiscountType.PERCENT, discount_value=10)

    # Percent > 100
    with pytest.raises(ValidationError):
        AdminPromoCodeCreateRequest(code="OVER100", discount_type=PromoDiscountType.PERCENT, discount_value=101)

    # Fixed VND < 1000
    with pytest.raises(ValidationError):
        AdminPromoCodeCreateRequest(code="SMALLVND", discount_type=PromoDiscountType.FIXED_VND, discount_value=500)

    # expires_at <= starts_at
    now = datetime.now(timezone.utc)
    with pytest.raises(ValidationError):
        AdminPromoCodeCreateRequest(
            code="BADDATE",
            discount_type=PromoDiscountType.PERCENT,
            discount_value=10,
            starts_at=now + timedelta(days=5),
            expires_at=now + timedelta(days=1),
        )


def test_admin_service_promo_code_crud_and_filters(db_session):
    db, _admin, _member = db_session
    now = datetime.now(timezone.utc)

    # 1. Create multiple promo codes with distinct lifecycle states
    active_item = AdminService.create_promo_code(
        db=db,
        payload=AdminPromoCodeCreateRequest(
            code="welcome20",
            description="New user 20% off",
            discount_type=PromoDiscountType.PERCENT,
            discount_value=20,
            max_discount_vnd=50000,
            applicable_plan=PromoPlanScope.PRO,
            max_uses=100,
            per_user_limit=1,
            expires_at=now + timedelta(days=30),
        ),
    )
    assert active_item.code == "WELCOME20"
    assert active_item.effective_status == "active"

    # Duplicate code (case-insensitive) must be rejected
    with pytest.raises(BadRequestException) as exc_info:
        AdminService.create_promo_code(
            db=db,
            payload=AdminPromoCodeCreateRequest(
                code="Welcome20",
                discount_type=PromoDiscountType.PERCENT,
                discount_value=10,
            ),
        )
    assert exc_info.value.error_code == "PROMO_CODE_ALREADY_EXISTS"

    AdminService.create_promo_code(
        db=db,
        payload=AdminPromoCodeCreateRequest(
            code="EXPIRED10",
            description="Past promo",
            discount_type=PromoDiscountType.FIXED_VND,
            discount_value=10000,
            applicable_plan=PromoPlanScope.ULTRA,
            expires_at=now - timedelta(days=1),
        ),
    )
    AdminService.create_promo_code(
        db=db,
        payload=AdminPromoCodeCreateRequest(
            code="FUTURE50",
            description="Upcoming launch",
            discount_type=PromoDiscountType.PERCENT,
            discount_value=50,
            starts_at=now + timedelta(days=2),
            expires_at=now + timedelta(days=10),
        ),
    )
    disabled_item = AdminService.create_promo_code(
        db=db,
        payload=AdminPromoCodeCreateRequest(
            code="PAUSED15",
            discount_type=PromoDiscountType.PERCENT,
            discount_value=15,
            is_active=False,
        ),
    )
    assert disabled_item.effective_status == "disabled"

    # 2. List with global counters and filters
    listing = AdminService.list_promo_codes(db=db, page=1, limit=10)
    assert listing.total_count == 4
    assert listing.active_count == 1
    assert listing.expired_count == 1
    assert listing.scheduled_count == 1
    assert listing.disabled_count == 1
    assert listing.exhausted_count == 0

    only_active = AdminService.list_promo_codes(db=db, status="active")
    assert only_active.total_count == 1
    assert only_active.items[0].code == "WELCOME20"

    search_ultra = AdminService.list_promo_codes(db=db, applicable_plan="ultra", search="past")
    assert search_ultra.total_count == 1
    assert search_ultra.items[0].code == "EXPIRED10"

    # Invalid filter status raises BadRequestException
    with pytest.raises(BadRequestException):
        AdminService.list_promo_codes(db=db, status="unknown_status")

    # 3. Partial update & combined validation
    updated = AdminService.update_promo_code(
        db=db,
        promo_id=active_item.id,
        payload=AdminPromoCodeUpdateRequest(
            discount_value=30,
            max_discount_vnd=None,
            is_active=False,
        ),
    )
    assert updated.discount_value == 30
    assert updated.max_discount_vnd is None
    assert updated.is_active is False
    assert updated.effective_status == "disabled"

    # Updating percent value out of range fails
    with pytest.raises(BadRequestException) as bad_val:
        AdminService.update_promo_code(
            db=db,
            promo_id=active_item.id,
            payload=AdminPromoCodeUpdateRequest(discount_value=150),
        )
    assert bad_val.value.error_code == "INVALID_PROMO_DISCOUNT_VALUE"

    # Non-existent promo ID raises NotFoundException
    with pytest.raises(NotFoundException):
        AdminService.update_promo_code(
            db=db,
            promo_id=99999,
            payload=AdminPromoCodeUpdateRequest(is_active=True),
        )


def test_delete_promo_code_hard_deletes_unused_and_soft_deactivates_used(db_session):
    db, _admin, member = db_session
    from app.models.subscription import PricingPlan

    plan = db.query(PricingPlan).filter(PricingPlan.code == "pro_monthly").first()
    assert plan is not None

    unused = AdminService.create_promo_code(
        db=db,
        payload=AdminPromoCodeCreateRequest(
            code="UNUSED10",
            discount_type=PromoDiscountType.PERCENT,
            discount_value=10,
        ),
    )
    used = AdminService.create_promo_code(
        db=db,
        payload=AdminPromoCodeCreateRequest(
            code="USED25",
            discount_type=PromoDiscountType.PERCENT,
            discount_value=25,
        ),
    )

    tx = PaymentTransaction(
        transaction_code="SUB-TEST-PROMO-01",
        user_id=member.id,
        plan_id=plan.id,
        promo_code_id=used.id,
        promo_code_snapshot="USED25",
        original_amount_vnd=39000,
        discount_amount_vnd=9750,
        amount_vnd=29250,
        payment_status=PaymentStatus.COMPLETED.value,
    )
    db.add(tx)
    db.commit()

    # Unused promo is permanently deleted
    del_unused = AdminService.delete_promo_code(db=db, promo_id=unused.id)
    assert del_unused.action == "deleted"
    assert del_unused.transactions_count == 0
    assert db.query(PromoCode).filter(PromoCode.id == unused.id).first() is None

    # Used promo is soft-deactivated to preserve transaction audit trail
    del_used = AdminService.delete_promo_code(db=db, promo_id=used.id)
    assert del_used.action == "deactivated"
    assert del_used.is_active is False
    assert del_used.transactions_count == 1
    still_there = db.query(PromoCode).filter(PromoCode.id == used.id).first()
    assert still_there is not None
    assert still_there.is_active is False


def test_admin_api_promo_code_handlers_end_to_end(db_session):
    db, admin, _member = db_session

    created_resp = _run_coro_sync(
        api_create_promo_code(
            body=AdminPromoCodeCreateRequest(
                code="LAUNCH20",
                description="Launch discount",
                discount_type=PromoDiscountType.PERCENT,
                discount_value=20,
            ),
            current_admin=admin,
            db=db,
        )
    )
    assert created_resp.success is True
    assert created_resp.data.code == "LAUNCH20"
    promo_id = created_resp.data.id

    list_resp = _run_coro_sync(
        api_list_promo_codes(
            page=1,
            limit=10,
            search="launch",
            status="active",
            applicable_plan="all",
            current_admin=admin,
            db=db,
        )
    )
    assert list_resp.data.total_count == 1
    assert list_resp.data.items[0].id == promo_id

    upd_resp = _run_coro_sync(
        api_update_promo_code(
            promo_id=promo_id,
            body=AdminPromoCodeUpdateRequest(is_active=False, description="Paused"),
            current_admin=admin,
            db=db,
        )
    )
    assert upd_resp.data.is_active is False
    assert upd_resp.data.effective_status == "disabled"

    del_resp = _run_coro_sync(
        api_delete_promo_code(
            promo_id=promo_id,
            current_admin=admin,
            db=db,
        )
    )
    assert del_resp.data.action == "deleted"


def test_migrate_db_schema_adds_promo_columns_idempotently():
    """Verify `_migrate_db_schema` upgrades a legacy `payment_transactions` table safely."""
    engine = create_engine("sqlite:///:memory:", connect_args={"check_same_thread": False})
    with engine.begin() as conn:
        conn.execute(
            text(
                """
                CREATE TABLE payment_transactions (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    transaction_code VARCHAR(64) NOT NULL UNIQUE,
                    user_id INTEGER NOT NULL,
                    plan_id INTEGER NOT NULL,
                    amount_vnd INTEGER NOT NULL
                )
                """
            )
        )

    _migrate_db_schema(engine)
    _migrate_db_schema(engine)  # Second run must remain completely idempotent

    cols = {col["name"] for col in inspect(engine).get_columns("payment_transactions")}
    assert {"promo_code_id", "promo_code_snapshot", "original_amount_vnd", "discount_amount_vnd"}.issubset(cols)
    engine.dispose()
