"""User administration (mounted under /api/users). Admin-only.

Who may do what is decided by src/core/policy.py:
  * every route needs at least group_admin;
  * every `/{user_id}` route loads the target and checks `can_manage` against
    the target's CURRENT role from the database (404 if missing, 403 if not
    allowed), so an ID in the URL can never be used to reach above your level;
  * request bodies use extra="forbid" schemas, so no mass assignment.

No admin can set another user's password. Admins hand over one-time links
(invite / password reset) that are returned in the response and shown once.
"""

from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from src.api.deps import get_client_ip, rate_limit_by_ip, require_access_level
from src.core.config import settings
from src.core.policy import can_assign_role, can_manage
from src.core.time import utcnow
from src.db.session import get_db
from src.models.one_time_token import OneTimeTokenPurpose
from src.models.user import AccessLevel, User
from src.schemas.user import (
    AdminUserCreate,
    AdminUserUpdate,
    IssuedLinkResponse,
    UserRead,
)
from src.services.audit_service import AuditAction, record_audit
from src.services.auth_service import get_user_by_id
from src.services.one_time_token_service import build_link, count_recent, issue_token
from src.services.token_service import revoke_all_for_user
from src.services.user_service import (
    DuplicateUserError,
    LastSuperAdminError,
    apply_user_changes,
    assert_not_last_super_admin,
    create_pending_user,
    list_manageable_users,
)

router = APIRouter(prefix="/users", tags=["users"])

_link_ip_limit = rate_limit_by_ip("issue-link", settings.LINK_RATE_LIMIT_PER_IP, 3600)
_LAST_SUPER_ADMIN_MESSAGE = (
    "Cannot delete, demote or deactivate the last active super_admin"
)


async def _load_manageable(db: AsyncSession, actor: User, user_id: str) -> User:
    """Object-level check used by every /{user_id} route."""
    target = await get_user_by_id(db, user_id)
    if target is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="User not found"
        )
    if not can_manage(actor, target):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN, detail="You may not manage this user"
        )
    return target


async def _issue_link(
    db: AsyncSession, target_id: str, purpose: OneTimeTokenPurpose
) -> tuple[str, datetime]:
    """Issue a link (does not commit). Per-user limit counted in the database."""
    since = utcnow() - timedelta(hours=1)
    if await count_recent(db, target_id, since) >= settings.LINK_RATE_LIMIT_PER_TARGET:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many links issued for this user; try again later",
        )
    if purpose == OneTimeTokenPurpose.INVITE:
        ttl, path = (
            timedelta(hours=settings.INVITE_TOKEN_TTL_HOURS),
            settings.INVITE_LINK_PATH,
        )
    else:
        ttl, path = (
            timedelta(minutes=settings.RESET_TOKEN_TTL_MINUTES),
            settings.RESET_LINK_PATH,
        )
    token, expires_at = await issue_token(db, target_id, purpose, ttl)
    return build_link(path, token), expires_at


def _link_response(
    response: Response, user: User, link: str, expires_at: datetime
) -> IssuedLinkResponse:
    response.headers["Cache-Control"] = "no-store"  # the link is a credential
    return IssuedLinkResponse(
        user=UserRead.model_validate(user),
        link=link,
        expires_at=expires_at.replace(tzinfo=timezone.utc),
    )


@router.get("", response_model=list[UserRead])
async def list_users(
    limit: int = Query(50, ge=1, le=100),
    offset: int = Query(0, ge=0),
    actor: User = Depends(require_access_level(AccessLevel.GROUP_ADMIN)),
    db: AsyncSession = Depends(get_db),
) -> list[User]:
    """List the users you are allowed to manage (never yourself)."""
    return await list_manageable_users(db, actor, limit, offset)


@router.post(
    "",
    status_code=status.HTTP_201_CREATED,
    response_model=IssuedLinkResponse,
    dependencies=[Depends(_link_ip_limit)],
)
async def create_user(
    body: AdminUserCreate,
    request: Request,
    response: Response,
    actor: User = Depends(require_access_level(AccessLevel.GROUP_ADMIN)),
    db: AsyncSession = Depends(get_db),
) -> IssuedLinkResponse:
    """Create a pending account and return its invite link.

    The user cannot log in until they open the link and choose a password. You
    cannot create a role above what you may manage (group admins: `normal` only).
    """
    if not can_assign_role(actor, body.access_level):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN, detail="You may not assign that role"
        )
    try:
        user = await create_pending_user(
            db, username=body.username, email=body.email, access_level=body.access_level
        )
    except DuplicateUserError:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Username or email already in use",
        )

    link, expires_at = await _issue_link(db, user.id, OneTimeTokenPurpose.INVITE)
    record_audit(
        db,
        actor_id=actor.id,
        action=AuditAction.USER_CREATE,
        target_id=user.id,
        ip=get_client_ip(request),
    )
    await db.commit()
    return _link_response(response, user, link, expires_at)


@router.get("/{user_id}", response_model=UserRead)
async def read_user(
    user_id: str,
    actor: User = Depends(require_access_level(AccessLevel.GROUP_ADMIN)),
    db: AsyncSession = Depends(get_db),
) -> User:
    return await _load_manageable(db, actor, user_id)


