"""ORM model definitions: normalization, enum storage, constraints. No database."""

import src.models  # noqa: F401  (registers every table)
from src.db.base import Base
from src.models.audit_log import AuditLog
from src.models.one_time_token import OneTimeToken, OneTimeTokenPurpose
from src.models.refresh_token import RefreshToken
from src.models.user import AccessLevel, User


def unique_index_columns(model) -> set[tuple[str, ...]]:
    return {
        tuple(c.name for c in ix.columns) for ix in model.__table__.indexes if ix.unique
    }


def test_user_email_is_normalized_on_construction_and_assignment():
    user = User(email="  Jane.DOE@Example.COM ")
    assert user.email == "jane.doe@example.com"
    user.email = " NEW@Example.com "
    assert user.email == "new@example.com"


def test_access_levels_are_ordered_least_to_most_privileged():
    # policy.py and require_access_level both rely on this declaration order
    assert list(AccessLevel) == [
        AccessLevel.NORMAL,
        AccessLevel.GROUP_ADMIN,
        AccessLevel.SUPER_ADMIN,
    ]
    assert [level.value for level in AccessLevel] == [
        "normal",
        "group_admin",
        "super_admin",
    ]


def test_access_level_is_stored_as_lowercase_values():
    assert list(User.__table__.c.access_level.type.enums) == [
        "normal",
        "group_admin",
        "super_admin",
    ]


def test_user_email_and_username_are_unique():
    assert unique_index_columns(User) == {("email",), ("username",)}


def test_token_hashes_are_unique():
    assert ("token_hash",) in unique_index_columns(RefreshToken)
    assert ("token_hash",) in unique_index_columns(OneTimeToken)


def test_tokens_are_deleted_with_their_user():
    for model in (RefreshToken, OneTimeToken):
        (fk,) = model.__table__.c.user_id.foreign_keys
        assert fk.ondelete == "CASCADE"
        assert fk.target_fullname == "users.id"


def test_audit_log_has_no_foreign_keys_so_history_survives_deletions():
    assert not AuditLog.__table__.foreign_keys


def test_one_time_token_purposes():
    assert {p.value for p in OneTimeTokenPurpose} == {"invite", "password_reset"}


def test_schema_contains_exactly_the_expected_tables():
    assert set(Base.metadata.tables) == {
        "users",
        "refresh_tokens",
        "one_time_tokens",
        "audit_log",
    }


def test_refresh_tokens_carry_a_family_and_an_absolute_expiry():
    columns = RefreshToken.__table__.c
    assert not columns.family_expires_at.nullable
    assert not columns.family_id.nullable
    assert columns.revoked_at.nullable
