"""
Admin RBAC, Statistics & Account Moderation Security Tests (EPIC 14: PDFL-188, PDFL-189, PDFL-194, PDFL-197, PDFL-198)
------------------------------------------------------------------------------------------------------------------------
Verifies:
- All `/api/admin/*` endpoints strictly require authentication (401 for unauthenticated/invalid tokens).
- Role-Based Access Control (RBAC): Regular free and pro accounts cannot access admin endpoints (403 Forbidden).
- Admin users can retrieve system statistics with accurate metric aggregates (PDFL-188).
- Admin users can query user directory with pagination, search, and role/status filtering (PDFL-189).
- Admin users can suspend/lock and reactivate user accounts (PDFL-194).
- Suspended accounts are immediately rejected with 403 ACCOUNT_INACTIVE on subsequent requests.
- Safety Guardrails: Administrators cannot suspend or demote their own account (PDFL-197).
- Operating on non-existent user IDs gracefully returns 404 Not Found.
"""

from datetime import datetime, timezone

import pytest
from app.core.database import Base
from app.core.dependencies import get_db
from app.core.security import create_access_token
from app.main import app
from app.models.document import Document
from app.models.user import User, UserRole
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

client = TestClient(app)


# ── Test Environment Fixtures ────────────────────────────────────────────────

@pytest.fixture
def admin_test_env():
    """
    Setup an isolated in-memory SQLite database populated with a multi-role user set
    and sample documents to verify all admin features without external side-effects.
    """
    engine = create_engine(
        "sqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
        echo=False,
    )

    @event.listens_for(engine, "connect")
    def set_sqlite_pragma(dbapi_connection, _connection_record):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()

    Base.metadata.create_all(bind=engine)
    TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

    def override_get_db():
        session = TestingSessionLocal()
        try:
            yield session
        finally:
            session.close()

    app.dependency_overrides[get_db] = override_get_db

    session = TestingSessionLocal()

    # Seed Users
    admin_user = User(
        email="superadmin@example.com",
        hashed_password="pw_admin_hash",
        full_name="Quản Trị Viên",
        role=UserRole.ADMIN,
        is_active=True,
    )
    free_user = User(
        email="free_user@example.com",
        hashed_password="pw_free_hash",
        full_name="Nguyễn Văn Free",
        role=UserRole.FREE,
        is_active=True,
    )
    pro_user = User(
        email="pro_vip@example.com",
        hashed_password="pw_pro_hash",
        full_name="Trần Thị Pro",
        role=UserRole.PRO,
        is_active=True,
    )
    locked_user = User(
        email="locked_user@example.com",
        hashed_password="pw_locked_hash",
        full_name="Lê Văn Khóa",
        role=UserRole.FREE,
        is_active=False,
    )

    session.add_all([admin_user, free_user, pro_user, locked_user])
    session.commit()
    session.refresh(admin_user)
    session.refresh(free_user)
    session.refresh(pro_user)
    session.refresh(locked_user)

    # Seed Documents
    doc1 = Document(
        user_id=free_user.id,
        original_filename="Tài liệu free.pdf",
        stored_filename="doc_uuid_1.pdf",
        stored_path="users/free/doc_uuid_1.pdf",
        file_size_bytes=1024,
        page_count=2,
        target_lang="vi",
        created_at=datetime.now(timezone.utc),
    )
    doc2 = Document(
        user_id=pro_user.id,
        original_filename="Tài liệu pro.pdf",
        stored_filename="doc_uuid_2.pdf",
        stored_path="users/pro/doc_uuid_2.pdf",
        file_size_bytes=4096,
        page_count=5,
        target_lang="en",
        created_at=datetime.now(timezone.utc),
    )
    session.add_all([doc1, doc2])
    session.commit()

    # Generate Access Tokens
    admin_token = create_access_token(subject=admin_user.id)
    free_token = create_access_token(subject=free_user.id)
    pro_token = create_access_token(subject=pro_user.id)
    locked_token = create_access_token(subject=locked_user.id)

    yield {
        "session": session,
        "admin": admin_user,
        "free": free_user,
        "pro": pro_user,
        "locked": locked_user,
        "admin_token": admin_token,
        "free_token": free_token,
        "pro_token": pro_token,
        "locked_token": locked_token,
    }

    app.dependency_overrides.clear()
    session.close()
    Base.metadata.drop_all(bind=engine)


# ==============================================================================
# RBAC Gatekeeper Tests: 401 & 403 Enforcement (PDFL-198)
# ==============================================================================

def test_admin_stats_unauthenticated_returns_401(admin_test_env):
    """Guest requests without token must be rejected with 401."""
    res = client.get("/api/admin/stats")
    assert res.status_code == 401
    assert res.json()["error_code"] == "NOT_AUTHENTICATED"


def test_admin_stats_invalid_token_returns_401(admin_test_env):
    """Requests with malformed or tampered token must be rejected with 401."""
    res = client.get("/api/admin/stats", headers={"Authorization": "Bearer invalid_malformed_token"})
    assert res.status_code == 401


def test_admin_stats_free_user_returns_403(admin_test_env):
    """Regular free users cannot access administrative endpoints (403 Forbidden)."""
    headers = {"Authorization": f"Bearer {admin_test_env['free_token']}"}
    res = client.get("/api/admin/stats", headers=headers)
    assert res.status_code == 403
    assert res.json()["error_code"] == "FORBIDDEN"


def test_admin_stats_pro_user_returns_403(admin_test_env):
    """Pro tier users cannot access administrative endpoints (403 Forbidden)."""
    headers = {"Authorization": f"Bearer {admin_test_env['pro_token']}"}
    res = client.get("/api/admin/stats", headers=headers)
    assert res.status_code == 403
    assert res.json()["error_code"] == "FORBIDDEN"


def test_admin_list_users_non_admin_returns_403(admin_test_env):
    """Non-admin accounts cannot query the user management directory."""
    headers = {"Authorization": f"Bearer {admin_test_env['free_token']}"}
    res = client.get("/api/admin/users", headers=headers)
    assert res.status_code == 403


# ==============================================================================
# System Overview Stats Tests (PDFL-188)
# ==============================================================================

def test_admin_stats_returns_accurate_metrics(admin_test_env):
    """Admin successfully retrieves system metrics and aggregates."""
    headers = {"Authorization": f"Bearer {admin_test_env['admin_token']}"}
    res = client.get("/api/admin/stats", headers=headers)
    assert res.status_code == 200

    data = res.json()["data"]
    assert data["total_users"] == 4
    assert data["active_users"] == 3
    assert data["locked_users"] == 1
    assert data["free_users"] == 2
    assert data["pro_users"] == 1
    assert data["ultra_users"] == 0
    assert data["admin_users"] == 1
    assert data["total_documents"] == 2
    assert data["total_storage_bytes"] == 1024 + 4096


def test_admin_stats_counts_ultra_users(admin_test_env):
    """Admin stats accurately count Ultra tier accounts alongside Free/Pro/Admin."""
    db_gen = app.dependency_overrides[get_db]()
    db = next(db_gen)
    try:
        ultra_user = User(
            email="ultra_stats@example.com",
            hashed_password="pw_ultra_hash",
            full_name="Ultra Stats",
            role=UserRole.ULTRA,
            is_active=True,
        )
        db.add(ultra_user)
        db.commit()
    finally:
        db.close()

    headers = {"Authorization": f"Bearer {admin_test_env['admin_token']}"}
    res = client.get("/api/admin/stats", headers=headers)
    assert res.status_code == 200
    data = res.json()["data"]
    assert data["total_users"] == 5
    assert data["ultra_users"] == 1


