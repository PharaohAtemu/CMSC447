import base64
import json
import logging
import os
import re
import uvicorn
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Literal, Optional

from dotenv import load_dotenv
import httpx
from fastapi import Depends, FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response
from pydantic import BaseModel, Field
import pymupdf

from src.api.auth import router as auth_router
from src.api.box import router as box_router
from src.api.deps import get_current_user
from src.core.config import settings
from src.db.base import Base
from src.db.session import engine
from src.models.user import User
from src.models import box_connection  # noqa: F401
from src.services.maintenance_email import (
    MaintenanceEmailError,
    send_maintenance_email,
)
from starlette.concurrency import run_in_threadpool


load_dotenv()

logger = logging.getLogger(__name__)

PDF_DIRECTORY = Path(__file__).resolve().parents[2] / "pdfs"
PDF_TEMPLATES = {
    "vegetated": PDF_DIRECTORY / "vegetated_BMP.pdf",
    "pavement": PDF_DIRECTORY / "pavement_BMP.pdf",
    "other": PDF_DIRECTORY / "other_BMP.pdf",
}
@asynccontextmanager
async def lifespan(app: FastAPI):
    async with engine.begin() as connection:
        await connection.run_sync(Base.metadata.create_all)
    yield
    await engine.dispose()


app = FastAPI(title="447 Backend", lifespan=lifespan)

origins = [
    origin.strip()
    for origin in os.getenv("FRONTEND_ORIGINS", "http://localhost:5173").split(",")
    if origin.strip()
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["X-Inspection-Failed"],
)

app.include_router(auth_router)
app.include_router(box_router)


class FormData(BaseModel):
    formType: Literal["vegetated", "pavement", "other"] = "vegetated"
    dateOfInspection: str = Field(..., min_length=1)
    BMPName: str = Field(..., min_length=1)
    BMPNumber: Optional[str] = None
    SWMTrackingNumber: str = ""
    MDESFNumber: str = ""
    UMBCPRFNumber: str = ""
    InspectionType: str = Field(..., min_length=1)
    BMPType: str = Field(..., min_length=1)
    ServiceDate: str = ""
    siteAddress: str = "1000 Hilltop Cir Baltimore, MD 21250 United States"
    drainageArea: str = ""
    InspectorVerification: str = Field(..., min_length=1)
    InspectorCreds: str = ""
    PhotoNum: int = Field(default=0, ge=0)
    photos: list[str] = Field(default_factory=list, max_length=20)
    boxFolderId: str = ""
    present: bool = False

    drainageCheck: list[str] = Field(default_factory=list)
    drainageCheckStockpiles: str = ""
    drainageCheckOther: str = ""
    drainageComments: str = ""
    drainageVerification: list[str] = Field(default_factory=list)
    drainageVerificationDetails: str = ""

    inletsPractices: list[str] = Field(default_factory=list)
    inletsPracticesOther: str = ""
    inletsCheck: list[str] = Field(default_factory=list)
    inletsComments: str = ""
    inletsVerification: str = ""

    preTreatment: list[str] = Field(default_factory=list)
    preTreatmentOther: str = ""
    preTreatmentCheck: list[str] = Field(default_factory=list)
    treatmentCheck: list[str] = Field(default_factory=list)
    preTreatmentComments: str = ""
    preTreatmentVerification: str | list[str] = ""

    surfaceArea: list[str] = Field(default_factory=list)
    surfaceAreaOther: str = ""
    surfaceAreaCheck: list[str] = Field(default_factory=list)
    surfaceAreaComments: str = ""
    surfaceAreaVerification: list[str] = Field(default_factory=list)
    surfaceAreaVerificationDetails1: str = ""
    surfaceAreaVerificationDetails2: str = ""

    soilMedia: list[str] = Field(default_factory=list)
    soilMediaOther: str = ""
    soilMediaCheck: list[str] = Field(default_factory=list)
    soilMediaCheckOther: str = ""
    soilMediaComments: str = ""
    soilMediaVerification: list[str] = Field(default_factory=list)
    soilMediaVerificationDetails: str = ""

    sideSlopesCheck: list[str] = Field(default_factory=list)
    sideSlopesCheckOther: str = ""
    sideSlopesComments: str = ""
    sideSlopesVerification: str = ""

    vegetation: list[str] = Field(default_factory=list)
    vegetationOther: str = ""
    vegetationCheck: list[str] = Field(default_factory=list)
    vegetationCoverage: str = ""
    vegetationCheckOther: str = ""
    vegetationComments: str = ""
    vegetationVerification: list[str] = Field(default_factory=list)
    vegetationVerificationDetails: str = ""

    outlets: list[str] = Field(default_factory=list)
    outletsOther: str = ""
    outletsCheck: list[str] = Field(default_factory=list)
    outletsCheckOther: str = ""
    outletsComments: str = ""
    outletsVerification: str = ""

    other: str = ""
    issues: str = ""
    verification: list[str] = Field(default_factory=list)
    verificationDetails: str = ""




