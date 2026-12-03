"""Service helpers that need no database."""

from datetime import timedelta

import pytest
from src.core.config import settings
from src.core.security import hash_token, verify_password
from src.core.time import utcnow
from src.models.user import User
from src.services.audit_service import AuditAction
from src.services.one_time_token_service import build_link
from src.services.token_service import _new_row
from src.services.user_service import set_password
from tests.helpers import async_test


@pytest.fixture(autouse=True)
def known_frontend_url(monkeypatch):
    monkeypatch.setattr(settings, "FRONTEND_BASE_URL", "https://app.example")


# --- refresh-token row construction ---------------------------------------------------


def test_new_row_gets_the_normal_lifetime():
    now = utcnow()
    plaintext, row = _new_row("user-1", "family-1", now + timedelta(days=30), now)
    assert row.expires_at == now + timedelta(days=settings.REFRESH_TOKEN_EXPIRE_DAYS)
    assert row.token_hash == hash_token(plaintext)
    assert plaintext not in {row.token_hash, row.id, row.family_id, row.user_id}
    assert row.user_id == "user-1" and row.family_id == "family-1"
    assert len(row.id) == 36


def test_new_row_never_outlives_its_family():
    now = utcnow()
    family_end = now + timedelta(days=2)
    _, row = _new_row("user-1", "family-1", family_end, now)
    assert row.expires_at == family_end
    assert row.family_expires_at == family_end


def test_new_row_honours_an_explicit_id():
    now = utcnow()
    _, row = _new_row("u", "f", now + timedelta(days=30), now, row_id="fixed-id")
    assert row.id == "fixed-id"


def test_every_new_row_gets_a_different_token():
    now = utcnow()
    tokens = {_new_row("u", "f", now + timedelta(days=30), now)[0] for _ in range(20)}
    assert len(tokens) == 20


# --- one-time links ------------------------------------------------------------------------


def test_build_link_puts_the_token_in_the_fragment():
    assert (
        build_link("/accept-invite", "abc123")
        == "https://app.example/accept-invite#token=abc123"
    )


def test_build_link_tolerates_a_trailing_slash_on_the_base_url(monkeypatch):
    monkeypatch.setattr(settings, "FRONTEND_BASE_URL", "https://app.example/")
    assert (
        build_link("/reset-password", "tok")
        == "https://app.example/reset-password#token=tok"
    )


# --- audit constants ---------------------------------------------------------------------------


def test_audit_actions_are_unique_dotted_names():
    values = [v for k, v in vars(AuditAction).items() if k.isupper()]
    assert len(values) == len(set(values))
    for value in values:
        group, _, name = value.partition(".")
        assert group in {"user", "auth", "self"} and name


# --- set_password (in-memory only) -------------------------------------------------------------


@async_test
async def test_set_password_hashes_and_clears_the_pending_flag():
    user = User(hashed_password="old-hash", must_change_password=True)
    await set_password(user, "A-Brand-New-Password-9")
    assert user.hashed_password != "old-hash"
    assert user.must_change_password is False
    assert await verify_password("A-Brand-New-Password-9", user.hashed_password)
