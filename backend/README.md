# FastAPI Backend

This service accepts inspection form JSON and returns a filled PDF. Run it on the same local machine as the Vite frontend during development.

## Local Setup

Install the packages imported by `src/core/main.py`:

```sh
python -m pip install "fastapi[standard]" httpx python-dotenv "pydantic[email]" pymupdf boxsdk
```

From this directory, start the API module:

```sh
cd src/core
uvicorn main:app --reload
```

The PDF template is expected at `../pdfs/vegetated_BMP.pdf` relative to the `CMSC447` project directory.

The backend allows requests from `http://localhost:5173`, which is the Vite development server's default address. The PDF template is `CMSC447/pdfs/vegetated_BMP.pdf`.

## Optional ArcGIS Configuration

Set `ARCGIS_LAYER_URL` to the ArcGIS feature layer endpoint when server-side feature verification is configured. If the service requires authentication, provide `ARCGIS_API_KEY` in the local environment. Do not commit credentials.
