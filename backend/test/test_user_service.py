"""User administration logic on in-memory SQLite."""

import pytest

pytest.importorskip("aiosqlite")
pytestmark = pytest.mark.db

from sqlalchemy import select  # noqa: E402

from src.core.security import verify_password  # noqa: E402
from src.models.user import AccessLevel, User  # noqa: E402
from src.services.user_service import (  # noqa: E402
    DuplicateUserError,
    LastSuperAdminError,
    apply_user_changes,
    assert_not_last_super_admin,
    create_pending_user,
    list_manageable_users,
)
from tests.helpers import DEFAULT_PASSWORD, async_test, database, make_user  # noqa: E402

N, G, S = AccessLevel.NORMAL, AccessLevel.GROUP_ADMIN, AccessLevel.SUPER_ADMIN


async def add(Session, name: str, level=N, **kwargs) -> User:
    async with Session() as db:
        return await make_user(
            db, email=f"{name}@example.com", username=name, level=level, **kwargs
        )


async def fetch(Session, user_id: str) -> User | None:
    async with Session() as db:
        return await db.get(User, user_id)


async def pending(db, name: str, level=N, email: str | None = None) -> User:
    user = await create_pending_user(
        db, username=name, email=email or f"{name}@example.com", access_level=level
    )
    return user


# --- create_pending_user --------------------------------------------------------------


@async_test
async def test_pending_user_is_flagged_and_has_an_unusable_password():
    async with database() as Session:
        async with Session() as db:
            created = await pending(db, "newbie", G, email="Newbie@Example.COM")
            await db.commit()

        user = await fetch(Session, created.id)
        assert user.email == "newbie@example.com"
        assert user.access_level == G
        assert user.must_change_password is True
        assert user.is_active is True
        for guess in ("", "password", DEFAULT_PASSWORD, "newbie"):
            assert not await verify_password(guess, user.hashed_password)


@async_test
async def test_duplicates_are_reported_and_the_session_stays_usable():
    async with database() as Session:
        async with Session() as db:
            await pending(db, "first")
            await db.commit()
        async with Session() as db:
            with pytest.raises(DuplicateUserError):
                await pending(
                    db, "second", email="FIRST@example.com"
                )  # same email, different case
            with pytest.raises(DuplicateUserError):
                await pending(db, "first", email="other@example.com")  # same username
            ok = await pending(db, "third")  # rollback happened; session still works
            await db.commit()
        assert (await fetch(Session, ok.id)) is not None


# --- apply_user_changes ------------------------------------------------------------------


@async_test
async def test_only_whitelisted_fields_can_be_changed():
    async with database() as Session:
        target = await add(Session, "target")
        original_hash = target.hashed_password
        async with Session() as db:
            user = await db.get(User, target.id)
            await apply_user_changes(
                db,
                user,
                {
                    "email": "New@Example.com",
                    "username": "renamed",
                    "access_level": G,
                    "is_active": False,
                    # none of the following may ever be applied:
                    "hashed_password": "evil",
                    "id": "evil-id",
                    "must_change_password": True,
                },
            )
            await db.commit()

        changed = await fetch(Session, target.id)
        assert changed.email == "new@example.com"
        assert changed.username == "renamed"
        assert changed.access_level == G
        assert changed.is_active is False
        assert changed.hashed_password == original_hash
        assert changed.id == target.id
        assert changed.must_change_password is False


@async_test
async def test_changing_to_a_taken_email_or_username_is_a_duplicate():
    async with database() as Session:
        await add(Session, "one")
        two = await add(Session, "two")
        for changes in ({"email": "one@example.com"}, {"username": "one"}):
            async with Session() as db:
                user = await db.get(User, two.id)
                with pytest.raises(DuplicateUserError):
                    await apply_user_changes(db, user, changes)


# --- list_manageable_users ----------------------------------------------------------------


async def seed_team(Session) -> dict[str, User]:
    team = {}
    for name, level in [
        ("s1", S),
        ("s2", S),
        ("g1", G),
        ("g2", G),
        ("n1", N),
        ("n2", N),
        ("n3", N),
    ]:
        team[name] = await add(Session, name, level)
    return team


async def listed(Session, actor: User, limit=100, offset=0) -> list[str]:
    async with Session() as db:
        return [
            u.username for u in await list_manageable_users(db, actor, limit, offset)
        ]


@async_test
async def test_super_admin_lists_everyone_except_themselves():
    async with database() as Session:
        team = await seed_team(Session)
        assert set(await listed(Session, team["s1"])) == {
            "s2",
            "g1",
            "g2",
            "n1",
            "n2",
            "n3",
        }


@async_test
async def test_group_admin_lists_only_normal_users():
    async with database() as Session:
        team = await seed_team(Session)
        assert set(await listed(Session, team["g1"])) == {"n1", "n2", "n3"}


@async_test
async def test_normal_users_list_nobody():
    async with database() as Session:
        team = await seed_team(Session)
        assert await listed(Session, team["n1"]) == []


@async_test
async def test_pagination_covers_everyone_exactly_once():
    async with database() as Session:
        team = await seed_team(Session)
        pages = [
            await listed(Session, team["s1"], limit=2, offset=o) for o in (0, 2, 4, 6)
        ]
        assert [len(p) for p in pages] == [2, 2, 2, 0]
        flat = [name for page in pages for name in page]
        assert sorted(flat) == sorted({"s2", "g1", "g2", "n1", "n2", "n3"})


# --- last super_admin guard -------------------------------------------------------------------


async def check_guard(Session, target_id: str):
    async with Session() as db:
        await assert_not_last_super_admin(db, await db.get(User, target_id))


@async_test
async def test_sole_active_super_admin_is_protected():
    async with database() as Session:
        only = await add(Session, "only", S)
        with pytest.raises(LastSuperAdminError):
            await check_guard(Session, only.id)


@async_test
async def test_with_two_active_super_admins_either_may_be_removed():
    async with database() as Session:
        a, b = await add(Session, "a", S), await add(Session, "b", S)
        await check_guard(Session, a.id)
        await check_guard(Session, b.id)


@async_test
async def test_inactive_super_admins_do_not_count():
    async with database() as Session:
        active, inactive = (
            await add(Session, "active", S),
            await add(Session, "inactive", S, is_active=False),
        )
        await check_guard(
            Session, inactive.id
        )  # removing an inactive one is always fine
        with pytest.raises(LastSuperAdminError):
            await check_guard(Session, active.id)  # the inactive one is no backup


@async_test
async def test_other_roles_are_never_blocked():
    async with database() as Session:
        await add(Session, "root", S)
        g, n = await add(Session, "g", G), await add(Session, "n", N)
        await check_guard(Session, g.id)
        await check_guard(Session, n.id)
        async with Session() as db:
            assert len((await db.execute(select(User))).scalars().all()) == 3