# ==============================================================================
# User Management Directory & Filtering Tests (PDFL-189)
# ==============================================================================

def test_admin_list_users_pagination(admin_test_env):
    """Admin lists users with custom page limit and pagination metadata."""
    headers = {"Authorization": f"Bearer {admin_test_env['admin_token']}"}
    res = client.get("/api/admin/users?page=1&limit=2", headers=headers)
    assert res.status_code == 200

    data = res.json()["data"]
    assert data["total_count"] == 4
    assert data["total_pages"] == 2
    assert data["page"] == 1
    assert data["limit"] == 2
    assert len(data["items"]) == 2


def test_admin_list_users_search_filter(admin_test_env):
    """Admin searches user by email or full name substring."""
    headers = {"Authorization": f"Bearer {admin_test_env['admin_token']}"}

    # Search by full name keyword
    res = client.get("/api/admin/users?search=Nguyễn", headers=headers)
    assert res.status_code == 200
    items = res.json()["data"]["items"]
    assert len(items) == 1
    assert items[0]["email"] == "free_user@example.com"

    # Search non-matching term
    res_empty = client.get("/api/admin/users?search=unknown_none_existent", headers=headers)
    assert res_empty.status_code == 200
    assert len(res_empty.json()["data"]["items"]) == 0


def test_admin_list_users_role_filter(admin_test_env):
    """Admin filters user directory by role tier."""
    headers = {"Authorization": f"Bearer {admin_test_env['admin_token']}"}

    res_pro = client.get("/api/admin/users?role=pro", headers=headers)
    assert res_pro.status_code == 200
    items = res_pro.json()["data"]["items"]
    assert len(items) == 1
    assert items[0]["role"] == "pro"


def test_admin_list_users_status_filter(admin_test_env):
    """Admin filters user directory by active/locked status."""
    headers = {"Authorization": f"Bearer {admin_test_env['admin_token']}"}

    res_locked = client.get("/api/admin/users?is_active=false", headers=headers)
    assert res_locked.status_code == 200
    items = res_locked.json()["data"]["items"]
    assert len(items) == 1
    assert items[0]["email"] == "locked_user@example.com"
    assert items[0]["is_active"] is False


# ==============================================================================
# Account Lock / Unlock Moderation Tests (PDFL-194)
# ==============================================================================

def test_admin_lock_and_unlock_account_lifecycle(admin_test_env):
    """Admin suspends an active account, verifies immediate lockout, then reactivates."""
    headers = {"Authorization": f"Bearer {admin_test_env['admin_token']}"}
    target_id = admin_test_env["free"].id

    # 1. Admin suspends account
    res_lock = client.patch(f"/api/admin/users/{target_id}/status", json={"is_active": False}, headers=headers)
    assert res_lock.status_code == 200
    assert res_lock.json()["data"]["is_active"] is False

    # 2. Suspended user's token is immediately rejected on protected routes
    free_headers = {"Authorization": f"Bearer {admin_test_env['free_token']}"}
    res_me = client.get("/api/auth/me", headers=free_headers)
    assert res_me.status_code == 403
    assert res_me.json()["error_code"] == "ACCOUNT_INACTIVE"

    # 3. Admin reactivates account
    res_unlock = client.patch(f"/api/admin/users/{target_id}/status", json={"is_active": True}, headers=headers)
    assert res_unlock.status_code == 200
    assert res_unlock.json()["data"]["is_active"] is True

    # 4. Reactivated user can access protected routes again
    res_me_active = client.get("/api/auth/me", headers=free_headers)
    assert res_me_active.status_code == 200
    assert res_me_active.json()["data"]["email"] == "free_user@example.com"


def test_admin_cannot_lock_own_account(admin_test_env):
    """Admin cannot suspend/lock their own account (safety guardrail)."""
    headers = {"Authorization": f"Bearer {admin_test_env['admin_token']}"}
    admin_id = admin_test_env["admin"].id

    res = client.patch(f"/api/admin/users/{admin_id}/status", json={"is_active": False}, headers=headers)
    assert res.status_code == 400
    assert res.json()["error_code"] == "CANNOT_LOCK_SELF"


def test_admin_cannot_lock_another_admin_account(admin_test_env):
    """Admin cannot suspend/lock another administrator account."""
    db_gen = app.dependency_overrides[get_db]()
    db = next(db_gen)
    try:
        other_admin = User(
            email="other_admin@example.com",
            hashed_password="pw_other_admin_hash",
            full_name="Other Admin",
            role=UserRole.ADMIN,
            is_active=True,
        )
        db.add(other_admin)
        db.commit()
        db.refresh(other_admin)
        other_admin_id = other_admin.id
    finally:
        db.close()

    headers = {"Authorization": f"Bearer {admin_test_env['admin_token']}"}
    res = client.patch(
        f"/api/admin/users/{other_admin_id}/status",
        json={"is_active": False},
        headers=headers,
    )
    assert res.status_code == 400
    assert res.json()["error_code"] == "CANNOT_LOCK_ADMIN"


# ==============================================================================
# Role Elevation & Demotion Tests (PDFL-197)
# ==============================================================================

def test_admin_update_user_role_success(admin_test_env):
    """Admin elevates a free user to Pro VIP tier."""
    headers = {"Authorization": f"Bearer {admin_test_env['admin_token']}"}
    target_id = admin_test_env["free"].id

    res = client.patch(f"/api/admin/users/{target_id}/role", json={"role": "pro"}, headers=headers)
    assert res.status_code == 200
    assert res.json()["data"]["role"] == "pro"


def test_admin_cannot_demote_own_role(admin_test_env):
    """Admin cannot demote their own account from admin tier (safety guardrail)."""
    headers = {"Authorization": f"Bearer {admin_test_env['admin_token']}"}
    admin_id = admin_test_env["admin"].id

    res = client.patch(f"/api/admin/users/{admin_id}/role", json={"role": "free"}, headers=headers)
    assert res.status_code == 400
    assert res.json()["error_code"] == "CANNOT_DEMOTE_SELF"


# ==============================================================================
# Not Found Handling Tests
# ==============================================================================

def test_admin_operations_on_nonexistent_user_returns_404(admin_test_env):
    """Updating status or role of a non-existent user ID returns 404 Not Found."""
    headers = {"Authorization": f"Bearer {admin_test_env['admin_token']}"}
    non_existent_id = 99999

    res_status = client.patch(f"/api/admin/users/{non_existent_id}/status", json={"is_active": False}, headers=headers)
    assert res_status.status_code == 404
    assert res_status.json()["error_code"] == "NOT_FOUND"

    res_role = client.patch(f"/api/admin/users/{non_existent_id}/role", json={"role": "pro"}, headers=headers)
    assert res_role.status_code == 404
    assert res_role.json()["error_code"] == "NOT_FOUND"


# ── Admin VietQR Transaction Management ──────────────────────────────────


