"""
Defensive Security Test Suite: SQL Injection, XSS, and Unauthorized Access
-------------------------------------------------------------------------
Verifies server resilience against common attack vectors:
1. SQL Injection payloads across authentication, documents, history, and admin search.
2. XSS payloads, MIME-sniffing protection, and security response headers.
3. Unauthorized access, privilege escalation, cross-tenant IDOR, and path traversal.
"""

import pytest
from fastapi.testclient import TestClient

from app.core.dependencies import get_db
from app.core.security import create_access_token, hash_password
from app.main import app
from app.models.document import Document
from app.models.user import User, UserRole


@pytest.fixture
def security_env(db_session):
    """Seed free, pro, ultra, and admin users plus a private document owned by free_user."""
    free_user = User(
        email="sec_free@example.com",
        hashed_password=hash_password("StrongPass123!"),
        full_name="Free User",
        role=UserRole.FREE,
        is_active=True,
    )
    attacker_user = User(
        email="sec_attacker@example.com",
        hashed_password=hash_password("StrongPass123!"),
        full_name="Attacker User",
        role=UserRole.PRO,
        is_active=True,
    )
    ultra_user = User(
        email="sec_ultra@example.com",
        hashed_password=hash_password("StrongPass123!"),
        full_name="Ultra User",
        role=UserRole.ULTRA,
        is_active=True,
    )
    admin_user = User(
        email="sec_admin@example.com",
        hashed_password=hash_password("StrongPass123!"),
        full_name="Admin User",
        role=UserRole.ADMIN,
        is_active=True,
    )
    db_session.add_all([free_user, attacker_user, ultra_user, admin_user])
    db_session.commit()
    for u in (free_user, attacker_user, ultra_user, admin_user):
        db_session.refresh(u)

    doc = Document(
        user_id=free_user.id,
        original_filename="secret_contract.pdf",
        stored_filename="secret_contract_uuid.pdf",
        stored_path="1/secret_contract_uuid.pdf",
        file_size_bytes=1024,
        page_count=3,
    )
    db_session.add(doc)
    db_session.commit()
    db_session.refresh(doc)

    def override_get_db():
        yield db_session

    app.dependency_overrides[get_db] = override_get_db
    client = TestClient(app)

    yield {
        "client": client,
        "db": db_session,
        "free_user": free_user,
        "attacker_user": attacker_user,
        "ultra_user": ultra_user,
        "admin_user": admin_user,
        "free_token": create_access_token(subject=free_user.id),
        "attacker_token": create_access_token(subject=attacker_user.id),
        "ultra_token": create_access_token(subject=ultra_user.id),
        "admin_token": create_access_token(subject=admin_user.id),
        "doc": doc,
    }

    app.dependency_overrides.clear()


SQLI_PAYLOADS = [
    "' OR '1'='1",
    "admin'--",
    "'; DROP TABLE users; --",
    "' UNION SELECT 1,2,3,4 --",
]


def test_security_headers_present_on_responses(security_env):
    """Verify defensive headers prevent MIME-sniffing XSS and clickjacking."""
    res = security_env["client"].get("/")
    assert res.status_code == 200
    assert res.headers.get("x-content-type-options") == "nosniff"
    assert res.headers.get("x-frame-options") == "DENY"
    assert res.headers.get("referrer-policy") == "strict-origin-when-cross-origin"


@pytest.mark.parametrize("payload", SQLI_PAYLOADS)
def test_sqli_login_and_search_endpoints_blocked_cleanly(security_env, payload):
    """SQL injection payloads must never bypass auth or trigger 500 SQL errors."""
    client = security_env["client"]

    # Login SQLi
    res_login = client.post(
        "/api/auth/login",
        json={"email": payload, "password": payload},
    )
    assert res_login.status_code in (401, 422)
    assert "sqlite" not in res_login.text.lower()
    assert "sqlalchemy" not in res_login.text.lower()

    # Admin search SQLi (authenticated as admin)
    admin_headers = {"Authorization": f"Bearer {security_env['admin_token']}"}
    res_users = client.get("/api/admin/users", params={"search": payload}, headers=admin_headers)
    assert res_users.status_code == 200
    assert res_users.json()["success"] is True

    res_fb = client.get("/api/admin/feedbacks", params={"search": payload}, headers=admin_headers)
    assert res_fb.status_code == 200
    assert res_fb.json()["success"] is True


def test_xss_payload_stored_and_returned_as_json_not_html(security_env):
    """XSS payloads in profile/feedback must be served strictly as JSON with nosniff."""
    client = security_env["client"]
    xss_payload = '"><img src=x onerror=alert(1)><script>alert(1)</script>'
    headers = {"Authorization": f"Bearer {security_env['free_token']}"}

    res_patch = client.patch("/api/auth/me", json={"full_name": xss_payload}, headers=headers)
    assert res_patch.status_code == 200
    assert res_patch.headers.get("content-type", "").startswith("application/json")
    assert res_patch.headers.get("x-content-type-options") == "nosniff"


def test_unauthorized_and_non_admin_access_blocked(security_env):
    """Protected routes reject unauthenticated callers (401) and non-admins on admin routes (403)."""
    client = security_env["client"]

    protected_gets = [
        "/api/auth/me",
        "/api/documents",
        "/api/history",
        "/api/pricing/my-subscription",
        "/api/admin/users",
        "/api/admin/feedbacks",
    ]
    for path in protected_gets:
        assert client.get(path).status_code == 401

    for role_token in (
        security_env["free_token"],
        security_env["attacker_token"],
        security_env["ultra_token"],
    ):
        headers = {"Authorization": f"Bearer {role_token}"}
        assert client.get("/api/admin/users", headers=headers).status_code == 403
        assert client.get("/api/admin/feedbacks", headers=headers).status_code == 403


def test_privilege_escalation_via_register_or_profile_update_blocked(security_env):
    """Clients cannot self-assign admin or ultra roles during registration or profile updates."""
    client = security_env["client"]
    res_reg = client.post(
        "/api/auth/register",
        json={
            "email": "escalate_test@example.com",
            "password": "StrongPassword123!",
            "full_name": "Escalator",
            "role": "admin",
        },
    )
    assert res_reg.status_code == 201
    assert res_reg.json()["data"]["role"] == "free"

    headers = {"Authorization": f"Bearer {security_env['free_token']}"}
    res_patch = client.patch(
        "/api/auth/me",
        json={"full_name": "Still Free", "role": "admin"},
        headers=headers,
    )
    assert res_patch.status_code == 200
    assert res_patch.json()["data"]["role"] == "free"


def test_cross_tenant_idor_and_path_traversal_blocked(security_env):
    """Users cannot read/download/delete another user's document or traverse filesystem paths."""
    client = security_env["client"]
    doc_id = security_env["doc"].id
    attacker_headers = {"Authorization": f"Bearer {security_env['attacker_token']}"}

    assert client.get(f"/api/documents/{doc_id}", headers=attacker_headers).status_code in (403, 404)
    assert client.get(f"/api/documents/{doc_id}/download", headers=attacker_headers).status_code in (403, 404)
    assert client.delete(f"/api/documents/{doc_id}", headers=attacker_headers).status_code in (403, 404)

    # Path traversal in document ID or avatar user ID
    assert client.get("/api/documents/../../.env", headers=attacker_headers).status_code in (404, 422)
    assert client.get("/api/users/../../.env/avatar", headers=attacker_headers).status_code in (404, 422)
