"""Test configuration.

The environment is pinned BEFORE any `src` module is imported, so the tests
never depend on a developer's shell variables or backend/.env. The database URL
below is never connected to: DB-backed tests build their own in-memory SQLite
database (see tests/helpers.py).
"""

import os

TEST_ENV = {
    "ENVIRONMENT": "development",
    "DATABASE_URL": "mysql+asyncmy://test:test@localhost:3306/test",
    "JWT_SECRET_KEY": "test-secret-key-for-unit-tests-only-0123456789-abcdefghijklmnopqrstuvwxyz",
    "JWT_ALGORITHM": "HS256",
    "ACCESS_TOKEN_EXPIRE_MINUTES": "15",
    "REFRESH_TOKEN_EXPIRE_DAYS": "7",
    "REFRESH_FAMILY_MAX_DAYS": "30",
    "REFRESH_GRACE_SECONDS": "10",
    "COOKIE_NAME": "refresh_token",
    "COOKIE_PATH": "/api/auth",
    "COOKIE_SECURE": "false",
    "COOKIE_SAMESITE": "lax",
    "ALLOWED_ORIGINS": "http://localhost:5173,https://app.example",
    "FRONTEND_BASE_URL": "https://app.example",
    "INVITE_LINK_PATH": "/accept-invite",
    "RESET_LINK_PATH": "/reset-password",
    "INVITE_TOKEN_TTL_HOURS": "48",
    "RESET_TOKEN_TTL_MINUTES": "60",
    "LINK_RATE_LIMIT_PER_IP": "20",
    "LINK_RATE_LIMIT_PER_TARGET": "3",
    "REDEEM_RATE_LIMIT_PER_IP": "10",
    "CLEANUP_INTERVAL_HOURS": "6",
}
os.environ.update(TEST_ENV)

import bcrypt  # noqa: E402
import pytest  # noqa: E402


@pytest.fixture(autouse=True)
def fast_bcrypt(monkeypatch):
    """bcrypt cost 4 instead of 12 so tests that create users stay fast.

    test_security.py captures the REAL function at import time to check the
    production cost factor separately.
    """
    from src.core import security

    def _fast_hash(password: str) -> str:
        return bcrypt.hashpw(password.encode("utf-8"), bcrypt.gensalt(rounds=4)).decode(
            "utf-8"
        )

    monkeypatch.setattr(security, "_hash_password_sync", _fast_hash)


@pytest.fixture(autouse=True)
def reset_rate_limiter():
    """The limiter is process-global state; start every test clean."""
    from src.core.rate_limit import limiter

    limiter._hits.clear()
    yield
    limiter._hits.clear()


# @pytest.fixture
# def pdf_templates(tmp_path, monkeypatch):
#     """Blank three-page stand-ins for the real PDF templates, in a temp folder.
#
#     The real templates are not needed: the tests check that text and check marks
#     are placed and that the plumbing works, not where they land on the real forms.
#     """
#     pymupdf = pytest.importorskip("pymupdf")
#     from src.core.config import settings
#     from src.services.pdf.templates import PDF_TEMPLATE_FILES
#
#     for filename in PDF_TEMPLATE_FILES.values():
#         document = pymupdf.open()
#         for _ in range(3):
#             document.new_page(width=792, height=612)  # landscape letter
#         document.save(str(tmp_path / filename))
#         document.close()
#     monkeypatch.setattr(settings, "PDF_TEMPLATE_DIR", tmp_path)
#     return tmp_path
