"""get_current_user against an in-memory SQLite database."""

from datetime import datetime, timedelta, timezone

import jwt
import pytest

pytest.importorskip("aiosqlite")
pytestmark = pytest.mark.db

from fastapi import HTTPException  # noqa: E402
from sqlalchemy import delete, update  # noqa: E402

from src.api.deps import get_current_user  # noqa: E402
from src.core.config import settings  # noqa: E402
from src.core.security import create_access_token  # noqa: E402
from src.models.user import AccessLevel, User  # noqa: E402
from tests.helpers import async_test, database, make_user  # noqa: E402


async def resolve(Session, token: str):
    async with Session() as db:
        return await get_current_user(token=token, db=db)


async def assert_unauthorized(Session, token: str):
    with pytest.raises(HTTPException) as exc:
        await resolve(Session, token)
    assert exc.value.status_code == 401
    assert exc.value.headers["WWW-Authenticate"] == "Bearer"


def _token(**claims):
    payload = {
        "sub": "x",
        "type": "access",
        "exp": datetime.now(timezone.utc) + timedelta(minutes=5),
    }
    payload.update(claims)
    return jwt.encode(
        payload, settings.JWT_SECRET_KEY, algorithm=settings.JWT_ALGORITHM
    )


@async_test
async def test_valid_token_returns_the_user():
    async with database() as Session:
        async with Session() as db:
            user = await make_user(db)
        resolved = await resolve(Session, create_access_token(user.id))
        assert resolved.id == user.id


@async_test
async def test_role_comes_from_the_database_not_the_token():
    async with database() as Session:
        async with Session() as db:
            user = await make_user(db)
        token = create_access_token(user.id)
        async with Session() as db:
            await db.execute(
                update(User)
                .where(User.id == user.id)
                .values(access_level=AccessLevel.SUPER_ADMIN)
            )
            await db.commit()
        assert (await resolve(Session, token)).access_level == AccessLevel.SUPER_ADMIN


@async_test
async def test_deactivated_user_is_rejected_immediately():
    async with database() as Session:
        async with Session() as db:
            user = await make_user(db)
        token = create_access_token(user.id)
        async with Session() as db:
            await db.execute(
                update(User).where(User.id == user.id).values(is_active=False)
            )
            await db.commit()
        await assert_unauthorized(Session, token)


@async_test
async def test_deleted_user_is_rejected():
    async with database() as Session:
        async with Session() as db:
            user = await make_user(db)
        token = create_access_token(user.id)
        async with Session() as db:
            await db.execute(delete(User).where(User.id == user.id))
            await db.commit()
        await assert_unauthorized(Session, token)


@async_test
async def test_token_for_an_unknown_subject_is_rejected():
    async with database() as Session:
        await assert_unauthorized(Session, create_access_token("no-such-user"))


@async_test
async def test_bad_tokens_are_rejected():
    async with database() as Session:
        async with Session() as db:
            user = await make_user(db)
        expired = _token(
            sub=user.id, exp=datetime.now(timezone.utc) - timedelta(minutes=1)
        )
        wrong_type = _token(sub=user.id, type="refresh")
        for token in ("", "garbage", expired, wrong_type):
            await assert_unauthorized(Session, token)