def test_admin_transactions_list_approve_and_reject(admin_test_env):
    from app.models.subscription import PaymentMethod, PaymentStatus, PaymentTransaction
    from app.services.subscription_service import SubscriptionService

    db_session = admin_test_env["session"]
    free_user = admin_test_env["free"]
    admin_headers = {"Authorization": f"Bearer {admin_test_env['admin_token']}"}
    free_headers = {"Authorization": f"Bearer {admin_test_env['free_token']}"}

    plans = SubscriptionService.ensure_plans_seeded(db_session)
    monthly_plan = plans["pro_monthly"]

    tx_pending = PaymentTransaction(
        transaction_code="TX-ADMIN-TEST-001",
        user_id=free_user.id,
        plan_id=monthly_plan.id,
        amount_vnd=monthly_plan.price_vnd,
        payment_method=PaymentMethod.VIETQR.value,
        payment_status=PaymentStatus.PENDING.value,
        payment_note="PDFLINGUA TXADMINTEST001",
    )
    tx_reject = PaymentTransaction(
        transaction_code="TX-ADMIN-TEST-002",
        user_id=free_user.id,
        plan_id=monthly_plan.id,
        amount_vnd=monthly_plan.price_vnd,
        payment_method=PaymentMethod.VIETQR.value,
        payment_status=PaymentStatus.PENDING.value,
        payment_note="PDFLINGUA TXADMINTEST002",
    )
    db_session.add(tx_pending)
    db_session.add(tx_reject)
    db_session.commit()

    # 1. Non-admin forbidden
    res_forbidden = client.get("/api/admin/transactions", headers=free_headers)
    assert res_forbidden.status_code == 403

    # 2. Admin lists transactions
    res_list = client.get("/api/admin/transactions?status=pending", headers=admin_headers)
    assert res_list.status_code == 200
    data = res_list.json()["data"]
    assert data["pending_count"] >= 2
    codes = [item["transaction_code"] for item in data["items"]]
    assert "TX-ADMIN-TEST-001" in codes
    assert "TX-ADMIN-TEST-002" in codes

    # 3. Admin approves tx_pending -> upgrades free_user to PRO
    res_approve = client.post(
        "/api/admin/transactions/TX-ADMIN-TEST-001/approve",
        headers=admin_headers,
    )
    assert res_approve.status_code == 200
    assert res_approve.json()["data"]["payment_status"] == "completed"

    db_session.refresh(free_user)
    assert free_user.role == UserRole.PRO

    # 4. Admin rejects tx_reject -> status becomes failed; does NOT cancel user's active pro subscription
    res_reject = client.post(
        "/api/admin/transactions/TX-ADMIN-TEST-002/reject",
        headers=admin_headers,
    )
    assert res_reject.status_code == 200
    assert res_reject.json()["data"]["payment_status"] == "failed"

    # Crucial security check: User's active PRO subscription from tx_pending remains intact and role remains PRO
    db_session.refresh(free_user)
    assert free_user.role == UserRole.PRO

    # 5. Revenue summary & 14-day revenue chart updated
    res_completed = client.get("/api/admin/transactions?status=completed", headers=admin_headers)
    assert res_completed.status_code == 200
    tx_data = res_completed.json()["data"]
    assert tx_data["total_revenue_vnd"] >= monthly_plan.price_vnd
    assert tx_data["revenue_chart"]["window_days"] == 14
    assert len(tx_data["revenue_chart"]["daily"]) == 14
    assert tx_data["revenue_chart"]["total_revenue_vnd"] >= monthly_plan.price_vnd


# ── User Access Logs & Multi-IP Anomaly Detection ────────────────────────


def test_network_ip_extraction_and_device_summary():
    from types import SimpleNamespace

    from app.core.network import extract_client_ip, parse_device_summary

    req_xff = SimpleNamespace(
        headers={"x-forwarded-for": "203.0.113.42, 10.0.0.1, 172.16.0.2"},
        client=SimpleNamespace(host="127.0.0.1"),
    )
    assert extract_client_ip(req_xff) == "203.0.113.42"

    req_real_ip = SimpleNamespace(
        headers={"x-real-ip": "198.51.100.88"},
        client=SimpleNamespace(host="127.0.0.1"),
    )
    assert extract_client_ip(req_real_ip) == "198.51.100.88"

    req_direct = SimpleNamespace(
        headers={},
        client=SimpleNamespace(host="192.0.2.5"),
    )
    assert extract_client_ip(req_direct) == "192.0.2.5"

    assert parse_device_summary("Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120.0.0.0") == "Chrome / Windows"
    assert parse_device_summary("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0) AppleWebKit/605.1.15 Safari/604.1") == "Safari / iOS"


def test_admin_access_logs_and_multi_ip_warning(admin_test_env):
    from app.core.security import hash_password
    from app.models.access_log import UserAccessLog

    db_session = admin_test_env["session"]
    pro_user = admin_test_env["pro"]
    free_user = admin_test_env["free"]
    admin_headers = {"Authorization": f"Bearer {admin_test_env['admin_token']}"}
    free_headers = {"Authorization": f"Bearer {admin_test_env['free_token']}"}

    # Give pro_user a known password to exercise live /api/auth/login tracking
    pro_user.hashed_password = hash_password("StrongPass123!")
    db_session.commit()

    # Login from 3 distinct IPs via X-Forwarded-For
    ips_and_uas = [
        ("203.0.113.10, 10.0.0.1", "Mozilla/5.0 (Windows NT 10.0) Chrome/120.0.0.0"),
        ("198.51.100.20", "Mozilla/5.0 (Macintosh; Intel Mac OS X) Safari/605.1.15"),
        ("192.0.2.30", "Mozilla/5.0 (Linux; Android 14) Chrome/121.0.0.0"),
    ]
    for ip_hdr, ua in ips_and_uas:
        login_res = client.post(
            "/api/auth/login",
            json={"email": pro_user.email, "password": "StrongPass123!"},
            headers={"X-Forwarded-For": ip_hdr, "User-Agent": ua},
        )
        assert login_res.status_code == 200

    # 1. Non-admin forbidden on /api/admin/access-logs
    res_forbidden = client.get("/api/admin/access-logs", headers=free_headers)
    assert res_forbidden.status_code == 403

    # 2. Verify /api/admin/users returns last_ip & multi_ip_warning for pro_user
    res_users = client.get(f"/api/admin/users?search={pro_user.email}", headers=admin_headers)
    assert res_users.status_code == 200
    user_item = res_users.json()["data"]["items"][0]
    assert user_item["last_ip"] == "192.0.2.30"
    assert user_item["last_device"] == "Chrome / Android"
    assert user_item["distinct_ip_count_24h"] == 3
    assert user_item["multi_ip_warning"] is True

    # 3. Verify /api/admin/access-logs returns logs, unique_ips_24h, and filters cleanly
    res_logs = client.get(
        f"/api/admin/access-logs?user_id={pro_user.id}&multi_ip_only=true",
        headers=admin_headers,
    )
    assert res_logs.status_code == 200
    log_data = res_logs.json()["data"]
    assert log_data["total_count"] == 3
    assert log_data["unique_ips_24h"] >= 3
    assert log_data["multi_ip_users_count"] >= 1
    assert [item["ip_address"] for item in log_data["items"]] == [
        "192.0.2.30",
        "198.51.100.20",
        "203.0.113.10",
    ]

    # 4. Search by specific IP returns exact log
    res_ip_search = client.get("/api/admin/access-logs?search=198.51.100.20", headers=admin_headers)
    assert res_ip_search.status_code == 200
    assert res_ip_search.json()["data"]["total_count"] == 1
    assert res_ip_search.json()["data"]["items"][0]["device_summary"] == "Safari / macOS"

    # Ensure free_user has no logs yet
    assert db_session.query(UserAccessLog).filter(UserAccessLog.user_id == free_user.id).count() == 0


