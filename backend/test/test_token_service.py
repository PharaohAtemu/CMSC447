"""Refresh-token lifecycle (src/services/token_service.py) on in-memory SQLite.

Not covered here: the branch where two requests race for the same token (needs
real concurrent MySQL transactions). The sequential equivalents (grace window,
reuse) are covered.
"""

from datetime import timedelta

import pytest

pytest.importorskip("aiosqlite")
pytestmark = pytest.mark.db

from sqlalchemy import select, update  # noqa: E402

from src.core.config import settings  # noqa: E402
from src.core.security import hash_token  # noqa: E402
from src.core.time import utcnow  # noqa: E402
from src.models.one_time_token import OneTimeToken, OneTimeTokenPurpose  # noqa: E402
from src.models.refresh_token import RefreshToken  # noqa: E402
from src.models.user import User  # noqa: E402
from src.services.token_service import (  # noqa: E402
    InvalidRefreshToken,
    cleanup_expired,
    revoke_all_for_user,
    revoke_session,
    rotate_refresh_token,
    start_session,
)
from tests.helpers import async_test, database, make_user  # noqa: E402


async def new_user(Session, n: int = 1) -> User:
    async with Session() as db:
        return await make_user(db, email=f"user{n}@example.com", username=f"user{n}")


async def start(Session, user_id: str) -> str:
    async with Session() as db:
        token, _expires = await start_session(db, user_id)
    return token


async def rotate(Session, token: str):
    async with Session() as db:
        return await rotate_refresh_token(db, token)


async def row(Session, token: str) -> RefreshToken | None:
    async with Session() as db:
        result = await db.execute(
            select(RefreshToken).where(RefreshToken.token_hash == hash_token(token))
        )
        return result.scalar_one_or_none()


async def set_columns(Session, token: str, **values) -> None:
    async with Session() as db:
        await db.execute(
            update(RefreshToken)
            .where(RefreshToken.token_hash == hash_token(token))
            .values(**values)
        )
        await db.commit()


async def family_rows(Session, family_id: str) -> list[RefreshToken]:
    async with Session() as db:
        result = await db.execute(
            select(RefreshToken).where(RefreshToken.family_id == family_id)
        )
        return list(result.scalars())


def close_to(value, expected, seconds=5) -> bool:
    return abs((value - expected).total_seconds()) < seconds


# --- start_session ---------------------------------------------------------------------


@async_test
async def test_start_session_stores_only_a_hash():
    async with database() as Session:
        user = await new_user(Session)
        async with Session() as db:
            token, expires_at = await start_session(db, user.id)

        stored = await row(Session, token)
        assert stored is not None
        assert stored.user_id == user.id
        assert stored.token_hash == hash_token(token)
        assert token not in {stored.token_hash, stored.id, stored.family_id}
        assert stored.revoked_at is None and stored.replaced_by is None
        assert close_to(
            expires_at, utcnow() + timedelta(days=settings.REFRESH_TOKEN_EXPIRE_DAYS)
        )
        assert close_to(
            stored.family_expires_at,
            utcnow() + timedelta(days=settings.REFRESH_FAMILY_MAX_DAYS),
        )


@async_test
async def test_each_login_starts_its_own_family():
    async with database() as Session:
        user = await new_user(Session)
        first, second = await start(Session, user.id), await start(Session, user.id)
        assert (await row(Session, first)).family_id != (
            await row(Session, second)
        ).family_id


# --- rotation ----------------------------------------------------------------------------


@async_test
async def test_rotation_issues_a_child_in_the_same_family_and_revokes_the_parent():
    async with database() as Session:
        user = await new_user(Session)
        first = await start(Session, user.id)

        rotated = await rotate(Session, first)

        assert rotated.user_id == user.id
        assert rotated.token != first
        old, new = await row(Session, first), await row(Session, rotated.token)
        assert old.revoked_at is not None
        assert old.replaced_by == new.id
        assert new.revoked_at is None and new.replaced_by is None
        assert new.family_id == old.family_id
        assert new.family_expires_at == old.family_expires_at


