# UMBC Stormwater Management — React Login Page

Standalone **login-page only** starter for CMSC 447, based on SRS v2.0. Uses React + Vite, with a FastAPI login integration point.

## Run locally

1. Install Node.js 20+ and open this folder in VS Code.
2. Run `npm install`.
3. Copy `.env.example` to `.env` and set `VITE_API_BASE_URL` if the API isn't at `http://localhost:8000`.
4. Run `npm run dev` and open the address printed by Vite (usually `http://localhost:5173`).

## API integration assumptions (verify with the backend team)

`POST /auth/login` at `VITE_API_BASE_URL` using `Content-Type: application/x-www-form-urlencoded` and form fields `username` and `password`.

Expected success JSON: `{ "access_token": "<jwt>", "token_type": "bearer" }`.

This is based on the earlier backend description, **not** an endpoint contract established by the SRS. If your backend uses JSON, a different route, or a different response shape, edit `src/auth.js`.

The backend must allow the Vite development origin via CORS (`http://localhost:5173`) if running on a different port.

The page shows a successful-login state rather than assuming a dashboard route exists. Integrate with React Router once the team's routes are known. The JWT is stored in `sessionStorage` for this starter; review the production session architecture and token security with your team (secure HttpOnly cookies are preferable if your backend supports them).

## Requirements addressed

- React + Vite frontend (SRS §10.1)
- Username/password login; only permit entry on backend approval (SRS §4.1.1.8, §5.1.1)
- Wrong-credential and system error messaging (SRS §7.2.6, §7.2.8)
- Touch-friendly and responsive layout, high contrast (SRS §7.1.2, §7.1.3, §8.2)

**Not included:** Registration, password reset, map, inspection form, Box integration, offline login, or a real dashboard. Auth security and role authorization must also be enforced by the backend.
