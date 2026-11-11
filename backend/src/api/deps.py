"""Shared FastAPI dependencies for authenticated / role-gated routes.

Usage
-----
    @router.get("/protected")
    async def protected(user: User = Depends(get_current_user)):
        ...

    @router.get("/admin-only")
    async def admin_only(
        user: User = Depends(require_access_level(AccessLevel.SUPER_ADMIN)),
    ):
        ...
"""

from fastapi import Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer
from jwt import InvalidTokenError
from sqlalchemy.ext.asyncio import AsyncSession

from src.core.security import decode_token
from src.db.session import get_db
from src.models.user import AccessLevel, User
from src.services.auth_service import get_user_by_id

# `tokenUrl` only affects the auto-generated OpenAPI docs (Swagger's
# "Authorize" button) -- it does not itself route or validate anything.
oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/auth/login")


async def get_current_user(
    token: str = Depends(oauth2_scheme),
    db: AsyncSession = Depends(get_db),
) -> User:
    """Resolve the authenticated user from a Bearer access token.

    Raises 401 for: missing/malformed token, expired token, wrong token
    type (e.g. a refresh token used here instead of an access token), or a
    token whose subject no longer matches a real user (e.g. the account
    was deleted after the token was issued).
    """
    credentials_exception = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Could not validate credentials",
        headers={"WWW-Authenticate": "Bearer"},
    )
    try:
        payload = decode_token(token)
        if payload.get("type") != "access":
            raise credentials_exception
        user_id: str | None = payload.get("sub")
        if user_id is None:
            raise credentials_exception
    except InvalidTokenError as exc:
        raise credentials_exception from exc

    user = await get_user_by_id(db, user_id)
    if user is None:
        raise credentials_exception
    return user


def require_access_level(minimum: AccessLevel):
    """Dependency factory that additionally gates a route by role.

    Ordering follows AccessLevel's declaration order (NORMAL < GROUP_ADMIN
    < SUPER_ADMIN) and this is a simple ">=" check. If you later need
    per-resource permissions (e.g. "admin of group X, not group Y"),
    replace this with a real permissions/membership table instead of
    stretching this enum further.
    """
    order = list(AccessLevel)

    async def dependency(user: User = Depends(get_current_user)) -> User:
        if order.index(user.access_level) < order.index(minimum):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Insufficient access level",
            )
        return user

    return dependency
