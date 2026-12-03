"""PDF generation (src/services/pdf) using blank stand-in templates. Needs PyMuPDF."""

import asyncio

import pytest

pymupdf = pytest.importorskip("pymupdf")

from pydantic import ValidationError  # noqa: E402

from src.core.config import settings  # noqa: E402
from src.schemas.inspection import FormData  # noqa: E402
from src.services.pdf import (  # noqa: E402
    PdfTemplateNotFound,
    failed_inspection,
    fill_pdf,
    make_pdf_filename,
    render_pdf,
)
from src.services.pdf.drawing import draw_checkbox  # noqa: E402
from src.services.pdf.templates import PDF_TEMPLATE_FILES  # noqa: E402

REQUIRED = {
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


def form(**overrides) -> FormData:
    return FormData(**{**REQUIRED, **overrides})


def text_of(pdf_bytes: bytes, page: int) -> str:
    with pymupdf.open(stream=pdf_bytes, filetype="pdf") as document:
        return document[page].get_text()


def drawing_count(pdf_bytes: bytes, page: int) -> int:
    with pymupdf.open(stream=pdf_bytes, filetype="pdf") as document:
        return len(document[page].get_drawings())


# --- schema ------------------------------------------------------------------------------


def test_defaults_and_unknown_fields():
    data = form(someFutureField="ignored")
    assert data.formType == "vegetated"
    assert data.present is False
    assert data.issues == "" and data.drainageCheck == []
    assert not hasattr(data, "someFutureField")  # ignored, not rejected


@pytest.mark.parametrize(
    "missing",
    [
        "dateOfInspection",
        "BMPName",
        "InspectionType",
        "BMPType",
        "ServiceDate",
        "siteAddress",
        "InspectorVerification",
        "InspectorCreds",
        "PhotoNum",
    ],
)
def test_required_fields(missing):
    payload = {k: v for k, v in REQUIRED.items() if k != missing}
    with pytest.raises(ValidationError):
        FormData(**payload)


@pytest.mark.parametrize(
    "overrides",
    [
        {"formType": "concrete"},
        {"PhotoNum": -1},
        {"BMPName": ""},
        {"latitude": 91},
        {"latitude": -91},
        {"longitude": 181},
        {"longitude": -181},
    ],
)
def test_invalid_values_are_rejected(overrides):
    with pytest.raises(ValidationError):
        form(**overrides)


def test_coordinates_are_optional_and_range_checked():
    assert form().latitude is None
    assert form(latitude=39.25, longitude=-76.71).longitude == -76.71


# --- small helpers ---------------------------------------------------------------------------


def test_failed_inspection_depends_on_the_issues_field():
    assert failed_inspection(form()) is False
    assert failed_inspection(form(issues="   \n")) is False
    assert failed_inspection(form(issues="Outlet is clogged")) is True


def test_filename_uses_bmp_number_and_date():
    assert make_pdf_filename(form()) == "BMP-42_2026-01-05.pdf"


def test_filename_falls_back_when_parts_are_missing_or_unusable():
    assert make_pdf_filename(form(BMPNumber=None)) == "unknown-bmp_2026-01-05.pdf"
    assert make_pdf_filename(form(BMPNumber="///")) == "unknown-bmp_2026-01-05.pdf"
    assert make_pdf_filename(form(dateOfInspection="???")) == "BMP-42_unknown-date.pdf"


@pytest.mark.parametrize(
    "hostile",
    [
        "../../etc/passwd",
        "a b/c\\d",
        'x"; filename="evil.exe',
        "line\r\nX-Evil: 1",
        "tab\there",
    ],
)
def test_filename_is_safe_for_a_header(hostile):
    name = make_pdf_filename(form(BMPNumber=hostile))
    assert name.endswith("_2026-01-05.pdf")
    assert not set(name) & set('/\\"\r\n\t ;:')
    assert not name.startswith(".")


def test_draw_checkbox_draws_something():
    document = pymupdf.open()
    page = document.new_page(width=200, height=200)
    assert len(page.get_drawings()) == 0
    draw_checkbox(page, 50, 50)
    assert len(page.get_drawings()) >= 1


# --- filling templates ------------------------------------------------------------------------


def test_vegetated_form_places_header_and_section_text(pdf_templates):
    pdf = fill_pdf(
        form(
            drainageComments="Needs mowing",
            outletsComments="Outlet clear",
            vegetationComments="Dense cover",
        )
    )
    assert pdf.startswith(b"%PDF")
    first, second, third = text_of(pdf, 0), text_of(pdf, 1), text_of(pdf, 2)
    for expected in (
        "Pond 7",
        "BMP-42",
        "1000 Hilltop Circle",
        "J. Smith",
        "MD-1234",
        "2026-01-05",
        "Needs mowing",
    ):
        assert expected in first
    assert "Dense cover" in second
    assert "Outlet clear" in third


def test_selected_options_add_check_marks(pdf_templates):
    plain = drawing_count(fill_pdf(form()), 0)
    with_checks = drawing_count(
        fill_pdf(
            form(drainageCheck=["erosion", "sediment"], inletsCheck=["obstruction"])
        ),
        0,
    )
    assert with_checks > plain


def test_unselected_and_unknown_options_add_nothing(pdf_templates):
    plain = drawing_count(fill_pdf(form()), 0)
    assert (
        drawing_count(fill_pdf(form(drainageCheck=["not-a-real-option"])), 0) == plain
    )


def test_present_flag_moves_the_checkmark(pdf_templates):
    # same number of marks either way, just a different spot: the files differ
    assert fill_pdf(form(present=True)) != fill_pdf(form(present=False))


def test_pavement_form_uses_page_two_for_issues_and_verification(pdf_templates):
    pdf = fill_pdf(
        form(
            formType="pavement",
            issues="Cracked asphalt",
            verification=["requiresMaintenance"],
            verificationDetails="Reseal soon",
        )
    )
    second = text_of(pdf, 1)
    assert "Cracked asphalt" in second
    assert "Reseal soon" in second
    assert "Pond 7" in text_of(pdf, 0)


def test_other_form_uses_page_three_for_notes(pdf_templates):
    pdf = fill_pdf(
        form(formType="other", other="Unusual structure", issues="None seen")
    )
    third = text_of(pdf, 2)
    assert "Unusual structure" in third and "None seen" in third


def test_short_templates_do_not_crash(pdf_templates):
    one_page = pymupdf.open()
    one_page.new_page(width=792, height=612)
    one_page.save(str(pdf_templates / PDF_TEMPLATE_FILES["pavement"]))
    one_page.close()

    pdf = fill_pdf(
        form(formType="pavement", issues="x", verification=["functioningProperly"])
    )
    assert "Pond 7" in text_of(pdf, 0)


@pytest.mark.parametrize("form_type", sorted(PDF_TEMPLATE_FILES))
def test_missing_template_is_reported(form_type, pdf_templates):
    (pdf_templates / PDF_TEMPLATE_FILES[form_type]).unlink()
    with pytest.raises(PdfTemplateNotFound):
        fill_pdf(form(formType=form_type))


def test_template_error_is_a_file_not_found_error(tmp_path, monkeypatch):
    monkeypatch.setattr(settings, "PDF_TEMPLATE_DIR", tmp_path)  # empty folder
    with pytest.raises(FileNotFoundError):
        fill_pdf(form())


def test_default_template_folder_is_the_repo_root_pdfs_folder():
    from src.core.config import Settings

    default = Settings.model_fields["PDF_TEMPLATE_DIR"].default
    assert default.name == "pdfs"


# --- async wrapper ---------------------------------------------------------------------------------


def test_render_pdf_matches_fill_pdf_and_handles_concurrency(pdf_templates):
    async def scenario():
        data = form(drainageComments="Concurrent")
        results = await asyncio.gather(*(render_pdf(data) for _ in range(5)))
        return results

    results = asyncio.run(scenario())
    assert len(results) == 5
    for pdf in results:
        assert pdf.startswith(b"%PDF")
        assert "Concurrent" in text_of(pdf, 0)