def failed_inspection(data: FormData) -> bool:
    return "requiresMaintenance" in data.verification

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


#gets the template and calls the specific form fill function
def fill_pdf(data: FormData) -> bytes:
    template = PDF_TEMPLATES[data.formType]
    if not template.exists():
        raise FileNotFoundError(f"PDF template not found at {template}")

    if data.formType == "vegetated":
        return fill_vegetated_pdf(data)

    with pymupdf.open(str(template)) as document:

        if data.formType == "pavement":
            fill_pavement_fields(document, data)
        else:
            fill_other_fields(document, data)

        return document.tobytes()

#appends photos to the end of pdf
def append_photo_pages(pdf_bytes: bytes, photo_data_urls: list[str]) -> bytes:
    if not photo_data_urls:
        return pdf_bytes

    with pymupdf.open(stream=pdf_bytes, filetype="pdf") as document:
        for index, photo_data_url in enumerate(photo_data_urls, start=1):
            try:
                header, encoded_image = photo_data_url.split(",", maxsplit=1)
            except ValueError as error:
                raise ValueError(f"Photo {index} has an invalid data URL.") from error

            if header not in {"data:image/jpeg;base64", "data:image/png;base64"}:
                raise ValueError(f"Photo {index} must be a JPEG or PNG image.")
            if len(encoded_image) > 8_000_000:
                raise ValueError(f"Photo {index} must be smaller than 6 MB.")

            try:
                image_bytes = base64.b64decode(encoded_image, validate=True)
                image = pymupdf.Pixmap(image_bytes)
            except Exception as error:
                raise ValueError(f"Photo {index} is not a valid JPEG or PNG image.") from error

            if image.width * image.height > 40_000_000:
                raise ValueError(f"Photo {index} dimensions are too large.")

            page = document.new_page(width=612, height=792)
            page.insert_text((36, 42), f"Inspection Photo {index}", fontsize=16)
            page.insert_image(
                pymupdf.Rect(36, 68, 576, 756),
                stream=image_bytes,
                keep_proportion=True,
            )

        return document.tobytes(garbage=3, deflate=True)

