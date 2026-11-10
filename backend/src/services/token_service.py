"""Refresh-token lifecycle: start, rotate, revoke, clean up.

Refresh tokens are opaque random strings; only their SHA-256 hash is stored.

Rotation (every /auth/refresh)
------------------------------
1. Look up the presented token by hash; reject unknown/expired ones.
2. If it is still live, revoke it with ONE atomic
   `UPDATE ... WHERE revoked_at IS NULL` and check the row count. Exactly one
   of two concurrent requests can win; the winner inserts the child token.
3. If it was already revoked, either:
   * it was rotated within the last REFRESH_GRACE_SECONDS and its family still
     has a live token -> benign race (two tabs): issue a sibling token and do
     NOT punish anyone; or
   * otherwise it is REUSE of a stolen/old token -> revoke the whole family
     (every token from that login) and reject.

Every token's lifetime is capped by `family_expires_at`, so a session cannot
be kept alive past REFRESH_FAMILY_MAX_DAYS no matter how often it refreshes.

Functions commit where noted. `revoke_all_for_user` does NOT commit, so callers
can bundle it with the change that triggered it (password change, role change,
deactivation) in a single transaction.
"""

import uuid
from dataclasses import dataclass
from datetime import datetime, timedelta
from typing import cast

from sqlalchemy import delete, select, update
from sqlalchemy.engine import CursorResult
from sqlalchemy.ext.asyncio import AsyncSession

from src.core.config import settings
from src.core.security import generate_opaque_token, hash_token
from src.core.time import utcnow
from src.models.one_time_token import OneTimeToken
from src.models.refresh_token import RefreshToken


class InvalidRefreshToken(Exception):
    """Unknown, expired, revoked-and-not-in-grace, or reused refresh token."""


@dataclass
class Rotated:
    user_id: str
    token: str  # plaintext; goes into the cookie, never stored
    expires_at: datetime


def _new_row(
    user_id: str,
    family_id: str,
    family_expires_at: datetime,
    now: datetime,
    row_id: str | None = None,
) -> tuple[str, RefreshToken]:
    """Build (plaintext, row). Lifetime never exceeds the family's absolute end."""
    plaintext = generate_opaque_token()
    expires_at = min(
        now + timedelta(days=settings.REFRESH_TOKEN_EXPIRE_DAYS), family_expires_at
    )
    row = RefreshToken(
        id=row_id or str(uuid.uuid4()),
        user_id=user_id,
        token_hash=hash_token(plaintext),
        family_id=family_id,
        family_expires_at=family_expires_at,
        expires_at=expires_at,
    )
    return plaintext, row


async def _get_by_hash(db: AsyncSession, token_hash: str) -> RefreshToken | None:
    result = await db.execute(
        select(RefreshToken).where(RefreshToken.token_hash == token_hash)
    )
    return result.scalar_one_or_none()


async def _family_has_live_token(
    db: AsyncSession, family_id: str, now: datetime
) -> bool:
    result = await db.execute(
        select(RefreshToken.id)
        .where(
            RefreshToken.family_id == family_id,
            RefreshToken.revoked_at.is_(None),
            RefreshToken.expires_at > now,
        )
        .limit(1)
    )
    return result.first() is not None


async def _revoke_family(db: AsyncSession, family_id: str, now: datetime) -> None:
    await db.execute(
        update(RefreshToken)
        .where(RefreshToken.family_id == family_id, RefreshToken.revoked_at.is_(None))
        .values(revoked_at=now)
        .execution_options(synchronize_session=False)
    )


async def start_session(db: AsyncSession, user_id: str) -> tuple[str, datetime]:
    """Begin a new login session (new family). Commits. Returns (token, expires_at)."""
    now = utcnow()
    family_expires_at = now + timedelta(days=settings.REFRESH_FAMILY_MAX_DAYS)
    plaintext, row = _new_row(user_id, str(uuid.uuid4()), family_expires_at, now)
    db.add(row)
    await db.commit()
    return plaintext, row.expires_at


async def rotate_refresh_token(db: AsyncSession, presented: str) -> Rotated:
    """Exchange a valid refresh token for a new one. Commits.

    Raises InvalidRefreshToken for every failure (callers answer one generic 401).
    """
    now = utcnow()
    token_hash = hash_token(presented)

    row = await _get_by_hash(db, token_hash)
    if row is None or row.expires_at <= now or row.family_expires_at <= now:
        raise InvalidRefreshToken

    # Copy what we need now: after a rollback ORM objects are expired and
    # touching their attributes would trigger a (forbidden) lazy load.
    user_id, family_id = row.user_id, row.family_id
    family_expires_at, row_id = row.family_expires_at, row.id

    if row.revoked_at is None:
        new_id = str(uuid.uuid4())
        result = cast(
            CursorResult,
            await db.execute(
                update(RefreshToken)
                .where(RefreshToken.id == row_id, RefreshToken.revoked_at.is_(None))
                .values(revoked_at=now, replaced_by=new_id)
                .execution_options(synchronize_session=False)
            ),
        )
        if result.rowcount == 1:  # we won: only one request can flip revoked_at
            plaintext, child = _new_row(
                user_id, family_id, family_expires_at, now, row_id=new_id
            )
            db.add(child)
            await db.commit()
            return Rotated(user_id, plaintext, child.expires_at)

        # Lost the race to a concurrent refresh. Roll back to get a fresh
        # snapshot (MySQL's REPEATABLE READ would otherwise show the old row).
        await db.rollback()
        row = await _get_by_hash(db, token_hash)
        if row is None:
            raise InvalidRefreshToken

    # The presented token is revoked. Benign double-refresh, or reuse?
    within_grace = (
        row.replaced_by is not None
        and row.revoked_at is not None
        and (now - row.revoked_at).total_seconds() <= settings.REFRESH_GRACE_SECONDS
    )
    if within_grace and await _family_has_live_token(db, family_id, now):
        plaintext, sibling = _new_row(user_id, family_id, family_expires_at, now)
        db.add(sibling)
        await db.commit()
        return Rotated(user_id, plaintext, sibling.expires_at)

    # Reuse (or a token revoked by logout): kill the entire family.
    await _revoke_family(db, family_id, now)
    await db.commit()
    raise InvalidRefreshToken


async def revoke_session(db: AsyncSession, presented: str) -> None:
    """Logout: revoke the whole family of the presented token. Commits. Idempotent."""
    row = await _get_by_hash(db, hash_token(presented))
    if row is not None:
        await _revoke_family(db, row.family_id, utcnow())
        await db.commit()


async def revoke_all_for_user(db: AsyncSession, user_id: str) -> None:
    """Revoke every live refresh token of a user. Does NOT commit."""
    await db.execute(
        update(RefreshToken)
        .where(RefreshToken.user_id == user_id, RefreshToken.revoked_at.is_(None))
        .values(revoked_at=utcnow())
        .execution_options(synchronize_session=False)
    )


async def cleanup_expired(db: AsyncSession) -> None:
    """Delete expired token rows. Commits. Run periodically (see src/main.py).

    Rotated-but-unexpired rows are kept on purpose: they are what lets reuse
    detection recognize a replayed token.
    """
    now = utcnow()
    await db.execute(
        delete(RefreshToken)
        .where(RefreshToken.expires_at < now)
        .execution_options(synchronize_session=False)
    )
    # Keep one-time tokens a couple of hours past expiry so the per-user
    # "links issued in the last hour" count stays accurate.
    await db.execute(
        delete(OneTimeToken)
        .where(OneTimeToken.expires_at < now - timedelta(hours=2))
        .execution_options(synchronize_session=False)
    )
    await db.commit()
