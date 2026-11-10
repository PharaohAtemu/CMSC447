"""The refresh-token cookie: the one place its attributes are defined.

httpOnly (JavaScript can't read it), Secure via COOKIE_SECURE, SameSite via
COOKIE_SAMESITE, and scoped to COOKIE_PATH (/api/auth) so the browser sends it
only to the auth endpoints that need it (refresh, logout, logout-all).
"""

from datetime import datetime

from fastapi import Response

from src.core.config import settings
from src.core.time import utcnow


def set_refresh_cookie(response: Response, token: str, expires_at: datetime) -> None:
    max_age = max(int((expires_at - utcnow()).total_seconds()), 0)
    response.set_cookie(
        key=settings.COOKIE_NAME,
        value=token,
        max_age=max_age,
        path=settings.COOKIE_PATH,
        httponly=True,
        secure=settings.COOKIE_SECURE,
        samesite=settings.COOKIE_SAMESITE,
    )


def clear_refresh_cookie(response: Response) -> None:
    response.delete_cookie(
        key=settings.COOKIE_NAME,
        path=settings.COOKIE_PATH,
        httponly=True,
        secure=settings.COOKIE_SECURE,
        samesite=settings.COOKIE_SAMESITE,
    )