#fills out the other form fields
def fill_other_fields(document: pymupdf.Document, data: FormData) -> None:
         
    page = document[0]
    page2 = document[1]
    page3 = document[2]

    #first page text
    page.insert_text((135, 78), str(data.dateOfInspection), fontsize=12)
    page.insert_text((360, 96), str(data.BMPName), fontsize=12)
    page.insert_text((640, 78), str(data.BMPNumber or ""), fontsize=12)
    page.insert_text((192, 168), str(data.ServiceDate), fontsize=12)
    page.insert_text((400, 168), str(data.siteAddress), fontsize=12)
    page.insert_text((156, 210), str(data.InspectorVerification), fontsize=12)
    page.insert_text((452, 210), str(data.InspectorCreds), fontsize=12)
    page.insert_text((156, 240), str(data.PhotoNum or ""), fontsize=12)
    
    #third page text
    page3.insert_text((180, 350), str(data.issues), fontsize=12)
         
    #checkboxes
    #first page checkboxes
    if data.InspectionType == "Verification 1st Inspection for Permit Cycle":
        draw_checkbox(page, 146, 100)
    elif data.InspectionType == "Verification Re-Inspection To Confirm Corrective Actions":
        draw_checkbox(page, 400, 100)

    if data.BMPType == "Stormwater Retrofit":
        draw_checkbox(page, 116, 134)
    elif data.BMPType == "New LID Practice":
        draw_checkbox(page, 260, 134)
    elif data.BMPType == "Old Stormwater Practice":
        draw_checkbox(page, 368, 134)
    elif data.BMPType == "Homeowner BMP":
        draw_checkbox(page, 524, 134)

    if data.present:
        draw_checkbox(page, 436, 233)
    else:
        draw_checkbox(page, 508, 232)


    #page 3 checkboxes
    if "functioningProperly" in data.verification:
        draw_checkbox(page3, 190, 140)
    elif "requiresMaintenance" in data.verification:
        draw_checkbox(page3, 190, 170)
        page3.insert_text((190, 200), str(data.verificationDetails), fontsize=12)
  

#fills out the pavement form fields
def fill_pavement_fields(document: pymupdf.Document, data: FormData) -> None:
    page = document[0]
    page2 = document[1]

    #text
    #first page text
    page.insert_text((135, 78), str(data.dateOfInspection), fontsize=12)
    page.insert_text((360, 96), str(data.BMPName), fontsize=12)
    page.insert_text((640, 78), str(data.BMPNumber or ""), fontsize=12)
    page.insert_text((192, 168), str(data.ServiceDate), fontsize=12)
    page.insert_text((400, 168), str(data.siteAddress), fontsize=12)
    page.insert_text((156, 210), str(data.InspectorVerification), fontsize=12)
    page.insert_text((452, 210), str(data.InspectorCreds), fontsize=12)
    page.insert_text((156, 240), str(data.PhotoNum or ""), fontsize=12)

    #second page text
    page2.insert_text((340, 320), str(data.other), fontsize=12)
    page2.insert_text((180, 350), str(data.issues), fontsize=12)


    #checkboxes
    #first page checkboxes
    if data.InspectionType == "Verification 1st Inspection for Permit Cycle":
        draw_checkbox(page, 146, 100)
    elif data.InspectionType == "Verification Re-Inspection To Confirm Corrective Actions":
        draw_checkbox(page, 400, 100)

    if data.BMPType == "Stormwater Retrofit":
        draw_checkbox(page, 116, 134)
    elif data.BMPType == "New LID Practice":
        draw_checkbox(page, 260, 134)
    elif data.BMPType == "Old Stormwater Practice":
        draw_checkbox(page, 368, 134)
    elif data.BMPType == "Homeowner BMP":
        draw_checkbox(page, 524, 134)

    if data.present:
        draw_checkbox(page, 436, 233)
    else:
        draw_checkbox(page, 508, 232)


    #page 2 checkboxes
    if "functioningProperly" in data.verification:
        draw_checkbox(page2, 184, 380)
    elif "requiresMaintenance" in data.verification:
        draw_checkbox(page2, 184, 410)
        page2.insert_text((184, 490), str(data.verificationDetails), fontsize=12)

