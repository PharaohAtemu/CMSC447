"""
Async SQLAlchemy engine + session factory.

Usage
-----
Depend on `get_db` in a route/service to receive a ready-to-use,
auto-closed AsyncSession:

    @router.get("/whoami")
    async def whoami(db: AsyncSession = Depends(get_db)):
        ...
"""

from collections.abc import AsyncGenerator

from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from src.core.config import settings

# pool_pre_ping avoids handing out dead connections after MySQL closes
# them for being idle too long (a common source of hard-to-diagnose
# "MySQL server has gone away" errors).
engine = create_async_engine(settings.DATABASE_URL, echo=False, pool_pre_ping=True)

# expire_on_commit=False lets you keep reading an ORM object's attributes
# after commit() without triggering an extra SELECT.
AsyncSessionLocal = async_sessionmaker(
    bind=engine, autoflush=False, expire_on_commit=False
)


async def get_db() -> AsyncGenerator[AsyncSession, None]:
    """FastAPI dependency that yields a request-scoped DB session.

    The `async with` block guarantees the session (and its connection) is
    closed when the request finishes, even if an exception is raised.
    """
    async with AsyncSessionLocal() as session:
        yield session
