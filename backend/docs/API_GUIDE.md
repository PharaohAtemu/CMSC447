# API Guide

Base URL: wherever you run the app (e.g. `http://localhost:8000`). Interactive docs are auto-generated at `/docs` (Swagger) and `/redoc`.

## Endpoints

### `POST /auth/register`

Create a new account. `access_level` always starts at `normal` — clients cannot set it.

Request (JSON):
```json
{ "username": "jdoe", "email": "jdoe@example.com", "password": "at-least-8-chars" }
```

Response `201`:
```json
{ "id": "3f1b6f2e-...-uuid", "username": "jdoe", "email": "jdoe@example.com", "access_level": "normal" }
```

Errors: `400` if the username is already taken. (A duplicate email currently raises an unhandled DB error — see README "Security notes".)

### `POST /auth/login`

Exchange credentials for a token pair. **Form-encoded** (`application/x-www-form-urlencoded`), not JSON — fields `username` and `password`. This is the OAuth2 password-grant shape FastAPI's `OAuth2PasswordRequestForm` expects.

Response `200`:
```json
{ "access_token": "...", "refresh_token": "...", "token_type": "bearer" }
```

Errors: `401` on bad credentials. Unknown username and wrong password return the identical error, on purpose, so the response can't be used to enumerate valid usernames.

### `POST /auth/refresh`

Get a new token pair from a still-valid refresh token.

Request (JSON):
```json
{ "refresh_token": "..." }
```

Response: same shape as `/auth/login`. Errors: `401` if the token is expired, malformed, or not actually a refresh token.

### `GET /health`

Liveness check, no auth required. Returns `{"status": "ok"}`.

### Protected routes (the pattern for anything added later)

Any route declared with `Depends(get_current_user)` requires:
```
Authorization: Bearer <access_token>
```
Missing/expired/invalid → `401`. A route additionally using `Depends(require_access_level(...))` also returns `403` if the caller's `access_level` is below the required minimum.

---

## Frontend integration guide (React)

This section is a description of the intended flow only — no frontend code is included here, per your request. Implement it with whatever state management your app already uses.

1. **Sign up** — send the registration form as JSON to `/auth/register`. On success, either send the user straight into the login flow below, or prompt them to log in.
2. **Log in** — submit the login form as `application/x-www-form-urlencoded` (not JSON) to `/auth/login`. On success you receive `access_token` and `refresh_token`.
3. **Storing tokens**:
   - Keep the **access token** in memory (app state), not `localStorage` — that limits how much an XSS bug could expose.
   - The **refresh token** is more sensitive since it's long-lived. This backend currently returns it in the JSON response body rather than as an httpOnly cookie, so if you keep that shape, store it with the same care as the access token. Moving refresh-token delivery to an httpOnly, secure cookie is a stronger option to consider later.
4. **Authenticated requests** — attach `Authorization: Bearer <access_token>` to every call to a protected endpoint.
5. **Handling expiry** — when a request comes back `401`, call `/auth/refresh` with the stored refresh token, then retry the original request once with the new access token. If the refresh call itself returns `401`, treat the session as over and route the user back to login.
6. **Logout** — since tokens are stateless right now, logging out client-side just means discarding both tokens from app state. (If server-side refresh-token revocation gets added per the README's security notes, logout should also call a revocation endpoint so the discarded refresh token can't be reused by anyone who captured it.)
7. **Role-based UI** — there is currently no endpoint that returns the logged-in user's `access_level` after login; it isn't in the JWT payload either. Until a `/users/me`-style endpoint (or an extra token claim) is added, the frontend has no reliable way to conditionally show admin-only UI. Flag this as a blocker if role-based screens are needed soon.
