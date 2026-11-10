"""Actor x target x action matrix for src/core/policy.py.

Pure unit tests: no database, no network. The expected tables below ARE the
specification -- if a rule changes on purpose, change the table here first.
"""

from itertools import product

import pytest

from src.core.policy import (
    CAPABILITY_FOR_CREATING,
    CAPABILITY_FOR_MANAGING,
    can_assign_role,
    can_create_users,
    can_manage,
    capabilities_for,
)
from src.models.user import AccessLevel, User

N, G, S = AccessLevel.NORMAL, AccessLevel.GROUP_ADMIN, AccessLevel.SUPER_ADMIN
RANK = {N: 0, G: 1, S: 2}


def make_user(level: AccessLevel, uid: str | None = None) -> User:
    return User(id=uid or f"{level.value}-user", access_level=level)


# (actor level, target level) -> may the actor manage a DIFFERENT user at that level?
MANAGE_MATRIX = {
    (N, N): False, (N, G): False, (N, S): False,
    (G, N): True,  (G, G): False, (G, S): False,
    (S, N): True,  (S, G): True,  (S, S): True,
}  # fmt: skip

# (actor level, role being assigned) -> allowed?
ASSIGN_MATRIX = {
    (N, N): False, (N, G): False, (N, S): False,
    (G, N): True,  (G, G): False, (G, S): False,
    (S, N): True,  (S, G): True,  (S, S): True,
}  # fmt: skip


@pytest.mark.parametrize(("actor_level", "target_level"), list(MANAGE_MATRIX))
def test_can_manage_other_user(actor_level, target_level):
    actor = make_user(actor_level, "actor")
    target = make_user(target_level, "target")
    assert can_manage(actor, target) is MANAGE_MATRIX[(actor_level, target_level)]


@pytest.mark.parametrize("level", list(AccessLevel))
def test_nobody_manages_themselves(level):
    me = make_user(level, "same-id")
    assert can_manage(me, me) is False
    # Same id, different object: still self.
    assert can_manage(make_user(level, "same-id"), make_user(level, "same-id")) is False


@pytest.mark.parametrize(("actor_level", "role"), list(ASSIGN_MATRIX))
def test_can_assign_role(actor_level, role):
    assert (
        can_assign_role(make_user(actor_level), role)
        is ASSIGN_MATRIX[(actor_level, role)]
    )


@pytest.mark.parametrize(
    ("actor_level", "role"), list(product(AccessLevel, AccessLevel))
)
def test_never_assign_above_own_level(actor_level, role):
    if can_assign_role(make_user(actor_level), role):
        assert RANK[role] <= RANK[actor_level]


@pytest.mark.parametrize(
    ("actor_level", "target_level"), list(product(AccessLevel, AccessLevel))
)
def test_manage_implies_strictly_lower_unless_super_admin(actor_level, target_level):
    if (
        can_manage(make_user(actor_level, "a"), make_user(target_level, "t"))
        and actor_level != S
    ):
        assert RANK[target_level] < RANK[actor_level]


@pytest.mark.parametrize("level", list(AccessLevel))
def test_can_create_users(level):
    assert can_create_users(make_user(level)) is (level in (G, S))


@pytest.mark.parametrize("level", list(AccessLevel))
def test_capabilities_match_policy(level):
    """The capability list shown to the frontend can never disagree with the rules."""
    actor = make_user(level, "actor")
    caps = capabilities_for(actor)

    assert len(caps) == len(set(caps))
    assert {"change_own_password", "delete_own_account"} <= set(caps)
    for role in AccessLevel:
        assert (CAPABILITY_FOR_CREATING[role] in caps) is can_assign_role(actor, role)
        assert (CAPABILITY_FOR_MANAGING[role] in caps) is can_manage(
            actor, make_user(role, "other")
        )


def test_normal_user_capabilities_are_self_service_only():
    assert capabilities_for(make_user(N)) == [
        "change_own_password",
        "delete_own_account",
    ]
