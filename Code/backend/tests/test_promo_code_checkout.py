"""
Backend Integration Tests for Promo Code Checkout, VietQR & Settlement
----------------------------------------------------------------------
Verifies:
- `POST /api/pricing/promo-codes/validate`: percent, percent with cap, fixed_vnd, clamp-to-zero
- Validation guards: not found, disabled, not started, expired, plan mismatch, max_uses, per_user_limit
- `POST /api/pricing/subscribe` with `promo_code`: server-side price calculation, VietQR amount URL,
  and transaction reconciliation snapshots
- `confirm_transaction_payment`: idempotent `used_count` increment (+1 once on settlement)
- Exposure of promo discount fields in billing history, invoice detail, and admin transactions list
"""

from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.api.pricing import (
    subscribe_to_plan as api_subscribe_to_plan,
    validate_promo_code as api_validate_promo_code,
)
from app.core.database import Base
from app.core.exceptions import BadRequestException
from app.models.promo_code import PromoCode, PromoDiscountType, PromoPlanScope
from app.models.subscription import seed_pricing_plans
from app.models.user import User, UserRole
from app.schemas.admin import AdminPromoCodeCreateRequest
from app.schemas.pricing import PromoCodeValidateRequest, SubscribeRequest
from app.services.admin_service import AdminService
from app.services.subscription_service import SubscriptionService


def _run_coro_sync(coro):
    try:
        coro.send(None)
    except StopIteration as stop:
        return stop.value
    raise RuntimeError("Handler unexpectedly suspended on an awaitable")


@pytest.fixture
def checkout_env():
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

    user_a = User(
        email="buyer_a@example.com",
        hashed_password="x",
        full_name="Buyer A",
        role=UserRole.FREE,
        is_active=True,
    )
    user_b = User(
        email="buyer_b@example.com",
        hashed_password="x",
        full_name="Buyer B",
        role=UserRole.FREE,
        is_active=True,
    )
    admin = User(
        email="admin@example.com",
        hashed_password="x",
        full_name="Admin",
        role=UserRole.ADMIN,
        is_active=True,
    )
    db.add_all([user_a, user_b, admin])
    db.commit()
    db.refresh(user_a)
    db.refresh(user_b)
    db.refresh(admin)

    try:
        yield db, user_a, user_b, admin
    finally:
        db.close()
        engine.dispose()


def test_validate_promo_code_percent_cap_fixed_and_clamp_to_zero(checkout_env):
    db, user_a, _user_b, _admin = checkout_env

    # 1. Percent with cap: 50% off pro_yearly (350,000 -> 175,000) capped at 50,000 -> 300,000
    AdminService.create_promo_code(
        db=db,
        payload=AdminPromoCodeCreateRequest(
            code="CAP50K",
            discount_type=PromoDiscountType.PERCENT,
            discount_value=50,
            max_discount_vnd=50000,
            applicable_plan=PromoPlanScope.PRO,
        ),
    )
    res_cap = _run_coro_sync(
        api_validate_promo_code(
            body=PromoCodeValidateRequest(plan_code="pro_yearly", promo_code=" cap50k "),
            current_user=user_a,
            db=db,
        )
    )
    assert res_cap.data.promo_code == "CAP50K"
    assert res_cap.data.original_amount_vnd == 350000
    assert res_cap.data.discount_amount_vnd == 50000
    assert res_cap.data.final_amount_vnd == 300000

    # 2. Fixed VND exceeding plan price must clamp to 0 (never negative)
    AdminService.create_promo_code(
        db=db,
        payload=AdminPromoCodeCreateRequest(
            code="MEGA100K",
            discount_type=PromoDiscountType.FIXED_VND,
            discount_value=100000,
            applicable_plan=PromoPlanScope.ALL,
        ),
    )
    res_clamp = _run_coro_sync(
        api_validate_promo_code(
            body=PromoCodeValidateRequest(plan_code="pro_monthly", promo_code="MEGA100K"),
            current_user=user_a,
            db=db,
        )
    )
    assert res_clamp.data.original_amount_vnd == 39000
    assert res_clamp.data.discount_amount_vnd == 39000
    assert res_clamp.data.final_amount_vnd == 0