#fills out the vegetated form fields
def fill_vegetated_pdf(data: FormData) -> bytes:
    template = PDF_TEMPLATES["vegetated"]
    if not template.exists():
        raise FileNotFoundError(f"PDF template not found at {template}")

    with pymupdf.open(str(template)) as document:
        page = document[0]
        page2 = document[1]
        page3 = document[2]

        #first page text
        page.insert_text((135, 100), str(data.dateOfInspection), fontsize=12)
        page.insert_text((360, 114), str(data.BMPName), fontsize=12)
        page.insert_text((640, 100), str(data.BMPNumber or ""), fontsize=12)
        page.insert_text((192,194), str(data.ServiceDate), fontsize=12)
        page.insert_text((400, 192), str(data.siteAddress), fontsize=12)
        page.insert_text((156, 232), str(data.InspectorVerification), fontsize=12)
        page.insert_text((452, 232), str(data.InspectorCreds), fontsize=12)
        page.insert_text((156, 266), str(data.PhotoNum or ""), fontsize=12)
        page.insert_text((340, 318), str(data.drainageComments), fontsize=12)
        page.insert_text((540, 354), str(data.drainageVerificationDetails), fontsize=12)
        page.insert_text((340, 410), str(data.inletsComments), fontsize=12)
        page.insert_text((540, 410), str(data.inletsVerification), fontsize=12)


        #second page text
        page2.insert_text((340, 66), str(data.preTreatmentComments), fontsize=12)
        page2.insert_text((340, 154), str(data.surfaceAreaComments), fontsize=12)
        page2.insert_text((520, 200), str(data.surfaceAreaVerificationDetails1), fontsize=12)
        page2.insert_text((570, 266), str(data.surfaceAreaVerificationDetails2), fontsize=12)
        page2.insert_text((340, 292), str(data.soilMediaComments), fontsize=12)
        page2.insert_text((520, 330), str(data.soilMediaVerificationDetails), fontsize=12)
        page2.insert_text((340, 370), str(data.sideSlopesComments), fontsize=12)
        page2.insert_text((340, 420), str(data.vegetationComments), fontsize=12)
        page2.insert_text((512, 480), str(data.vegetationVerificationDetails), fontsize=12)

        #third page text
        page3.insert_text((340, 66), str(data.outletsComments), fontsize=12)
        page3.insert_text((180, 158), str(data.other), fontsize=12)
        page3.insert_text((180, 200), str(data.issues), fontsize=12)

        #All of the checkboxes are here
        #first page checkboxes
        if data.InspectionType == "Verification 1st Inspection for Permit Cycle":
            draw_checkbox(page, 146, 120)
        elif data.InspectionType == "Verification Re-Inspection To Confirm Corrective Actions":
            draw_checkbox(page, 400, 120)

        if data.BMPType == "Stormwater Retrofit":
            draw_checkbox(page, 116, 156)
        elif data.BMPType == "New LID Practice":
            draw_checkbox(page, 260, 156)
        elif data.BMPType == "Old Stormwater Practice":
            draw_checkbox(page, 368, 156)
        elif data.BMPType == "Homeowner BMP":
            draw_checkbox(page, 524, 156)

        if data.present == True:
            draw_checkbox(page, 436, 254)
        elif data.present == False:
            draw_checkbox(page, 508, 254)

        if "erosion" in data.drainageCheck:
            draw_checkbox(page, 168, 306)
        if "sediment" in data.drainageCheck:
            draw_checkbox(page, 168, 320)
        if "stockpiles" in data.drainageCheck:
            stockpiles = page.search_for("Stockpiles")
            if stockpiles:
                draw_checkbox(page, 168, stockpiles[0].y0)
                page.insert_text((270, stockpiles[0].y0+10), str(data.drainageCheckStockpiles), fontsize=12)
        if "bare-soil" in data.drainageCheck:
            draw_checkbox(page, 168, 346)
        if "chemicals" in data.drainageCheck:
            draw_checkbox(page, 168, 360)
        if "other" in data.drainageCheck:
            draw_checkbox(page, 168, 370)
            page.insert_text((270, 384), str(data.drainageCheckOther), fontsize=12)

        if "verification" in data.drainageVerification:
            draw_checkbox(page, 510, 306)

        if "pipes" in data.inletsPractices:
            draw_checkbox(page, 36, 416)
        if "curbcuts" in data.inletsPractices:
            draw_checkbox(page, 36, 428)
        if "sheetflow" in data.inletsPractices:
            draw_checkbox(page, 36, 440)
        if "other" in data.inletsPractices:
            draw_checkbox(page, 36, 452)
            page.insert_text((104, 462), str(data.inletsPracticesOther), fontsize=12)

        if "obstruction" in data.inletsCheck:
            draw_checkbox(page, 168, 402)
        if "erosion" in data.inletsCheck:
            draw_checkbox(page, 168, 416)
        if "safetyissues" in data.inletsCheck:
            draw_checkbox(page, 168, 430)
        if "other" in data.inletsCheck:
            draw_checkbox(page, 168, 442)

        #second page checkboxes
        if "Forebay" in data.preTreatment:
            draw_checkbox(page2, 36, 64)
        if "GrassFilterStrip" in data.preTreatment:
            draw_checkbox(page2, 36, 80)
        if "GrassChannel" in data.preTreatment:
            draw_checkbox(page2, 36, 92)
        if "StonePad" in data.preTreatment:
            draw_checkbox(page2, 36, 104)
        if "Other" in data.preTreatment:
            draw_checkbox(page2, 36, 120)
            page2.insert_text((104, 126), str(data.preTreatmentOther), fontsize=12)
        if "none" in data.preTreatment:
            draw_checkbox(page2, 36, 130)

        if "sediment" in data.preTreatmentCheck:
            draw_checkbox(page2, 168, 54)
        if "erosion" in data.preTreatmentCheck:
            draw_checkbox(page2, 168, 80)
        if "water" in data.preTreatmentCheck:
            draw_checkbox(page2, 168, 90)
        if "flow" in data.preTreatmentCheck:
            draw_checkbox(page2, 168, 106)
        if "other" in data.preTreatmentCheck:
            draw_checkbox(page2, 168, 118)

        if "Vegetation" in data.surfaceArea:
            draw_checkbox(page2, 36, 162)
        if "Mulch" in data.surfaceArea:
            draw_checkbox(page2, 36, 174)
        if "Other" in data.surfaceArea:
            draw_checkbox(page2, 36, 186)
            page2.insert_text((104, 192), str(data.surfaceAreaOther), fontsize=12)

        if "AppearsUndersized" in data.surfaceAreaCheck:
            draw_checkbox(page2, 168, 148)
        if "PondingDepthTooShallow" in data.surfaceAreaCheck:
            draw_checkbox(page2, 168, 160)
        if "PondingDepthTooDeep" in data.surfaceAreaCheck:
            draw_checkbox(page2, 168, 174)
        if "NotLevel:PondingNotEven" in data.surfaceAreaCheck:
            draw_checkbox(page2, 168, 186)
        if "SinkHoles" in data.surfaceAreaCheck:
            draw_checkbox(page2, 168, 210)
        if "SedimentCakedOnSurface" in data.surfaceAreaCheck:
            draw_checkbox(page2, 168, 222)
        if "standingWater" in data.surfaceAreaCheck:
            draw_checkbox(page2, 168, 236)
        if "trash" in data.surfaceAreaCheck:
            draw_checkbox(page2, 168, 250)
        if "Erosion" in data.surfaceAreaCheck:
            draw_checkbox(page2, 168, 268)

        if "surfaceArea" in data.surfaceAreaVerification:
            draw_checkbox(page2, 512, 148)
        if "pondDepth" in data.surfaceAreaVerification:
            draw_checkbox(page2, 512, 230)

        if "BioretentionOrRainGardenMix" in data.soilMedia:
            draw_checkbox(page2, 36, 296)
        if "Sand" in data.soilMedia:
            draw_checkbox(page2, 36, 324)
        if "other" in data.soilMedia:
            draw_checkbox(page2, 36, 336)
            page2.insert_text((104, 348), str(data.soilMediaOther), fontsize=12)

        if "TooMuchClay" in data.soilMediaCheck:
            draw_checkbox(page2, 168, 282)
        if "TooShallow" in data.soilMediaCheck:
            draw_checkbox(page2, 168, 310)
        if "other" in data.soilMediaCheck:
            draw_checkbox(page2, 168, 322)
            page2.insert_text((270, 334), str(data.soilMediaCheckOther), fontsize=12)

        if "soilMedia" in data.soilMediaVerification:
            draw_checkbox(page2, 512, 282)

        if "Erosion" in data.sideSlopesCheck:
            draw_checkbox(page2, 168, 360)
        if "Unstable" in data.sideSlopesCheck:
            draw_checkbox(page2, 168, 374)
        if "other" in data.sideSlopesCheck:
            draw_checkbox(page2, 168, 386)
            page2.insert_text((270, 394), str(data.sideSlopesCheckOther), fontsize=12)


        if "Trees" in data.vegetation:
            draw_checkbox(page2, 36, 418)
        if "Shrubs" in data.vegetation:
            draw_checkbox(page2, 36, 430)
        if "Herbaceous" in data.vegetation:
            draw_checkbox(page2, 36, 442)
        if "Other" in data.vegetation:
            draw_checkbox(page2, 36, 454)
            page2.insert_text((104, 464), str(data.vegetationOther), fontsize=12)

        if "CoveredWithVegetation" in data.vegetationCheck:
            draw_checkbox(page2, 168, 404)
            page2.insert_text((270, 424), str(data.vegetationCoverage), fontsize=12)
        if "ManyBareSpots" in data.vegetationCheck:
            draw_checkbox(page2, 168, 430)
        if "Dead/diseased/unhealthyPlants" in data.vegetationCheck:
            draw_checkbox(page2, 168, 442)
        if "Overgrown" in data.vegetationCheck:
            draw_checkbox(page2, 168, 468)
        if "Invasives" in data.vegetationCheck:
            draw_checkbox(page2, 168, 480)
        if "TooMuchMulch" in data.vegetationCheck:
            draw_checkbox(page2, 168, 496)
        if "Other" in data.vegetationCheck:
            draw_checkbox(page2, 168, 512)
            page2.insert_text((272, 518), str(data.vegetationCheckOther), fontsize=12)

        if "vegetation" in data.vegetationVerification:
            draw_checkbox(page2, 512, 400)

        #third page checkboxes
        if "underdrain(s)" in data.outlets:
            draw_checkbox(page3, 36, 80)
        if "outletStructure" in data.outlets:
            draw_checkbox(page3, 36, 96)
        if "other" in data.outlets:
            draw_checkbox(page3, 36, 120)

        if "Obstruction/clogging" in data.outletsCheck:
            draw_checkbox(page3, 168, 70)
        if "byPassing" in data.outletsCheck:
            draw_checkbox(page3, 168, 80)
        if "erosion" in data.outletsCheck:
            draw_checkbox(page3, 168, 108)
        if "StructualProblem" in data.outletsCheck:
            draw_checkbox(page3, 168, 118)
        if "other" in data.outletsCheck:
            draw_checkbox(page3, 168, 132)
            page3.insert_text((220, 138), str(data.outletsCheckOther), fontsize=12)

        if "functioningProperly" in data.verification:
            draw_checkbox(page3, 184, 236)
        elif "requiresMaintenance" in data.verification:
            draw_checkbox(page3, 184, 264)
            page3.insert_text((184, 300), str(data.verificationDetails), fontsize=12)

        pdf_bytes = document.tobytes(garbage=0, deflate=False)

    return pdf_bytes

