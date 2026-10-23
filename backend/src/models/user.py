"""
The User ORM model.

Columns:
  id, hashed_password, email, username, access_level   (the original five)
  is_active             soft-disable flag; inactive users cannot log in or use tokens
  must_change_password  flag for forced password resets (stored now, enforced later)
  created_at            bookkeeping timestamp
"""

import enum
import uuid
from datetime import datetime

from sqlalchemy import Boolean, DateTime, String, func, text
from sqlalchemy import Enum as SAEnum
from sqlalchemy.dialects.mysql import CHAR
from sqlalchemy.orm import Mapped, mapped_column, validates

from src.db.base import Base


class AccessLevel(str, enum.Enum):
    """Authorization tier assigned to a user.

    Stored as a native MySQL ENUM holding the lowercase *values* below
    (see `values_callable` on the column). Declared least -> most
    privileged; `src/api/deps.py::require_access_level` relies on that
    declaration order, so don't reorder without checking it.
    """

    NORMAL = "normal"
    GROUP_ADMIN = "group_admin"
    SUPER_ADMIN = "super_admin"


def _new_uuid() -> str:
    return str(uuid.uuid4())


class User(Base):
    __tablename__ = "users"

    # CHAR(36) holds the canonical text form of a UUID (MySQL has no
    # native UUID column type).
    id: Mapped[str] = mapped_column(CHAR(36), primary_key=True, default=_new_uuid)

    # bcrypt hash; the per-user salt is embedded in the string itself.
    hashed_password: Mapped[str] = mapped_column(String(255), nullable=False)

    # Always stored stripped + lowercased (see `_normalize_email` below), so
    # the unique index treats "A@x.com" and "a@x.com" as the same address.
    email: Mapped[str] = mapped_column(
        String(255), unique=True, index=True, nullable=False
    )

    # Chosen by whoever creates the account; never edited by self-service.
    username: Mapped[str] = mapped_column(
        String(64), unique=True, index=True, nullable=False
    )

    # `values_callable` makes MySQL store "normal"/"group_admin"/"super_admin"
    # rather than SQLAlchemy's default of the Python member *names*.
    access_level: Mapped[AccessLevel] = mapped_column(
        SAEnum(
            AccessLevel,
            native_enum=True,
            name="access_level",
            values_callable=lambda enum_cls: [member.value for member in enum_cls],
        ),
        default=AccessLevel.NORMAL,
        nullable=False,
    )

    # False = account disabled. Login and token checks treat it exactly like
    # a missing account, so a disabled user learns nothing from the error.
    is_active: Mapped[bool] = mapped_column(
        Boolean, default=True, server_default=text("1"), nullable=False
    )

    # Reserved for the invite / password-reset flows. Nothing enforces it yet.
    must_change_password: Mapped[bool] = mapped_column(
        Boolean, default=False, server_default=text("0"), nullable=False
    )

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )

    @validates("email")
    def _normalize_email(self, _key: str, value: str) -> str:
        """Guarantee normalization on EVERY write path (API, CLI, scripts)."""
        return value.strip().lower()
