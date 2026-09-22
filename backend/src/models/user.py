"""
The User ORM model.

Exactly five meaningful columns per spec, plus one bookkeeping column
(`created_at`) that isn't part of the required five but is cheap and
commonly useful:

  1. id             UUID primary key, generated server-side (never client-supplied)
  2. hashed_password bcrypt hash with an embedded, per-user salt
  3. email          unique, used for account recovery/notifications
  4. username       unique, chosen once at signup, treated as immutable here
  5. access_level   coarse-grained authorization tier
"""

import enum
import uuid
from datetime import datetime

from sqlalchemy import DateTime, Enum as SAEnum, String, func
from sqlalchemy.dialects.mysql import CHAR
from sqlalchemy.orm import Mapped, mapped_column

from src.db.base import Base


class AccessLevel(str, enum.Enum):
    """Authorization tier assigned to a user.

    Stored as a native MySQL ENUM column. Ordered least -> most privileged;
    `src/api/deps.py::require_access_level` relies on this declaration
    order for its ">=" comparison, so don't reorder without checking that.
    """

    NORMAL = "normal"
    GROUP_ADMIN = "group_admin"
    SUPER_ADMIN = "super_admin"


class User(Base):
    __tablename__ = "users"

    # CHAR(36) stores the canonical "xxxxxxxx-xxxx-...-xxxxxxxxxxxx" text
    # form of a UUID. MySQL has no native UUID column type (unlike
    # Postgres), so this is the standard portable choice. The default
    # generates a fresh uuid4 in Python before insert, so the ID exists
    # even before the row is flushed to the DB.
    id: Mapped[str] = mapped_column(
        CHAR(36), primary_key=True, default=lambda: str(uuid.uuid4())
    )

    # bcrypt (via passlib, see src/core/security.py) generates and embeds a
    # unique salt in this string automatically -- there is no separate
    # salt column to manage.
    hashed_password: Mapped[str] = mapped_column(String(255), nullable=False)

    email: Mapped[str] = mapped_column(
        String(255), unique=True, index=True, nullable=False
    )

    # Set once at signup (src/api/auth.py::register) and not currently
    # exposed via any "update profile" endpoint, so it's immutable in
    # practice. Enforce that explicitly if you add a profile-edit route.
    username: Mapped[str] = mapped_column(
        String(64), unique=True, index=True, nullable=False
    )

    # Defaults to NORMAL and is never settable by the client (see
    # UserCreate in src/schemas/user.py, which has no access_level field).
    # Promoting a user must go through a separate, privileged code path.
    access_level: Mapped[AccessLevel] = mapped_column(
        SAEnum(AccessLevel, native_enum=True, length=32),
        default=AccessLevel.NORMAL,
        nullable=False,
    )

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
