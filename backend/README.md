# FastAPI Backend

This service accepts inspection form JSON and returns a filled PDF. Run it on the same local machine as the Vite frontend during development.

## Local Setup

Install the packages imported by `src/core/main.py`:

```sh
python -m pip install "fastapi[standard]" httpx python-dotenv "pydantic[email]" pydantic-settings "sqlalchemy[asyncio]" asyncmy bcrypt pyjwt python-multipart pymupdf boxsdk
```

From the `backend` directory, configure `DATABASE_URL` and `JWT_SECRET_KEY` in `.env`, then start the API module:

```sh
uvicorn src.core.main:app --reload
```

The API creates the authentication tables on startup. Register users with `POST /auth/register`; the frontend signs in through `POST /auth/login`.

The PDF template is expected at `../pdfs/vegetated_BMP.pdf` relative to the `CMSC447` project directory.

The backend allows requests from `http://localhost:5173`, which is the Vite development server's default address. The PDF template is `CMSC447/pdfs/vegetated_BMP.pdf`.

## Box Upload Configuration

The **Submit to Box** button sends the inspection PDF to the folder configured by `BOX_FOLDER_ID`. Copy `../.env.example` to `../.env` from the `CMSC447` directory, then fill in the values from the Box Developer Console. The example is preconfigured with folder ID `432708652363`.

This backend uses Box OAuth 2.0 with JWT authentication for server-to-server access. Create a Box custom app configured for OAuth 2.0 with JWT, generate its key pair, and have your Box administrator authorize the app. Configure the app with read and write file/folder scopes so the same integration can list and download folder contents later. The app's service account must have permission to access the destination folder; ask your Box administrator to grant access and approve the requested scopes.

Set `BOX_CLIENT_ID`, `BOX_CLIENT_SECRET`, `BOX_ENTERPRISE_ID`, `BOX_PUBLIC_KEY_ID`, `BOX_PRIVATE_KEY_PASSPHRASE`, and `BOX_PRIVATE_KEY` in `.env` from the Box Developer Console. Store the private key in `BOX_PRIVATE_KEY` with newline characters written as `\n`. Keep `.env` private and never commit the client secret or private key. Restart the backend after changing the file. The upload endpoint generates the PDF on the server and uploads it using the same BMP ID/date filename as the preview download.

## Optional ArcGIS Configuration

Set `ARCGIS_LAYER_URL` to the ArcGIS feature layer endpoint when server-side feature verification is configured. If the service requires authentication, provide `ARCGIS_API_KEY` in the local environment. Do not commit credentials.
