"""User administration logic (create pending users, update, guards).

Authorization decisions live in src/core/policy.py; this module only enforces
data-level invariants (uniqueness, never removing the last super_admin).
"""

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from src.core.security import get_password_hash, unusable_password_hash
from src.models.user import AccessLevel, User


class DuplicateUserError(Exception):
    """Username or email already in use."""


class LastSuperAdminError(Exception):
    """The operation would leave no active super_admin."""


async def list_manageable_users(
    db: AsyncSession, actor: User, limit: int, offset: int
) -> list[User]:
    """Users `actor` may manage, newest last. Keep in sync with policy.can_manage.

    super_admin: everyone except themselves. group_admin: normal users only.
    """
    stmt = select(User).where(User.id != actor.id)
    if actor.access_level == AccessLevel.GROUP_ADMIN:
        stmt = stmt.where(User.access_level == AccessLevel.NORMAL)
    stmt = stmt.order_by(User.created_at, User.id).limit(limit).offset(offset)
    result = await db.execute(stmt)
    return list(result.scalars())


async def create_pending_user(
    db: AsyncSession, *, username: str, email: str, access_level: AccessLevel
) -> User:
    """Create an account that cannot log in until its invite is accepted.

    The password is an unknowable random hash and `must_change_password` marks
    the invite as pending. Flushes (no commit) so the caller can issue the
    invite token and audit entry in the same transaction.
    """
    user = User(
        username=username,
        email=email,
        hashed_password=await unusable_password_hash(),
        access_level=access_level,
        must_change_password=True,
    )
    db.add(user)
    try:
        await db.flush()
    except IntegrityError:
        await db.rollback()
        raise DuplicateUserError from None
    return user


# Whitelist: only these attributes can ever be changed through an admin PATCH.
_UPDATABLE_FIELDS = ("email", "username", "access_level", "is_active")


async def apply_user_changes(db: AsyncSession, target: User, changes: dict) -> None:
    """Apply validated changes and flush (no commit). Raises DuplicateUserError."""
    for field in _UPDATABLE_FIELDS:
        if field in changes:
            setattr(target, field, changes[field])
    try:
        await db.flush()
    except IntegrityError:
        await db.rollback()
        raise DuplicateUserError from None


async def assert_not_last_super_admin(db: AsyncSession, target: User) -> None:
    """Call before deleting, demoting or deactivating `target`.

    Locks the active super_admin rows (SELECT ... FOR UPDATE) so two admins
    removing the last two super_admins at once can't both pass the check.
    Raises LastSuperAdminError if `target` is the only active super_admin.
    """
    if target.access_level != AccessLevel.SUPER_ADMIN or not target.is_active:
        return
    result = await db.execute(
        select(User.id)
        .where(User.access_level == AccessLevel.SUPER_ADMIN, User.is_active.is_(True))
        .with_for_update()
    )
    active_ids = list(result.scalars())
    if target.id in active_ids and len(active_ids) <= 1:
        raise LastSuperAdminError


async def set_password(user: User, new_password: str) -> None:
    """Set a new password and clear the pending-invite flag. Does not commit."""
    user.hashed_password = await get_password_hash(new_password)
    user.must_change_password = False
