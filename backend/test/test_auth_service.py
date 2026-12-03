"""src/services/auth_service.py against an in-memory SQLite database."""

import pytest

pytest.importorskip("aiosqlite")
pytestmark = pytest.mark.db

from sqlalchemy.exc import IntegrityError  # noqa: E402

from src.core.security import verify_password  # noqa: E402
from src.models.user import AccessLevel  # noqa: E402
from src.schemas.user import UserCreate  # noqa: E402
from src.services import auth_service  # noqa: E402
from src.services.auth_service import (  # noqa: E402
    authenticate_user,
    create_user,
    get_user_by_email,
    get_user_by_id,
    get_user_by_identifier,
    get_user_by_username,
)
from tests.helpers import DEFAULT_PASSWORD, async_test, database, make_user  # noqa: E402


def new_user(**overrides) -> UserCreate:
    data = {
        "username": "carol",
        "email": "carol@example.com",
        "password": "Another-Long-Password-1",
    }
    data.update(overrides)
    return UserCreate(**data)


# --- lookups ---------------------------------------------------------------------


@async_test
async def test_lookups():
    async with database() as Session:
        async with Session() as db:
            user = await make_user(db, email="jane@example.com", username="jane")
        async with Session() as db:
            assert (await get_user_by_id(db, user.id)).username == "jane"
            assert await get_user_by_id(db, "no-such-id") is None
            assert (await get_user_by_username(db, "  jane ")).id == user.id
            assert await get_user_by_username(db, "nobody") is None
            assert (await get_user_by_email(db, "  JANE@Example.COM ")).id == user.id
            assert await get_user_by_email(db, "nobody@example.com") is None


@async_test
async def test_identifier_with_at_sign_is_an_email_otherwise_a_username():
    async with database() as Session:
        async with Session() as db:
            user = await make_user(db, email="jane@example.com", username="jane")
        async with Session() as db:
            assert (await get_user_by_identifier(db, "jane@example.com")).id == user.id
            assert (await get_user_by_identifier(db, "jane")).id == user.id
            # the username "jane" must not be found by treating it as an email, or vice versa
            assert await get_user_by_identifier(db, "jane@other.com") is None
            assert await get_user_by_identifier(db, "jane@example") is None


# --- create_user ---------------------------------------------------------------------


@async_test
async def test_create_user_defaults_and_hashing():
    async with database() as Session:
        async with Session() as db:
            user = await create_user(db, new_user(email="Carol@Example.com"))
        assert len(user.id) == 36
        assert user.email == "carol@example.com"
        assert user.access_level == AccessLevel.NORMAL
        assert user.must_change_password is False
        assert user.is_active is True
        assert user.created_at is not None
        assert user.hashed_password != "Another-Long-Password-1"
        assert await verify_password("Another-Long-Password-1", user.hashed_password)


@async_test
async def test_create_user_with_explicit_access_level():
    async with database() as Session:
        async with Session() as db:
            user = await create_user(
                db, new_user(), access_level=AccessLevel.SUPER_ADMIN
            )
        assert user.access_level == AccessLevel.SUPER_ADMIN


@async_test
async def test_create_user_rejects_duplicate_email_and_username():
    async with database() as Session:
        async with Session() as db:
            await create_user(db, new_user())
        async with Session() as db:
            with pytest.raises(IntegrityError):
                await create_user(
                    db, new_user(username="other", email="CAROL@example.com")
                )
        async with Session() as db:
            with pytest.raises(IntegrityError):
                await create_user(db, new_user(email="other@example.com"))


# --- authenticate_user ---------------------------------------------------------------------


@async_test
async def test_authenticate_by_email_or_username():
    async with database() as Session:
        async with Session() as db:
            user = await make_user(db, email="jane@example.com", username="jane")
        async with Session() as db:
            for identifier in (
                "jane",
                "jane@example.com",
                "JANE@EXAMPLE.COM",
                "  jane  ",
            ):
                found = await authenticate_user(db, identifier, DEFAULT_PASSWORD)
                assert found is not None and found.id == user.id, identifier


@async_test
async def test_wrong_password_and_unknown_account_both_fail():
    async with database() as Session:
        async with Session() as db:
            await make_user(db, email="jane@example.com", username="jane")
        async with Session() as db:
            assert await authenticate_user(db, "jane", "not the password") is None
            assert await authenticate_user(db, "ghost", DEFAULT_PASSWORD) is None
            assert (
                await authenticate_user(db, "ghost@example.com", DEFAULT_PASSWORD)
                is None
            )


@async_test
async def test_unknown_account_still_spends_a_hash_verification(monkeypatch):
    calls = []

    async def spy(password):
        calls.append(password)

    monkeypatch.setattr(auth_service, "verify_against_dummy_hash", spy)
    async with database() as Session:
        async with Session() as db:
            assert await authenticate_user(db, "ghost", "whatever-password") is None
    assert calls == ["whatever-password"]


@async_test
async def test_disabled_account_is_rejected_after_the_password_was_checked(monkeypatch):
    real_verify = auth_service.verify_password
    verified = []

    async def spy(plain, hashed):
        verified.append(True)
        return await real_verify(plain, hashed)

    monkeypatch.setattr(auth_service, "verify_password", spy)
    async with database() as Session:
        async with Session() as db:
            await make_user(
                db, username="off", email="off@example.com", is_active=False
            )
        async with Session() as db:
            assert await authenticate_user(db, "off", DEFAULT_PASSWORD) is None
    assert verified == [True]  # same work as an active account, so timing doesn't leak


@async_test
async def test_pending_account_cannot_log_in_with_any_guess():
    from src.services.user_service import create_pending_user

    async with database() as Session:
        async with Session() as db:
            await create_pending_user(
                db,
                username="newbie",
                email="newbie@example.com",
                access_level=AccessLevel.NORMAL,
            )
            await db.commit()
        async with Session() as db:
            for guess in ("", "password", DEFAULT_PASSWORD, "newbie"):
                assert await authenticate_user(db, "newbie", guess) is None
