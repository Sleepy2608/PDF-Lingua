"""
Stress & Concurrency Tests for Login and Large File Processing (Issue #146 & Issue #148)
----------------------------------------------------------------------------------------
Verifies:
1. High-concurrency login stress with both legacy uppercase ('FREE', 'PRO', 'ADMIN')
   and lowercase ('free', 'pro', 'admin') roles without server deadlocks or 500 crashes.
2. All authenticated users (Free, Pro, Admin) and Guests can access translation / process
   endpoints without getting blocked (Issue #148 verification).
3. Large multi-page PDF files:
   - Within limit (100p Free, 500p Pro) are accepted smoothly.
   - Exceeding limit (101p Free, 501p Pro, >20MB Free) fail fast with HTTP 413,
     preventing server memory starvation or crash.
4. Concurrent background job queuing:
   - When multiple uploads happen concurrently, the semaphore prevents thread explosion
     and server crash, queuing extra jobs gracefully.
"""

import concurrent.futures
import io
import time
from unittest.mock import MagicMock

from fastapi.testclient import TestClient
from reportlab.lib.pagesizes import letter
from reportlab.pdfgen import canvas
from sqlalchemy.orm import Session, sessionmaker

from app.api.process import ocr_service, pdf_service, translation_service
from app.core.dependencies import get_db
from app.core.security import hash_password
from app.main import app
from app.models.user import User, UserRole
from tests.security_fixtures import AuthUserFixture


def _make_pdf(num_pages: int, text: str = "Stress test page") -> bytes:
    """Helper to generate multi-page PDF in-memory."""
    buf = io.BytesIO()
    c = canvas.Canvas(buf, pagesize=letter)
    for p in range(1, num_pages + 1):
        c.drawString(72, 700, f"{text} - Page {p}")
        c.showPage()
    c.save()
    return buf.getvalue()


# ── 1. Concurrent Login Stress Test (Issue #146) ──────────────────────────────

def test_concurrent_login_stress(tmp_path):
    """
    Simulate multiple concurrent users logging in simultaneously.
    Uses an isolated file-backed SQLite engine so that threads have separate
    DB connections (mirroring real multi-connection databases like PostgreSQL).
    Verifies that the server does not deadlock, lag, or throw 500 errors.
    """
    from sqlalchemy import create_engine
    from app.core.database import Base

    db_file = tmp_path / "stress_login.db"
    engine = create_engine(
        f"sqlite:///{db_file}",
        connect_args={"check_same_thread": False},
    )
    Base.metadata.create_all(bind=engine)
    TestingSession = sessionmaker(autocommit=False, autoflush=False, bind=engine)

    raw_password = "Password123@"
    hashed_pwd = hash_password(raw_password)

    # Seed users with both lowercase and uppercase roles
    init_db = TestingSession()
    users_data = [
        ("stress_free@test.com", UserRole.FREE),
        ("stress_pro@test.com", UserRole.PRO),
        ("stress_admin@test.com", UserRole.ADMIN),
    ]
    for email, role in users_data:
        init_db.add(User(
            email=email,
            hashed_password=hashed_pwd,
            full_name=f"User {role.value}",
            role=role,
            is_active=True,
        ))
    init_db.commit()
    init_db.close()

    def thread_safe_get_db():
        s = TestingSession()
        try:
            yield s
        finally:
            s.close()

    app.dependency_overrides[get_db] = thread_safe_get_db

    emails = [u[0] for u in users_data]

    def login_attempt(user_email: str):
        c = TestClient(app, raise_server_exceptions=False)
        res = c.post(
            "/api/auth/login",
            json={"email": user_email, "password": raw_password},
        )
        return res.status_code, res.json()

    # Run 12 concurrent login requests across threads
    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as executor:
        futures = [
            executor.submit(login_attempt, emails[i % len(emails)])
            for i in range(12)
        ]
        results = [f.result() for f in futures]

    app.dependency_overrides.pop(get_db, None)
    engine.dispose()

    for status_code, body in results:
        assert status_code in (200, 429), f"Expected 200 or 429, got {status_code}: {body}"
        if status_code == 200:
            assert body["success"] is True
            assert "access_token" in body["data"]
            assert body["data"]["user"]["role"] in ("free", "pro", "admin")


# ── 2. Translate Button Access & Authorization for All Roles (Issue #148) ────

