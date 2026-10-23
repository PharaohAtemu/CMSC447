"""Authentication endpoints: login and refresh.

There is deliberately NO public registration route. Accounts are created by
the bootstrap CLI (src/scripts/create_super_admin.py) and, in later phases,
by admins.

Kept thin -- the DB logic lives in src/services/auth_service.py.
"""

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.security import OAuth2PasswordRequestForm
from jwt import InvalidTokenError
from sqlalchemy.ext.asyncio import AsyncSession

from src.core.security import create_access_token, create_refresh_token, decode_token
from src.db.session import get_db
from src.schemas.token import RefreshRequest, Token
from src.services.auth_service import authenticate_user, get_user_by_id

router = APIRouter(prefix="/auth", tags=["auth"])


@router.post("/login", response_model=Token)
async def login(
    form_data: OAuth2PasswordRequestForm = Depends(),
    db: AsyncSession = Depends(get_db),
) -> Token:
    """Exchange an email-or-username + password for an access/refresh token pair.

    The form field is still called `username` (that's the OAuth2 password-form
    standard FastAPI and Swagger expect), but it accepts EITHER the account's
    email or its username.

    Unknown account, wrong password and disabled account all produce the exact
    same 401 body, so the response can't be used to discover valid accounts.
    """
    user = await authenticate_user(db, form_data.username, form_data.password)
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect email/username or password",
            headers={"WWW-Authenticate": "Bearer"},
        )
    # Subject is the user's UUID: stable, and not a human-readable identifier.
    return Token(
        access_token=create_access_token(str(user.id)),
        refresh_token=create_refresh_token(str(user.id)),
    )


@router.post("/refresh", response_model=Token)
async def refresh(payload: RefreshRequest, db: AsyncSession = Depends(get_db)) -> Token:
    """Exchange a valid, unexpired refresh token for a new token pair.

    Still stateless for now: a refresh token stays valid until it expires and
    can't be revoked individually. Every failure returns the same 401.
    """
    invalid = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid refresh token"
    )
    try:
        decoded = decode_token(payload.refresh_token, expected_type="refresh")
    except InvalidTokenError as exc:
        raise invalid from exc

    user = await get_user_by_id(db, decoded["sub"])
    if user is None or not user.is_active:
        raise invalid

    return Token(
        access_token=create_access_token(str(user.id)),
        refresh_token=create_refresh_token(str(user.id)),
    )
