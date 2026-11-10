"""Server-side record of issued refresh tokens (opaque tokens, stored hashed).

Only the SHA-256 hash of a token is stored -- never the token itself.
Lifecycle is implemented in src/services/token_service.py.
"""

import uuid
from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, func
from sqlalchemy.dialects.mysql import CHAR
from sqlalchemy.orm import Mapped, mapped_column

from src.db.base import Base


def _new_uuid() -> str:
    return str(uuid.uuid4())


class RefreshToken(Base):
    __tablename__ = "refresh_tokens"

    id: Mapped[str] = mapped_column(CHAR(36), primary_key=True, default=_new_uuid)

    # Deleting a user deletes all of their tokens (database-level cascade).
    user_id: Mapped[str] = mapped_column(
        CHAR(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )

    # Hex SHA-256 digest (64 chars) of the opaque token.
    token_hash: Mapped[str] = mapped_column(
        CHAR(64), unique=True, index=True, nullable=False
    )

    # Every token descended from one login shares a family_id, so reuse of a
    # revoked token can kill the whole chain.
    family_id: Mapped[str] = mapped_column(CHAR(36), index=True, nullable=False)

    expires_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )

    # Absolute end of the whole family (login time + REFRESH_FAMILY_MAX_DAYS),
    # copied unchanged onto every rotated child. No token outlives it.
    family_expires_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )

    revoked_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )

    # id of the token that replaced this one on rotation (NULL if it was
    # revoked by logout / family revocation instead). Plain column, no
    # self-referencing FK, to keep cascade deletes simple.
    replaced_by: Mapped[str | None] = mapped_column(CHAR(36), nullable=True)