@router.patch("/{user_id}", response_model=UserRead)
async def update_user(
    user_id: str,
    body: AdminUserUpdate,
    request: Request,
    actor: User = Depends(require_access_level(AccessLevel.GROUP_ADMIN)),
    db: AsyncSession = Depends(get_db),
) -> User:
    """Edit email, username, role or active flag of a user you manage.

    A role change or deactivation also revokes all of the user's refresh
    tokens. Changing your own role is impossible (you cannot manage yourself),
    and the last active super_admin cannot be demoted or deactivated.
    """
    target = await _load_manageable(db, actor, user_id)
    changes = {
        k: v for k, v in body.model_dump(exclude_unset=True).items() if v is not None
    }
    if not changes:
        return target

    new_role = changes.get("access_level")
    role_changed = new_role is not None and new_role != target.access_level
    deactivating = changes.get("is_active") is False and target.is_active
    activating = changes.get("is_active") is True and not target.is_active
    profile_changed = any(
        field in changes and changes[field] != getattr(target, field)
        for field in ("email", "username")
    )

    if role_changed and not can_assign_role(actor, new_role):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN, detail="You may not assign that role"
        )
    try:
        if role_changed or deactivating:
            await assert_not_last_super_admin(db, target)
        await apply_user_changes(db, target, changes)
    except LastSuperAdminError:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT, detail=_LAST_SUPER_ADMIN_MESSAGE
        )
    except DuplicateUserError:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Username or email already in use",
        )

    ip = get_client_ip(request)
    if role_changed:
        record_audit(
            db,
            actor_id=actor.id,
            action=AuditAction.USER_ROLE_CHANGE,
            target_id=target.id,
            ip=ip,
        )
    if deactivating:
        record_audit(
            db,
            actor_id=actor.id,
            action=AuditAction.USER_DEACTIVATE,
            target_id=target.id,
            ip=ip,
        )
    if activating:
        record_audit(
            db,
            actor_id=actor.id,
            action=AuditAction.USER_ACTIVATE,
            target_id=target.id,
            ip=ip,
        )
    if profile_changed:
        record_audit(
            db,
            actor_id=actor.id,
            action=AuditAction.USER_UPDATE,
            target_id=target.id,
            ip=ip,
        )
    if role_changed or deactivating:
        await revoke_all_for_user(db, target.id)
    await db.commit()
    return target


@router.delete("/{user_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_user(
    user_id: str,
    request: Request,
    actor: User = Depends(require_access_level(AccessLevel.GROUP_ADMIN)),
    db: AsyncSession = Depends(get_db),
) -> None:
    """Delete a user you manage. Their tokens go with them (database cascade)."""
    target = await _load_manageable(db, actor, user_id)
    try:
        await assert_not_last_super_admin(db, target)
    except LastSuperAdminError:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT, detail=_LAST_SUPER_ADMIN_MESSAGE
        )
    record_audit(
        db,
        actor_id=actor.id,
        action=AuditAction.USER_DELETE,
        target_id=target.id,
        ip=get_client_ip(request),
    )
    await db.delete(target)
    await db.commit()


@router.post(
    "/{user_id}/invite",
    response_model=IssuedLinkResponse,
    dependencies=[Depends(_link_ip_limit)],
)
async def resend_invite(
    user_id: str,
    request: Request,
    response: Response,
    actor: User = Depends(require_access_level(AccessLevel.GROUP_ADMIN)),
    db: AsyncSession = Depends(get_db),
) -> IssuedLinkResponse:
    """Issue a fresh invite link (invalidates the previous one). Pending users only."""
    target = await _load_manageable(db, actor, user_id)
    if not target.must_change_password:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="User has already set a password",
        )
    link, expires_at = await _issue_link(db, target.id, OneTimeTokenPurpose.INVITE)
    record_audit(
        db,
        actor_id=actor.id,
        action=AuditAction.INVITE_ISSUED,
        target_id=target.id,
        ip=get_client_ip(request),
    )
    await db.commit()
    return _link_response(response, target, link, expires_at)


@router.post(
    "/{user_id}/password-reset",
    response_model=IssuedLinkResponse,
    dependencies=[Depends(_link_ip_limit)],
)
async def issue_password_reset(
    user_id: str,
    request: Request,
    response: Response,
    actor: User = Depends(require_access_level(AccessLevel.GROUP_ADMIN)),
    db: AsyncSession = Depends(get_db),
) -> IssuedLinkResponse:
    """Issue a one-time password-reset link for an active user you manage.

    This is the only way an admin can affect another user's password: the user
    chooses the new one themselves. Their existing password keeps working until
    they redeem the link.
    """
    target = await _load_manageable(db, actor, user_id)
    if not target.is_active:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT, detail="Account is deactivated"
        )
    link, expires_at = await _issue_link(
        db, target.id, OneTimeTokenPurpose.PASSWORD_RESET
    )
    record_audit(
        db,
        actor_id=actor.id,
        action=AuditAction.PASSWORD_RESET_ISSUED,
        target_id=target.id,
        ip=get_client_ip(request),
    )
    await db.commit()
    return _link_response(response, target, link, expires_at)
