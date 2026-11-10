"""Response shapes for the token endpoints.

The refresh token is NEVER in a JSON body: it travels only in an httpOnly
cookie (see src/api/cookies.py), so JavaScript cannot read it.
"""

from pydantic import BaseModel


class AccessTokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