def test_admin_access_traffic_unique_ip_series(admin_test_env):
    """Verify 14-day GitHub-Traffic-style daily & overall distinct-IP visitor counting."""
    from datetime import datetime, timedelta, timezone

    from app.models.access_log import UserAccessLog

    db_session = admin_test_env["session"]
    pro_user = admin_test_env["pro"]
    free_user = admin_test_env["free"]
    admin_headers = {"Authorization": f"Bearer {admin_test_env['admin_token']}"}

    now_utc = datetime.now(timezone.utc)
    today_dt = datetime(now_utc.year, now_utc.month, now_utc.day, 9, 0, tzinfo=timezone.utc)
    yesterday_dt = today_dt - timedelta(days=1)
    stale_dt = today_dt - timedelta(days=20)

    db_session.add_all(
        [
            # Today: 3 visits across 2 distinct IPs (203.0.113.10 appears twice)
            UserAccessLog(user_id=pro_user.id, ip_address="203.0.113.10", action="login", created_at=today_dt),
            UserAccessLog(
                user_id=free_user.id,
                ip_address="203.0.113.10",
                action="login",
                created_at=today_dt + timedelta(hours=1),
            ),
            UserAccessLog(
                user_id=pro_user.id,
                ip_address="198.51.100.20",
                action="login",
                created_at=today_dt + timedelta(hours=2),
            ),
            # Yesterday: 2 visits sharing 203.0.113.10 again + 1 new IP (192.0.2.30)
            UserAccessLog(user_id=pro_user.id, ip_address="203.0.113.10", action="login", created_at=yesterday_dt),
            UserAccessLog(
                user_id=free_user.id,
                ip_address="192.0.2.30",
                action="register",
                created_at=yesterday_dt + timedelta(minutes=30),
            ),
            # Outside 14-day window: must be excluded
            UserAccessLog(user_id=free_user.id, ip_address="192.0.2.99", action="login", created_at=stale_dt),
        ]
    )
    db_session.commit()

    res = client.get("/api/admin/access-logs", headers=admin_headers)
    assert res.status_code == 200
    traffic = res.json()["data"]["traffic"]

    assert traffic["window_days"] == 14
    assert len(traffic["daily"]) == 14
    assert traffic["total_visits"] == 5
    # Distinct across the 14-day window: 203.0.113.10, 198.51.100.20, 192.0.2.30 -> 3 (not 4, excludes 192.0.2.99)
    assert traffic["unique_visitors"] == 3

    by_date = {pt["date"]: pt for pt in traffic["daily"]}
    today_key = today_dt.date().isoformat()
    yesterday_key = yesterday_dt.date().isoformat()

    assert by_date[today_key] == {"date": today_key, "total_visits": 3, "unique_visitors": 2}
    assert by_date[yesterday_key] == {"date": yesterday_key, "total_visits": 2, "unique_visitors": 2}
    assert traffic["daily"][0]["date"] <= traffic["daily"][-1]["date"]


def test_admin_reject_pending_transaction_does_not_revoke_existing_active_subscription(admin_test_env):
    """
    Regression Test: Rejecting a pending/unpaid order must ONLY mark that transaction as failed.
    It must NEVER cancel an active Pro subscription that the user previously purchased and paid for.
    """
    from app.models.subscription import PaymentMethod, PaymentStatus, PaymentTransaction, Subscription, SubscriptionStatus
    from app.services.subscription_service import SubscriptionService

    db_session = admin_test_env["session"]
    free_user = admin_test_env["free"]
    admin_headers = {"Authorization": f"Bearer {admin_test_env['admin_token']}"}

    plans = SubscriptionService.ensure_plans_seeded(db_session)
    monthly_plan = plans["pro_monthly"]
    yearly_plan = plans["pro_yearly"]

    # 1. User purchased and paid for a Yearly Pro subscription
    tx_paid = PaymentTransaction(
        transaction_code="TX-PAID-001",
        user_id=free_user.id,
        plan_id=yearly_plan.id,
        amount_vnd=yearly_plan.price_vnd,
        payment_method=PaymentMethod.VIETQR.value,
        payment_status=PaymentStatus.PENDING.value,
        payment_note="PDFLINGUA TXPAID001",
    )
    db_session.add(tx_paid)
    db_session.commit()

    # Admin approves tx_paid -> User is now PRO with active subscription
    res_approve = client.post("/api/admin/transactions/TX-PAID-001/approve", headers=admin_headers)
    assert res_approve.status_code == 200
    db_session.refresh(free_user)
    assert free_user.role == UserRole.PRO

    sub = db_session.query(Subscription).filter(
        Subscription.user_id == free_user.id,
        Subscription.status == SubscriptionStatus.ACTIVE.value,
    ).first()
    assert sub is not None

    # 2. Later, user creates another order for monthly plan but does not pay
    tx_unpaid = PaymentTransaction(
        transaction_code="TX-UNPAID-002",
        user_id=free_user.id,
        plan_id=monthly_plan.id,
        amount_vnd=monthly_plan.price_vnd,
        payment_method=PaymentMethod.VIETQR.value,
        payment_status=PaymentStatus.PENDING.value,
        payment_note="PDFLINGUA TXUNPAID002",
    )
    db_session.add(tx_unpaid)
    db_session.commit()

    # 3. Admin rejects the unpaid order
    res_reject = client.post("/api/admin/transactions/TX-UNPAID-002/reject", headers=admin_headers)
    assert res_reject.status_code == 200
    assert res_reject.json()["data"]["payment_status"] == "failed"

    # 4. User's paid subscription MUST STILL BE ACTIVE and role MUST REMAIN PRO!
    db_session.refresh(free_user)
    db_session.refresh(sub)
    assert free_user.role == UserRole.PRO
    assert sub.status == SubscriptionStatus.ACTIVE.value
    assert sub.cancelled_at is None


# ==============================================================================
# Admin Feedback & Bug Report Moderation Tests (PDFL-295 Subtask 2)
# ==============================================================================


