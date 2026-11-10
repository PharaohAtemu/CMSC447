"""Pydantic schemas for user input/output.

Mass-assignment protection: every request schema that a client can send
uses `extra="forbid"`, so unknown fields (e.g. `access_level` on a
self-service call, or `hashed_password` anywhere) are rejected with 422
instead of being silently ignored.

Separate schemas on purpose:
  * UserCreate            -- used by the bootstrap CLI (carries a password)
  * AdminUserCreate       -- admin creates a pending account (NO password)
  * AdminUserUpdate       -- what an admin may change on another user
  * ChangePasswordRequest / DeleteAccountRequest -- the ONLY self-service edits
"""

from datetime import datetime
from typing import Annotated

from pydantic import (
    AfterValidator,
    BaseModel,
    ConfigDict,
    EmailStr,
    Field,
    field_validator,
)

from src.models.user import AccessLevel


def _within_bcrypt_limit(value: str) -> str:
    """Reject passwords over bcrypt's 72-BYTE limit.

    max_length counts characters, but multi-byte UTF-8 characters can push a
    string past 72 bytes; fail with a clean 422 instead of a bcrypt error.
    """
    if len(value.encode("utf-8")) > 72:
        raise ValueError("Password must be at most 72 bytes when UTF-8 encoded")
    return value


# New passwords: at least 12 characters, at most 72 bytes (bcrypt).
Password = Annotated[
    str, Field(min_length=12, max_length=72), AfterValidator(_within_bcrypt_limit)
]

# No "@" allowed, which is what lets login tell an email from a username.
Username = Annotated[
    str, Field(min_length=3, max_length=64, pattern=r"^[A-Za-z0-9_.-]+$")
]


class _NormalizedEmailModel(BaseModel):
    """Base for schemas with an `email` field: strip + lowercase before validation."""

    @field_validator("email", mode="before", check_fields=False)
    @classmethod
    def normalize_email(cls, value: object) -> object:
        return value.strip().lower() if isinstance(value, str) else value


class UserCreate(_NormalizedEmailModel):
    """Account creation with a password (bootstrap CLI only)."""

    username: Username
    email: EmailStr
    password: Password


class AdminUserCreate(_NormalizedEmailModel):
    """Admin creates a pending account; the user chooses their own password via the invite link."""

    model_config = ConfigDict(extra="forbid")

    username: Username
    email: EmailStr
    access_level: AccessLevel = AccessLevel.NORMAL


class AdminUserUpdate(_NormalizedEmailModel):
    """Fields an admin may change on another user. All optional (PATCH).

    Deliberately has NO password field: admins cannot set another user's
    password, they issue a reset link instead.
    """

    model_config = ConfigDict(extra="forbid")

    username: Username | None = None
    email: EmailStr | None = None
    access_level: AccessLevel | None = None
    is_active: bool | None = None


class ChangePasswordRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    current_password: str = Field(min_length=1, max_length=256)
    new_password: Password


class DeleteAccountRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    current_password: str = Field(min_length=1, max_length=256)


class RedeemTokenRequest(BaseModel):
    """Body for /auth/accept-invite and /auth/reset-password."""

    model_config = ConfigDict(extra="forbid")

    token: str = Field(min_length=20, max_length=200)
    new_password: Password


class UserRead(BaseModel):
    """Admin-facing representation of a user. Never includes the hash."""

    model_config = ConfigDict(from_attributes=True)

    id: str
    username: str
    email: EmailStr
    access_level: AccessLevel
    is_active: bool


class MeRead(BaseModel):
    """GET /api/me. Deliberately minimal."""

    id: str
    email: EmailStr
    username: str
    access_level: AccessLevel
    capabilities: list[str]


class IssuedLinkResponse(BaseModel):
    """A one-time link the admin must pass to the user. Shown exactly once."""

    user: UserRead
    link: str
    expires_at: datetime  # timezone-aware UTC
