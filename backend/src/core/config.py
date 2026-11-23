"""
Centralized application configuration.

All values are read from environment variables (or a local `.env` file in
development) via pydantic-settings. The defaults below exist only so the
app can boot and be inspected without a `.env` file present -- they are
NOT safe for production and must be overridden (see `.env.example`).

Usage
-----
    from src.core.config import settings
    settings.DATABASE_URL
"""

from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Typed application settings, populated from the environment/.env file."""

    model_config = SettingsConfigDict(
        env_file=".env", env_file_encoding="utf-8", extra="ignore"
    )

    # --- Database ---------------------------------------------------
    # Async MySQL DSN, e.g. mysql+asyncmy://user:password@host:3306/dbname
    DATABASE_URL: str = "mysql+asyncmy://user:password@localhost:3306/dbname"

    # --- JWT ----------------------------------------------------------
    # Generate a real secret with e.g. `openssl rand -hex 32` and never
    # commit it. Rotating this value invalidates every outstanding token.
    JWT_SECRET_KEY: str = "CHANGE_ME"
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 15
    REFRESH_TOKEN_EXPIRE_DAYS: int = 7

    # --- Box OAuth 2.0 ---------------------------------------------
    BOX_CLIENT_ID: str = ""
    BOX_CLIENT_SECRET: str = ""
    BOX_REDIRECT_URI: str = "http://localhost:5173/box/callback"
    BOX_TOKEN_ENCRYPTION_KEY: str = ""
    BOX_FOLDER_ID: str = ""
    FRONTEND_URL: str = "http://localhost:5173"

    # --- Maintenance email ------------------------------------------
    SMTP_HOST: str = ""
    SMTP_PORT: int = 587
    SMTP_USERNAME: str = ""
    SMTP_PASSWORD: str = ""
    SMTP_FROM: str = ""
    MAINTENANCE_EMAIL_TO: str = ""


@lru_cache
def get_settings() -> Settings:
    """Return a cached Settings instance.

    Cached so environment parsing happens once per process rather than on
    every import. In tests, call `get_settings.cache_clear()` if you need
    to inject different env vars mid-run; everywhere else just import the
    `settings` singleton below.
    """
    return Settings()


settings = get_settings()
