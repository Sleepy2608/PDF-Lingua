"""
Tests for Case-Insensitive UserRole Compatibility and Migration
--------------------------------------------------------------
Verifies that:
1. UserRole enum properly parses case-insensitive values ('FREE' -> UserRole.FREE).
2. CaseInsensitiveEnum safely deserializes uppercase values ('FREE', 'PRO', 'ADMIN')
   from the database without throwing LookupError.
3. Schema migration (_migrate_db_schema) normalizes legacy uppercase roles to lowercase.
4. Authentication (POST /api/auth/login, GET /api/auth/me) and translation endpoints
   work seamlessly for users originating from legacy database records.
"""

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, text
from sqlalchemy.orm import sessionmaker

from app.core.database import Base, _migrate_db_schema
from app.core.dependencies import get_db
from app.core.security import hash_password
from app.main import app
from app.models.user import CaseInsensitiveEnum, User, UserRole

client = TestClient(app)


def test_user_role_missing_parsing():
    """Verify UserRole parses uppercase, mixed case, and whitespace strings."""
    assert UserRole("FREE") == UserRole.FREE
    assert UserRole("PRO") == UserRole.PRO
    assert UserRole("ADMIN") == UserRole.ADMIN
    assert UserRole("free") == UserRole.FREE
    assert UserRole("pro") == UserRole.PRO
    assert UserRole("admin") == UserRole.ADMIN
    assert UserRole("  FREE  ") == UserRole.FREE
    assert UserRole("Pro") == UserRole.PRO

    with pytest.raises(ValueError):
        UserRole("invalid_role")


def test_case_insensitive_enum_lookup():
    """Verify CaseInsensitiveEnum._object_value_for_elem maps uppercase to enum."""
    sa_enum = CaseInsensitiveEnum(
        UserRole,
        name="user_role",
        values_callable=lambda obj: [e.value for e in obj],
    )
    assert sa_enum._object_value_for_elem("FREE") == UserRole.FREE
    assert sa_enum._object_value_for_elem("PRO") == UserRole.PRO
    assert sa_enum._object_value_for_elem("ADMIN") == UserRole.ADMIN
    assert sa_enum._object_value_for_elem("free") == UserRole.FREE
    assert sa_enum._object_value_for_elem("pro") == UserRole.PRO
    assert sa_enum._object_value_for_elem("admin") == UserRole.ADMIN
    assert sa_enum._object_value_for_elem(None) is None


def test_legacy_uppercase_db_read_and_migration():
    """
    Simulate a legacy database with uppercase 'FREE', 'PRO', 'ADMIN' strings.
    Verify ORM reads them without error, and migration normalizes them to lowercase.
    """
    engine = create_engine("sqlite:///:memory:")
    Base.metadata.create_all(engine)
    Session = sessionmaker(bind=engine)
    db = Session()

    raw_password_hash = hash_password("Password123")

    # Insert raw legacy uppercase rows via SQL
    with engine.connect() as conn:
        conn.execute(
            text(
                "INSERT INTO users (id, email, hashed_password, role, is_active, created_at, updated_at) "
                "VALUES (:id, :email, :pwd, :role, 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)"
            ),
            [
                {"id": 101, "email": "free_legacy@example.com", "pwd": raw_password_hash, "role": "FREE"},
                {"id": 102, "email": "pro_legacy@example.com", "pwd": raw_password_hash, "role": "PRO"},
                {"id": 103, "email": "admin_legacy@example.com", "pwd": raw_password_hash, "role": "ADMIN"},
            ],
        )
        conn.commit()

    # 1. ORM read must succeed without LookupError even BEFORE migration
    u101 = db.query(User).filter(User.id == 101).first()
    assert u101 is not None
    assert u101.role == UserRole.FREE
    assert u101.role.value == "free"

    u102 = db.query(User).filter(User.id == 102).first()
    assert u102 is not None
    assert u102.role == UserRole.PRO

    u103 = db.query(User).filter(User.id == 103).first()
    assert u103 is not None
    assert u103.role == UserRole.ADMIN

    # 2. Run schema migration to normalize
    _migrate_db_schema(engine)

    # 3. Check underlying stored strings in database
    with engine.connect() as conn:
        rows = conn.execute(
            text("SELECT id, role FROM users WHERE id IN (101, 102, 103) ORDER BY id")
        ).fetchall()
        assert rows == [(101, "free"), (102, "pro"), (103, "admin")]

    db.close()
    engine.dispose()


def test_auth_and_process_endpoints_with_legacy_user(security_client, db_session):
    """
    Verify login, /api/auth/me, and document translation validation
    work for a user created with legacy uppercase role.
    """
    raw_password = "SecurePassword123"
    hashed_pwd = hash_password(raw_password)
    legacy_email = "compat_user@example.com"

    # Insert user directly with uppercase role 'FREE'
    db_session.execute(
        text(
            "INSERT INTO users (email, hashed_password, role, is_active, created_at, updated_at) "
            "VALUES (:email, :pwd, 'FREE', 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)"
        ),
        {"email": legacy_email, "pwd": hashed_pwd},
    )
    db_session.commit()

    # 1. Login must succeed (200 OK)
    login_resp = security_client.post(
        "/api/auth/login",
        json={"email": legacy_email, "password": raw_password},
    )
    assert login_resp.status_code == 200, login_resp.text
    token_data = login_resp.json()["data"]
    access_token = token_data["access_token"]
    assert token_data["user"]["role"] == "free"

    # 2. /api/auth/me must succeed (200 OK)
    headers = {"Authorization": f"Bearer {access_token}"}
    me_resp = security_client.get("/api/auth/me", headers=headers)
    assert me_resp.status_code == 200
    assert me_resp.json()["data"]["role"] == "free"

    # 3. Authenticated translation job initialization must not crash with 500 LookupError
    # (Sending a minimal valid PDF payload to /api/process/jobs)
    dummy_pdf_content = b"%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF"
    files = {"file": ("test.pdf", dummy_pdf_content, "application/pdf")}
    job_resp = security_client.post(
        "/api/process/jobs",
        files=files,
        data={"target_lang": "vi"},
        headers=headers,
    )
    # The endpoint should accept or validate without internal server error (500)
    assert job_resp.status_code != 500
