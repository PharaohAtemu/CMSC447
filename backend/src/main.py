"""
Application entrypoint.

Run locally with:
    uvicorn src.main:app --reload

See README.md for setup instructions and docs/API_GUIDE.md for the list
of endpoints and how a frontend should call them.
"""

from contextlib import asynccontextmanager

from fastapi import FastAPI

from src.api.auth import router as auth_router
from src.db.base import Base
from src.db.session import engine


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Create tables on startup; dispose the connection pool on shutdown.

    `create_all` is dev-only: it creates missing tables but never alters
    existing ones. Once you have real data, switch to Alembic migrations
    instead (see README.md).
    """
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    yield
    await engine.dispose()


app = FastAPI(title="447 Backend", lifespan=lifespan)

app.include_router(auth_router)


@app.get("/health")
async def health() -> dict[str, str]:
    """Liveness check -- used by load balancers / uptime monitors."""
    return {"status": "ok"}