@async_test
async def test_rotation_can_be_chained():
    async with database() as Session:
        user = await new_user(Session)
        token = await start(Session, user.id)
        for _ in range(4):
            token = (await rotate(Session, token)).token
        assert (await row(Session, token)).revoked_at is None


@async_test
@pytest.mark.parametrize("bad", ["", "not-a-real-token", "x" * 43])
async def test_unknown_tokens_are_rejected(bad):
    async with database() as Session:
        with pytest.raises(InvalidRefreshToken):
            await rotate(Session, bad)


@async_test
async def test_expired_token_is_rejected():
    async with database() as Session:
        user = await new_user(Session)
        token = await start(Session, user.id)
        await set_columns(Session, token, expires_at=utcnow() - timedelta(seconds=1))
        with pytest.raises(InvalidRefreshToken):
            await rotate(Session, token)


@async_test
async def test_token_past_its_family_lifetime_is_rejected():
    async with database() as Session:
        user = await new_user(Session)
        token = await start(Session, user.id)
        await set_columns(
            Session, token, family_expires_at=utcnow() - timedelta(seconds=1)
        )
        with pytest.raises(InvalidRefreshToken):
            await rotate(Session, token)


@async_test
async def test_a_child_never_outlives_the_family():
    async with database() as Session:
        user = await new_user(Session)
        token = await start(Session, user.id)
        await set_columns(
            Session, token, family_expires_at=utcnow() + timedelta(hours=1)
        )

        rotated = await rotate(Session, token)

        child = await row(Session, rotated.token)
        assert child.expires_at == child.family_expires_at
        assert child.expires_at < utcnow() + timedelta(hours=2)
        assert rotated.expires_at == child.expires_at


# --- reuse detection and the grace window ---------------------------------------------------------


@async_test
async def test_reusing_an_old_token_revokes_the_whole_family():
    async with database() as Session:
        user = await new_user(Session)
        first = await start(Session, user.id)
        second = (await rotate(Session, first)).token
        # make the rotation "old" so the grace window no longer applies
        await set_columns(Session, first, revoked_at=utcnow() - timedelta(minutes=1))

        with pytest.raises(InvalidRefreshToken):
            await rotate(Session, first)

        # the legitimate holder of the newest token is cut off as well
        with pytest.raises(InvalidRefreshToken):
            await rotate(Session, second)
        family = await family_rows(Session, (await row(Session, first)).family_id)
        assert family and all(r.revoked_at is not None for r in family)


@async_test
async def test_reuse_only_affects_its_own_family():
    async with database() as Session:
        user = await new_user(Session)
        attacked, bystander = (
            await start(Session, user.id),
            await start(Session, user.id),
        )
        await rotate(Session, attacked)
        await set_columns(Session, attacked, revoked_at=utcnow() - timedelta(minutes=1))
        with pytest.raises(InvalidRefreshToken):
            await rotate(Session, attacked)
        assert (
            await rotate(Session, bystander)
        ).token  # other login session unaffected


@async_test
async def test_double_refresh_within_the_grace_window_is_tolerated():
    async with database() as Session:
        user = await new_user(Session)
        first = await start(Session, user.id)
        second = (await rotate(Session, first)).token

        third = (await rotate(Session, first)).token  # e.g. a second browser tab

        assert third not in {first, second}
        a, b, c = (
            await row(Session, first),
            await row(Session, second),
            await row(Session, third),
        )
        assert (
            a.revoked_at is not None and a.replaced_by == b.id
        )  # parent record unchanged
        assert b.revoked_at is None and c.revoked_at is None  # both siblings are live
        assert a.family_id == b.family_id == c.family_id
        # and both siblings keep working
        assert (await rotate(Session, second)).token
        assert (await rotate(Session, third)).token


@async_test
async def test_grace_window_does_not_apply_once_the_family_is_revoked():
    async with database() as Session:
        user = await new_user(Session)
        first = await start(Session, user.id)
        await rotate(Session, first)
        async with Session() as db:
            await revoke_all_for_user(db, user.id)
            await db.commit()
        with pytest.raises(InvalidRefreshToken):
            await rotate(Session, first)


