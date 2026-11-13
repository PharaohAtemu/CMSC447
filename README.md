# Stormwater Site Inspection

CMSC447 project2: Aiding Facilities Management with their stormwater facilities inspections. Webpage hosts a ArcGIS map to click on
current site, then a form to fill in which will generate a pdf 
of the inspection form with the fields filled in.

## Current Features

- ArcGIS map selection 
- Form broken down into sections.
- FastAPI endpoint that accepts inspection data and returns a filled PDF.

## Run with Docker

From the `CMSC447` directory, start the database, API, and frontend with:

```powershell
docker compose up
```

Open the frontend at `http://localhost:5173` and the API docs at `http://localhost:8000/docs`. Compose uses local development defaults for database credentials and the JWT key. Override them with a `.env` file before deployment. The PDF templates are mounted from `pdfs/` into the API container.

## Run Locally

Requirements: Node.js with npm, and Python with pip.

In the first terminal, install the frontend packages and start Vite from this directory:

```sh
npm install
npm run dev
```

In a second terminal, install and start the FastAPI backend:

```sh
cd backend
python -m venv .venv
```

Activate the environment, install the backend packages, then start the API:

```powershell
.\.venv\Scripts\Activate.ps1
python -m pip install "fastapi[standard]" httpx python-dotenv "pydantic[email]" pydantic-settings "sqlalchemy[asyncio]" asyncmy bcrypt pyjwt python-multipart pymupdf boxsdk
uvicorn src.core.main:app --reload
```

If PowerShell blocks virtual-environment activation, run `Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass` in that terminal and activate it again.

The frontend uses `http://localhost:8000` for the API. Configure `DATABASE_URL` and `JWT_SECRET_KEY` in `backend/.env`; the API creates the auth tables on startup. Register users with `POST /auth/register`, then sign in through the frontend. The backend expects the PDF template at `pdfs/vegetated_BMP.pdf` in this project directory. See [backend/README.md](backend/README.md) for backend details.


Box button can be clicked but box connection is not integrated yet.
