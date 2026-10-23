"""Pydantic schemas for user input/output.

Kept separate from the SQLAlchemy `User` model: `UserCreate` is what gets
validated when an account is created (plaintext password included,
access_level absent on purpose); `UserRead` is what we send back (password
hash never included).
"""

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator

from src.models.user import AccessLevel


class UserBase(BaseModel):
    username: str
    email: EmailStr


class UserCreate(UserBase):
    # Usernames may not contain "@", which is what lets login tell an email
    # from a username unambiguously (see get_user_by_identifier).
    username: str = Field(min_length=3, max_length=64, pattern=r"^[A-Za-z0-9_.-]+$")

    # 12 is the minimum length. max_length counts characters; the byte check
    # below enforces bcrypt's real limit (72 bytes).
    password: str = Field(min_length=12, max_length=72)

    @field_validator("email", mode="before")
    @classmethod
    def normalize_email(cls, value: object) -> object:
        """Strip whitespace and lowercase before EmailStr validation."""
        return value.strip().lower() if isinstance(value, str) else value

    @field_validator("password")
    @classmethod
    def password_within_bcrypt_limit(cls, value: str) -> str:
        """Reject passwords over bcrypt's 72-BYTE limit.

        Multi-byte UTF-8 characters (emoji, accents) can push a string that
        passes max_length past 72 bytes; fail here with a clean 422 instead
        of a ValueError from bcrypt later.
        """
        if len(value.encode("utf-8")) > 72:
            raise ValueError("Password must be at most 72 bytes when UTF-8 encoded")
        return value


class UserRead(UserBase):
    """Safe-to-return representation of a user -- never includes the hash."""

    model_config = ConfigDict(from_attributes=True)

    id: str  # UUID, serialized as its canonical string form
    access_level: AccessLevel
