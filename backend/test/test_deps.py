"""Request-level dependencies that need no database."""

import pytest
from fastapi import HTTPException
from starlette.requests import Request
from src.core.config import settings

from src.api.deps import (
    get_client_ip,
    rate_limit_by_ip,
    require_access_level,
    require_allowed_origin,
)
from src.models.user import AccessLevel, User
from tests.helpers import async_test


@pytest.fixture(autouse=True)
def known_origins(monkeypatch):
    monkeypatch.setattr(
        settings, "ALLOWED_ORIGINS", "http://localhost:5173,https://app.example"
    )


def make_request(
    origin: str | None = None, client: tuple[str, int] | None = ("203.0.113.9", 4000)
) -> Request:
    headers = [(b"origin", origin.encode())] if origin is not None else []
    scope = {
        "type": "http",
        "method": "POST",
        "path": "/",
        "query_string": b"",
        "headers": headers,
    }
    if client is not None:
        scope["client"] = client
    return Request(scope)


# --- Origin check -----------------------------------------------------------------


@async_test
@pytest.mark.parametrize(
    "origin", ["http://localhost:5173", "https://app.example", "https://app.example/"]
)
async def test_allowed_origins_pass(origin):
    assert await require_allowed_origin(make_request(origin)) is None


@async_test
@pytest.mark.parametrize(
    "origin",
    [
        None,  # missing Origin is rejected too
        "https://evil.example",
        "http://app.example",  # wrong scheme
        "https://app.example.evil.com",  # look-alike suffix
        "http://localhost:5174",  # wrong port
        "null",
    ],
)
async def test_other_origins_are_rejected(origin):
    with pytest.raises(HTTPException) as exc:
        await require_allowed_origin(make_request(origin))
    assert exc.value.status_code == 403


# --- client IP ---------------------------------------------------------------------


def test_client_ip_comes_from_the_connection():
    assert get_client_ip(make_request(client=("198.51.100.7", 1))) == "198.51.100.7"


def test_client_ip_falls_back_when_unknown():
    assert get_client_ip(make_request(client=None)) == "unknown"


# --- per-IP rate limit dependency ----------------------------------------------------


@async_test
async def test_rate_limit_blocks_after_the_limit_with_retry_after():
    dependency = rate_limit_by_ip("scope-a", 2, 60)
    request = make_request()
    await dependency(request)
    await dependency(request)
    with pytest.raises(HTTPException) as exc:
        await dependency(request)
    assert exc.value.status_code == 429
    assert exc.value.headers["Retry-After"] == "60"


@async_test
async def test_rate_limit_is_per_ip_and_per_scope():
    dependency = rate_limit_by_ip("scope-b", 1, 60)
    await dependency(make_request(client=("203.0.113.1", 1)))
    await dependency(make_request(client=("203.0.113.2", 1)))  # other IP: fine
    other_scope = rate_limit_by_ip("scope-c", 1, 60)
    await other_scope(make_request(client=("203.0.113.1", 1)))  # other scope: fine
    with pytest.raises(HTTPException):
        await dependency(make_request(client=("203.0.113.1", 1)))


# --- role gate ------------------------------------------------------------------------

N, G, S = AccessLevel.NORMAL, AccessLevel.GROUP_ADMIN, AccessLevel.SUPER_ADMIN


@async_test
@pytest.mark.parametrize(
    ("minimum", "actual", "allowed"),
    [
        (N, N, True), (N, G, True), (N, S, True),
        (G, N, False), (G, G, True), (G, S, True),
        (S, N, False), (S, G, False), (S, S, True),
    ],
)  # fmt: skip
async def test_require_access_level(minimum, actual, allowed):
    dependency = require_access_level(minimum)
    user = User(id="u", access_level=actual)
    if allowed:
        assert await dependency(user=user) is user
    else:
        with pytest.raises(HTTPException) as exc:
            await dependency(user=user)
        assert exc.value.status_code == 403
