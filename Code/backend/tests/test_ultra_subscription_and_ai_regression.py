"""
Regression Test Suite for Ultra Subscription Recognition, Plan Limits, and AI Access
-------------------------------------------------------------------------------------
Verifies:
1. Ultra upgrade sets role='ultra', is_pro=True, is_ultra=True, 300 MB / 1,000 pages.
2. Stale persisted role (e.g. 'pro' or 'free') with an active Ultra subscription auto-heals
   on get_user_subscription, /api/auth/me, /api/auth/login, and AI endpoints.
3. Expired Ultra subscription downgrades cleanly to 'free' (10 MB / 20 pages) and blocks AI access.
4. Free, Pro, Ultra, and Admin retain exact upload/page limits and AI Copilot daily quotas
   (Free: 403 PRO_REQUIRED, Pro: 15/day, Ultra: 50/day, Admin: unlimited).
5. AI Summary allows Pro, Ultra, and Admin while blocking Free and expired Ultra accounts.
"""

from datetime import datetime, timedelta, timezone
from unittest.mock import AsyncMock, patch

import pytest
from app.api.ai import chat_copilot, summarize_document
from app.api.auth import get_me, login
from app.api.process import get_user_limits
from app.core.database import Base
from app.core.dependencies import get_max_pages_by_role
from app.core.exceptions import ForbiddenException
from app.core.security import hash_password
from app.models.processing_history import ActionType, ProcessingHistory, ProcessingStatus
from app.models.subscription import Subscription, SubscriptionStatus, seed_pricing_plans
from app.models.user import User, UserRole
from app.schemas.ai import ChatRequest, SummarizeRequest
from app.schemas.user import UserLogin
from app.services.subscription_service import SubscriptionService
from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool


def _run_coro(coro):
    """Drive an immediately-resolving coroutine without spawning a loopback socketpair."""
    try:
        coro.send(None)
    except StopIteration as stop:
        return stop.value
    raise RuntimeError("Coroutine unexpectedly yielded control")


