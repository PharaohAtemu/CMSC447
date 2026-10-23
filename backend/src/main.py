"""
Application entrypoint.

Run locally with:
    fastapi dev src/main.py        (or: uvicorn src.main:app --reload)

The schema is managed by Alembic, NOT by the app: run `alembic upgrade head`
before starting (in Docker the one-shot `migrate` service does this).
"""

from contextlib import asynccontextmanager

from fastapi import FastAPI

from src.api.auth import router as auth_router
from src.db.session import engine


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Dispose the DB connection pool on shutdown.

    Tables are no longer created here (`create_all` was removed): the app's
    runtime MySQL account only has DML rights, and schema changes belong in
    versioned migrations.
    """
    yield
    await engine.dispose()


app = FastAPI(title="447 Backend", lifespan=lifespan)

app.include_router(auth_router)


@app.get("/health")
async def health() -> dict[str, str]:
    """Liveness check -- used by load balancers / uptime monitors."""
    return {"status": "ok"}
