"""Add refresh_tokens.family_expires_at and one_time_tokens.created_at.

family_expires_at: absolute lifetime cap for a refresh-token family.
created_at: lets us rate-limit link issuing per user from the database.

Revision ID: 0002
Revises: 0001
Create Date: 2026-11-09
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0002"
down_revision: str | None = "0001"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # Added with a temporary default so any pre-existing rows get a value,
    # then the default is dropped to match the model (app always supplies it).
    op.add_column(
        "refresh_tokens",
        sa.Column(
            "family_expires_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
    )
    op.alter_column(
        "refresh_tokens",
        "family_expires_at",
        existing_type=sa.DateTime(timezone=True),
        existing_nullable=False,
        server_default=None,
    )
    op.add_column(
        "one_time_tokens",
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
    )


def downgrade() -> None:
    op.drop_column("one_time_tokens", "created_at")
    op.drop_column("refresh_tokens", "family_expires_at")