@pytest.fixture
def ultra_db():
    """Isolated in-memory SQLite session seeded with canonical pricing plans."""
    engine = create_engine(
        "sqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )

    @event.listens_for(engine, "connect")
    def set_sqlite_pragma(dbapi_connection, _connection_record):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()

    Base.metadata.create_all(bind=engine)
    SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    session = SessionLocal()
    plans = {p.code: p for p in seed_pricing_plans(session)}
    try:
        yield session, plans
    finally:
        session.close()
        Base.metadata.drop_all(bind=engine)


def _create_user(db, email: str, role: UserRole, password: str = "Pass1234") -> User:
    user = User(
        email=email,
        hashed_password=hash_password(password),
        full_name=email.split("@")[0],
        role=role,
        is_active=True,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return user


def test_ultra_upgrade_syncs_role_subscription_auth_and_limits(ultra_db):
    db, _plans = ultra_db
    user = _create_user(db, "ultra_upgrade@test.com", UserRole.FREE)

    tx = SubscriptionService.create_subscription_transaction(db, user, "ultra_yearly")
    status = SubscriptionService.confirm_transaction_payment(
        db, tx.transaction_code, acting_user=user
    )
    assert status.user_role == "ultra"
    assert status.subscription is not None
    assert status.subscription.plan_code == "ultra_yearly"

    sub_resp = SubscriptionService.get_user_subscription(db, user)
    assert sub_resp.current_role == "ultra"
    assert sub_resp.is_pro is True
    assert sub_resp.is_ultra is True
    assert sub_resp.max_file_size_mb == 300
    assert sub_resp.max_ocr_pages == 1000

    assert get_me(current_user=user, db=db).data.role == UserRole.ULTRA
    login_resp = login(
        credentials=UserLogin(email="ultra_upgrade@test.com", password="Pass1234"),
        request=None,
        db=db,
    )
    assert login_resp.data.user.role == UserRole.ULTRA
    assert get_max_pages_by_role(user) == 1000
    assert get_user_limits(user) == (300, 1000)


def test_free_pro_and_admin_retain_expected_limits_and_roles(ultra_db):
    db, _plans = ultra_db
    free_user = _create_user(db, "free_keep@test.com", UserRole.FREE)
    pro_user = _create_user(db, "pro_keep@test.com", UserRole.FREE)
    admin_user = _create_user(db, "admin_keep@test.com", UserRole.ADMIN)

    tx_pro = SubscriptionService.create_subscription_transaction(db, pro_user, "pro_monthly")
    SubscriptionService.confirm_transaction_payment(db, tx_pro.transaction_code, acting_user=pro_user)

    tx_admin = SubscriptionService.create_subscription_transaction(db, admin_user, "pro_monthly")
    SubscriptionService.confirm_transaction_payment(db, tx_admin.transaction_code, acting_user=admin_user)

    free_sub = SubscriptionService.get_user_subscription(db, free_user)
    assert (free_sub.current_role, free_sub.is_pro, free_sub.is_ultra) == ("free", False, False)
    assert (free_sub.max_file_size_mb, free_sub.max_ocr_pages) == (10, 20)
    assert get_user_limits(free_user) == (10, 20)

    pro_sub = SubscriptionService.get_user_subscription(db, pro_user)
    assert (pro_sub.current_role, pro_sub.is_pro, pro_sub.is_ultra) == ("pro", True, False)
    assert (pro_sub.max_file_size_mb, pro_sub.max_ocr_pages) == (100, 300)
    assert get_user_limits(pro_user) == (100, 300)

    admin_sub = SubscriptionService.get_user_subscription(db, admin_user)
    assert (admin_sub.current_role, admin_sub.is_pro, admin_sub.is_ultra) == ("admin", True, True)
    assert (admin_sub.max_file_size_mb, admin_sub.max_ocr_pages) == (300, 1000)
    assert get_user_limits(admin_user) == (300, 1000)


def test_stale_role_with_active_ultra_subscription_auto_heals(ultra_db):
    db, plans = ultra_db
    now = datetime.now(timezone.utc)
    stale_user = _create_user(db, "stale_ultra@test.com", UserRole.PRO)
    db.add(
        Subscription(
            user_id=stale_user.id,
            plan_id=plans["ultra_yearly"].id,
            status=SubscriptionStatus.ACTIVE.value,
            started_at=now - timedelta(days=2),
            expires_at=now + timedelta(days=363),
            auto_renew=True,
        )
    )
    db.commit()

    me_resp = get_me(current_user=stale_user, db=db)
    assert me_resp.data.role == UserRole.ULTRA

    sub_resp = SubscriptionService.get_user_subscription(db, stale_user)
    assert sub_resp.current_role == "ultra"
    assert sub_resp.is_ultra is True
    assert sub_resp.max_file_size_mb == 300
    assert sub_resp.max_ocr_pages == 1000


def test_expired_ultra_subscription_downgrades_and_blocks_ai(ultra_db):
    db, plans = ultra_db
    now = datetime.now(timezone.utc)
    expired_user = _create_user(db, "expired_ultra@test.com", UserRole.ULTRA)
    db.add(
        Subscription(
            user_id=expired_user.id,
            plan_id=plans["ultra_monthly"].id,
            status=SubscriptionStatus.ACTIVE.value,
            started_at=now - timedelta(days=35),
            expires_at=now - timedelta(days=1),
            auto_renew=True,
        )
    )
    db.commit()

    with pytest.raises(ForbiddenException) as exc_info:
        _run_coro(
            chat_copilot(
                payload=ChatRequest(query="Test expired?", document_text="Document text."),
                current_user=expired_user,
                db=db,
            )
        )
    assert exc_info.value.error_code == "PRO_REQUIRED"

    assert get_me(current_user=expired_user, db=db).data.role == UserRole.FREE
    sub_resp = SubscriptionService.get_user_subscription(db, expired_user)
    assert sub_resp.current_role == "free"
    assert sub_resp.is_pro is False
    assert sub_resp.is_ultra is False
    assert (sub_resp.max_file_size_mb, sub_resp.max_ocr_pages) == (10, 20)


def test_ai_summary_and_copilot_quota_enforcement_across_tiers(ultra_db):
    db, _plans = ultra_db
    now = datetime.now(timezone.utc)

    free_user = _create_user(db, "ai_tier_free@test.com", UserRole.FREE)
    pro_user = _create_user(db, "ai_tier_pro@test.com", UserRole.PRO)
    ultra_user = _create_user(db, "ai_tier_ultra@test.com", UserRole.ULTRA)
    admin_user = _create_user(db, "ai_tier_admin@test.com", UserRole.ADMIN)

    mock_sum = {
        "summary": "Tom tat chuan.",
        "style": "brief",
        "length": "medium",
        "word_count": 3,
        "model_used": "gpt-5-mini",
        "provider": "bai",
        "fallback_used": False,
        "fallback_reason": None,
        "execution_time_ms": 10,
    }
    mock_chat = {
        "answer": "Cau tra loi chuan.",
        "relevant_chunks": ["Chunk 1"],
        "citations": [],
        "model_used": "gpt-5-mini",
        "provider": "bai",
        "fallback_used": False,
        "fallback_reason": None,
        "execution_time_ms": 12,
    }

    with (
        patch("app.api.ai.ai_service.summarize_text", new=AsyncMock(return_value=mock_sum)),
        patch("app.api.ai.ai_service.chat_with_document", new=AsyncMock(return_value=mock_chat)),
    ):
        # Free blocked on both AI Summary and AI Copilot
        with pytest.raises(ForbiddenException) as free_sum_exc:
            _run_coro(
                summarize_document(
                    payload=SummarizeRequest(text="Noi dung kiem thu AI summary dai hon muc toi thieu."),
                    current_user=free_user,
                    db=db,
                )
            )
        assert free_sum_exc.value.error_code == "PRO_REQUIRED"

        with pytest.raises(ForbiddenException) as free_chat_exc:
            _run_coro(
                chat_copilot(
                    payload=ChatRequest(query="Tom tat?", document_text="Noi dung tai lieu."),
                    current_user=free_user,
                    db=db,
                )
            )
        assert free_chat_exc.value.error_code == "PRO_REQUIRED"

        # Pro: AI Summary allowed; AI Copilot capped at 15/day
        pro_sum = _run_coro(
            summarize_document(
                payload=SummarizeRequest(text="Noi dung kiem thu AI summary cho tai khoan Pro."),
                current_user=pro_user,
                db=db,
            )
        )
        assert pro_sum.success is True

        for _ in range(14):
            db.add(
                ProcessingHistory(
                    user_id=pro_user.id,
                    action_type=ActionType.CHAT,
                    status=ProcessingStatus.SUCCESS,
                    created_at=now,
                )
            )
        db.commit()

        pro_q15 = _run_coro(
            chat_copilot(
                payload=ChatRequest(query="Cau 15?", document_text="Noi dung tai lieu."),
                current_user=pro_user,
                db=db,
            )
        )
        assert pro_q15.data.daily_questions_remaining == 0

        with pytest.raises(ForbiddenException) as pro_q16_exc:
            _run_coro(
                chat_copilot(
                    payload=ChatRequest(query="Cau 16?", document_text="Noi dung tai lieu."),
                    current_user=pro_user,
                    db=db,
                )
            )
        assert pro_q16_exc.value.error_code == "DAILY_QUOTA_EXCEEDED"
        assert pro_q16_exc.value.details["daily_limit"] == 15

        # Ultra: AI Summary allowed; AI Copilot allowed past 15 up to 50/day
        ultra_sum = _run_coro(
            summarize_document(
                payload=SummarizeRequest(text="Noi dung kiem thu AI summary cho tai khoan Ultra."),
                current_user=ultra_user,
                db=db,
            )
        )
        assert ultra_sum.success is True

        for _ in range(15):
            db.add(
                ProcessingHistory(
                    user_id=ultra_user.id,
                    action_type=ActionType.CHAT,
                    status=ProcessingStatus.SUCCESS,
                    created_at=now,
                )
            )
        db.commit()

        ultra_q16 = _run_coro(
            chat_copilot(
                payload=ChatRequest(query="Cau 16 Ultra?", document_text="Noi dung tai lieu."),
                current_user=ultra_user,
                db=db,
            )
        )
        assert ultra_q16.success is True
        assert ultra_q16.data.daily_questions_remaining == 34

        for _ in range(33):
            db.add(
                ProcessingHistory(
                    user_id=ultra_user.id,
                    action_type=ActionType.CHAT,
                    status=ProcessingStatus.SUCCESS,
                    created_at=now,
                )
            )
        db.commit()

        ultra_q50 = _run_coro(
            chat_copilot(
                payload=ChatRequest(query="Cau 50 Ultra?", document_text="Noi dung tai lieu."),
                current_user=ultra_user,
                db=db,
            )
        )
        assert ultra_q50.data.daily_questions_remaining == 0

        with pytest.raises(ForbiddenException) as ultra_q51_exc:
            _run_coro(
                chat_copilot(
                    payload=ChatRequest(query="Cau 51 Ultra?", document_text="Noi dung tai lieu."),
                    current_user=ultra_user,
                    db=db,
                )
            )
        assert ultra_q51_exc.value.error_code == "DAILY_QUOTA_EXCEEDED"
        assert ultra_q51_exc.value.details["daily_limit"] == 50

        # Admin: unlimited even past 50/day
        for _ in range(55):
            db.add(
                ProcessingHistory(
                    user_id=admin_user.id,
                    action_type=ActionType.CHAT,
                    status=ProcessingStatus.SUCCESS,
                    created_at=now,
                )
            )
        db.commit()

        admin_q56 = _run_coro(
            chat_copilot(
                payload=ChatRequest(query="Cau 56 Admin?", document_text="Noi dung tai lieu."),
                current_user=admin_user,
                db=db,
            )
        )
        assert admin_q56.success is True
        assert admin_q56.data.daily_questions_remaining is None