def test_validate_promo_code_rejects_invalid_states(checkout_env):
    db, user_a, _user_b, _admin = checkout_env
    now = datetime.now(timezone.utc)

    # Non-existent code
    with pytest.raises(BadRequestException) as err_nf:
        SubscriptionService.validate_promo_code(db, user_a, "pro_monthly", "NOPE99")
    assert err_nf.value.error_code == "PROMO_CODE_NOT_FOUND"

    # Disabled code
    AdminService.create_promo_code(
        db=db,
        payload=AdminPromoCodeCreateRequest(
            code="OFF20",
            discount_type=PromoDiscountType.PERCENT,
            discount_value=20,
            is_active=False,
        ),
    )
    with pytest.raises(BadRequestException) as err_dis:
        SubscriptionService.validate_promo_code(db, user_a, "pro_monthly", "OFF20")
    assert err_dis.value.error_code == "PROMO_CODE_DISABLED"

    # Not started yet
    AdminService.create_promo_code(
        db=db,
        payload=AdminPromoCodeCreateRequest(
            code="SOON20",
            discount_type=PromoDiscountType.PERCENT,
            discount_value=20,
            starts_at=now + timedelta(days=2),
        ),
    )
    with pytest.raises(BadRequestException) as err_ns:
        SubscriptionService.validate_promo_code(db, user_a, "pro_monthly", "SOON20")
    assert err_ns.value.error_code == "PROMO_CODE_NOT_STARTED"

    # Expired code
    AdminService.create_promo_code(
        db=db,
        payload=AdminPromoCodeCreateRequest(
            code="OLD20",
            discount_type=PromoDiscountType.PERCENT,
            discount_value=20,
            expires_at=now - timedelta(hours=1),
        ),
    )
    with pytest.raises(BadRequestException) as err_exp:
        SubscriptionService.validate_promo_code(db, user_a, "pro_monthly", "OLD20")
    assert err_exp.value.error_code == "PROMO_CODE_EXPIRED"

    # Plan scope mismatch (Ultra-only code used on Pro plan)
    AdminService.create_promo_code(
        db=db,
        payload=AdminPromoCodeCreateRequest(
            code="ULTRAONLY",
            discount_type=PromoDiscountType.PERCENT,
            discount_value=15,
            applicable_plan=PromoPlanScope.ULTRA,
        ),
    )
    with pytest.raises(BadRequestException) as err_plan:
        SubscriptionService.validate_promo_code(db, user_a, "pro_monthly", "ULTRAONLY")
    assert err_plan.value.error_code == "PROMO_CODE_PLAN_MISMATCH"


def test_subscribe_settlement_idempotency_limits_and_invoice_reconciliation(checkout_env):
    db, user_a, user_b, admin = checkout_env

    promo_dto = AdminService.create_promo_code(
        db=db,
        payload=AdminPromoCodeCreateRequest(
            code="SAVE20",
            description="20% off Ultra",
            discount_type=PromoDiscountType.PERCENT,
            discount_value=20,
            applicable_plan=PromoPlanScope.ULTRA,
            max_uses=1,
            per_user_limit=1,
        ),
    )

    # Pending checkout with promo code produces discounted VietQR URL (900,000 - 180,000 = 720,000)
    sub_resp = _run_coro_sync(
        api_subscribe_to_plan(
            body=SubscribeRequest(
                plan_code="ultra_yearly",
                payment_method="vietqr",
                promo_code="save20",
            ),
            current_user=user_a,
            db=db,
        )
    )
    checkout = sub_resp.data
    assert checkout.promo_code == "SAVE20"
    assert checkout.original_amount_vnd == 900000
    assert checkout.discount_amount_vnd == 180000
    assert checkout.amount_vnd == 720000
    assert "amount=720000" in checkout.qr_code_url

    # Pending transaction has not incremented used_count yet
    promo_row = db.query(PromoCode).filter(PromoCode.id == promo_dto.id).first()
    assert promo_row.used_count == 0

    # Confirm payment twice -> used_count increments strictly once (idempotent)
    SubscriptionService.confirm_transaction_payment(db, checkout.transaction_code, acting_user=admin)
    SubscriptionService.confirm_transaction_payment(db, checkout.transaction_code, acting_user=admin)
    db.refresh(promo_row)
    assert promo_row.used_count == 1

    # User B now gets exhausted error (max_uses=1 reached)
    with pytest.raises(BadRequestException) as err_ex:
        SubscriptionService.validate_promo_code(db, user_b, "ultra_yearly", "SAVE20")
    assert err_ex.value.error_code == "PROMO_CODE_EXHAUSTED"

    # Even if admin raises max_uses=5, User A is still blocked by per_user_limit=1
    promo_row.max_uses = 5
    db.commit()
    with pytest.raises(BadRequestException) as err_ul:
        SubscriptionService.validate_promo_code(db, user_a, "ultra_yearly", "SAVE20")
    assert err_ul.value.error_code == "PROMO_CODE_USER_LIMIT_REACHED"

    # Billing history, invoice detail, and admin transactions all include promo breakdown
    history = SubscriptionService.get_user_billing_history(db, user_a.id)
    assert history.items[0].promo_code == "SAVE20"
    assert history.items[0].original_amount_vnd == 900000
    assert history.items[0].discount_amount_vnd == 180000
    assert history.items[0].amount_vnd == 720000

    invoice = SubscriptionService.get_user_invoice_detail(db, user_a, checkout.transaction_code)
    assert invoice.promo_code == "SAVE20"
    assert invoice.original_amount_vnd == 900000
    assert invoice.discount_amount_vnd == 180000
    assert invoice.total_amount_vnd == 720000

    admin_tx = AdminService.list_transactions(db, search="SAVE20")
    assert admin_tx.total_count == 1
    assert admin_tx.items[0].promo_code == "SAVE20"
    assert admin_tx.items[0].original_amount_vnd == 900000
    assert admin_tx.items[0].discount_amount_vnd == 180000
    assert admin_tx.items[0].amount_vnd == 720000
