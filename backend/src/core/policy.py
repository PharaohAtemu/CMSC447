"""Authorization policy -- the single place that decides who may do what.

Pure functions: no database, no FastAPI, trivially unit-testable
(tests/test_policy.py checks the full actor x target x action matrix).
Routers call these; they never hard-code role comparisons of their own.

Rules
-----
* normal       : self-service only (change own password, delete own account).
* group_admin  : create users and manage users strictly BELOW their own
                 level, i.e. normal users. Never other group admins.
* super_admin  : manage everyone else and create any role. Protected from
                 removal of the LAST active super_admin elsewhere
                 (src/services/user_service.py).
* Nobody "manages" themselves through the admin endpoints (self-service
  lives under /api/me), so nobody can change their own role or deactivate
  themselves via /api/users.
* Nobody may assign a role above their own; group admins may only assign
  `normal`, because they could not manage a peer they created.
"""

from src.models.user import AccessLevel, User

# Capability names exposed by GET /api/me (frontend uses them for UI gating).
CAPABILITY_FOR_MANAGING = {
    AccessLevel.NORMAL: "manage_users",
    AccessLevel.GROUP_ADMIN: "manage_admins",
    AccessLevel.SUPER_ADMIN: "manage_super_admins",
}
CAPABILITY_FOR_CREATING = {
    AccessLevel.NORMAL: "create_users",
    AccessLevel.GROUP_ADMIN: "create_admins",
    AccessLevel.SUPER_ADMIN: "create_super_admins",
}


def can_manage(actor: User, target: User) -> bool:
    """May `actor` view/edit/deactivate/delete `target` or issue it links?

    Always compare against the target's CURRENT role as loaded from the
    database, never a role supplied by the client.
    """
    if actor.id == target.id:
        return False  # self-service is excluded from admin management
    if actor.access_level == AccessLevel.SUPER_ADMIN:
        return True
    if actor.access_level == AccessLevel.GROUP_ADMIN:
        return target.access_level == AccessLevel.NORMAL
    return False


def can_assign_role(actor: User, role: AccessLevel) -> bool:
    """May `actor` create a user with, or promote/demote a user to, `role`?"""
    if actor.access_level == AccessLevel.SUPER_ADMIN:
        return True
    if actor.access_level == AccessLevel.GROUP_ADMIN:
        return role == AccessLevel.NORMAL
    return False


def can_create_users(actor: User) -> bool:
    """May `actor` use POST /api/users at all (with some role)?"""
    return actor.access_level in (AccessLevel.GROUP_ADMIN, AccessLevel.SUPER_ADMIN)


def capabilities_for(user: User) -> list[str]:
    """Capability list for GET /api/me, derived from the same rules as above."""
    caps = ["change_own_password", "delete_own_account"]
    for role in AccessLevel:
        if _would_allow_create(user, role):
            caps.append(CAPABILITY_FOR_CREATING[role])
    for role in AccessLevel:
        if _would_allow_manage(user, role):
            caps.append(CAPABILITY_FOR_MANAGING[role])
    return caps


def _would_allow_create(actor: User, role: AccessLevel) -> bool:
    return can_assign_role(actor, role)


def _would_allow_manage(actor: User, target_role: AccessLevel) -> bool:
    """can_manage against a hypothetical OTHER user holding `target_role`."""
    stand_in = User(id="__hypothetical_other_user__", access_level=target_role)
    return can_manage(actor, stand_in)