def make_pdf_filename(data: FormData) -> str:
    def safe_filename_part(value: str, fallback: str) -> str:
        return re.sub(r"[^A-Za-z0-9._-]+", "-", value).strip("._-") or fallback

    bmp_id = safe_filename_part(data.BMPNumber or "", "unknown-bmp")
    inspection_date = safe_filename_part(data.dateOfInspection, "unknown-date")
    return f"{bmp_id}_{inspection_date}.pdf"


@app.post("/fill-pdf", response_class=Response)
async def generate_filled_pdf(
    data: FormData, authenticated_user: User = Depends(get_current_user)
) -> Response:
    try:
        pdf_bytes = append_photo_pages(fill_pdf(data), data.photos)
    except FileNotFoundError as error:
        raise HTTPException(status_code=500, detail=str(error)) from error
    except ValueError as error:
        raise HTTPException(status_code=422, detail=str(error)) from error

    filename = make_pdf_filename(data)
    headers = {"Content-Disposition": f'inline; filename="{filename}"'}
    if failed_inspection(data):
        headers["X-Inspection-Failed"] = "true"

    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers=headers,
    )


@app.post("/submit-to-box")
async def submit_to_box(
    data: FormData, authenticated_user: User = Depends(get_current_user)
) -> dict[str, str | bool]:
    from src.services.box_oauth import get_box_access_token

    requires_maintenance = "requiresMaintenance" in data.verification
    if requires_maintenance and not data.verificationDetails.strip():
        raise HTTPException(
            status_code=422,
            detail="Enter the maintenance issue before submitting to Box.",
        )

    access_token = await get_box_access_token(authenticated_user.id)
    folder_id = data.boxFolderId.strip() or settings.BOX_FOLDER_ID.strip()

    if not access_token:
        raise HTTPException(
            status_code=401,
            detail="Connect your Box account before submitting inspections.",
        )
    if not folder_id:
        raise HTTPException(
            status_code=422,
            detail="Enter a Box destination folder ID.",
        )

    try:
        pdf_bytes = append_photo_pages(fill_pdf(data), data.photos)
    except FileNotFoundError as error:
        raise HTTPException(status_code=500, detail=str(error)) from error
    except ValueError as error:
        raise HTTPException(status_code=422, detail=str(error)) from error

    filename = make_pdf_filename(data)
    attributes = json.dumps({
        "name": filename,
        "parent": {"id": folder_id},
    })

    try:
        async with httpx.AsyncClient(timeout=60) as client:
            response = await client.post(
                "https://upload.box.com/api/2.0/files/content",
                headers={"Authorization": f"Bearer {access_token}"},
                files={
                    "attributes": (None, attributes, "application/json"),
                    "file": (filename, pdf_bytes, "application/pdf"),
                },
            )
    except httpx.RequestError as error:
        raise HTTPException(status_code=502, detail=f"Unable to reach Box: {error}") from error

    if response.is_error:
        detail = response.text.strip() or "Box rejected the upload."
        raise HTTPException(status_code=response.status_code, detail=detail)

    uploaded = response.json()["entries"][0]
    result: dict[str, str | bool] = {
        "name": uploaded.get("name", filename),
        "emailSent": False,
    }

    if requires_maintenance:
        try:
            await run_in_threadpool(
                send_maintenance_email,
                data.BMPName,
                data.BMPNumber or "",
                data.dateOfInspection,
                data.verificationDetails.strip(),
                pdf_bytes,
                filename,
            )
            result["emailSent"] = True
        except MaintenanceEmailError:
            logger.exception(
                "Maintenance email failed after Box upload for BMP %s.",
                data.BMPNumber or "unknown",
            )
            result["emailError"] = (
                "The PDF was uploaded to Box, but the maintenance email could not "
                "be sent. Please contact an administrator."
            )

    return result


@app.get("/health")
async def health() -> dict[str, str]:
    """Liveness check used by uptime monitors."""
    return {"status": "ok"}



if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host="0.0.0.0", port=8000)