def test_admin_feedbacks_rbac_blocks_guest_and_non_admin(admin_test_env):
    """Guests (401), invalid tokens (401), locked users (403), and FREE/PRO users (403) cannot access feedback admin APIs."""
    from app.models.feedback import Feedback, FeedbackStatus, FeedbackTopic

    db_session = admin_test_env["session"]
    fb = Feedback(
        user_id=admin_test_env["free"].id,
        name="Nguyễn Văn Free",
        email="free_user@example.com",
        topic=FeedbackTopic.BUG,
        message="Báo cáo lỗi OCR bị sai dấu tiếng Việt.",
        status=FeedbackStatus.PENDING,
    )
    db_session.add(fb)
    db_session.commit()
    db_session.refresh(fb)

    endpoints = [
        ("GET", "/api/admin/feedbacks", None),
        ("GET", f"/api/admin/feedbacks/{fb.id}", None),
        ("PATCH", f"/api/admin/feedbacks/{fb.id}/status", {"status": "resolved"}),
    ]

    # 1. Guest without token -> 401
    for method, url, payload in endpoints:
        res = client.request(method, url, json=payload)
        assert res.status_code == 401
        assert res.json()["error_code"] == "NOT_AUTHENTICATED"

    # 2. Invalid token -> 401
    bad_headers = {"Authorization": "Bearer malformed_invalid_token"}
    for method, url, payload in endpoints:
        res = client.request(method, url, json=payload, headers=bad_headers)
        assert res.status_code == 401

    # 3. Regular FREE and PRO users -> 403 FORBIDDEN
    for token_key in ("free_token", "pro_token"):
        user_headers = {"Authorization": f"Bearer {admin_test_env[token_key]}"}
        for method, url, payload in endpoints:
            res = client.request(method, url, json=payload, headers=user_headers)
            assert res.status_code == 403
            assert res.json()["error_code"] == "FORBIDDEN"

    # 4. Locked user -> 403 ACCOUNT_INACTIVE
    locked_headers = {"Authorization": f"Bearer {admin_test_env['locked_token']}"}
    for method, url, payload in endpoints:
        res = client.request(method, url, json=payload, headers=locked_headers)
        assert res.status_code == 403
        assert res.json()["error_code"] == "ACCOUNT_INACTIVE"


def test_admin_list_feedbacks_empty_state(admin_test_env):
    """Listing feedbacks when database has zero feedback records returns clean pagination metadata."""
    admin_headers = {"Authorization": f"Bearer {admin_test_env['admin_token']}"}

    res = client.get("/api/admin/feedbacks?page=1&limit=10", headers=admin_headers)
    assert res.status_code == 200
    body = res.json()
    assert body["success"] is True

    data = body["data"]
    assert data["items"] == []
    assert data["total_count"] == 0
    assert data["page"] == 1
    assert data["limit"] == 10
    assert data["total_pages"] == 1
    assert data["pending_count"] == 0
    assert data["in_progress_count"] == 0
    assert data["resolved_count"] == 0
    assert data["rejected_count"] == 0


def test_admin_list_feedbacks_pagination_search_and_filters(admin_test_env):
    """Admin queries paginated feedbacks with keyword search, topic/status filters, and compact message previews."""
    from datetime import timedelta

    from app.models.feedback import Feedback, FeedbackStatus, FeedbackTopic

    db_session = admin_test_env["session"]
    free_user = admin_test_env["free"]
    pro_user = admin_test_env["pro"]
    admin_headers = {"Authorization": f"Bearer {admin_test_env['admin_token']}"}

    base_time = datetime(2026, 11, 29, 8, 0, tzinfo=timezone.utc)
    long_bug_message = (
        "Lỗi trích xuất bảng biểu phức tạp trên tệp PDF scan 300 DPI: "
        + ("dòng văn bản bị lệch cột khi xuất sang định dạng DOCX " * 5)
    )

    records = [
        Feedback(
            user_id=free_user.id,
            name="Nguyễn Văn Free",
            email="free_user@example.com",
            topic=FeedbackTopic.BUG,
            message=long_bug_message,
            status=FeedbackStatus.PENDING,
            created_at=base_time,
            updated_at=base_time,
        ),
        Feedback(
            user_id=pro_user.id,
            name="Trần Thị Pro",
            email="pro_vip@example.com",
            topic=FeedbackTopic.FEATURE,
            message="Đề xuất thêm chế độ dịch thuật ngữ chuyên ngành y khoa.",
            status=FeedbackStatus.IN_PROGRESS,
            admin_notes="Đang khảo sát bộ từ điển thuật ngữ",
            created_at=base_time + timedelta(minutes=5),
            updated_at=base_time + timedelta(minutes=5),
        ),
        Feedback(
            user_id=None,
            name="Khách Vãng Lai",
            email="visitor_guest@example.org",
            topic=FeedbackTopic.SUPPORT,
            message="Cần hướng dẫn thanh toán nâng cấp tài khoản qua mã VietQR.",
            status=FeedbackStatus.RESOLVED,
            admin_notes="Đã phản hồi qua email hỗ trợ",
            created_at=base_time + timedelta(minutes=10),
            updated_at=base_time + timedelta(minutes=10),
        ),
        Feedback(
            user_id=None,
            name="Người Gửi Khác",
            email="other_sender@example.net",
            topic=FeedbackTopic.OTHER,
            message="Giao diện trang chào mừng hiển thị rất trực quan.",
            status=FeedbackStatus.REJECTED,
            created_at=base_time + timedelta(minutes=15),
            updated_at=base_time + timedelta(minutes=15),
        ),
    ]
    db_session.add_all(records)
    db_session.commit()

    # 1. Pagination page 1 & page 2 (ordered newest first)
    res_p1 = client.get("/api/admin/feedbacks?page=1&limit=2", headers=admin_headers)
    assert res_p1.status_code == 200
    p1 = res_p1.json()["data"]
    assert p1["total_count"] == 4
    assert p1["total_pages"] == 2
    assert p1["page"] == 1
    assert p1["limit"] == 2
    assert len(p1["items"]) == 2
    assert p1["pending_count"] == 1
    assert p1["in_progress_count"] == 1
    assert p1["resolved_count"] == 1
    assert p1["rejected_count"] == 1
    assert [item["topic"] for item in p1["items"]] == ["other", "support"]
    # Guest row preserves user_id=None and user_role=None
    assert p1["items"][0]["user_id"] is None
    assert p1["items"][0]["user_role"] is None
    assert p1["items"][1]["has_admin_notes"] is True

    res_p2 = client.get("/api/admin/feedbacks?page=2&limit=2", headers=admin_headers)
    assert res_p2.status_code == 200
    p2 = res_p2.json()["data"]
    assert p2["page"] == 2
    assert len(p2["items"]) == 2
    assert [item["topic"] for item in p2["items"]] == ["feature", "bug"]
    assert p2["items"][0]["user_role"] == "pro"
    assert p2["items"][1]["user_role"] == "free"
    # List items return compact message_preview and omit full message/admin_notes blobs
    bug_item = p2["items"][1]
    assert "message" not in bug_item
    assert "admin_notes" not in bug_item
    assert bug_item["message_preview"].endswith("...")
    assert len(bug_item["message_preview"]) <= 140

    # 2. Filter by topic
    res_bug = client.get("/api/admin/feedbacks?topic=bug", headers=admin_headers)
    assert res_bug.status_code == 200
    assert res_bug.json()["data"]["total_count"] == 1
    assert res_bug.json()["data"]["items"][0]["email"] == "free_user@example.com"

    # 3. Filter by status
    res_resolved = client.get("/api/admin/feedbacks?status=resolved", headers=admin_headers)
    assert res_resolved.status_code == 200
    assert res_resolved.json()["data"]["total_count"] == 1
    assert res_resolved.json()["data"]["items"][0]["email"] == "visitor_guest@example.org"

    # 4. Keyword search across message, guest email, and admin_notes
    res_search_msg = client.get("/api/admin/feedbacks?search=VietQR", headers=admin_headers)
    assert res_search_msg.status_code == 200
    assert res_search_msg.json()["data"]["total_count"] == 1
    assert res_search_msg.json()["data"]["items"][0]["name"] == "Khách Vãng Lai"

    res_search_notes = client.get("/api/admin/feedbacks?search=từ điển thuật ngữ", headers=admin_headers)
    assert res_search_notes.status_code == 200
    assert res_search_notes.json()["data"]["total_count"] == 1
    assert res_search_notes.json()["data"]["items"][0]["topic"] == "feature"

    # 5. Invalid topic or status filter rejected with 400
    res_bad_topic = client.get("/api/admin/feedbacks?topic=invalid_topic", headers=admin_headers)
    assert res_bad_topic.status_code == 400
    assert res_bad_topic.json()["error_code"] == "INVALID_FEEDBACK_TOPIC"

    res_bad_status = client.get("/api/admin/feedbacks?status=invalid_status", headers=admin_headers)
    assert res_bad_status.status_code == 400
    assert res_bad_status.json()["error_code"] == "INVALID_FEEDBACK_STATUS"


