# API Guide

All routes live under `/api` (docs at `/api/docs` in development only).
Same-origin in production: the browser talks to the page's own host and nginx
forwards `/api/*` to FastAPI.

## Conventions

- **Access token**: JWT in the JSON body of login/refresh. Send it as
  `Authorization: Bearer <access_token>`. Lifetime ~15 minutes. Holds only user id.
- **Refresh token**: opaque, set as an **httpOnly cookie** `refresh_token`
  (`Path=/api/auth`, `Secure`/`SameSite` from settings). JavaScript cannot read it
  and it is never in a JSON body. It rotates on every refresh.
- **Origin check**: `/auth/refresh`, `/auth/logout`, `/auth/logout-all`,
  `POST /me/password` and `DELETE /me` require an `Origin` header that is in
  `ALLOWED_ORIGINS`. Browsers send it automatically. For curl add
  `-H "Origin: http://localhost:5173"`.
- **Errors**: `{"detail": "..."}`. 401 = not authenticated, 403 = not allowed,
  404 = no such user, 409 = conflict, 422 = validation, 429 = rate limited.
- **Passwords**: 12+ characters, at most 72 UTF-8 bytes.
- **Responses that carry credentials** (`login`, `refresh`, `/me`, issued links) send
  `Cache-Control: no-store`.

## Auth

### `POST /api/auth/login`
Form-encoded (`application/x-www-form-urlencoded`), fields `username` and `password`.
`username` accepts the account's **email or username**.
200: `{"access_token": "...", "token_type": "bearer"}` + `Set-Cookie: refresh_token=...`
401: `Incorrect email/username or password` (identical for unknown account, wrong
password, disabled account, or an invite that was never accepted).

### `POST /api/auth/refresh`
No body; the cookie is the credential. Origin check applies.
200: new access token + rotated cookie. 401: cookie cleared; the session is over.
Reusing an old (already rotated) cookie revokes that whole login session, except a
benign double refresh within ~10 seconds (two tabs), which succeeds.

### `POST /api/auth/logout` → 204
Revokes this session and clears the cookie. Always 204.

### `POST /api/auth/logout-all` → 204
Needs a Bearer token. Revokes every session of the user.

### `POST /api/auth/accept-invite` → 204
`{"token": "...", "new_password": "..."}`. Redeems an invite link and sets the
password. 400 `Invalid or expired token` for every failure. Rate limited per IP.

### `POST /api/auth/reset-password` → 204
Same body; redeems a reset link issued by an admin. Revokes all of the user's sessions.

There is **no registration** and **no self-service forgot-password** (no email).

## Current user

### `GET /api/me`
```json
{"id": "uuid", "email": "a@b.com", "username": "admin",
 "access_level": "super_admin", "capabilities": ["change_own_password", "..."]}
```
Always read fresh from the database. Use `capabilities` to decide what UI to show.

### `POST /api/me/password`
`{"current_password": "...", "new_password": "..."}` → 200 with a new access token
and a new refresh cookie. All other sessions are logged out. 400 if the current
password is wrong.

### `DELETE /api/me`
JSON body `{"current_password": "..."}` → 204, cookie cleared. 409 if you are the last
active super_admin.

## User administration (group_admin and up)

| Method & path | Notes |
|---|---|
| `GET /api/users?limit=50&offset=0` | Users you may manage (never yourself). |
| `POST /api/users` | `{"username","email","access_level"?}` → 201 `IssuedLinkResponse`. Creates a **pending** account. |
| `GET /api/users/{id}` | 404 if missing, 403 if you may not manage them. |
| `PATCH /api/users/{id}` | Any of `username`, `email`, `access_level`, `is_active`. Unknown fields → 422. |
| `DELETE /api/users/{id}` | 204. |
| `POST /api/users/{id}/invite` | New invite link for a **pending** user (old link stops working). |
| `POST /api/users/{id}/password-reset` | Reset link for an **active** user. |

`IssuedLinkResponse`: `{"user": {...}, "link": "https://host/accept-invite#token=...", "expires_at": "...Z"}`.
The link is a credential and is shown **once**; hand it to the user yourself.
Invite links last 48 hours, reset links 1 hour. At most 3 links per user per hour.

Role change or deactivation also revokes the target's sessions. 409 is returned when the
change would remove the last active super_admin.

### Permission matrix

