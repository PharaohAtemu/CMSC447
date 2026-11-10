"""Append-only record of privileged/admin actions.

NEVER write passwords, tokens or token hashes into this table.

`actor_id` / `target_id` are intentionally plain columns with no foreign
keys: deleting a user must not cascade into (or block on) the audit
history, and rows must survive the accounts they describe.
"""

from datetime import datetime

from sqlalchemy import BigInteger, DateTime, String, func
from sqlalchemy.dialects.mysql import CHAR
from sqlalchemy.orm import Mapped, mapped_column

from src.db.base import Base


class AuditLog(Base):
    __tablename__ = "audit_log"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    actor_id: Mapped[str | None] = mapped_column(CHAR(36), nullable=True, index=True)
    action: Mapped[str] = mapped_column(String(64), nullable=False)
    target_id: Mapped[str | None] = mapped_column(CHAR(36), nullable=True, index=True)
    ip: Mapped[str | None] = mapped_column(String(45), nullable=True)  # fits IPv6
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), index=True
    )
