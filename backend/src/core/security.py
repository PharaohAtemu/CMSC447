"""
Password hashing, access-token (JWT) helpers and opaque-token helpers.

Passwords
---------
bcrypt via the `bcrypt` package. The per-user salt is embedded in the hash
string, so there is no salt column. bcrypt only handles the first 72 BYTES of
input and raises ValueError beyond that, so `Password` in src/schemas/user.py
rejects longer passwords and `verify_password` treats an over-long attempt as
a plain mismatch. Hashing is CPU-heavy, so the public helpers are async and
run bcrypt on a worker thread instead of blocking the event loop.

Access tokens
-------------
Short-lived signed JWTs carrying only `sub` (user UUID), `type` and `exp`.
The role is NEVER in the token; it is read from the database on every
request. `decode_token` pins the algorithm and requires the caller to name
the token type it expects.

Opaque tokens (refresh tokens, invite/reset links)
--------------------------------------------------
Random 256-bit strings. Only their SHA-256 hash is ever stored, so a database
leak does not leak usable tokens. SHA-256 (no salt, no stretching) is
appropriate here because the inputs are high-entropy random values, unlike
passwords.

Usage
-----
    hashed = await get_password_hash("correct horse battery staple")
    await verify_password("correct horse battery staple", hashed)  # True

    token = create_access_token(subject=user.id)
    payload = decode_token(token, expected_type="access")  # may raise jwt.InvalidTokenError

    plaintext = generate_opaque_token()      # give this to the client once
    stored = hash_token(plaintext)           # store only this
"""

import asyncio
import hashlib
import secrets
from datetime import datetime, timedelta, timezone

import bcrypt
import jwt

from src.core.config import settings


# --- passwords --------------------------------------------------------


def _hash_password_sync(password: str) -> str:
    """Blocking bcrypt hash. Call via `get_password_hash`."""
    return bcrypt.hashpw(password.encode("utf-8"), bcrypt.gensalt()).decode("utf-8")


def _verify_password_sync(plain_password: str, hashed_password: str) -> bool:
    """Blocking bcrypt check; False for a malformed hash or over-long password."""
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


async def unusable_password_hash() -> str:
    """Hash of a random secret nobody knows.

    Stored for accounts that exist but have not set a password yet (pending
    invites), so no login can ever succeed until the invite is accepted.
    """
    return await get_password_hash(secrets.token_urlsafe(32))


# Real bcrypt hash of a throwaway string, computed once at import. Used to
# spend equal time when a login names an account that doesn't exist.
_DUMMY_PASSWORD_HASH = _hash_password_sync("dummy-password-used-only-for-timing")


async def verify_against_dummy_hash(plain_password: str) -> None:
    """Burn one bcrypt verification's worth of time; the result is discarded."""
    await verify_password(plain_password, _DUMMY_PASSWORD_HASH)


# --- access tokens ----------------------------------------------------


def create_access_token(subject: str) -> str:
    """Issue a short-lived access token for `subject` (the user's UUID)."""
    payload = {
        "sub": subject,
        "type": "access",
        "exp": datetime.now(timezone.utc)
        + timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES),
    }
    return jwt.encode(
        payload, settings.JWT_SECRET_KEY, algorithm=settings.JWT_ALGORITHM
    )


def decode_token(token: str, expected_type: str) -> dict:
    """Verify a JWT and return its payload.

    Checks signature (algorithm pinned), presence of exp/sub/type, expiry, and
    that `type` equals `expected_type`. Raises `jwt.InvalidTokenError` (or a
    subclass) on any failure; callers respond 401.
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


# --- opaque tokens ----------------------------------------------------


def generate_opaque_token() -> str:
    """A fresh random URL-safe token (256 bits of entropy)."""
    return secrets.token_urlsafe(32)


def hash_token(token: str) -> str:
    """Hex SHA-256 digest of a token: the only form that is stored."""
    return hashlib.sha256(token.encode("utf-8")).hexdigest()
