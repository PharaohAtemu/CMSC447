import io
import os
import re
import uuid
import uvicorn
from datetime import datetime, timezone
from pathlib import Path
from typing import Optional


import httpx
from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response
from pydantic import BaseModel, EmailStr, Field
from fillpdf import fillpdfs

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


#This will need to be updated to match the fields in the pdf
class FormData(BaseModel):
    dateOfInspection: str = Field(..., min_length=1, max_length=200)
    email: EmailStr
    department: str = Field(..., max_length=100)
    request_type: str = Field(..., max_length=100)
    urgent: bool = False
    comments: str = Field(default="", max_length=5000)

    # Values selected or derived from ArcGIS.
    BMP_num: int = Field(default=0)
    site_address: str = Field(default="", max_length=300)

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

def fill_pdf(data: FormData) -> bytes:
    if not PDF_TEMPLATE.exists():
        raise FileNotFoundError(f"PDF template not found at {PDF_TEMPLATE}")

    fillpdfs.place_text(
        f"{data.dateOfInspection}",
        135,
        100,
        str(PDF_TEMPLATE),
        str(FILLED_PDF),
        1,
        font_size=12,
    )
    return FILLED_PDF.read_bytes()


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