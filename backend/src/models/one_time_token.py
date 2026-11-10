"""Single-use, short-lived tokens for account invites and password resets.

Only the hash of a token is stored. `created_at` lets us count how many links
were issued for a user recently (per-target rate limit) straight from the
database.
"""

import enum
import uuid
from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, func
from sqlalchemy import Enum as SAEnum
from sqlalchemy.dialects.mysql import CHAR
from sqlalchemy.orm import Mapped, mapped_column

from src.db.base import Base


class OneTimeTokenPurpose(str, enum.Enum):
    INVITE = "invite"
    PASSWORD_RESET = "password_reset"


def _new_uuid() -> str:
    return str(uuid.uuid4())


class OneTimeToken(Base):
    __tablename__ = "one_time_tokens"

    id: Mapped[str] = mapped_column(CHAR(36), primary_key=True, default=_new_uuid)
    user_id: Mapped[str] = mapped_column(
        CHAR(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    purpose: Mapped[OneTimeTokenPurpose] = mapped_column(
        SAEnum(
            OneTimeTokenPurpose,
            native_enum=True,
            name="one_time_token_purpose",
            values_callable=lambda enum_cls: [member.value for member in enum_cls],
        ),
        nullable=False,
    )
    token_hash: Mapped[str] = mapped_column(
        CHAR(64), unique=True, index=True, nullable=False
    )
    expires_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )
    used_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
