import base64
import secrets
from datetime import datetime, timedelta, timezone

import httpx
from cryptography.fernet import Fernet, InvalidToken
from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from src.core.config import settings
from src.models.box_connection import BoxConnection


STATE_COOKIE_NAME = "box_oauth_state"


def _fernet() -> Fernet:
    key = settings.BOX_TOKEN_ENCRYPTION_KEY.strip()
    if not key:
        raise HTTPException(status_code=503, detail="Box token encryption is not configured.")
    try:
        return Fernet(key.encode("utf-8"))
    except Exception as error:
        raise HTTPException(status_code=503, detail="Invalid Box token encryption key.") from error


def encrypt_box_token(token: str) -> str:
    return _fernet().encrypt(token.encode("utf-8")).decode("utf-8")


def decrypt_box_token(token: str) -> str:
    try:
        return _fernet().decrypt(token.encode("utf-8")).decode("utf-8")
    except InvalidToken as error:
        raise HTTPException(status_code=503, detail="Stored Box credentials are invalid.") from error


def new_oauth_state() -> str:
    return secrets.token_urlsafe(32)


def authorization_url(state: str) -> str:
    if not settings.BOX_CLIENT_ID or not settings.BOX_REDIRECT_URI:
        raise HTTPException(status_code=503, detail="Box OAuth is not configured.")
    params = {
        "response_type": "code",
        "client_id": settings.BOX_CLIENT_ID,
        "redirect_uri": settings.BOX_REDIRECT_URI,
        "state": state,
    }
    query = httpx.QueryParams(params)
    return f"https://account.box.com/api/oauth2/authorize?{query}"


async def exchange_code(code: str) -> dict:
    async with httpx.AsyncClient(timeout=30) as client:
        response = await client.post(
            "https://api.box.com/oauth2/token",
            data={
                "grant_type": "authorization_code",
                "code": code,
                "client_id": settings.BOX_CLIENT_ID,
                "client_secret": settings.BOX_CLIENT_SECRET,
            },
        )
    if response.is_error:
        result = response.json()
        detail = result.get("error_description") or result.get("error") or "Box rejected the OAuth authorization."
        raise HTTPException(status_code=502, detail=detail)
    return response.json()


async def refresh_box_tokens(connection: BoxConnection) -> dict:
    refresh_token = decrypt_box_token(connection.refresh_token_encrypted)
    async with httpx.AsyncClient(timeout=30) as client:
        response = await client.post(
            "https://api.box.com/oauth2/token",
            data={
                "grant_type": "refresh_token",
                "refresh_token": refresh_token,
                "client_id": settings.BOX_CLIENT_ID,
                "client_secret": settings.BOX_CLIENT_SECRET,
            },
        )
    if response.is_error:
        raise HTTPException(status_code=502, detail="Box refresh failed. Reconnect your Box account.")
    return response.json()


async def get_box_access_token(user_id: str) -> str | None:
    from src.db.session import AsyncSessionLocal

    async with AsyncSessionLocal() as db:
        connection = await db.scalar(
            select(BoxConnection).where(BoxConnection.user_id == user_id)
        )
        if connection is None:
            return None

        expires_at = connection.access_token_expires_at
        if expires_at.tzinfo is None:
            expires_at = expires_at.replace(tzinfo=timezone.utc)

        if expires_at > datetime.now(timezone.utc) + timedelta(minutes=2):
            return decrypt_box_token(connection.access_token_encrypted)

        tokens = await refresh_box_tokens(connection)
        connection.access_token_encrypted = encrypt_box_token(tokens["access_token"])
        connection.refresh_token_encrypted = encrypt_box_token(tokens["refresh_token"])
        expires_in = int(tokens.get("expires_in", 3600))
        connection.access_token_expires_at = datetime.now(timezone.utc) + timedelta(seconds=expires_in)
        await db.commit()
        return tokens["access_token"]
