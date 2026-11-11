"""Database operations for authentication: lookups, creation, verification.

Kept separate from the router (src/api/auth.py) so this logic is testable
without spinning up FastAPI, and reusable from other routers (e.g. a future
admin user-management router) without duplicating queries.
"""

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from src.core.security import get_password_hash, verify_password
from src.models.user import User
from src.schemas.user import UserCreate


async def get_user_by_username(db: AsyncSession, username: str) -> User | None:
    """Look up a user by their (unique) username, or None if not found."""
    result = await db.execute(select(User).where(User.username == username))
    return result.scalar_one_or_none()


async def get_user_by_id(db: AsyncSession, user_id: str) -> User | None:
    """Look up a user by UUID primary key. Used to resolve JWT subjects.

    `Session.get` is a primary-key lookup shortcut (and transparently
    checks the session's identity map first), which is exactly what we
    want here since `user_id` always comes from a token's `sub` claim.
    """
    return await db.get(User, user_id)


async def create_user(db: AsyncSession, user_in: UserCreate) -> User:
    """Create a new user with a bcrypt-hashed password and default access level.

    `id` and `access_level` are never taken from client input -- the
    model's own defaults (a fresh UUID, AccessLevel.NORMAL) apply.
    Elevating a user to group_admin/super_admin should go through a
    separate, privileged endpoint -- never through self-registration.
    """
    user = User(
        username=user_in.username,
        email=user_in.email,
        hashed_password=get_password_hash(user_in.password),
    )
    db.add(user)
    await db.commit()
    await db.refresh(user)
    return user


async def authenticate_user(
    db: AsyncSession, username: str, password: str
) -> User | None:
    """Return the user if username+password are valid, else None.

    Deliberately returns the same "None" for both "no such user" and
    "wrong password" -- the login endpoint turns both into an identical
    401, so a caller can't use the response to enumerate valid usernames.
    """
    user = await get_user_by_username(db, username)
    if user is None or not verify_password(password, user.hashed_password):
        return None
    return user
