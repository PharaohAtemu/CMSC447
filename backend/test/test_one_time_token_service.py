"""One-time invite / reset tokens on in-memory SQLite."""

from datetime import timedelta

import pytest

pytest.importorskip("aiosqlite")
pytestmark = pytest.mark.db

from sqlalchemy import select, update  # noqa: E402

from src.core.security import hash_token  # noqa: E402
from src.core.time import utcnow  # noqa: E402
from src.models.one_time_token import OneTimeToken, OneTimeTokenPurpose  # noqa: E402
from src.services.one_time_token_service import count_recent, issue_token, redeem_token  # noqa: E402
from tests.helpers import async_test, database, make_user  # noqa: E402

INVITE, RESET = OneTimeTokenPurpose.INVITE, OneTimeTokenPurpose.PASSWORD_RESET


async def issue(Session, user_id, purpose=INVITE, ttl=timedelta(hours=1)):
    async with Session() as db:
        token, expires_at = await issue_token(db, user_id, purpose, ttl)
        await db.commit()
    return token, expires_at


async def redeem(Session, token, purpose=INVITE, commit=True):
    async with Session() as db:
        user_id = await redeem_token(db, token, purpose)
        if commit:
            await db.commit()
        return user_id


async def stored(Session, token) -> OneTimeToken | None:
    async with Session() as db:
        result = await db.execute(
            select(OneTimeToken).where(OneTimeToken.token_hash == hash_token(token))
        )
        return result.scalar_one_or_none()


async def two_users(Session):
    async with Session() as db:
        return await make_user(
            db, email="a@example.com", username="alice"
        ), await make_user(db, email="b@example.com", username="bob")


@async_test
async def test_issue_stores_only_a_hash_and_the_expiry():
    async with database() as Session:
        alice, _ = await two_users(Session)
        token, expires_at = await issue(Session, alice.id, INVITE, timedelta(hours=48))

        row = await stored(Session, token)
        assert row.token_hash == hash_token(token)
        assert token not in {row.token_hash, row.id, row.user_id}
        assert row.user_id == alice.id and row.purpose == INVITE
        assert row.used_at is None and row.created_at is not None
        assert abs((expires_at - (utcnow() + timedelta(hours=48))).total_seconds()) < 5
        assert row.expires_at == expires_at


@async_test
async def test_redeem_returns_the_user_once():
    async with database() as Session:
        alice, _ = await two_users(Session)
        token, _ = await issue(Session, alice.id)

        assert await redeem(Session, token) == alice.id
        assert (await stored(Session, token)).used_at is not None
        assert await redeem(Session, token) is None  # single use


@async_test
async def test_unknown_token_cannot_be_redeemed():
    async with database() as Session:
        await two_users(Session)
        assert await redeem(Session, "x" * 43) is None


@async_test
async def test_expired_token_cannot_be_redeemed():
    async with database() as Session:
        alice, _ = await two_users(Session)
        token, _ = await issue(Session, alice.id)
        async with Session() as db:
            await db.execute(
                update(OneTimeToken)
                .where(OneTimeToken.token_hash == hash_token(token))
                .values(expires_at=utcnow() - timedelta(seconds=1))
            )
            await db.commit()
        assert await redeem(Session, token) is None


@async_test
async def test_token_only_works_for_its_own_purpose():
    async with database() as Session:
        alice, _ = await two_users(Session)
        token, _ = await issue(Session, alice.id, INVITE)

        assert await redeem(Session, token, RESET) is None
        assert (
            await stored(Session, token)
        ).used_at is None  # the failed attempt consumed nothing
        assert await redeem(Session, token, INVITE) == alice.id


@async_test
async def test_issuing_again_invalidates_the_earlier_token_of_the_same_purpose():
    async with database() as Session:
        alice, _ = await two_users(Session)
        old, _ = await issue(Session, alice.id, INVITE)
        new, _ = await issue(Session, alice.id, INVITE)

        assert await redeem(Session, old) is None
        assert await redeem(Session, new) == alice.id


@async_test
async def test_other_purposes_and_other_users_are_not_invalidated():
    async with database() as Session:
        alice, bob = await two_users(Session)
        invite, _ = await issue(Session, alice.id, INVITE)
        reset, _ = await issue(Session, alice.id, RESET)
        bobs_invite, _ = await issue(Session, bob.id, INVITE)
        await issue(Session, alice.id, INVITE)  # newer alice invite

        assert await redeem(Session, reset, RESET) == alice.id
        assert await redeem(Session, bobs_invite, INVITE) == bob.id
        assert (
            await redeem(Session, invite, INVITE) is None
        )  # only the replaced one died


@async_test
async def test_redeem_does_not_commit_so_a_failed_password_change_keeps_the_link_alive():
    async with database() as Session:
        alice, _ = await two_users(Session)
        token, _ = await issue(Session, alice.id)

        assert (
            await redeem(Session, token, commit=False) == alice.id
        )  # session closed without commit
        assert await redeem(Session, token) == alice.id  # still usable


@async_test
async def test_count_recent_counts_per_user_across_purposes():
    async with database() as Session:
        alice, bob = await two_users(Session)
        await issue(Session, alice.id, INVITE)
        await issue(Session, alice.id, RESET)
        await issue(
            Session, alice.id, INVITE
        )  # invalidates the first, but it still counts as issued
        await issue(Session, bob.id, INVITE)

        hour_ago = utcnow() - timedelta(hours=1)
        async with Session() as db:
            assert await count_recent(db, alice.id, hour_ago) == 3
            assert await count_recent(db, bob.id, hour_ago) == 1
            assert await count_recent(db, alice.id, utcnow() + timedelta(hours=1)) == 0
            assert await count_recent(db, "nobody", hour_ago) == 0
