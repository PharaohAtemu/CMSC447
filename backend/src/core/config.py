"""
Centralized application configuration.

Everything is read from environment variables (or a local `.env` file in
development) via pydantic-settings. The defaults exist only so the app can
boot without a `.env`; they are NOT safe for production (see `.env.example`
and the README for the production values).

Usage
-----
    from src.core.config import settings
    settings.ENVIRONMENT
"""

from functools import lru_cache
from typing import Literal

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env", env_file_encoding="utf-8", extra="ignore"
    )

    # "production" turns CORS off and disables /api/docs, /api/redoc and
    # /api/openapi.json (see src/main.py).
    ENVIRONMENT: Literal["development", "production"] = "development"

    # --- Database ---------------------------------------------------
    DATABASE_URL: str = "mysql+asyncmy://user:password@localhost:3306/dbname"

    # --- Access tokens (JWT) ----------------------------------------
    # Generate a real secret with `openssl rand -hex 32`; never commit it.
    JWT_SECRET_KEY: str = "CHANGE_ME"
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 15

    # --- Refresh tokens (opaque, stored hashed in the database) -----
    REFRESH_TOKEN_EXPIRE_DAYS: int = 7  # lifetime of each individual token
    REFRESH_FAMILY_MAX_DAYS: int = (
        30  # absolute cap on a login session, however often it refreshes
    )
    REFRESH_GRACE_SECONDS: int = (
        10  # window in which a just-rotated token may be presented again (two tabs)
    )

    # --- Refresh cookie ---------------------------------------------
    COOKIE_NAME: str = "refresh_token"
    COOKIE_PATH: str = "/api/auth"  # wide enough for /refresh, /logout and /logout-all
    COOKIE_SECURE: bool = False  # MUST be true behind HTTPS (i.e. in production)
    COOKIE_SAMESITE: Literal["lax", "strict", "none"] = "lax"

    # --- Origins ----------------------------------------------------
    # Comma-separated. Used for the CORS allow-list (development only) AND
    # for the Origin check on refresh/logout, which is always on.
    ALLOWED_ORIGINS: str = "http://localhost:5173,http://localhost:8000"

    # --- One-time links (invite / password reset) -------------------
    FRONTEND_BASE_URL: str = "http://localhost:5173"
    INVITE_LINK_PATH: str = "/accept-invite"
    RESET_LINK_PATH: str = "/reset-password"
    INVITE_TOKEN_TTL_HOURS: int = 48
    RESET_TOKEN_TTL_MINUTES: int = 60

    # --- Rate limits ------------------------------------------------
    LINK_RATE_LIMIT_PER_IP: int = 20  # link-issuing admin endpoints, per hour per IP
    LINK_RATE_LIMIT_PER_TARGET: int = (
        3  # links issued for one user, per hour (counted in the database)
    )
    REDEEM_RATE_LIMIT_PER_IP: int = (
        10  # accept-invite / reset-password attempts per 15 minutes per IP
    )

    # --- Housekeeping -----------------------------------------------
    CLEANUP_INTERVAL_HOURS: int = 6

    @property
    def allowed_origins(self) -> list[str]:
        return [
            o.strip().rstrip("/") for o in self.ALLOWED_ORIGINS.split(",") if o.strip()
        ]

    @property
    def is_production(self) -> bool:
        return self.ENVIRONMENT == "production"


@lru_cache
def get_settings() -> Settings:
    """Cached Settings instance (call `get_settings.cache_clear()` in tests)."""
    return Settings()


settings = get_settings()
