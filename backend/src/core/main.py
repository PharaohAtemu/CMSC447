import io
import os
import re
import uuid
import uvicorn
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Optional


import httpx
from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response
from pydantic import BaseModel, EmailStr, Field
import pymupdf

from boxsdk import Client, OAuth2
from boxsdk.exception import BoxAPIException


load_dotenv()

PDF_TEMPLATE = Path(__file__).resolve().parents[3] / "pdfs" / "vegetated_BMP.pdf"
FILLED_PDF = PDF_TEMPLATE.with_name("filled.pdf")
ARCGIS_LAYER_URL = os.getenv("ARCGIS_LAYER_URL", "")

app = FastAPI(title="ArcGIS PDF Form API")

origins = [
    "http://localhost:5173",
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class FormData(BaseModel):
    dateOfInspection: str = ""
    BMPName: str = ""
    # TODO: Confirm whether BMP numbers should be stored as text or numeric values.
    BMPNumber: Any = None
    InspectionType: str = ""
    BMPType: str = ""
    ServiceDate: str = ""
    siteAddress: str = ""
    InspectorVerification: str = ""
    InspectorCreds: str = ""
    # TODO: Confirm whether photo numbers are numeric or text values.
    PhotoNum: Any = None
    present: bool = False

    # TODO: Confirm the representation for checkbox selections and verification.
    drainageCheck: Any = None
    drainageComments: str = ""
    drainageVerification: Any = None

    inletsPractices: Any = None
    inletsCheck: Any = None
    inletsComments: str = ""
    inletsVerification: str = ""

    preTreatment: Any = None
    preTreatmentCheck: Any = None
    preTreatmentComments: str = ""
    preTreatmentVerification: str = ""

    surfaceArea: Any = None
    surfaceAreaCheck: Any = None
    surfaceAreaComments: str = ""
    surfaceAreaVerification: Any = None

    soilMedia: Any = None
    soilMediaCheck: Any = None
    soilMediaComments: str = ""
    soilMediaVerification: Any = None

    sideSlopesCheck: Any = None
    sideSlopesComments: str = ""
    sideSlopesVerification: str = ""

    vegetation: Any = None
    vegetationCheck: Any = None
    vegetationComments: str = ""
    vegetationVerification: str = ""

    outlets: Any = None
    outletsCheck: Any = None
    outletsComments: str = ""
    outletsVerification: str = ""

    other: str = ""
    issues: str = ""
    verification: str = ""

    site_name: str = ""
    parcel_id: str = ""
    zoning: str = ""
    site_address: str = ""

    latitude: Optional[float] = Field(
        default=None,
        ge=-90,
        le=90,
    )

    longitude: Optional[float] = Field(
        default=None,
        ge=-180,
        le=180,
    )

    # Optional authoritative ArcGIS feature ID.
    object_id: Optional[int] = None

async def get_authoritative_arcgis_feature(
    object_id: int,
) -> dict:
    """
    Re-query ArcGIS using the selected feature's OBJECTID.

    This prevents the browser from being the sole authority for
    parcel/zoning/site attributes.
    """

    if not ARCGIS_LAYER_URL:
        raise HTTPException(
            status_code=500,
            detail="ARCGIS_LAYER_URL is not configured.",
        )

    params = {
        "where": f"OBJECTID = {object_id}",
        "outFields": (
            "OBJECTID,SITE_NAME,PARCEL_ID,ZONING"
        ),
        "returnGeometry": "true",
        "outSR": "4326",
        "f": "json",
        "token": os.environ.get("ARCGIS_API_KEY", ""),
    }

    async with httpx.AsyncClient(timeout=15) as client:
        response = await client.get(
            f"{ARCGIS_LAYER_URL}/query",
            params=params,
        )

        response.raise_for_status()
        result = response.json()

    if "error" in result:
        raise HTTPException(
            status_code=502,
            detail=f"ArcGIS query failed: {result['error']}",
        )

    features = result.get("features", [])

    if not features:
        raise HTTPException(
            status_code=404,
            detail="The selected ArcGIS feature was not found.",
        )

    return features[0]

def draw_checkbox(page: pymupdf.Page, x: float, y: float) -> None:
    """Draw a check mark whose upper-left position is x, y."""
    page.draw_line(
        pymupdf.Point(x, y + 6),
        pymupdf.Point(x + 4, y + 10),
        color=(0, 0, 0),
        width=1.5,
    )
    page.draw_line(
        pymupdf.Point(x + 4, y + 10),
        pymupdf.Point(x + 11, y),
        color=(0, 0, 0),
        width=1.5,
    )


def fill_pdf(data: FormData) -> bytes:
    if not PDF_TEMPLATE.exists():
        raise FileNotFoundError(f"PDF template not found at {PDF_TEMPLATE}")

    with pymupdf.open(str(PDF_TEMPLATE)) as document:
        page = document[0]
        page.insert_text((135, 100), str(data.dateOfInspection), fontsize=12)
        page.insert_text((360, 100), str(data.BMPName), fontsize=12)
        page.insert_text((640, 100), str(data.BMPNumber or ""), fontsize=12)

        if data.InspectionType == "Verification 1st Inspection for Permit Cycle":
            draw_checkbox(page, 152, 120)
        elif data.InspectionType == "Verification Re-Inspection To Confirm Corrective Actions":
            draw_checkbox(page, 400, 120)

        pdf_bytes = document.tobytes(garbage=0, deflate=False)

    FILLED_PDF.write_bytes(pdf_bytes)
    return pdf_bytes


@app.post("/fill-pdf", response_class=Response)
async def generate_filled_pdf(data: FormData) -> Response:
    try:
        pdf_bytes = fill_pdf(data)
    except FileNotFoundError as error:
        raise HTTPException(status_code=500, detail=str(error)) from error

    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": "inline; filename=filled.pdf"},
    )

if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host="0.0.0.0", port=8000)