def test_admin_get_feedback_detail_and_not_found(admin_test_env):
    """Admin retrieves full feedback details for both authenticated and guest senders; missing ID returns 404."""
    from app.models.feedback import Feedback, FeedbackStatus, FeedbackTopic

    db_session = admin_test_env["session"]
    pro_user = admin_test_env["pro"]
    admin_headers = {"Authorization": f"Bearer {admin_test_env['admin_token']}"}

    full_text = "Nội dung chi tiết báo cáo lỗi rất dài: " + ("chi tiết bước tái hiện lỗi " * 12)
    fb_auth = Feedback(
        user_id=pro_user.id,
        name="Liên Hệ Pro",
        email="contact_pro@example.com",
        topic=FeedbackTopic.BUG,
        message=full_text,
        status=FeedbackStatus.PENDING,
    )
    fb_guest = Feedback(
        user_id=None,
        name="Khách Ẩn Danh",
        email="anon@example.com",
        topic=FeedbackTopic.SUPPORT,
        message="Câu hỏi hỗ trợ từ khách vãng lai.",
        status=FeedbackStatus.PENDING,
    )
    db_session.add_all([fb_auth, fb_guest])
    db_session.commit()
    db_session.refresh(fb_auth)
    db_session.refresh(fb_guest)

    # 1. Authenticated user's feedback detail includes full message & linked account info
    res_detail = client.get(f"/api/admin/feedbacks/{fb_auth.id}", headers=admin_headers)
    assert res_detail.status_code == 200
    detail = res_detail.json()["data"]
    assert detail["id"] == fb_auth.id
    assert detail["user_id"] == pro_user.id
    assert detail["user_email"] == pro_user.email
    assert detail["user_full_name"] == pro_user.full_name
    assert detail["user_role"] == "pro"
    assert detail["name"] == "Liên Hệ Pro"
    assert detail["email"] == "contact_pro@example.com"
    assert detail["message"] == full_text
    assert detail["status"] == "pending"
    assert detail["admin_notes"] is None

    # 2. Guest feedback detail has user_* fields set to None
    res_guest_detail = client.get(f"/api/admin/feedbacks/{fb_guest.id}", headers=admin_headers)
    assert res_guest_detail.status_code == 200
    guest_detail = res_guest_detail.json()["data"]
    assert guest_detail["user_id"] is None
    assert guest_detail["user_email"] is None
    assert guest_detail["user_role"] is None

    # 3. Non-existent feedback ID returns 404 NOT_FOUND
    res_404 = client.get("/api/admin/feedbacks/99999", headers=admin_headers)
    assert res_404.status_code == 404
    assert res_404.json()["error_code"] == "NOT_FOUND"


def test_admin_update_feedback_status_notes_and_field_guardrails(admin_test_env):
    """
    Admin updates status and internal notes cleanly; invalid status, missing ID, and
    attempts to mutate out-of-scope fields (message, email, name, topic, user_id) are rejected.
    """
    from app.models.feedback import Feedback, FeedbackStatus, FeedbackTopic

    db_session = admin_test_env["session"]
    free_user = admin_test_env["free"]
    admin_headers = {"Authorization": f"Bearer {admin_test_env['admin_token']}"}

    fb = Feedback(
        user_id=free_user.id,
        name="Nguyễn Văn Free",
        email="free_user@example.com",
        topic=FeedbackTopic.BUG,
        message="Bản dịch tiếng Pháp bị thiếu đoạn cuối trang 3.",
        status=FeedbackStatus.PENDING,
    )
    db_session.add(fb)
    db_session.commit()
    db_session.refresh(fb)

    # 1. Transition pending -> in_progress with admin_notes
    res_prog = client.patch(
        f"/api/admin/feedbacks/{fb.id}/status",
        json={"status": "in_progress", "admin_notes": "  Đang kiểm tra pipeline dịch trang 3  "},
        headers=admin_headers,
    )
    assert res_prog.status_code == 200
    prog_data = res_prog.json()["data"]
    assert prog_data["status"] == "in_progress"
    assert prog_data["admin_notes"] == "Đang kiểm tra pipeline dịch trang 3"

    # 2. Transition in_progress -> resolved WITHOUT sending admin_notes preserves existing notes
    res_resolved = client.patch(
        f"/api/admin/feedbacks/{fb.id}/status",
        json={"status": "resolved"},
        headers=admin_headers,
    )
    assert res_resolved.status_code == 200
    resolved_data = res_resolved.json()["data"]
    assert resolved_data["status"] == "resolved"
    assert resolved_data["admin_notes"] == "Đang kiểm tra pipeline dịch trang 3"

    # 3. Explicitly clearing admin_notes with empty/whitespace string sets it to None
    res_clear_notes = client.patch(
        f"/api/admin/feedbacks/{fb.id}/status",
        json={"status": "resolved", "admin_notes": "   "},
        headers=admin_headers,
    )
    assert res_clear_notes.status_code == 200
    assert res_clear_notes.json()["data"]["admin_notes"] is None

    # 4. Invalid status value is rejected (422 VALIDATION_ERROR)
    res_invalid_status = client.patch(
        f"/api/admin/feedbacks/{fb.id}/status",
        json={"status": "archived_unknown"},
        headers=admin_headers,
    )
    assert res_invalid_status.status_code == 422
    assert res_invalid_status.json()["error_code"] == "VALIDATION_ERROR"

    # 5. Attempting to update out-of-scope fields (message, email, name, topic, user_id) is rejected (422)
    for forbidden_payload in [
        {"status": "rejected", "message": "Nội dung đã bị chỉnh sửa trái phép"},
        {"status": "rejected", "email": "tampered@example.com"},
        {"status": "rejected", "name": "Tên giả mạo"},
        {"status": "rejected", "topic": "other"},
        {"status": "rejected", "user_id": 999},
    ]:
        res_extra = client.patch(
            f"/api/admin/feedbacks/{fb.id}/status",
            json=forbidden_payload,
            headers=admin_headers,
        )
        assert res_extra.status_code == 422
        assert res_extra.json()["error_code"] == "VALIDATION_ERROR"

    # Verify original user-submitted fields remain completely untouched in DB
    db_session.refresh(fb)
    assert fb.name == "Nguyễn Văn Free"
    assert fb.email == "free_user@example.com"
    assert fb.topic == FeedbackTopic.BUG
    assert fb.message == "Bản dịch tiếng Pháp bị thiếu đoạn cuối trang 3."
    assert fb.user_id == free_user.id
    assert fb.status == FeedbackStatus.RESOLVED

    # 6. Updating non-existent feedback ID returns 404 NOT_FOUND
    res_404 = client.patch(
        "/api/admin/feedbacks/99999/status",
        json={"status": "rejected"},
        headers=admin_headers,
    )
    assert res_404.status_code == 404
    assert res_404.json()["error_code"] == "NOT_FOUND"


