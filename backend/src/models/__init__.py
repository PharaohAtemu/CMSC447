"""Import every model here so they all register on `Base.metadata`.

Alembic's env.py (and anything else that needs the full schema) does
`import src.models` -- if a model isn't imported here, autogenerate will
not see its table.
"""

from src.models.audit_log import AuditLog
from src.models.one_time_token import OneTimeToken, OneTimeTokenPurpose
from src.models.refresh_token import RefreshToken
from src.models.user import AccessLevel, User

__all__ = [
    "AccessLevel",
    "AuditLog",
    "OneTimeToken",
    "OneTimeTokenPurpose",
    "RefreshToken",
    "User",
]