| Actor ↓ / Target → | normal | group_admin | super_admin | self |
|---|---|---|---|---|
| **normal** | – | – | – | `/me` only |
| **group_admin** | manage, create | – | – | `/me` only |
| **super_admin** | manage, create | manage, create | manage, create | `/me` only |

"manage" = view, edit, deactivate, delete, issue links. "create" = create with that role
(assigning a role above your own is never possible). Admin endpoints exclude yourself, so
nobody changes their own role or deactivates themselves there.

Capability strings in `/api/me`: `change_own_password`, `delete_own_account`,
`create_users`, `manage_users`, `create_admins`, `manage_admins`,
`create_super_admins`, `manage_super_admins`.

## Health
`GET /api/health` → `{"status": "ok"}`.

---

## React integration guide

Description only; no frontend code is provided.

**Token handling**
1. Keep the access token **in memory only** (component/app state). Not `localStorage`,
   not `sessionStorage`. The refresh cookie is invisible to JavaScript by design.
2. Every request to `/api/...` must include credentials (the fetch option
   `credentials: "include"`, or the equivalent in your HTTP client) so the browser sends
   the cookie to the auth endpoints. With the proxy everything is same-origin, so the
   default usually works too; setting it explicitly keeps dev and prod identical.
3. Send `Authorization: Bearer <access_token>` on protected requests.

**Silent refresh on load.** The access token is lost on page reload. At app start, before
rendering protected routes, call `POST /api/auth/refresh` once. Success → store the new
token, then call `GET /api/me`. A 401 means "not logged in": show the login page. Show a
loading state while this runs, so users aren't flashed to the login screen.

**One shared refresh request.** If several requests get a 401 at once, they must all wait
on a **single** in-flight refresh call and then retry once with the new token. Do not fire
one refresh per failed request. (The server tolerates a 10-second overlap, but sharing the
request is cleaner and avoids false alarms.) If the refresh itself returns 401, clear the
in-memory state and go to login. Never loop.

**Route guards driven by `/api/me`.** After login or refresh, fetch `/api/me` and keep the
result in app state. Guard routes and show/hide controls from `capabilities`
(for example, show the user-admin screens only when `manage_users` is present). The server
re-checks everything, so the UI is convenience, not security. Re-fetch `/api/me` after
changing your own password and when you get a 403.

**Login.** Send a form-encoded body with `username` (email or username) and `password`.
Show one generic message for a 401; the API deliberately doesn't say which part was wrong.

**Logout.** Call `POST /api/auth/logout`, then discard the in-memory token and `/api/me`
state. "Log out everywhere" → `POST /api/auth/logout-all`.

**Invite and reset links.** The token is in the URL *fragment*:
`https://host/accept-invite#token=...` (and `/reset-password`). Read it from
`location.hash`, immediately remove it from the address bar (replace the history entry),
and submit it with the new password to `/api/auth/accept-invite` or
`/api/auth/reset-password`. On 204 send the user to login. Treat a 400 as "link invalid or
expired; ask an admin for a new one". Admin screens that receive an `IssuedLinkResponse`
should show the link once with a copy button and not store it.

**Delete account.** `DELETE /api/me` carries a JSON body. Make sure your HTTP client
actually sends bodies on DELETE. After 204, clear all state and go to login.

**Other behaviors to handle**
- 429: show "try again later" (honor `Retry-After`).
- 409 on user edits: show the message (duplicate username/email, or last super_admin).
- Changing your own password returns a new access token; replace the stored one.

**Dev setup (Vite).** Configure the dev server to proxy any path starting with `/api` to
`http://127.0.0.1:8000` (published by `compose.override.yaml`). The browser then sees one
origin, exactly like production behind nginx, and the cookie's `Path=/api/auth` works
unchanged. Keep `ALLOWED_ORIGINS` containing the dev page's origin
(`http://localhost:5173`) because the Origin check still runs. Without the proxy you
would need CORS and cross-origin cookies; avoid that.

**Production.** Build the app, put the output in `frontend/dist`, and let nginx serve it
and proxy `/api`. Use `COOKIE_SECURE=true` and set `ALLOWED_ORIGINS`/`FRONTEND_BASE_URL`
to the real HTTPS origin. nginx sets a strict CSP (`default-src 'self'`): avoid inline
scripts and third-party hosts, or relax the policy in `proxy/nginx.conf` deliberately.
