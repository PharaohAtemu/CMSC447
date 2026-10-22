"""
Password hashing and JWT (access/refresh token) helpers.

Password storage
-----------------
Passwords are hashed with the `bcrypt` package directly. `bcrypt.gensalt()`
generates a unique random salt per password and `hashpw` embeds it in the
resulting hash string, so "hashed + salted" storage needs no separate salt
column -- the salt lives inside `hashed_password` itself. Never store or log
a plaintext password.

Note: bcrypt only handles the first 72 BYTES of input. Recent versions of
the `bcrypt` package raise ValueError for longer input instead of silently
truncating, so `UserCreate` rejects passwords over 72 UTF-8 bytes up front
(src/schemas/user.py).

Tokens
------
Access tokens are short-lived and sent on every request; refresh tokens
are longer-lived and used only to mint new access tokens. Both are
*signed*, not encrypted -- anyone can read the payload, so never put
secrets in it. The `type` claim stops an access token from being replayed
as a refresh token, or vice versa.

Usage
-----
    hashed = get_password_hash("correct horse battery staple")
    verify_password("correct horse battery staple", hashed)  # -> True

    token = create_access_token(subject=str(user.id))
    payload = decode_token(token)  # raises jwt.InvalidTokenError if bad/expired
"""

from datetime import datetime, timedelta, timezone, UTC

import bcrypt
import jwt

from src.core.config import settings


def get_password_hash(password: str) -> str:
    """Hash a plaintext password for storage. Salting is automatic.

    bcrypt works on bytes, so we encode to UTF-8 going in and decode the
    resulting hash back to a str so it can be stored in a VARCHAR column.
    """
    hashed = bcrypt.hashpw(password.encode("utf-8"), bcrypt.gensalt())
    return hashed.decode("utf-8")


def verify_password(plain_password: str, hashed_password: str) -> bool:
    """Check a plaintext password against a stored bcrypt hash.

    Returns False (never raises) for a malformed hash or an over-long
    password, so callers can treat this as a simple pass/fail check.
    `checkpw` performs a constant-time comparison internally.
    """
    try:
        return bcrypt.checkpw(
            plain_password.encode("utf-8"), hashed_password.encode("utf-8")
        )
    except ValueError:
        return False


def _create_token(subject: str, expires_delta: timedelta, token_type: str) -> str:
    """Shared helper for building a signed JWT.

    `subject` should be a stable, non-guessable identifier -- we pass the
    user's UUID, not their username/email, so tokens stay valid even if
    those change later and don't leak a human-readable identifier.
    """
    now = datetime.now(UTC)
    payload = {
        "sub": subject,
        "exp": now + expires_delta,
        "iat": now,
        "type": token_type,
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


def decode_token(token: str) -> dict:
    """Verify signature + expiry and return the JWT payload as a dict.

    Raises `jwt.InvalidTokenError` (or a subclass, e.g.
    `ExpiredSignatureError`) on any problem -- callers are expected to
    catch that and respond 401.
    """
    return jwt.decode(
        token, settings.JWT_SECRET_KEY, algorithms=[settings.JWT_ALGORITHM]
    )
