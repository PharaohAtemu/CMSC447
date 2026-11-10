"""Single-use links for account invites and password resets.

There is no email delivery: the admin receives the link in the API response and
passes it to the user. The link carries the token in the URL *fragment*
(`#token=...`), which browsers never send to servers, so it stays out of
proxy/access logs; the frontend reads it from `location.hash`.

Functions here do NOT commit -- callers bundle them with the related change
(and audit entry) in one transaction.
"""

from datetime import datetime, timedelta

from sqlalchemy import func, select, update
from sqlalchemy.engine import CursorResult
from sqlalchemy.ext.asyncio import AsyncSession
from typing import cast

from src.core.config import settings
from src.core.security import generate_opaque_token, hash_token
from src.core.time import utcnow
from src.models.one_time_token import OneTimeToken, OneTimeTokenPurpose


async def issue_token(
    db: AsyncSession, user_id: str, purpose: OneTimeTokenPurpose, ttl: timedelta
) -> tuple[str, datetime]:
    """Create a token for the user. Returns (plaintext, expires_at).

    Any earlier unused token of the same purpose for this user is invalidated,
    so only the newest link works.
    """
    now = utcnow()
    await db.execute(
        update(OneTimeToken)
        .where(
            OneTimeToken.user_id == user_id,
            OneTimeToken.purpose == purpose,
            OneTimeToken.used_at.is_(None),
        )
        .values(used_at=now)
        .execution_options(synchronize_session=False)
    )
    plaintext = generate_opaque_token()
    row = OneTimeToken(
        user_id=user_id,
        purpose=purpose,
        token_hash=hash_token(plaintext),
        expires_at=now + ttl,
    )
    db.add(row)
    return plaintext, row.expires_at


async def count_recent(db: AsyncSession, user_id: str, since: datetime) -> int:
    """How many links were issued for this user since `since` (any purpose)."""
    result = await db.execute(
        select(func.count())
        .select_from(OneTimeToken)
        .where(OneTimeToken.user_id == user_id, OneTimeToken.created_at >= since)
    )
    return int(result.scalar_one())


async def redeem_token(
    db: AsyncSession, plaintext: str, purpose: OneTimeTokenPurpose
) -> str | None:
    """Atomically consume a valid token and return its user_id, else None.

    The consuming UPDATE (`WHERE used_at IS NULL`) is the gate: of two
    simultaneous redemptions only one sees rowcount 1. Because the caller
    commits afterwards, a failure while setting the password rolls the
    consumption back and the link stays usable.
    """
    now = utcnow()
    result = await db.execute(
        select(OneTimeToken).where(
            OneTimeToken.token_hash == hash_token(plaintext),
            OneTimeToken.purpose == purpose,
        )
    )
    row = result.scalar_one_or_none()
    if row is None or row.used_at is not None or row.expires_at <= now:
        return None

    user_id, row_id = row.user_id, row.id
    update_result = cast(
        CursorResult,
        await db.execute(
            update(OneTimeToken)
            .where(OneTimeToken.id == row_id, OneTimeToken.used_at.is_(None))
            .values(used_at=now)
            .execution_options(synchronize_session=False)
        ),
    )
    return user_id if update_result.rowcount == 1 else None


def build_link(path: str, token: str) -> str:
    """Frontend URL for a token, e.g. https://app.example/accept-invite#token=..."""
    return f"{settings.FRONTEND_BASE_URL.rstrip('/')}{path}#token={token}"
