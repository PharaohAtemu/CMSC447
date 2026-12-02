from datetime import datetime, timedelta, timezone

import jwt
from urllib.parse import quote

from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.responses import RedirectResponse
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from src.core.config import settings
from src.db.session import get_db
from src.api.deps import get_current_user
from src.models.box_connection import BoxConnection
from src.models.user import User
from src.services.box_oauth import (
    authorization_url,
    encrypt_box_token,
    exchange_code,
)

router = APIRouter(prefix="/box", tags=["box"])


def create_oauth_state(user_id: str) -> str:
    now = datetime.now(timezone.utc)
    payload = {
        "sub": user_id,
        "iat": now,
        "exp": now + timedelta(minutes=10),
        "type": "box_oauth_state",
    }
    return jwt.encode(payload, settings.JWT_SECRET_KEY, algorithm=settings.JWT_ALGORITHM)


def decode_oauth_state(state: str) -> str:
    try:
        payload = jwt.decode(
            state,
            settings.JWT_SECRET_KEY,
            algorithms=[settings.JWT_ALGORITHM],
        )
        if payload.get("type") != "box_oauth_state" or not payload.get("sub"):
            raise ValueError("Invalid Box OAuth state")
        return payload["sub"]
    except (jwt.InvalidTokenError, KeyError, ValueError) as error:
        raise HTTPException(status_code=400, detail="Invalid or expired Box OAuth state") from error


@router.get("/authorize")
async def authorize_box(
    authenticated_user: User = Depends(get_current_user),
) -> dict[str, str]:
    state = create_oauth_state(authenticated_user.id)
    return {"url": authorization_url(state)}


@router.get("/callback")
async def box_callback(
    code: str | None = Query(default=None),
    state: str | None = Query(default=None),
    error: str | None = Query(default=None),
    error_description: str | None = Query(default=None),
    db: AsyncSession = Depends(get_db),
) -> RedirectResponse:
    if error:
        reason = error_description or error
        url = f"{settings.FRONTEND_URL.rstrip('/')}/?box=error&reason={quote(reason, safe='')}#check-pdf"
        return RedirectResponse(url=url, status_code=status.HTTP_302_FOUND)

    if not code or not state:
        raise HTTPException(status_code=400, detail="Box did not return an authorization code or state.")

    user_id = decode_oauth_state(state)
    tokens = await exchange_code(code)

    connection = await db.scalar(
        select(BoxConnection).where(BoxConnection.user_id == user_id)
    )
    if connection is None:
        connection = BoxConnection(user_id=user_id)
        db.add(connection)

    expires_in = int(tokens.get("expires_in", 3600))
    connection.access_token_encrypted = encrypt_box_token(tokens["access_token"])
    connection.refresh_token_encrypted = encrypt_box_token(tokens["refresh_token"])
    connection.access_token_expires_at = (
        datetime.now(timezone.utc) + timedelta(seconds=expires_in)
    )
    await db.commit()

    return RedirectResponse(
        url=f"{settings.FRONTEND_URL.rstrip('/')}/?box=connected#check-pdf",
        status_code=status.HTTP_302_FOUND,
    )


@router.post("/callback/complete")
async def complete_box_callback(
    payload: dict[str, str],
    authenticated_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, bool]:
    code = payload.get("code", "")
    state = payload.get("state", "")
    if not code or not state:
        raise HTTPException(status_code=400, detail="Box did not return an authorization code or state.")

    state_user_id = decode_oauth_state(state)
    if state_user_id != authenticated_user.id:
        raise HTTPException(status_code=403, detail="Box OAuth state belongs to a different user.")

    tokens = await exchange_code(code)
    connection = await db.scalar(
        select(BoxConnection).where(BoxConnection.user_id == authenticated_user.id)
    )
    if connection is None:
        connection = BoxConnection(user_id=authenticated_user.id)
        db.add(connection)

    expires_in = int(tokens.get("expires_in", 3600))
    connection.access_token_encrypted = encrypt_box_token(tokens["access_token"])
    connection.refresh_token_encrypted = encrypt_box_token(tokens["refresh_token"])
    connection.access_token_expires_at = (
        datetime.now(timezone.utc) + timedelta(seconds=expires_in)
    )
    await db.commit()
    return {"connected": True}


@router.get("/status")
async def box_status(
    authenticated_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, bool]:
    connection = await db.scalar(
        select(BoxConnection).where(BoxConnection.user_id == authenticated_user.id)
    )
    return {"connected": connection is not None}


@router.delete("/connection", status_code=status.HTTP_204_NO_CONTENT)
async def disconnect_box(
    authenticated_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> None:
    await db.execute(
        delete(BoxConnection).where(BoxConnection.user_id == authenticated_user.id)
    )
    await db.commit()
