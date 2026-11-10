"""Shared FastAPI dependencies.

  get_current_user        -- Bearer access token -> active User (role read from the DB)
  require_access_level    -- minimum-role gate on top of get_current_user
  require_allowed_origin  -- CSRF defence-in-depth for cookie-based endpoints
  rate_limit_by_ip        -- per-IP in-memory rate limit
  get_client_ip           -- caller IP (correct behind the proxy, see Dockerfile/compose)

Usage
-----
    @router.get("/protected")
    async def protected(user: User = Depends(get_current_user)): ...

    @router.get("/admin")
    async def admin(user: User = Depends(require_access_level(AccessLevel.GROUP_ADMIN))): ...
"""

from fastapi import Depends, HTTPException, Request, status
from fastapi.security import OAuth2PasswordBearer
from jwt import InvalidTokenError
from sqlalchemy.ext.asyncio import AsyncSession

from src.core.config import settings
from src.core.rate_limit import limiter
from src.core.security import decode_token
from src.db.session import get_db
from src.models.user import AccessLevel, User
from src.services.auth_service import get_user_by_id

# tokenUrl only feeds the OpenAPI docs' "Authorize" button.
oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/auth/login")


async def get_current_user(
    token: str = Depends(oauth2_scheme),
    db: AsyncSession = Depends(get_db),
) -> User:
    """Resolve the authenticated user from a Bearer access token.

    401 for a missing/malformed/expired token, a non-access token, or a subject
    that no longer maps to an ACTIVE user. The role always comes from the
    database row, never from the token, so role changes and deactivation take
    effect immediately.
    """
    credentials_exception = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Could not validate credentials",
        headers={"WWW-Authenticate": "Bearer"},
    )
    try:
        payload = decode_token(token, expected_type="access")
    except InvalidTokenError as exc:
        raise credentials_exception from exc

    user = await get_user_by_id(db, payload["sub"])
    if user is None or not user.is_active:
        raise credentials_exception
    return user


def require_access_level(minimum: AccessLevel):
    """Dependency factory: current user must be at least `minimum` (declaration order)."""
    order = list(AccessLevel)

    async def dependency(user: User = Depends(get_current_user)) -> User:
        if order.index(user.access_level) < order.index(minimum):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Insufficient access level",
            )
        return user

    return dependency


def get_client_ip(request: Request) -> str:
    """Caller IP. Behind the proxy this is the real client because uvicorn only
    trusts X-Forwarded-For from the proxy's address (FORWARDED_ALLOW_IPS)."""
    return request.client.host if request.client else "unknown"


async def require_allowed_origin(request: Request) -> None:
    """Reject cookie-using requests whose Origin isn't on the allow-list.

    Browsers always send Origin on cross-site POSTs, so this blocks CSRF even
    if SameSite were loosened. A MISSING Origin is rejected too; for curl/tests
    send `-H "Origin: http://localhost:5173"`.
    """
    origin = request.headers.get("origin")
    if origin is None or origin.rstrip("/") not in settings.allowed_origins:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN, detail="Origin not allowed"
        )


def rate_limit_by_ip(scope: str, limit: int, window_seconds: int):
    """Dependency factory: at most `limit` calls per `window_seconds` per client IP."""

    async def dependency(request: Request) -> None:
        if not limiter.allow(
            f"{scope}:{get_client_ip(request)}", limit, window_seconds
        ):
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Too many requests",
                headers={"Retry-After": str(window_seconds)},
            )

    return dependency
