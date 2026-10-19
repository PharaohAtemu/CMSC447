"""Pydantic schemas for user input/output.

Kept separate from the SQLAlchemy `User` model: `UserCreate` is what a
client sends (plaintext password included, access_level absent on
purpose); `UserRead` is what we send back (password hash never included).
"""

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator

from src.models.user import AccessLevel


class UserBase(BaseModel):
    username: str
    email: EmailStr


class UserCreate(UserBase):
    # min_length=8 is a floor, not a real policy -- consider adding a
    # strength check (e.g. zxcvbn) if this app has real users.
    password: str = Field(min_length=8, max_length=72)

    @field_validator("password")
    @classmethod
    def password_within_bcrypt_limit(cls, value: str) -> str:
        """Reject passwords over bcrypt's 72-BYTE limit.

        max_length above counts characters, but multi-byte UTF-8 characters
        (emoji, accents) can push a short string past 72 bytes. The `bcrypt`
        package raises ValueError in that case rather than truncating, so
        we fail here with a clean 422 instead of a 500 later.
        """
        if len(value.encode("utf-8")) > 72:
            raise ValueError("Password must be at most 72 bytes when UTF-8 encoded")
        return value


class UserRead(UserBase):
    """Safe-to-return representation of a user -- never includes the hash."""

    model_config = ConfigDict(from_attributes=True)

    id: str  # UUID, serialized as its canonical string form
    access_level: AccessLevel
