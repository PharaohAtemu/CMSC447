"""Database operations for authentication: lookups, creation, verification.

Kept separate from the routers so this logic is testable without FastAPI and
reusable from the CLI (src/scripts/) and future admin routers.
"""

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from src.core.security import (
    get_password_hash,
    verify_against_dummy_hash,
    verify_password,
)
from src.models.user import AccessLevel, User
from src.schemas.user import UserCreate


async def get_user_by_email(db: AsyncSession, email: str) -> User | None:
    """Look up a user by email. Input is normalized the same way as on write."""
    result = await db.execute(select(User).where(User.email == email.strip().lower()))
    return result.scalar_one_or_none()


async def get_user_by_username(db: AsyncSession, username: str) -> User | None:
    """Look up a user by their (unique) username, or None if not found."""
    result = await db.execute(select(User).where(User.username == username.strip()))
    return result.scalar_one_or_none()


async def get_user_by_identifier(db: AsyncSession, identifier: str) -> User | None:
    """Resolve a login identifier that may be either an email or a username.

    Anything containing "@" is treated as an email, everything else as a
    username. That's unambiguous because usernames can't contain "@"
    (enforced in UserCreate), so one identifier can never match two accounts.
    """
    identifier = identifier.strip()
    if "@" in identifier:
        return await get_user_by_email(db, identifier)
    return await get_user_by_username(db, identifier)


async def get_user_by_id(db: AsyncSession, user_id: str) -> User | None:
    """Look up a user by UUID primary key. Used to resolve JWT subjects."""
    return await db.get(User, user_id)


async def create_user(
    db: AsyncSession,
    user_in: UserCreate,
    access_level: AccessLevel = AccessLevel.NORMAL,
) -> User:
    """Create a user with a bcrypt-hashed password.

    `id` is always generated server-side. `access_level` defaults to NORMAL;
    only trusted server-side callers (the bootstrap CLI, future admin
    services) may pass anything else -- NEVER forward a client-supplied
    value into it. Email is normalized by the model itself.
    """
    user = User(
        username=user_in.username,
        email=user_in.email,
        hashed_password=await get_password_hash(user_in.password),
        access_level=access_level,
    )
    db.add(user)
    await db.commit()
    await db.refresh(user)
    return user


async def authenticate_user(
    db: AsyncSession, identifier: str, password: str
) -> User | None:
    """Return the user if identifier + password are valid and active, else None.

    Every failure -- unknown account, wrong password, disabled account --
    returns the same None, and the caller turns it into one identical 401.
    When the account doesn't exist we still run a dummy bcrypt verification
    so the response takes about as long as a real wrong-password attempt.
    """
    user = await get_user_by_identifier(db, identifier)
    if user is None:
        await verify_against_dummy_hash(password)
        return None
    # Verify BEFORE checking is_active so a disabled account costs the same.
    if not await verify_password(password, user.hashed_password):
        return None
    if not user.is_active:
        return None
    return user