def test_end_to_end_contact_submission_to_admin_console_lifecycle(admin_test_env):
    """
    End-to-end integration test across Contact Feedback API and Admin Moderation API:
    Guest & authenticated users submit via POST /api/process/feedback -> RBAC blocks
    non-admins -> Admin lists, filters, inspects detail, and updates status/admin_notes.
    """
    free_user = admin_test_env["free"]
    pro_user = admin_test_env["pro"]
    free_headers = {"Authorization": f"Bearer {admin_test_env['free_token']}"}
    pro_headers = {"Authorization": f"Bearer {admin_test_env['pro_token']}"}
    admin_headers = {"Authorization": f"Bearer {admin_test_env['admin_token']}"}

    # 1. Guest submits bug report (no token) -> stored with user_id=None, status=pending
    res_guest_submit = client.post(
        "/api/process/feedback",
        json={
            "name": "Khách Báo Lỗi",
            "email": "guest_e2e@example.org",
            "topic": "bug",
            "message": "Trang PDF scan bị nghiêng nhẹ chưa tự căn chỉnh ở trang 2.",
        },
    )
    assert res_guest_submit.status_code == 200
    guest_fb_id = res_guest_submit.json()["data"]["id"]
    assert res_guest_submit.json()["data"]["user_id"] is None
    assert res_guest_submit.json()["data"]["status"] == "pending"

    # 2. Authenticated Free & Pro users submit feedback -> linked to exact user_id
    res_free_submit = client.post(
        "/api/process/feedback",
        json={
            "name": "Nguyễn Văn Free",
            "email": "free_user@example.com",
            "topic": "feature",
            "message": "Đề xuất lưu lịch sử từ khóa tra cứu nhanh trong tài liệu.",
        },
        headers=free_headers,
    )
    assert res_free_submit.status_code == 200
    free_fb_id = res_free_submit.json()["data"]["id"]
    assert res_free_submit.json()["data"]["user_id"] == free_user.id

    res_pro_submit = client.post(
        "/api/process/feedback",
        json={
            "name": "Trần Thị Pro",
            "email": "pro_vip@example.com",
            "topic": "support",
            "message": "Cần hỗ trợ xuất biên lai thanh toán gói Pro theo năm.",
        },
        headers=pro_headers,
    )
    assert res_pro_submit.status_code == 200
    pro_fb_id = res_pro_submit.json()["data"]["id"]
    assert res_pro_submit.json()["data"]["user_id"] == pro_user.id

    # 3. Invalid submission does not create extra records
    res_invalid = client.post(
        "/api/process/feedback",
        json={"name": "Lỗi", "email": "bad-email", "topic": "bug", "message": "ngắn"},
    )
    assert res_invalid.status_code in (400, 422)

    # 4. RBAC: Guest (401), Free (403), and Pro (403) cannot read or mutate admin feedbacks
    assert client.get("/api/admin/feedbacks").status_code == 401
    assert client.get("/api/admin/feedbacks", headers=free_headers).status_code == 403
    assert client.get(f"/api/admin/feedbacks/{guest_fb_id}", headers=pro_headers).status_code == 403
    assert (
        client.patch(
            f"/api/admin/feedbacks/{guest_fb_id}/status",
            json={"status": "resolved"},
            headers=pro_headers,
        ).status_code
        == 403
    )

    # 5. Admin lists paginated records and filters by topic/search
    res_page1 = client.get("/api/admin/feedbacks?page=1&limit=2", headers=admin_headers)
    assert res_page1.status_code == 200
    p1_data = res_page1.json()["data"]
    assert p1_data["total_count"] == 3
    assert p1_data["total_pages"] == 2
    assert p1_data["pending_count"] == 3
    assert len(p1_data["items"]) == 2

    res_filter = client.get("/api/admin/feedbacks?topic=feature&search=từ khóa", headers=admin_headers)
    assert res_filter.status_code == 200
    assert res_filter.json()["data"]["total_count"] == 1
    assert res_filter.json()["data"]["items"][0]["id"] == free_fb_id

    # 6. Admin views guest & authenticated details, then updates status & admin_notes
    res_guest_detail = client.get(f"/api/admin/feedbacks/{guest_fb_id}", headers=admin_headers)
    assert res_guest_detail.status_code == 200
    assert res_guest_detail.json()["data"]["user_id"] is None
    assert res_guest_detail.json()["data"]["email"] == "guest_e2e@example.org"

    res_pro_detail = client.get(f"/api/admin/feedbacks/{pro_fb_id}", headers=admin_headers)
    assert res_pro_detail.status_code == 200
    assert res_pro_detail.json()["data"]["user_id"] == pro_user.id
    assert res_pro_detail.json()["data"]["user_role"] == "pro"

    res_patch = client.patch(
        f"/api/admin/feedbacks/{guest_fb_id}/status",
        json={
            "status": "resolved",
            "admin_notes": "Đã tinh chỉnh ngưỡng Deskew cho trang nghiêng nhẹ.",
        },
        headers=admin_headers,
    )
    assert res_patch.status_code == 200
    assert res_patch.json()["data"]["status"] == "resolved"
    assert res_patch.json()["data"]["admin_notes"] == "Đã tinh chỉnh ngưỡng Deskew cho trang nghiêng nhẹ."

    # 7. Summary counters reflect updated status immediately
    res_after = client.get("/api/admin/feedbacks?status=resolved", headers=admin_headers)
    assert res_after.status_code == 200
    after_data = res_after.json()["data"]
    assert after_data["total_count"] == 1
    assert after_data["pending_count"] == 2
    assert after_data["resolved_count"] == 1
    assert after_data["items"][0]["id"] == guest_fb_id
    assert after_data["items"][0]["has_admin_notes"] is True


