"""
Password hashing and JWT (access/refresh token) helpers.

Password storage
-----------------
Passwords are hashed with the `bcrypt` package. `bcrypt.gensalt()` makes a
unique random salt per password and `hashpw` embeds it in the hash string,
so there is no separate salt column. Never store or log a plaintext password.

bcrypt only handles the first 72 BYTES of input and the `bcrypt` package
raises ValueError beyond that. `UserCreate` therefore rejects passwords over
72 UTF-8 bytes (src/schemas/user.py), and `verify_password` treats an
over-long attempt as a plain mismatch.

Hashing is deliberately slow (CPU-bound), so the public helpers are async and
push the work onto a worker thread; calling bcrypt directly inside a request
handler would block the whole event loop for every other request.

Tokens
------
Access tokens are short-lived and sent on every request; refresh tokens are
longer-lived and used only to mint new access tokens. Both are *signed*, not
encrypted -- anyone can read the payload, so never put secrets in it. Payloads
carry only `sub` (user UUID), `type` and `exp`. `decode_token` requires the
caller to say which type it expects, so an access token can't be replayed as a
refresh token or vice versa.

Usage
-----
    hashed = await get_password_hash("correct horse battery staple")
    await verify_password("correct horse battery staple", hashed)  # -> True

    token = create_access_token(subject=str(user.id))
    payload = decode_token(token, expected_type="access")  # raises jwt.InvalidTokenError
"""

import asyncio
from datetime import datetime, timedelta, timezone

import bcrypt
import jwt

from src.core.config import settings


def _hash_password_sync(password: str) -> str:
    """Blocking bcrypt hash. Call via `get_password_hash`, not directly."""
    return bcrypt.hashpw(password.encode("utf-8"), bcrypt.gensalt()).decode("utf-8")


def _verify_password_sync(plain_password: str, hashed_password: str) -> bool:
    """Blocking bcrypt check. Call via `verify_password`, not directly.

    Returns False (never raises) for a malformed hash or a password over
    bcrypt's 72-byte limit. `checkpw` compares in constant time.
    """
    try:
        return bcrypt.checkpw(
            plain_password.encode("utf-8"), hashed_password.encode("utf-8")
        )
    except ValueError:
        return False


async def get_password_hash(password: str) -> str:
    """Hash a plaintext password for storage (salting is automatic)."""
    return await asyncio.to_thread(_hash_password_sync, password)


async def verify_password(plain_password: str, hashed_password: str) -> bool:
    """Check a plaintext password against a stored bcrypt hash."""
    return await asyncio.to_thread(
        _verify_password_sync, plain_password, hashed_password
    )


# A real bcrypt hash (same cost factor as real users') of a throwaway string,
# computed once at import. Used to spend equal time when a login names an
# account that doesn't exist, so response timing can't reveal valid accounts.
_DUMMY_PASSWORD_HASH = _hash_password_sync("dummy-password-used-only-for-timing")


async def verify_against_dummy_hash(plain_password: str) -> None:
    """Burn one bcrypt verification's worth of time; the result is discarded."""
    await verify_password(plain_password, _DUMMY_PASSWORD_HASH)


def _create_token(subject: str, expires_delta: timedelta, token_type: str) -> str:
    """Shared helper for building a signed JWT.

    `subject` is the user's UUID (stable, not human-readable). The payload is
    intentionally minimal: sub, type, exp -- no role, no email.
    """
    payload = {
        "sub": subject,
        "type": token_type,
        "exp": datetime.now(timezone.utc) + expires_delta,
    }
    return jwt.encode(
        payload, settings.JWT_SECRET_KEY, algorithm=settings.JWT_ALGORITHM
    )


def create_access_token(subject: str) -> str:
    """Issue a short-lived access token for `subject` (the user's UUID)."""
    return _create_token(
        subject, timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES), "access"
    )


def create_refresh_token(subject: str) -> str:
    """Issue a long-lived refresh token for `subject` (the user's UUID)."""
    return _create_token(
        subject, timedelta(days=settings.REFRESH_TOKEN_EXPIRE_DAYS), "refresh"
    )


def decode_token(token: str, expected_type: str) -> dict:
    """Verify a JWT and return its payload.

    Checks, in order: signature (algorithm pinned to JWT_ALGORITHM only),
    presence of the `exp`, `sub` and `type` claims, expiry, and finally that
    `type` equals `expected_type` ("access" or "refresh").

    Raises `jwt.InvalidTokenError` (or a subclass) on any failure; callers
    catch that and respond 401.
    """
    payload = jwt.decode(
        token,
        settings.JWT_SECRET_KEY,
        algorithms=[settings.JWT_ALGORITHM],
        options={"require": ["exp", "sub", "type"]},
    )
    if payload["type"] != expected_type:
        raise jwt.InvalidTokenError("Unexpected token type")
    return payload
