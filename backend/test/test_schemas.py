"""Request/response schemas: validation rules and mass-assignment protection."""

from datetime import datetime, timezone

import pytest
from pydantic import ValidationError

from src.models.user import AccessLevel, User
from src.schemas.token import AccessTokenResponse
from src.schemas.user import (
    AdminUserCreate,
    AdminUserUpdate,
    ChangePasswordRequest,
    DeleteAccountRequest,
    IssuedLinkResponse,
    MeRead,
    RedeemTokenRequest,
    UserCreate,
    UserRead,
)

GOOD_PASSWORD = "Correct-Horse-Battery-1"


def user_create(**overrides):
    data = {
        "username": "john_doe",
        "email": "john@example.com",
        "password": GOOD_PASSWORD,
    }
    data.update(overrides)
    return UserCreate(**data)


# --- passwords -------------------------------------------------------------------


def test_password_length_boundaries():
    assert user_create(password="a" * 12).password == "a" * 12
    assert user_create(password="a" * 72).password == "a" * 72
    with pytest.raises(ValidationError):
        user_create(password="a" * 11)
    with pytest.raises(ValidationError):
        user_create(password="a" * 73)


def test_password_limit_is_72_bytes_not_72_characters():
    assert user_create(password="é" * 36)  # 36 chars, exactly 72 bytes
    with pytest.raises(ValidationError, match="72 bytes"):
        user_create(password="é" * 37)  # 37 chars but 74 bytes


@pytest.mark.parametrize("schema", [ChangePasswordRequest, RedeemTokenRequest])
def test_new_password_policy_applies_everywhere(schema):
    extra = (
        {"current_password": "old"}
        if schema is ChangePasswordRequest
        else {"token": "t" * 30}
    )
    with pytest.raises(ValidationError):
        schema(new_password="short", **extra)
    with pytest.raises(ValidationError, match="72 bytes"):
        schema(new_password="é" * 40, **extra)
    assert schema(new_password=GOOD_PASSWORD, **extra).new_password == GOOD_PASSWORD


# --- usernames and emails -------------------------------------------------------


@pytest.mark.parametrize("username", ["abc", "john_doe", "j.doe-1", "A" * 64])
def test_valid_usernames(username):
    assert user_create(username=username).username == username


@pytest.mark.parametrize(
    "username", ["ab", "A" * 65, "has space", "john@doe", "émile", "semi;colon", ""]
)
def test_invalid_usernames(username):
    with pytest.raises(ValidationError):
        user_create(username=username)


def test_email_is_stripped_and_lowercased():
    assert (
        user_create(email="  John.Doe@Example.COM \n").email == "john.doe@example.com"
    )


@pytest.mark.parametrize(
    "email", ["not-an-email", "a@", "@example.com", "a b@example.com", ""]
)
def test_invalid_emails(email):
    with pytest.raises(ValidationError):
        user_create(email=email)


def test_admin_update_normalizes_email_too():
    assert AdminUserUpdate(email=" ADMIN@Example.com ").email == "admin@example.com"


# --- admin schemas: defaults and mass assignment ---------------------------


def test_admin_create_defaults_to_normal_and_parses_roles():
    base = {"username": "newbie", "email": "newbie@example.com"}
    assert AdminUserCreate(**base).access_level == AccessLevel.NORMAL
    assert (
        AdminUserCreate(**base, access_level="super_admin").access_level
        == AccessLevel.SUPER_ADMIN
    )


def test_admin_create_rejects_unknown_roles_and_extra_fields():
    base = {"username": "newbie", "email": "newbie@example.com"}
    with pytest.raises(ValidationError):
        AdminUserCreate(**base, access_level="root")
    with pytest.raises(ValidationError):
        AdminUserCreate(**base, password=GOOD_PASSWORD)  # admins never set passwords
    with pytest.raises(ValidationError):
        AdminUserCreate(**base, is_active=False)


@pytest.mark.parametrize(
    "field", ["hashed_password", "id", "password", "must_change_password", "created_at"]
)
def test_admin_update_rejects_fields_it_does_not_own(field):
    with pytest.raises(ValidationError):
        AdminUserUpdate(**{field: "x"})


def test_admin_update_is_a_partial_update():
    assert AdminUserUpdate().model_dump(exclude_unset=True) == {}
    changes = AdminUserUpdate(is_active=False, access_level="normal").model_dump(
        exclude_unset=True
    )
    assert changes == {"is_active": False, "access_level": AccessLevel.NORMAL}


def test_admin_update_still_validates_fields():
    with pytest.raises(ValidationError):
        AdminUserUpdate(username="ab")
    with pytest.raises(ValidationError):
        AdminUserUpdate(email="nope")


def test_self_service_schemas_forbid_extra_fields():
    with pytest.raises(ValidationError):
        ChangePasswordRequest(
            current_password="x", new_password=GOOD_PASSWORD, access_level="super_admin"
        )
    with pytest.raises(ValidationError):
        DeleteAccountRequest(current_password="x", user_id="someone-else")


def test_current_password_must_be_present_and_bounded():
    with pytest.raises(ValidationError):
        ChangePasswordRequest(current_password="", new_password=GOOD_PASSWORD)
    with pytest.raises(ValidationError):
        DeleteAccountRequest(current_password="x" * 257)


@pytest.mark.parametrize(
    ("length", "ok"), [(19, False), (20, True), (200, True), (201, False)]
)
def test_redeem_token_length_bounds(length, ok):
    if ok:
        assert RedeemTokenRequest(token="t" * length, new_password=GOOD_PASSWORD)
    else:
        with pytest.raises(ValidationError):
            RedeemTokenRequest(token="t" * length, new_password=GOOD_PASSWORD)


# --- response schemas never expose secrets ----------------------------------


def test_user_read_exposes_exactly_the_safe_fields():
    assert set(UserRead.model_fields) == {
        "id",
        "username",
        "email",
        "access_level",
        "is_active",
    }
    user = User(
        id="u-1",
        username="jane",
        email="jane@example.com",
        hashed_password="$2b$12$secret",
        access_level=AccessLevel.GROUP_ADMIN,
        is_active=True,
    )
    dumped = UserRead.model_validate(user).model_dump()
    assert "hashed_password" not in dumped
    assert dumped["access_level"] == AccessLevel.GROUP_ADMIN


def test_me_read_is_minimal():
    assert set(MeRead.model_fields) == {
        "id",
        "email",
        "username",
        "access_level",
        "capabilities",
    }


def test_token_response_has_no_refresh_token():
    assert set(AccessTokenResponse.model_fields) == {"access_token", "token_type"}
    assert AccessTokenResponse(access_token="x").token_type == "bearer"


def test_issued_link_response_serializes_utc_timestamps():
    user = UserRead(
        id="u",
        username="jane",
        email="jane@example.com",
        access_level="normal",
        is_active=True,
    )
    response = IssuedLinkResponse(
        user=user,
        link="https://app.example/accept-invite#token=abc",
        expires_at=datetime(2026, 1, 1, tzinfo=timezone.utc),
    )
    text = response.model_dump_json()
    assert "#token=abc" in text
    assert "2026-01-01T00:00:00" in text
