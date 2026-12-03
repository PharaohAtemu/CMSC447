"""src/core/security.py: passwords, access tokens, opaque tokens. No database."""

import time
from datetime import datetime, timedelta, timezone

import jwt
import pytest

from src.core import security
from src.core.config import settings
from src.core.security import (
    create_access_token,
    decode_token,
    generate_opaque_token,
    get_password_hash,
    hash_token,
    unusable_password_hash,
    verify_against_dummy_hash,
    verify_password,
)
from tests.helpers import async_test


@pytest.fixture(autouse=True)
def strong_test_key(monkeypatch):
    monkeypatch.setattr(
        settings,
        "JWT_SECRET_KEY",
        "test-secret-key-for-unit-tests-only-0123456789-abcdefghijklmnopqrstuvwxyz",
    )
    monkeypatch.setattr(settings, "JWT_ALGORITHM", "HS256")


# Captured at import time, i.e. BEFORE the autouse fixture swaps in a cheap hash.
REAL_HASH_FUNCTION = security._hash_password_sync


def _payload(**overrides):
    """A valid access-token payload; pass `claim=None` to drop a claim."""
    payload = {
        "sub": "user-1",
        "type": "access",
        "exp": datetime.now(timezone.utc) + timedelta(minutes=5),
    }
    payload.update(overrides)
    return {k: v for k, v in payload.items() if v is not None}


def _encode(payload, key=None, algorithm=None):
    return jwt.encode(
        payload,
        key or settings.JWT_SECRET_KEY,
        algorithm=algorithm or settings.JWT_ALGORITHM,
    )


# --- passwords -----------------------------------------------------------------


def test_production_hash_is_bcrypt_with_cost_12():
    hashed = REAL_HASH_FUNCTION("some password value")
    assert hashed.startswith("$2b$12$")


@async_test
async def test_hash_and_verify_roundtrip():
    hashed = await get_password_hash("Correct-Horse-Battery-1")
    assert hashed != "Correct-Horse-Battery-1"
    assert await verify_password("Correct-Horse-Battery-1", hashed) is True
    assert await verify_password("correct-horse-battery-1", hashed) is False
    assert await verify_password("", hashed) is False


@async_test
async def test_same_password_gets_different_hashes_because_of_salt():
    first = await get_password_hash("Correct-Horse-Battery-1")
    second = await get_password_hash("Correct-Horse-Battery-1")
    assert first != second
    assert await verify_password("Correct-Horse-Battery-1", first)
    assert await verify_password("Correct-Horse-Battery-1", second)


@async_test
async def test_unicode_passwords_work():
    hashed = await get_password_hash("pässwörd-mit-ümlauten-123")
    assert await verify_password("pässwörd-mit-ümlauten-123", hashed)
    assert not await verify_password("passwoerd-mit-uemlauten-123", hashed)


@async_test
async def test_verify_returns_false_for_malformed_hash():
    assert await verify_password("anything", "not-a-bcrypt-hash") is False
    assert await verify_password("anything", "") is False


@async_test
async def test_verify_returns_false_for_overlong_password_instead_of_raising():
    hashed = await get_password_hash("a completely different password")
    assert await verify_password("x" * 100, hashed) is False


def test_hashing_a_password_over_72_bytes_is_refused():
    # bcrypt >= 5 raises instead of silently truncating; the API rejects such
    # passwords earlier (schemas), this is the last line of defence.
    with pytest.raises(ValueError):
        REAL_HASH_FUNCTION("x" * 73)


@async_test
async def test_unusable_password_hash_cannot_be_guessed_and_is_random():
    first = await unusable_password_hash()
    second = await unusable_password_hash()
    assert first != second
    assert first.startswith("$2")
    for guess in ("", "password", "Correct-Horse-Battery-1"):
        assert await verify_password(guess, first) is False


@async_test
async def test_dummy_verification_runs_and_returns_nothing():
    assert await verify_against_dummy_hash("whatever") is None


# --- access tokens ------------------------------------------------------------------


def test_access_token_roundtrip_and_minimal_payload():
    token = create_access_token("user-123")
    payload = decode_token(token, expected_type="access")
    assert set(payload) == {"sub", "type", "exp"}  # no role, no email, no iat
    assert payload["sub"] == "user-123"
    assert payload["type"] == "access"


def test_access_token_lifetime_matches_setting():
    payload = decode_token(create_access_token("user-1"), expected_type="access")
    expected = time.time() + settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60
    assert abs(payload["exp"] - expected) < 5


def test_wrong_expected_type_is_rejected():
    token = create_access_token("user-1")
    with pytest.raises(jwt.InvalidTokenError, match="Unexpected token type"):
        decode_token(token, expected_type="refresh")


def test_token_with_a_different_type_claim_is_rejected():
    token = _encode(_payload(type="refresh"))
    with pytest.raises(jwt.InvalidTokenError):
        decode_token(token, expected_type="access")


def test_expired_token_is_rejected():
    token = _encode(_payload(exp=datetime.now(timezone.utc) - timedelta(seconds=10)))
    with pytest.raises(jwt.ExpiredSignatureError):
        decode_token(token, expected_type="access")


@pytest.mark.parametrize("missing", ["exp", "sub", "type"])
def test_tokens_missing_a_required_claim_are_rejected(missing):
    token = _encode(_payload(**{missing: None}))
    with pytest.raises(jwt.InvalidTokenError):
        decode_token(token, expected_type="access")


def test_non_string_subject_is_rejected():
    token = _encode(_payload(sub=12345))
    with pytest.raises(jwt.InvalidTokenError):
        decode_token(token, expected_type="access")


def test_token_signed_with_another_secret_is_rejected():
    token = _encode(
        _payload(), key="a-completely-different-secret-key-that-is-long-enough-123456"
    )
    with pytest.raises(jwt.InvalidSignatureError):
        decode_token(token, expected_type="access")


def test_tampered_payload_is_rejected():
    header, _, signature = create_access_token("alice").split(".")
    _, forged_payload, _ = create_access_token("mallory").split(".")
    with pytest.raises(jwt.InvalidSignatureError):
        decode_token(f"{header}.{forged_payload}.{signature}", expected_type="access")


def test_other_algorithms_are_rejected_even_with_the_right_secret():
    token = _encode(_payload(), algorithm="HS512")
    with pytest.raises(jwt.InvalidAlgorithmError):
        decode_token(token, expected_type="access")


def test_unsigned_alg_none_token_is_rejected():
    token = jwt.encode(_payload(), "", algorithm="none")
    with pytest.raises(jwt.InvalidTokenError):
        decode_token(token, expected_type="access")


def test_garbage_is_rejected():
    for garbage in ("", "abc", "a.b.c", "Bearer xyz"):
        with pytest.raises(jwt.InvalidTokenError):
            decode_token(garbage, expected_type="access")


# --- opaque tokens ----------------------------------------------------------------


def test_opaque_tokens_are_long_unique_and_url_safe():
    tokens = {generate_opaque_token() for _ in range(50)}
    assert len(tokens) == 50
    for token in tokens:
        assert len(token) >= 43  # 32 random bytes, base64url
        assert all(c.isalnum() or c in "-_" for c in token)


def test_hash_token_is_sha256_hex_and_deterministic():
    assert (
        hash_token("abc")
        == "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
    )
    assert hash_token("abc") == hash_token("abc")
    assert hash_token("abc") != hash_token("abd")
    assert len(hash_token(generate_opaque_token())) == 64
