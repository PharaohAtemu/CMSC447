"""Aggregates every router under the single /api prefix.

The reverse proxy sends only /api/* to this app, so anything not mounted here
is unreachable from outside. Add new routers here.
"""

from fastapi import APIRouter

from src.api.auth import router as auth_router
from src.api.me import router as me_router
from src.api.users import router as users_router

api_router = APIRouter(prefix="/api")
api_router.include_router(auth_router)
api_router.include_router(me_router)
api_router.include_router(users_router)


@api_router.get("/health", tags=["health"])
async def health() -> dict[str, str]:
    """Liveness check, no auth."""
    return {"status": "ok"}
