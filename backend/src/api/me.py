"""Self-service endpoints for the logged-in user (mounted under /api/me).

  GET    /api/me             who am I, and what may I do (drives the frontend's UI)
  POST   /api/me/password    change own password (current password required)
  DELETE /api/me             delete own account (current password required)

These are the ONLY things a user can change about themselves; everything else
goes through an admin. The role is read fresh from the database on every call.
"""

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from src.api.cookies import clear_refresh_cookie, set_refresh_cookie
from src.api.deps import get_client_ip, get_current_user, require_allowed_origin
from src.core.policy import capabilities_for
from src.core.security import create_access_token, verify_password
from src.db.session import get_db
from src.models.user import User
from src.schemas.token import AccessTokenResponse
from src.schemas.user import ChangePasswordRequest, DeleteAccountRequest, MeRead
from src.services.audit_service import AuditAction, record_audit
from src.services.token_service import revoke_all_for_user, start_session
from src.services.user_service import (
    LastSuperAdminError,
    assert_not_last_super_admin,
    set_password,
)

router = APIRouter(prefix="/me", tags=["me"])


@router.get("", response_model=MeRead)
async def read_me(response: Response, user: User = Depends(get_current_user)) -> MeRead:
    """Minimal profile + capability list. Never cached."""
    response.headers["Cache-Control"] = "no-store"
    return MeRead(
        id=user.id,
        email=user.email,
        username=user.username,
        access_level=user.access_level,
        capabilities=capabilities_for(user),
    )


@router.post(
    "/password",
    response_model=AccessTokenResponse,
    dependencies=[Depends(require_allowed_origin)],
)
async def change_password(
    body: ChangePasswordRequest,
    request: Request,
    response: Response,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> AccessTokenResponse:
    """Change your own password.

    Every existing session is revoked, then a fresh session is started for THIS
    device (new refresh cookie + new access token), so you stay logged in here
    and are logged out everywhere else.
    """
    if not await verify_password(body.current_password, user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Current password is incorrect",
        )

    await set_password(user, body.new_password)
    await revoke_all_for_user(db, user.id)
    record_audit(
        db,
        actor_id=user.id,
        action=AuditAction.SELF_PASSWORD_CHANGE,
        target_id=user.id,
        ip=get_client_ip(request),
    )
    await db.commit()

    refresh_token, expires_at = await start_session(db, user.id)
    set_refresh_cookie(response, refresh_token, expires_at)
    response.headers["Cache-Control"] = "no-store"
    return AccessTokenResponse(access_token=create_access_token(user.id))


@router.delete(
    "",
    status_code=status.HTTP_204_NO_CONTENT,
    dependencies=[Depends(require_allowed_origin)],
)
async def delete_account(
    body: DeleteAccountRequest,
    request: Request,
    response: Response,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> None:
    """Delete your own account (JSON body with `current_password`).

    The last active super_admin cannot delete themselves.
    """
    if not await verify_password(body.current_password, user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Current password is incorrect",
        )
    try:
        await assert_not_last_super_admin(db, user)
    except LastSuperAdminError:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Cannot delete the last active super_admin",
        )
    record_audit(
        db,
        actor_id=user.id,
        action=AuditAction.SELF_DELETE,
        target_id=user.id,
        ip=get_client_ip(request),
    )
    await db.delete(user)
    await db.commit()
    clear_refresh_cookie(response)