@async_test
async def test_grace_window_length_is_configurable(monkeypatch):
    monkeypatch.setattr(settings, "REFRESH_GRACE_SECONDS", 5)
    async with database() as Session:
        user = await new_user(Session)
        first = await start(Session, user.id)
        await rotate(Session, first)
        await set_columns(Session, first, revoked_at=utcnow() - timedelta(seconds=30))
        with pytest.raises(InvalidRefreshToken):
            await rotate(Session, first)


@async_test
async def test_a_token_revoked_by_logout_is_never_graced():
    async with database() as Session:
        user = await new_user(Session)
        token = await start(Session, user.id)
        async with Session() as db:
            await revoke_session(db, token)
        with pytest.raises(
            InvalidRefreshToken
        ):  # revoked just now, but replaced_by is empty
            await rotate(Session, token)


# --- revocation -----------------------------------------------------------------------------------


@async_test
async def test_revoke_session_kills_the_family_but_not_other_sessions():
    async with database() as Session:
        user = await new_user(Session)
        mine, other = await start(Session, user.id), await start(Session, user.id)
        newest = (await rotate(Session, mine)).token

        async with Session() as db:
            await revoke_session(db, newest)

        family = await family_rows(Session, (await row(Session, mine)).family_id)
        assert all(r.revoked_at is not None for r in family)
        assert (await row(Session, other)).revoked_at is None


@async_test
async def test_revoke_session_with_an_unknown_token_is_a_no_op():
    async with database() as Session:
        async with Session() as db:
            await revoke_session(db, "never-issued")  # must not raise


@async_test
async def test_revoke_all_for_user_does_not_commit_and_spares_other_users():
    async with database() as Session:
        alice, bob = await new_user(Session, 1), await new_user(Session, 2)
        a1, a2, b1 = (
            await start(Session, alice.id),
            await start(Session, alice.id),
            await start(Session, bob.id),
        )

        async with Session() as db:
            await revoke_all_for_user(db, alice.id)
            await db.rollback()  # nothing was committed by the function itself
        assert (await row(Session, a1)).revoked_at is None

        async with Session() as db:
            await revoke_all_for_user(db, alice.id)
            await db.commit()
        assert (await row(Session, a1)).revoked_at is not None
        assert (await row(Session, a2)).revoked_at is not None
        assert (await row(Session, b1)).revoked_at is None


# --- cleanup and cascade -----------------------------------------------------------------------------


@async_test
async def test_cleanup_removes_only_what_is_expired():
    async with database() as Session:
        user = await new_user(Session)
        live, expired = await start(Session, user.id), await start(Session, user.id)
        await set_columns(Session, expired, expires_at=utcnow() - timedelta(minutes=1))

        async with Session() as db:
            for name, expires in (
                ("long-gone", utcnow() - timedelta(hours=3)),
                ("just-expired", utcnow() - timedelta(minutes=30)),
                ("valid", utcnow() + timedelta(hours=1)),
            ):
                db.add(
                    OneTimeToken(
                        user_id=user.id,
                        purpose=OneTimeTokenPurpose.INVITE,
                        token_hash=hash_token(name),
                        expires_at=expires,
                    )
                )
            await db.commit()

        async with Session() as db:
            await cleanup_expired(db)

        assert await row(Session, expired) is None
        assert await row(Session, live) is not None
        async with Session() as db:
            remaining = set(
                (await db.execute(select(OneTimeToken.token_hash))).scalars()
            )
        # expired >2h ago is deleted; recently expired rows stay (they feed the hourly count)
        assert remaining == {hash_token("just-expired"), hash_token("valid")}


@async_test
async def test_deleting_a_user_deletes_their_refresh_tokens():
    async with database() as Session:
        user = await new_user(Session)
        token = await start(Session, user.id)
        async with Session() as db:
            await db.delete(await db.get(User, user.id))
            await db.commit()
        assert await row(Session, token) is None
