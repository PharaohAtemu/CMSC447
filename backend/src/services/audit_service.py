"""Audit trail for privileged actions.

`record_audit` only ADDS the row to the session; the caller commits it in the
same transaction as the change it describes, so a change and its audit entry
succeed or fail together. NEVER put passwords, tokens or token hashes in here.
"""

from sqlalchemy.ext.asyncio import AsyncSession

from src.models.audit_log import AuditLog


class AuditAction:
    USER_CREATE = "user.create"
    USER_UPDATE = "user.update"
    USER_ROLE_CHANGE = "user.role_change"
    USER_DEACTIVATE = "user.deactivate"
    USER_ACTIVATE = "user.activate"
    USER_DELETE = "user.delete"
    INVITE_ISSUED = "user.invite_issued"
    PASSWORD_RESET_ISSUED = "user.password_reset_issued"
    INVITE_ACCEPTED = "auth.invite_accepted"
    PASSWORD_RESET_COMPLETED = "auth.password_reset_completed"
    SELF_PASSWORD_CHANGE = "self.password_change"
    SELF_DELETE = "self.delete"
    LOGOUT_ALL = "self.logout_all"


def record_audit(
    db: AsyncSession,
    *,
    actor_id: str | None,
    action: str,
    target_id: str | None = None,
    ip: str | None = None,
) -> None:
    db.add(AuditLog(actor_id=actor_id, action=action, target_id=target_id, ip=ip))
