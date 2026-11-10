# 447 Backend

FastAPI backend: async SQLAlchemy 2.0 + MySQL, Alembic migrations, JWT access
tokens, database-backed rotating refresh tokens in httpOnly cookies, and
role-based user administration. Served behind an nginx reverse proxy.

## Stack

- **FastAPI**, **uvicorn**
- **SQLAlchemy 2.0 (async)** + **asyncmy**, **Alembic**
- **bcrypt** (passwords), **PyJWT** (access tokens), `secrets` + SHA-256 (refresh and one-time tokens)
- **pydantic v2 / pydantic-settings**
- **nginx** (HTTPS, static frontend, `/api` proxy), **Docker Compose**

## Layout

```
backend/
├── alembic.ini
├── migrations/versions/        0001 baseline, 0002 token columns
├── tests/test_policy.py        actor x target x action permission matrix
├── docs/API_GUIDE.md           endpoint reference + React integration guide
└── src/
    ├── main.py                 app, CORS (dev only), docs switches, cleanup task
    ├── api/
    │   ├── router.py           mounts everything under /api, GET /api/health
    │   ├── auth.py             login, refresh, logout, logout-all, accept-invite, reset-password
    │   ├── users.py            admin user management
    │   ├── me.py               /api/me, change password, delete account
    │   ├── deps.py             current user, role gate, Origin check, rate limit
    │   └── cookies.py          the refresh cookie's attributes
    ├── core/                   config, security, policy (permissions), rate_limit, time
    ├── db/                     engine/session, declarative base
    ├── models/                 User, RefreshToken, OneTimeToken, AuditLog
    ├── schemas/                request/response models (extra="forbid" on inputs)
    ├── services/               auth, token, one-time token, user, audit logic
    └── scripts/create_super_admin.py
proxy/nginx.conf                 (repo root, next to compose.yaml)
```

## Compose services

| Service | Purpose |
|---|---|
| `db` | MySQL 8.4. No published port. |
| `db-setup` | One-shot on every `up`: creates/refreshes the limited runtime MySQL user (DML only). |
| `migrate` | One-shot: `alembic upgrade head` as the owner account. |
| `api` | uvicorn behind the proxy. Not published (see `compose.override.yaml` for dev). |
| `proxy` | nginx: HTTPS on 443, redirect on 80, serves `frontend/dist`, forwards `/api/*`. |

## Environment

Root `.env` (compose): `MYSQL_ROOT_PASSWORD`, `MYSQL_DATABASE`, `MYSQL_USER`,
`MYSQL_PASSWORD` (owner/migration), `MYSQL_APP_USER`, `MYSQL_APP_PASSWORD`
(runtime). Use URL-safe passwords without `'` or `\` — they are interpolated
into `DATABASE_URL` and SQL.

`backend/.env`: see `.env.example` (JWT secret, token lifetimes, cookie and
origin settings). Do not set `DATABASE_URL` there when using Docker.

### Production settings

```
ENVIRONMENT=production            # no CORS, docs/openapi disabled
COOKIE_SECURE=true
COOKIE_SAMESITE=strict            # (lax is fine if strict breaks a flow)
ALLOWED_ORIGINS=https://your.domain
FRONTEND_BASE_URL=https://your.domain
JWT_SECRET_KEY=<openssl rand -hex 32>
```

## First run

```bash
# 1. TLS certificate for the proxy (self-signed, localhost). Keep proxy/certs out of git.
mkdir -p proxy/certs
# generate signing CA
openssl req -x509 -newkey rsa:4096 -nodes -days 3650 \
  -keyout proxy/certs/ca.key -out proxy/certs/ca.crt \
  -subj "/CN=Local Development CA" \
  -addext "basicConstraints=critical,CA:TRUE" \
  -addext "keyUsage=critical,keyCertSign,cRLSign"

# generate localhost cert
openssl req -newkey rsa:2048 -nodes \
  -keyout proxy/certs/privkey.pem \
  -subj "/CN=localhost" \
  -addext "subjectAltName=DNS:localhost,IP:127.0.0.1" \
  -addext "basicConstraints=critical,CA:FALSE" \
  -addext "extendedKeyUsage=serverAuth" \
  | openssl x509 -req -days 365 -sha256 \
      -CA proxy/certs/ca.crt -CAkey proxy/certs/ca.key \
      -set_serial 01 \
      -copy_extensions copy \
      -out proxy/certs/fullchain.pem

# 2. Build the frontend so proxy can serve it (produces frontend/dist)

# 3. Start everything; db-setup and migrate run automatically
docker compose up --build -d

# 4. Create the first super_admin (password read from your shell, never printed)
read -rs SUPER_ADMIN_PASSWORD && export SUPER_ADMIN_PASSWORD
docker compose run --rm -w /app \
  -e SUPER_ADMIN_EMAIL=you@example.com -e SUPER_ADMIN_USERNAME=admin \
  -e SUPER_ADMIN_PASSWORD api python -m src.scripts.create_super_admin
```

The CLI does nothing if a super_admin already exists. Passwords: 12+
characters, at most 72 bytes (bcrypt).

Local development: `compose.override.yaml` (auto-loaded) publishes the API on
`127.0.0.1:8000`; interactive docs are at `/api/docs` when
`ENVIRONMENT=development`. On a server run `docker compose -f compose.yaml up -d`.

## Tests

```bash
uv run pytest
```
Needs the `[tool.pytest.ini_options]` table from `pyproject.pytest.snippet.toml`
added to `pyproject.toml`.

## Access model

- **normal**: change own password, delete own account (both need the current password).
- **group_admin**: create and manage `normal` users. Cannot touch other group admins.
- **super_admin**: manage everyone else, create any role.
- Nobody manages themselves through `/api/users`, nobody assigns a role above their own,
  and the last active super_admin cannot be deleted, demoted or deactivated.
- No admin can set another user's password; they issue a one-time link instead.
- There is no public registration and no email: the admin copies invite/reset links
  from the API response and passes them on. Links use a URL fragment (`#token=`).

Full endpoint details: `docs/API_GUIDE.md`.

## Security notes

Implemented: refresh tokens stored hashed, rotated on every use with reuse detection
and a 30-day absolute cap; httpOnly cookie scoped to `/api/auth`; Origin check on
refresh/logout; role read from the database on every request; same 401 for unknown
account / wrong password / disabled account (with dummy-hash timing equalization);
single-use hashed one-time tokens; mass-assignment protection; audit log for privileged
actions; limited MySQL runtime user; trusted-proxy-only forwarded headers.

Known limits / not done yet:
- Access tokens stay valid up to 15 minutes after logout-all, password change or role
  change (role and `is_active` are re-read from the DB, so those two act immediately).
- Rate limits are in-memory (one process). Login throttling/lockout, slowapi and
  `pip-audit` belong to the hardening phase, as do generic error bodies, log hygiene,
  backups, and running the container as the non-root `app` user.
- No self-service "forgot password" (needs an email channel).
- `JWT_SECRET_KEY` still has an insecure default; always set it.
