"""Audit rows on in-memory SQLite."""

import pytest

pytest.importorskip("aiosqlite")
pytestmark = pytest.mark.db

from sqlalchemy import select  # noqa: E402

from src.models.audit_log import AuditLog  # noqa: E402
from src.services.audit_service import AuditAction, record_audit  # noqa: E402
from tests.helpers import async_test, database  # noqa: E402


@async_test
async def test_audit_rows_are_stored_with_all_fields():
    async with database() as Session:
        async with Session() as db:
            record_audit(
                db,
                actor_id="actor-1",
                action=AuditAction.USER_ROLE_CHANGE,
                target_id="target-1",
                ip="203.0.113.5",
            )
            record_audit(db, actor_id=None, action=AuditAction.LOGOUT_ALL)
            await db.commit()

        async with Session() as db:
            rows = (
                (await db.execute(select(AuditLog).order_by(AuditLog.id)))
                .scalars()
                .all()
            )
        assert len(rows) == 2
        first, second = rows
        assert (first.actor_id, first.action, first.target_id, first.ip) == (
            "actor-1",
            "user.role_change",
            "target-1",
            "203.0.113.5",
        )
        assert first.created_at is not None
        assert isinstance(first.id, int) and second.id > first.id
        assert (second.actor_id, second.target_id, second.ip) == (None, None, None)


@async_test
async def test_record_audit_only_adds_it_is_the_callers_commit_that_persists():
    async with database() as Session:
        async with Session() as db:
            record_audit(
                db, actor_id="a", action=AuditAction.USER_DELETE, target_id="t"
            )
            await (
                db.rollback()
            )  # the change this row describes failed, so the row must vanish too
        async with Session() as db:
            assert (await db.execute(select(AuditLog))).scalars().all() == []


@async_test
async def test_rows_survive_for_users_that_do_not_exist():
    async with (
        database() as Session
    ):  # no users table rows at all: no foreign keys involved
        async with Session() as db:
            record_audit(
                db,
                actor_id="deleted-admin",
                action=AuditAction.USER_DELETE,
                target_id="deleted-user",
            )
            await db.commit()
        async with Session() as db:
            assert len((await db.execute(select(AuditLog))).scalars().all()) == 1
