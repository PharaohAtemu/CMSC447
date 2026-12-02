# 447 Backend

FastAPI backend using async SQLAlchemy 2.0 (MySQL) and JWT-based authentication.

## Stack

- **FastAPI** — web framework
- **SQLAlchemy 2.0 (async)** + **asyncmy** — ORM / MySQL driver
- **Pydantic v2** / **pydantic-settings** — request validation & config
- **bcrypt** — password hashing (salting is automatic)
- **PyJWT** — access/refresh token issuance & verification

## Project layout

```
src/
├── main.py              # FastAPI app, lifespan (table creation), router wiring
├── api/
│   ├── auth.py          # POST /auth/register, /auth/login, /auth/refresh
│   └── deps.py          # get_current_user, require_access_level dependencies
├── core/
│   ├── config.py        # pydantic-settings, reads .env
│   └── security.py      # password hashing + JWT create/decode
├── db/
│   ├── base.py           # declarative Base
│   └── session.py        # async engine + get_db()
├── models/
│   ├── user.py           # User ORM model + AccessLevel enum
|   └── box_connection.py #
├── schemas/
│   ├── user.py            # UserCreate / UserRead
│   └── token.py           # Token / TokenPayload / RefreshRequest
└── services/
    ├── auth_service.py    # DB lookups, user creation, credential checks
    └── box_oauth.py       # OAuth 2.0 for Box connection
```

## Setup (all of the following should be done in the backend folder unless specified otherwise)
1. Install [uv](https://docs.astral.sh/uv/#installation)
2. Create venv with uv:
```
   uv venv
```
3. Activate venv
4. Sync dependencies:
   ```
   uv sync
   ```
5. Copy `env.example` to `.env` and fill in a real `DATABASE_URL` and a random `JWT_SECRET_KEY` (e.g. `openssl rand -hex 32`).
6. go to project root (../), copy `env.example` to `.env` and fill it out. (the instruction 7 should be run in project root as well)
7. run `docker compose up`
8. Interactive docs: `http://localhost:8000/docs`

## Maintenance email notifications

After a maintenance-required inspection is successfully uploaded to Box, the backend sends a notification to `MAINTENANCE_EMAIL_TO`.

The backend uses STARTTLS. If the Box upload succeeds but email delivery fails, the response reports the partial success so the user does not mistake it for a failed upload.

## Dependencies
`fastapi uvicorn[standard] "sqlalchemy[asyncio]" asyncmy pydantic-settings bcrypt pyjwt python-multipart email-validator`

## Database

Tables are created automatically on startup (`Base.metadata.create_all` in `main.py`'s lifespan) for development convenience. This never alters existing tables, so once the schema is stable, switch to Alembic:

```
uv add alembic
alembic init migrations
```

## Auth model

- Users have a UUID primary key, a unique email, a unique username (set at signup, treated as immutable), a bcrypt password hash, and an `access_level` (`normal` / `group_admin` / `super_admin`), defaulting to `normal` and never client-settable.
- Login returns a short-lived **access token** and a longer-lived **refresh token** (both JWTs, signed not encrypted).
- Protect a route: `Depends(get_current_user)`.
- Gate a route by role: `Depends(require_access_level(AccessLevel.GROUP_ADMIN))`.

See `docs/API_GUIDE.md` for endpoint details and frontend integration notes.

## Security notes / things to revisit before production

- **Refresh tokens are stateless** — valid until they expire, with no way to revoke a specific one (e.g. on logout or theft). To support revocation, store a hash of each issued refresh token in a table and check/delete it on refresh/logout, rather than trusting the JWT alone.
- **No rate limiting** on `/auth/login` — add one (e.g. `slowapi`, or at the reverse proxy) to slow down credential-stuffing attempts.
- **No email verification** on registration — anyone can register with an email address they don't own.
- **No `/users/me`-style endpoint yet** — the frontend currently has no way to learn the logged-in user's `access_level` after login (it's not in the JWT payload, only `sub`/`exp`/`iat`/`type`). Add a small `/users/me` endpoint (or embed `access_level` as an extra token claim, accepting that it goes stale until the next login/refresh if the role changes) before building role-based UI.
- **CORS isn't configured** — add `CORSMiddleware` in `main.py`, restricted to your actual frontend origin(s), before deploying.
- **Serve over HTTPS in production** — a bearer token sent over plain HTTP is trivially interceptable.
- **Secrets** — `JWT_SECRET_KEY` must be a long random value from a secret manager or untracked `.env` file; rotating it invalidates every outstanding token.
- Duplicate **email** registration isn't caught as cleanly as duplicate username yet (see the comment in `src/api/auth.py::register`) — it currently surfaces as a raw DB integrity error rather than a clean `400`.
