"""Authentication endpoints: registration, login, and refresh.

Kept intentionally thin -- see src/services/auth_service.py for the actual
DB logic. This module is mostly HTTP wiring: status codes, dependency
injection, and turning service-layer results into responses/errors.
"""

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.security import OAuth2PasswordRequestForm
from jwt import InvalidTokenError
from sqlalchemy.ext.asyncio import AsyncSession

from src.core.security import create_access_token, create_refresh_token, decode_token
from src.db.session import get_db
from src.schemas.token import RefreshRequest, Token
from src.schemas.user import UserCreate, UserRead
from src.services.auth_service import (
    authenticate_user,
    create_user,
    get_user_by_id,
    get_user_by_username,
)

router = APIRouter(prefix="/auth", tags=["auth"])


@router.post("/register", response_model=UserRead, status_code=status.HTTP_201_CREATED)
async def register(user_in: UserCreate, db: AsyncSession = Depends(get_db)) -> UserRead:
    """Create a new account. `access_level` always starts at NORMAL.

    Username uniqueness is checked here and surfaced as a friendly 400.
    Email uniqueness is enforced only by the DB's unique index right now,
    so a duplicate email currently bubbles up as an unhandled
    IntegrityError (-> 500) rather than a clean 400 -- worth catching
    explicitly if duplicate-email signups are expected to happen.
    """
    existing = await get_user_by_username(db, user_in.username)
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Username already registered",
        )
    user = await create_user(db, user_in)
    return user


@router.post("/login", response_model=Token)
async def login(
    form_data: OAuth2PasswordRequestForm = Depends(),
    db: AsyncSession = Depends(get_db),
) -> Token:
    """Exchange a username + password for an access/refresh token pair.

    Uses OAuth2PasswordRequestForm (form-encoded `username`/`password`,
    not JSON) because that's the shape FastAPI's Swagger "Authorize"
    button and OAuth2PasswordBearer expect out of the box.
    """
    user = await authenticate_user(db, form_data.username, form_data.password)
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect username or password",
            headers={"WWW-Authenticate": "Bearer"},
        )
    # Subject is the user's UUID, not their username/email: stable even if
    # profile fields change later, and doesn't leak a human-readable
    # identifier into every token payload.
    return Token(
        access_token=create_access_token(str(user.id)),
        refresh_token=create_refresh_token(str(user.id)),
    )


@router.post("/refresh", response_model=Token)
async def refresh(payload: RefreshRequest, db: AsyncSession = Depends(get_db)) -> Token:
    """Exchange a valid, unexpired refresh token for a new token pair.

    Stateless implementation: a refresh token stays valid until it expires
    and can't be individually revoked (e.g. on logout, or if it's stolen).
    See README.md "Security notes" for how to add server-side revocation.
    """
    try:
        decoded = decode_token(payload.refresh_token)
        if decoded.get("type") != "refresh":
            raise ValueError("Not a refresh token")
        user_id = decoded["sub"]
    except (InvalidTokenError, KeyError, ValueError) as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid refresh token"
        ) from exc

    user = await get_user_by_id(db, user_id)
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED, detail="User no longer exists"
        )

    return Token(
        access_token=create_access_token(str(user.id)),
        refresh_token=create_refresh_token(str(user.id)),
    )