def test_admin_feedback_subscription_plan_consistency_for_ultra_pro_free_and_guest(admin_test_env):
    """
    Regression test for Admin Feedback subscription plan display:
    - Active Ultra user submitting feedback appears as 'ultra' in list, detail, and status-update APIs,
      consistent with GET /api/auth/me (Account Info modal).
    - Stale persisted user.role ('free' / 'pro') with an active Ultra subscription resolves to 'ultra'
      in Admin Feedback list & detail without mutating user permissions on read.
    - Overdue/expired Ultra subscription resolves to 'free', consistent with Account Info modal.
    - Free, Pro, Admin (without subscription records), and Guest retain their exact expected roles.
    """
    from datetime import timedelta

    from app.core.security import create_access_token, hash_password
    from app.models.feedback import Feedback, FeedbackStatus, FeedbackTopic
    from app.models.subscription import Subscription, SubscriptionStatus, seed_pricing_plans
    from app.models.user import User, UserRole

    db_session = admin_test_env["session"]
    admin_headers = {"Authorization": f"Bearer {admin_test_env['admin_token']}"}
    free_user = admin_test_env["free"]
    pro_user = admin_test_env["pro"]
    admin_user = admin_test_env["admin"]

    plans = {p.code: p for p in seed_pricing_plans(db_session)}
    now = datetime.now(timezone.utc)

    # 1. Active Ultra user (role=ultra + active ultra_yearly subscription)
    ultra_user = User(
        email="ultra_feedback_user@example.com",
        hashed_password=hash_password("UltraPass123!"),
        full_name="Người Dùng Ultra",
        role=UserRole.ULTRA,
        is_active=True,
    )
    # 2. Stale-role user (persisted role=free, but holds active ultra_monthly subscription)
    stale_ultra_user = User(
        email="stale_ultra_feedback@example.com",
        hashed_password=hash_password("UltraPass123!"),
        full_name="Stale Ultra User",
        role=UserRole.FREE,
        is_active=True,
    )
    # 3. Expired Ultra user (persisted role=ultra, subscription overdue)
    expired_ultra_user = User(
        email="expired_ultra_feedback@example.com",
        hashed_password=hash_password("UltraPass123!"),
        full_name="Expired Ultra User",
        role=UserRole.ULTRA,
        is_active=True,
    )
    db_session.add_all([ultra_user, stale_ultra_user, expired_ultra_user])
    db_session.commit()
    for u in (ultra_user, stale_ultra_user, expired_ultra_user):
        db_session.refresh(u)

    db_session.add_all([
        Subscription(
            user_id=ultra_user.id,
            plan_id=plans["ultra_yearly"].id,
            status=SubscriptionStatus.ACTIVE.value,
            started_at=now - timedelta(days=5),
            expires_at=now + timedelta(days=360),
            auto_renew=True,
        ),
        Subscription(
            user_id=stale_ultra_user.id,
            plan_id=plans["ultra_monthly"].id,
            status=SubscriptionStatus.ACTIVE.value,
            started_at=now - timedelta(days=1),
            expires_at=now + timedelta(days=29),
            auto_renew=True,
        ),
        Subscription(
            user_id=expired_ultra_user.id,
            plan_id=plans["ultra_monthly"].id,
            status=SubscriptionStatus.ACTIVE.value,
            started_at=now - timedelta(days=40),
            expires_at=now - timedelta(days=2),
            auto_renew=False,
        ),
    ])
    db_session.commit()

    # Ultra user submits feedback via public contact endpoint with Bearer token
    ultra_headers = {"Authorization": f"Bearer {create_access_token(subject=ultra_user.id)}"}
    res_me = client.get("/api/auth/me", headers=ultra_headers)
    assert res_me.status_code == 200
    assert res_me.json()["data"]["role"] == "ultra"

    res_submit = client.post(
        "/api/process/feedback",
        json={
            "name": "Người Dùng Ultra",
            "email": "ultra_feedback_user@example.com",
            "topic": "support",
            "message": "Kiểm tra hiển thị nhãn gói Ultra trong danh sách phản hồi quản trị.",
        },
        headers=ultra_headers,
    )
    assert res_submit.status_code == 200
    ultra_fb_id = res_submit.json()["data"]["id"]
    assert res_submit.json()["data"]["user_id"] == ultra_user.id

    # Seed additional feedbacks covering stale Ultra, expired Ultra, Pro, Free, Admin, and Guest
    fb_stale = Feedback(
        user_id=stale_ultra_user.id,
        name="Stale Ultra User",
        email=stale_ultra_user.email,
        topic=FeedbackTopic.OTHER,
        message="Phản hồi từ tài khoản có gói Ultra active nhưng role chưa đồng bộ.",
        status=FeedbackStatus.PENDING,
    )
    fb_expired = Feedback(
        user_id=expired_ultra_user.id,
        name="Expired Ultra User",
        email=expired_ultra_user.email,
        topic=FeedbackTopic.OTHER,
        message="Phản hồi từ tài khoản có gói Ultra đã hết hạn.",
        status=FeedbackStatus.PENDING,
    )
    fb_pro = Feedback(
        user_id=pro_user.id,
        name="Trần Thị Pro",
        email=pro_user.email,
        topic=FeedbackTopic.FEATURE,
        message="Phản hồi từ tài khoản Pro không có bản ghi subscription.",
        status=FeedbackStatus.PENDING,
    )
    fb_free = Feedback(
        user_id=free_user.id,
        name="Nguyễn Văn Free",
        email=free_user.email,
        topic=FeedbackTopic.BUG,
        message="Phản hồi từ tài khoản Free không có subscription.",
        status=FeedbackStatus.PENDING,
    )
    fb_admin = Feedback(
        user_id=admin_user.id,
        name="Admin User",
        email=admin_user.email,
        topic=FeedbackTopic.OTHER,
        message="Phản hồi từ tài khoản Quản trị viên.",
        status=FeedbackStatus.PENDING,
    )
    fb_guest = Feedback(
        user_id=None,
        name="Khách Vãng Lai",
        email="guest_plan_check@example.org",
        topic=FeedbackTopic.SUPPORT,
        message="Phản hồi từ khách chưa đăng nhập.",
        status=FeedbackStatus.PENDING,
    )
    db_session.add_all([fb_stale, fb_expired, fb_pro, fb_free, fb_admin, fb_guest])
    db_session.commit()
    for fb in (fb_stale, fb_expired, fb_pro, fb_free, fb_admin, fb_guest):
        db_session.refresh(fb)

    # Admin lists all feedbacks and verifies every resolved role matches expected subscription tier
    res_list = client.get("/api/admin/feedbacks?page=1&limit=20", headers=admin_headers)
    assert res_list.status_code == 200
    items_by_id = {item["id"]: item for item in res_list.json()["data"]["items"]}

    expected_roles = {
        ultra_fb_id: "ultra",
        fb_stale.id: "ultra",
        fb_expired.id: "free",
        fb_pro.id: "pro",
        fb_free.id: "free",
        fb_admin.id: "admin",
        fb_guest.id: None,
    }
    for fb_id, expected_role in expected_roles.items():
        assert items_by_id[fb_id]["user_role"] == expected_role, (
            f"List mismatch for feedback #{fb_id}: expected {expected_role!r}, got {items_by_id[fb_id]['user_role']!r}"
        )

    # Verify Admin read did NOT mutate persisted user.role in DB
    db_session.refresh(stale_ultra_user)
    assert stale_ultra_user.role == UserRole.FREE

    # Verify Admin Feedback detail API is 100% consistent with list API for all cases
    for fb_id, expected_role in expected_roles.items():
        res_detail = client.get(f"/api/admin/feedbacks/{fb_id}", headers=admin_headers)
        assert res_detail.status_code == 200
        assert res_detail.json()["data"]["user_role"] == expected_role, (
            f"Detail mismatch for feedback #{fb_id}: expected {expected_role!r}, "
            f"got {res_detail.json()['data']['user_role']!r}"
        )

    # Verify PATCH status update response also preserves consistent user_role='ultra'
    res_patch = client.patch(
        f"/api/admin/feedbacks/{ultra_fb_id}/status",
        json={"status": "in_progress", "admin_notes": "Đang hỗ trợ khách hàng Ultra."},
        headers=admin_headers,
    )
    assert res_patch.status_code == 200
    assert res_patch.json()["data"]["user_role"] == "ultra"


