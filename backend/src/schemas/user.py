"""Pydantic schemas for user input/output.

Kept separate from the SQLAlchemy `User` model: `UserCreate` is what a
client sends (plaintext password included, access_level absent on
purpose); `UserRead` is what we send back (password hash never included).
"""

from pydantic import BaseModel, ConfigDict, EmailStr, Field

from src.models.user import AccessLevel


class UserBase(BaseModel):
    username: str
    email: EmailStr


class UserCreate(UserBase):
    # min_length=8 is a floor, not a real policy -- consider adding a
    # strength check (e.g. zxcvbn) if this app has real users.
    # max_length=72 matches bcrypt's hard limit: bytes beyond the 72nd are
    # silently ignored, so a longer password wouldn't add any real security
    # and could confuse a user who thinks the extra characters matter.
    password: str = Field(min_length=8, max_length=72)


class UserRead(UserBase):
    """Safe-to-return representation of a user -- never includes the hash."""

    model_config = ConfigDict(from_attributes=True)

    id: str  # UUID, serialized as its canonical string form
    access_level: AccessLevel
