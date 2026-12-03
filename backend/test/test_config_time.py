"""Settings parsing and the time helper."""

from datetime import datetime, timedelta, timezone

import pytest
from pydantic import ValidationError

from src.core.config import Settings
from src.core.time import utcnow


def fresh_settings(monkeypatch, **overrides) -> Settings:
    """Settings built from defaults + `overrides` only: no env vars, no .env file."""
    for name in Settings.model_fields:
        monkeypatch.delenv(name, raising=False)
    return Settings(_env_file=None, **overrides)


def test_defaults(monkeypatch):
    s = fresh_settings(monkeypatch)
    assert s.ENVIRONMENT == "development"
    assert s.is_production is False
    assert s.ACCESS_TOKEN_EXPIRE_MINUTES == 15
    assert s.REFRESH_TOKEN_EXPIRE_DAYS == 7
    assert s.REFRESH_FAMILY_MAX_DAYS == 30
    assert s.REFRESH_GRACE_SECONDS == 10
    assert s.COOKIE_NAME == "refresh_token"
    assert s.COOKIE_PATH == "/api/auth"
    assert s.COOKIE_SECURE is False
    assert s.COOKIE_SAMESITE == "lax"
    assert s.INVITE_TOKEN_TTL_HOURS == 48
    assert s.RESET_TOKEN_TTL_MINUTES == 60
    assert (
        s.LINK_RATE_LIMIT_PER_IP,
        s.LINK_RATE_LIMIT_PER_TARGET,
        s.REDEEM_RATE_LIMIT_PER_IP,
    ) == (20, 3, 10)


def test_allowed_origins_are_trimmed_and_cleaned(monkeypatch):
    s = fresh_settings(
        monkeypatch, ALLOWED_ORIGINS=" https://a.example/ , http://localhost:5173 ,, "
    )
    assert s.allowed_origins == ["https://a.example", "http://localhost:5173"]


def test_empty_allowed_origins_means_none(monkeypatch):
    assert fresh_settings(monkeypatch, ALLOWED_ORIGINS="").allowed_origins == []


def test_production_flag(monkeypatch):
    assert fresh_settings(monkeypatch, ENVIRONMENT="production").is_production is True


def test_invalid_environment_is_rejected(monkeypatch):
    with pytest.raises(ValidationError):
        fresh_settings(monkeypatch, ENVIRONMENT="staging")


def test_invalid_samesite_is_rejected(monkeypatch):
    with pytest.raises(ValidationError):
        fresh_settings(monkeypatch, COOKIE_SAMESITE="sometimes")


def test_environment_variables_are_read(monkeypatch):
    for name in Settings.model_fields:
        monkeypatch.delenv(name, raising=False)
    monkeypatch.setenv("COOKIE_SECURE", "true")
    monkeypatch.setenv("ACCESS_TOKEN_EXPIRE_MINUTES", "5")
    s = Settings(_env_file=None)
    assert s.COOKIE_SECURE is True
    assert s.ACCESS_TOKEN_EXPIRE_MINUTES == 5


def test_utcnow_is_naive_and_actually_utc():
    now = utcnow()
    assert now.tzinfo is None
    reference = datetime.now(timezone.utc).replace(tzinfo=None)
    assert abs(now - reference) < timedelta(seconds=2)


def test_utcnow_is_comparable_with_database_style_values():
    assert utcnow() - timedelta(hours=1) < utcnow()
