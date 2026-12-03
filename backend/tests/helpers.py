"""Shared test helpers (plain functions; fixtures live in conftest.py).

`async_test` lets tests be written as `async def` without pytest-asyncio: it
wraps the coroutine in `asyncio.run`. DB-backed tests use an in-memory SQLite
database (needs `aiosqlite`); API tests also need `httpx`.

SQLite is NOT MySQL. It does not reproduce MySQL's REPEATABLE READ snapshots,
row locks (`FOR UPDATE` is ignored) or true concurrency, so the race branches
in token rotation are not covered here. Everything else (queries, constraints,
foreign-key cascades, transaction rollback) behaves the same for these tests.
"""

import asyncio
import functools
from contextlib import asynccontextmanager

from sqlalchemy import BigInteger
from sqlalchemy.dialects.mysql import CHAR as MySQLCHAR
from sqlalchemy.ext.compiler import compiles

from src.core.config import settings
from src.core.security import get_password_hash
from src.models.user import AccessLevel, User

DEFAULT_PASSWORD = "Correct-Horse-Battery-1"
ORIGIN = {"Origin": "http://localhost:5173"}


# --- let the MySQL-flavoured schema be created on SQLite ------------------


@compiles(BigInteger, "sqlite")
def _bigint_as_integer_on_sqlite(type_, compiler, **kw):
    # SQLite only auto-increments a column typed exactly INTEGER (audit_log.id).
    return "INTEGER"


@compiles(MySQLCHAR, "sqlite")
def _mysql_char_on_sqlite(type_, compiler, **kw):
    return f"CHAR({type_.length})"


# --- async test plumbing ----------------------------------------------------


def async_test(fn):
    """Run an `async def` test to completion (keeps fixture arguments working)."""

    @functools.wraps(fn)
    def wrapper(*args, **kwargs):
        return asyncio.run(fn(*args, **kwargs))

    return wrapper


@asynccontextmanager
async def database():
    """Fresh in-memory SQLite database with the real schema; yields a session factory.

    Open a NEW session for each logical step/assertion (as each web request
    does). Reusing one session would show stale ORM objects after the services'
    bulk UPDATEs, which deliberately skip in-memory synchronization.
    """
    from sqlalchemy import event
    from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine
    from sqlalchemy.pool import StaticPool

    import src.models  # noqa: F401  (register every table)
    from src.db.base import Base

    engine = create_async_engine("sqlite+aiosqlite://", poolclass=StaticPool)

    @event.listens_for(engine.sync_engine, "connect")
    def _enable_foreign_keys(dbapi_connection, _record):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")  # needed for ON DELETE CASCADE
        cursor.close()

    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    try:
        yield async_sessionmaker(engine, autoflush=False, expire_on_commit=False)
    finally:
        await engine.dispose()


async def make_user(
    db,
    *,
    email: str = "user@example.com",
    username: str = "user",
    password: str = DEFAULT_PASSWORD,
    level: AccessLevel = AccessLevel.NORMAL,
    is_active: bool = True,
    pending: bool = False,
) -> User:
    user = User(
        username=username,
        email=email,
        hashed_password=await get_password_hash(password),
        access_level=level,
        is_active=is_active,
        must_change_password=pending,
    )
    db.add(user)
    await db.commit()
    return user


# --- HTTP-level helpers (API tests) -----------------------------------------


@asynccontextmanager
async def api_client():
    """Yield (httpx client bound to the real app, session factory for seeding/inspection).

    The app's `get_db` dependency is replaced by sessions on the in-memory
    SQLite database. Lifespan is not run, so no background cleanup task starts.
    """
    from http.cookiejar import DefaultCookiePolicy

    from httpx import ASGITransport, AsyncClient

    from src.db.session import get_db
    from src.main import app

    async with database() as Session:

        async def override_get_db():
            async with Session() as session:
                yield session

        app.dependency_overrides[get_db] = override_get_db
        try:
            async with AsyncClient(
                transport=ASGITransport(app=app), base_url="http://testserver"
            ) as client:
                # No automatic cookie handling: tests send cookies explicitly
                # (see cookie_header), so nothing depends on cookie-jar quirks.
                client.cookies.jar.set_policy(DefaultCookiePolicy(allowed_domains=[]))
                yield client, Session
        finally:
            app.dependency_overrides.pop(get_db, None)


async def login(client, identifier: str, password: str = DEFAULT_PASSWORD):
    return await client.post(
        "/api/auth/login", data={"username": identifier, "password": password}
    )


def refresh_cookie(response) -> str | None:
    """Value of the refresh cookie set by a response ('' if it was cleared, None if absent)."""
    for header in response.headers.get_list("set-cookie"):
        name, _, rest = header.split(";", 1)[0].partition("=")
        if name.strip() == settings.COOKIE_NAME:
            return rest.strip().strip('"')
    return None


def cookie_header(value: str) -> dict[str, str]:
    """Send the refresh cookie explicitly (more predictable than httpx's cookie jar)."""
    return {"Cookie": f"{settings.COOKIE_NAME}={value}"}


def bearer(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


async def access_token_for(
    client, identifier: str, password: str = DEFAULT_PASSWORD
) -> str:
    response = await login(client, identifier, password)
    assert response.status_code == 200, response.text
    return response.json()["access_token"]
