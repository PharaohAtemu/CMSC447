"""The refresh-token cookie's attributes."""

from datetime import timedelta

from starlette.responses import Response

import pytest
from src.api.cookies import clear_refresh_cookie, set_refresh_cookie
from src.core.config import settings
from src.core.time import utcnow


@pytest.fixture(autouse=True)
def known_cookie_settings(monkeypatch):
    monkeypatch.setattr(settings, "COOKIE_NAME", "refresh_token")
    monkeypatch.setattr(settings, "COOKIE_PATH", "/api/auth")
    monkeypatch.setattr(settings, "COOKIE_SECURE", False)
    monkeypatch.setattr(settings, "COOKIE_SAMESITE", "lax")


def cookie_line(response: Response) -> str:
    (line,) = response.headers.getlist("set-cookie")
    return line.lower()


def max_age(line: str) -> int:
    return int(line.split("max-age=")[1].split(";")[0])


def test_set_cookie_attributes():
    response = Response()
    set_refresh_cookie(response, "the-token", utcnow() + timedelta(days=1))
    line = cookie_line(response)
    assert line.startswith("refresh_token=the-token")
    assert "httponly" in line
    assert "path=/api/auth" in line
    assert "samesite=lax" in line
    assert "; secure" not in line  # COOKIE_SECURE is false in tests
    assert 86_300 <= max_age(line) <= 86_400


def test_secure_flag_follows_the_setting(monkeypatch):
    monkeypatch.setattr(settings, "COOKIE_SECURE", True)
    response = Response()
    set_refresh_cookie(response, "t", utcnow() + timedelta(days=1))
    assert "; secure" in cookie_line(response)


def test_samesite_follows_the_setting(monkeypatch):
    monkeypatch.setattr(settings, "COOKIE_SAMESITE", "strict")
    response = Response()
    set_refresh_cookie(response, "t", utcnow() + timedelta(days=1))
    assert "samesite=strict" in cookie_line(response)


def test_expired_timestamp_never_gives_a_negative_max_age():
    response = Response()
    set_refresh_cookie(response, "t", utcnow() - timedelta(days=1))
    assert max_age(cookie_line(response)) == 0


def test_clear_cookie_expires_it_on_the_same_path():
    response = Response()
    clear_refresh_cookie(response)
    line = cookie_line(response)
    assert line.startswith("refresh_token=")
    assert "max-age=0" in line
    assert "path=/api/auth" in line  # must match, or the browser keeps the old cookie
    assert "httponly" in line