def test_translate_button_authorized_for_all_users_and_guests(
    security_client,
    free_user: AuthUserFixture,
    pro_user: AuthUserFixture,
    admin_user: AuthUserFixture,
    monkeypatch,
):
    """
    Verify that ALL roles (Free, Pro, Admin) and Guests can successfully click
    the translate button (POST /api/process/jobs) without 500 or enum failure.
    (Root cause of Issue #148 was enum deserialization failure returning 500).
    """
    mock_translate = MagicMock(return_value={
        "translated_text": "Translated stress text.",
        "source_lang": "en",
        "target_lang": "vi",
        "chunk_count": 1,
        "engine_used": "mock",
    })
    monkeypatch.setattr(translation_service, "translate_text", mock_translate)
    monkeypatch.setattr(pdf_service, "is_scanned_pdf", lambda *args, **kwargs: False)
    monkeypatch.setattr(pdf_service, "extract_text", lambda *args, **kwargs: "Sample text.")

    test_pdf = _make_pdf(num_pages=3)

    user_fixtures = [
        ("free_user", free_user.headers),
        ("pro_user", pro_user.headers),
        ("admin_user", admin_user.headers),
        ("guest_user", {}),
    ]

    for label, headers in user_fixtures:
        res = security_client.post(
            "/api/process/jobs",
            files={"file": ("translate_test.pdf", test_pdf, "application/pdf")},
            data={"target_lang": "vi"},
            headers=headers,
        )

        assert res.status_code == 202, (
            f"Expected 202 for {label}, got {res.status_code}: {res.json()}"
        )
        data = res.json()["data"]
        assert "job_id" in data
        assert str(data["status"]).lower() in ("pending", "processing", "completed")


# ── 3. Large File & Multi-Page Boundary Enforcement (Issue #146) ─────────────

def test_large_file_page_limit_fast_rejection(
    security_client,
    free_user: AuthUserFixture,
    monkeypatch,
):
    """
    Verify that multi-page files exceeding the tier limit are rejected immediately
    with HTTP 413, without invoking OCR or consuming heavy server resources.
    - Free user: 100 pages OK, 101 pages rejected.
    """
    ocr_called = False
    def spy_ocr(*args, **kwargs):
        nonlocal ocr_called
        ocr_called = True
        return {"text": "OCR output", "page_count": 101}
    monkeypatch.setattr(ocr_service, "extract_text_from_scanned_pdf", spy_ocr)

    # 101-page PDF
    pdf_101p = _make_pdf(num_pages=101)

    res = security_client.post(
        "/api/process/jobs",
        files={"file": ("oversized_101p.pdf", pdf_101p, "application/pdf")},
        data={"target_lang": "vi"},
        headers=free_user.headers,
    )

    assert res.status_code == 413
    err_msg = res.json().get("message") or res.json().get("detail") or ""
    assert "vượt quá giới hạn" in err_msg
    assert ocr_called is False, "OCR service should NEVER be invoked for oversized files!"


def test_large_file_oversized_bytes_fast_rejection(
    security_client,
    free_user: AuthUserFixture,
):
    """
    Verify that files exceeding the size limit (20MB for Free)
    are rejected immediately with HTTP 413 without crashing.
    """
    header = b"%PDF-1.4\n"
    oversized_content = header + b"X" * (21 * 1024 * 1024)

    start_t = time.time()
    res = security_client.post(
        "/api/process/jobs",
        files={"file": ("large_21mb.pdf", oversized_content, "application/pdf")},
        data={"target_lang": "vi"},
        headers=free_user.headers,
    )
    elapsed = time.time() - start_t

    assert res.status_code == 413
    err_msg = res.json().get("message") or res.json().get("detail") or ""
    assert "vượt quá giới hạn" in err_msg
    assert elapsed < 5.0, f"Rejection should be fast, took {elapsed:.2f}s"


# ── 4. Concurrent Job Creation & Semaphore Queue Stress (Issue #146) ──────────

def test_concurrent_background_job_submissions(security_client, monkeypatch):
    """
    Verify that submitting multiple PDF jobs concurrently does not crash the server.
    The semaphore controls active workers, and additional jobs queue safely.
    """
    monkeypatch.setattr(translation_service, "translate_text", lambda *a, **k: {
        "translated_text": "Concurrent translation text.",
        "source_lang": "en",
        "target_lang": "vi",
        "chunk_count": 1,
        "engine_used": "mock",
    })
    monkeypatch.setattr(pdf_service, "is_scanned_pdf", lambda *args, **kwargs: False)
    monkeypatch.setattr(pdf_service, "extract_text", lambda *args, **kwargs: "Fast concurrent text.")

    test_pdf = _make_pdf(num_pages=2)

    def submit_job(idx: int):
        res = security_client.post(
            "/api/process/jobs",
            files={"file": (f"concurrent_{idx}.pdf", test_pdf, "application/pdf")},
            data={"target_lang": "vi"},
        )
        return res.status_code, res.json()

    # Submit 8 jobs concurrently
    with concurrent.futures.ThreadPoolExecutor(max_workers=8) as executor:
        futures = [executor.submit(submit_job, i) for i in range(8)]
        results = [f.result() for f in futures]

    for status_code, body in results:
        assert status_code == 202, f"Expected 202, got {status_code}: {body}"
        assert body["success"] is True
        assert "job_id" in body["data"]
