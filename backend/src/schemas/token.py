"""Request/response shapes for the token endpoints.

`Token` is returned by both /auth/login and /auth/refresh. `TokenPayload`
documents the shape of a decoded JWT (not used for validation directly --
src/core/security.py::decode_token returns a plain dict -- but useful as a
reference / for type hints elsewhere).
"""

from pydantic import BaseModel


class Token(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"


class TokenPayload(BaseModel):
    sub: str | None = None  # user UUID
    exp: int | None = None
    type: str | None = None  # "access" or "refresh"


class RefreshRequest(BaseModel):
    refresh_token: str
