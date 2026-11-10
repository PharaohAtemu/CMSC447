"""Authentication endpoints (mounted under /api/auth).

  POST /login            email-or-username + password -> access token + refresh cookie
  POST /refresh          refresh cookie -> new access token + rotated refresh cookie
  POST /logout           revoke this session
  POST /logout-all       revoke every session of the current user
  POST /accept-invite    redeem an invite link, set a password
  POST /reset-password   redeem a reset link, set a new password

There is no public registration, and no self-service "forgot password": without
an email channel the link can only be handed over by an admin
(POST /api/users/{id}/password-reset).
"""

from fastapi import APIRouter, Cookie, Depends, HTTPException, Request, Response, status
from fastapi.responses import JSONResponse
from fastapi.security import OAuth2PasswordRequestForm
from sqlalchemy.ext.asyncio import AsyncSession

from src.api.cookies import clear_refresh_cookie, set_refresh_cookie
from src.api.deps import (
    get_client_ip,
    get_current_user,
    rate_limit_by_ip,
    require_allowed_origin,
)
from src.core.config import settings
from src.core.security import create_access_token
from src.db.session import get_db
from src.models.one_time_token import OneTimeTokenPurpose
from src.models.user import User
from src.schemas.token import AccessTokenResponse
from src.schemas.user import RedeemTokenRequest
from src.services.audit_service import AuditAction, record_audit
from src.services.auth_service import authenticate_user, get_user_by_id
from src.services.one_time_token_service import redeem_token
from src.services.token_service import (
    InvalidRefreshToken,
    revoke_all_for_user,
    revoke_session,
    rotate_refresh_token,
    start_session,
)
from src.services.user_service import set_password

router = APIRouter(prefix="/auth", tags=["auth"])

_redeem_limit = rate_limit_by_ip("redeem", settings.REDEEM_RATE_LIMIT_PER_IP, 900)


def _unauthorized_clearing_cookie() -> JSONResponse:
    """Generic 401 that also deletes a bad/stale refresh cookie."""
    response = JSONResponse(
        status_code=status.HTTP_401_UNAUTHORIZED,
        content={"detail": "Invalid refresh token"},
    )
    clear_refresh_cookie(response)
    return response


@router.post("/login", response_model=AccessTokenResponse)
async def login(
    response: Response,
    form_data: OAuth2PasswordRequestForm = Depends(),
    db: AsyncSession = Depends(get_db),
) -> AccessTokenResponse:
    """Log in with email OR username (the form field is named `username`).

    Unknown account, wrong password and disabled account give the same 401. The
    refresh token is set as an httpOnly cookie; only the access token is in the
    JSON body.
    """
    user = await authenticate_user(db, form_data.username, form_data.password)
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect email/username or password",
            headers={"WWW-Authenticate": "Bearer"},
        )
    refresh_token, expires_at = await start_session(db, user.id)
    set_refresh_cookie(response, refresh_token, expires_at)
    response.headers["Cache-Control"] = "no-store"
    return AccessTokenResponse(access_token=create_access_token(user.id))


@router.post(
    "/refresh",
    response_model=AccessTokenResponse,
    dependencies=[Depends(require_allowed_origin)],
)
async def refresh(
    response: Response,
    db: AsyncSession = Depends(get_db),
    presented: str | None = Cookie(default=None, alias=settings.COOKIE_NAME),
) -> AccessTokenResponse | JSONResponse:
    """Rotate the refresh cookie and return a fresh access token.

    Every failure (missing, unknown, expired, reused cookie; disabled user) is
    the same 401, and the cookie is cleared so the client stops sending it.
    """
    if presented is None:
        return _unauthorized_clearing_cookie()
    try:
        rotated = await rotate_refresh_token(db, presented)
    except InvalidRefreshToken:
        return _unauthorized_clearing_cookie()

    user = await get_user_by_id(db, rotated.user_id)
    if user is None or not user.is_active:
        await revoke_all_for_user(db, rotated.user_id)
        await db.commit()
        return _unauthorized_clearing_cookie()

    set_refresh_cookie(response, rotated.token, rotated.expires_at)
    response.headers["Cache-Control"] = "no-store"
    return AccessTokenResponse(access_token=create_access_token(user.id))


@router.post(
    "/logout",
    status_code=status.HTTP_204_NO_CONTENT,
    dependencies=[Depends(require_allowed_origin)],
)
async def logout(
    response: Response,
    db: AsyncSession = Depends(get_db),
    presented: str | None = Cookie(default=None, alias=settings.COOKIE_NAME),
) -> None:
    """End this session. Idempotent: always 204, always clears the cookie."""
    if presented is not None:
        await revoke_session(db, presented)
    clear_refresh_cookie(response)


@router.post(
    "/logout-all",
    status_code=status.HTTP_204_NO_CONTENT,
    dependencies=[Depends(require_allowed_origin)],
)
async def logout_all(
    request: Request,
    response: Response,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> None:
    """Revoke every refresh token of the current user ("log out everywhere").

    Access tokens already issued keep working until they expire (<= 15 minutes).
    """
    await revoke_all_for_user(db, user.id)
    record_audit(
        db,
        actor_id=user.id,
        action=AuditAction.LOGOUT_ALL,
        target_id=user.id,
        ip=get_client_ip(request),
    )
    await db.commit()
    clear_refresh_cookie(response)


async def _redeem_and_set_password(
    db: AsyncSession,
    request: Request,
    body: RedeemTokenRequest,
    purpose: OneTimeTokenPurpose,
    action: str,
) -> None:
    """Shared body of accept-invite / reset-password.

    One generic 400 for every failure (bad, used, expired token, disabled user).
    On success every existing refresh token of the user is revoked.
    """
    invalid = HTTPException(
        status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid or expired token"
    )
    user_id = await redeem_token(db, body.token, purpose)
    user = await get_user_by_id(db, user_id) if user_id else None
    if user is None or not user.is_active:
        await db.rollback()  # un-consume the token if we marked it used
        raise invalid

    await set_password(user, body.new_password)
    await revoke_all_for_user(db, user.id)
    record_audit(
        db,
        actor_id=user.id,
        action=action,
        target_id=user.id,
        ip=get_client_ip(request),
    )
    await db.commit()


@router.post(
    "/accept-invite",
    status_code=status.HTTP_204_NO_CONTENT,
    dependencies=[Depends(_redeem_limit)],
)
async def accept_invite(
    body: RedeemTokenRequest, request: Request, db: AsyncSession = Depends(get_db)
) -> None:
    """Redeem an invite link: choose a password and activate the account's login."""
    await _redeem_and_set_password(
        db, request, body, OneTimeTokenPurpose.INVITE, AuditAction.INVITE_ACCEPTED
    )


@router.post(
    "/reset-password",
    status_code=status.HTTP_204_NO_CONTENT,
    dependencies=[Depends(_redeem_limit)],
)
async def reset_password(
    body: RedeemTokenRequest, request: Request, db: AsyncSession = Depends(get_db)
) -> None:
    """Redeem a reset link (issued by an admin) and set a new password."""
    await _redeem_and_set_password(
        db,
        request,
        body,
        OneTimeTokenPurpose.PASSWORD_RESET,
        AuditAction.PASSWORD_RESET_COMPLETED,
    )
