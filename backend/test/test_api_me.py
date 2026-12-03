"""POST /api/fill-pdf and /api/submit-to-box through the real app.

Needs: aiosqlite, httpx, PyMuPDF.
"""

import pytest

pytest.importorskip("aiosqlite")
pytest.importorskip("httpx")
pymupdf = pytest.importorskip("pymupdf")
pytestmark = pytest.mark.api

from src.core.config import settings  # noqa: E402
from tests.helpers import access_token_for, api_client, async_test, bearer, make_user  # noqa: E402

BODY = {
    "dateOfInspection": "2026-01-05",
    "BMPName": "Pond 7",
    "BMPNumber": "BMP-42",
    "InspectionType": "Verification 1st Inspection for Permit Cycle",
    "BMPType": "Stormwater Retrofit",
    "ServiceDate": "2025-12-01",
    "siteAddress": "1000 Hilltop Circle",
    "InspectorVerification": "J. Smith",
    "InspectorCreds": "MD-1234",
    "PhotoNum": 3,
}


async def logged_in_headers(client, Session) -> dict[str, str]:
    async with Session() as db:
        await make_user(db, email="inspector@example.com", username="inspector")
    return bearer(await access_token_for(client, "inspector"))


@async_test
async def test_both_endpoints_require_a_login():
    async with api_client() as (client, Session):
        assert (await client.post("/api/fill-pdf", json=BODY)).status_code == 401
        assert (await client.post("/api/submit-to-box", json=BODY)).status_code == 401
        assert (
            await client.post("/api/fill-pdf", json=BODY, headers=bearer("garbage"))
        ).status_code == 401


@async_test
async def test_fill_pdf_returns_an_inline_pdf(pdf_templates):
    async with api_client() as (client, Session):
        headers = await logged_in_headers(client, Session)

        response = await client.post("/api/fill-pdf", json=BODY, headers=headers)

        assert response.status_code == 200, response.text
        assert response.headers["content-type"] == "application/pdf"
        assert (
            response.headers["content-disposition"]
            == 'inline; filename="BMP-42_2026-01-05.pdf"'
        )
        assert "x-inspection-failed" not in response.headers
        assert response.content.startswith(b"%PDF")
        with pymupdf.open(stream=response.content, filetype="pdf") as document:
            assert "Pond 7" in document[0].get_text()


@async_test
async def test_failed_inspections_are_flagged_in_a_header(pdf_templates):
    async with api_client() as (client, Session):
        headers = await logged_in_headers(client, Session)
        response = await client.post(
            "/api/fill-pdf", json={**BODY, "issues": "Outlet clogged"}, headers=headers
        )
        assert response.status_code == 200
        assert response.headers["x-inspection-failed"] == "true"


@async_test
async def test_each_form_type_can_be_generated(pdf_templates):
    async with api_client() as (client, Session):
        headers = await logged_in_headers(client, Session)
        for form_type in ("vegetated", "pavement", "other"):
            response = await client.post(
                "/api/fill-pdf", json={**BODY, "formType": form_type}, headers=headers
            )
            assert response.status_code == 200, form_type
            assert response.content.startswith(b"%PDF")


@async_test
async def test_invalid_forms_are_rejected_and_unknown_fields_ignored(pdf_templates):
    async with api_client() as (client, Session):
        headers = await logged_in_headers(client, Session)
        assert (
            await client.post(
                "/api/fill-pdf", json={**BODY, "formType": "concrete"}, headers=headers
            )
        ).status_code == 422
        assert (
            await client.post(
                "/api/fill-pdf", json={**BODY, "PhotoNum": -1}, headers=headers
            )
        ).status_code == 422
        incomplete = {k: v for k, v in BODY.items() if k != "BMPName"}
        assert (
            await client.post("/api/fill-pdf", json=incomplete, headers=headers)
        ).status_code == 422
        assert (
            await client.post(
                "/api/fill-pdf", json={**BODY, "newFrontendField": 1}, headers=headers
            )
        ).status_code == 200


@async_test
async def test_a_missing_template_gives_a_generic_500_without_leaking_the_path(
    tmp_path, monkeypatch
):
    monkeypatch.setattr(settings, "PDF_TEMPLATE_DIR", tmp_path)  # empty folder
    async with api_client() as (client, Session):
        headers = await logged_in_headers(client, Session)
        response = await client.post("/api/fill-pdf", json=BODY, headers=headers)
        assert response.status_code == 500
        assert response.json() == {
            "detail": "The PDF template is not available on this server."
        }
        assert str(tmp_path) not in response.text


@async_test
async def test_submit_to_box_is_deliberately_disabled():
    async with api_client() as (client, Session):
        headers = await logged_in_headers(client, Session)
        response = await client.post("/api/submit-to-box", json=BODY, headers=headers)
        assert response.status_code == 501
        assert response.json() == {
            "detail": "Box submission is not enabled on this server."
        }
        assert (
            await client.post("/api/submit-to-box", json={}, headers=headers)
        ).status_code == 422


@async_test
async def test_the_old_unprefixed_paths_are_gone():
    async with api_client() as (client, Session):
        assert (await client.post("/fill-pdf", json=BODY)).status_code == 404
        assert (await client.post("/submit-to-box", json=BODY)).status_code == 404
