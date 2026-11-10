"""
Application entrypoint.

Run locally with:
    fastapi dev src/main.py        (or: uvicorn src.main:app --reload)
In Docker the image runs uvicorn behind the nginx proxy (see compose.yaml).

Schema changes are managed by Alembic (`alembic upgrade head`), not by the app.

Environment switches (ENVIRONMENT)
----------------------------------
  development: CORS enabled for ALLOWED_ORIGINS (credentials allowed), docs at /api/docs
  production : no CORS (same origin through the proxy); /api/docs, /api/redoc and
               /api/openapi.json are disabled
"""

import asyncio
import contextlib
import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from src.api.router import api_router
from src.core.config import settings
from src.core.rate_limit import limiter
from src.db.session import AsyncSessionLocal, engine
from src.services.token_service import cleanup_expired

logger = logging.getLogger("uvicorn.error")


async def _cleanup_loop() -> None:
    """Periodically delete expired token rows and stale rate-limit counters."""
    while True:
        try:
            async with AsyncSessionLocal() as db:
                await cleanup_expired(db)
            limiter.prune()
        except Exception:  # noqa: BLE001 - never let housekeeping kill the app
            logger.exception("Expired-token cleanup failed")
        await asyncio.sleep(settings.CLEANUP_INTERVAL_HOURS * 3600)


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Start the cleanup task; stop it and dispose the DB pool on shutdown."""
    task = asyncio.create_task(_cleanup_loop())
    yield
    task.cancel()
    with contextlib.suppress(asyncio.CancelledError):
        await task
    await engine.dispose()


docs_enabled = not settings.is_production
app = FastAPI(
    title="447 Backend",
    lifespan=lifespan,
    docs_url="/api/docs" if docs_enabled else None,
    redoc_url="/api/redoc" if docs_enabled else None,
    openapi_url="/api/openapi.json" if docs_enabled else None,
)

if not settings.is_production:
    # Same-origin in production (the proxy serves frontend and API together),
    # so CORS is only needed while the dev frontend runs on another port.
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.allowed_origins,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["Authorization", "Content-Type"],
    )

app.include_router(api_router)
