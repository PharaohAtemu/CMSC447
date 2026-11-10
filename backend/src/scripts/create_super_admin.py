"""Bootstrap the first super_admin account.

Reads SUPER_ADMIN_EMAIL, SUPER_ADMIN_USERNAME and SUPER_ADMIN_PASSWORD from
the environment. There is no default password: if any variable is missing
the script refuses to run.

Idempotent: if ANY super_admin already exists, it changes nothing and exits 0,
so it is safe to re-run (or to leave in a deploy script).

Run it inside the api container, after migrations, with the password passed
through from your shell rather than typed on the command line:

    read -rs SUPER_ADMIN_PASSWORD && export SUPER_ADMIN_PASSWORD
    docker compose run --rm -w /app \
        -e SUPER_ADMIN_EMAIL=you@example.com \
        -e SUPER_ADMIN_USERNAME=admin \
        -e SUPER_ADMIN_PASSWORD \
        api python -m src.scripts.create_super_admin

The password is never printed or logged.
"""

import asyncio
import os
import sys

from pydantic import ValidationError
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError

from src.db.session import AsyncSessionLocal, engine
from src.models.user import AccessLevel, User
from src.schemas.user import UserCreate
from src.services.auth_service import create_user


async def _bootstrap(email: str, username: str, password: str) -> int:
    """Validate input, then create the super_admin unless one exists. Returns an exit code."""
    try:
        user_in = UserCreate(username=username, email=email, password=password)
    except ValidationError as exc:
        # Print only the field and message: str(exc) would echo the password.
        for err in exc.errors():
            field = ".".join(str(part) for part in err["loc"])
            print(f"Invalid {field}: {err['msg']}", file=sys.stderr)
        return 1

    try:
        async with AsyncSessionLocal() as db:
            existing = await db.execute(
                select(User.id)
                .where(User.access_level == AccessLevel.SUPER_ADMIN)
                .limit(1)
            )
            if existing.first() is not None:
                print("A super_admin already exists; nothing to do.")
                return 0

            user = await create_user(db, user_in, access_level=AccessLevel.SUPER_ADMIN)
            print(f"Created super_admin '{user.username}' ({user.email}).")
            return 0
    except IntegrityError:
        # Generic message on purpose: the raw error would include SQL parameters.
        print("A user with that email or username already exists.", file=sys.stderr)
        return 1
    finally:
        await engine.dispose()


def main() -> int:
    email = os.environ.get("SUPER_ADMIN_EMAIL", "")
    username = os.environ.get("SUPER_ADMIN_USERNAME", "")
    password = os.environ.get("SUPER_ADMIN_PASSWORD", "")

    missing = [
        name
        for name, value in (
            ("SUPER_ADMIN_EMAIL", email),
            ("SUPER_ADMIN_USERNAME", username),
            ("SUPER_ADMIN_PASSWORD", password),
        )
        if not value
    ]
    if missing:
        print(
            f"Missing required environment variables: {', '.join(missing)}",
            file=sys.stderr,
        )
        return 1

    return asyncio.run(_bootstrap(email, username, password))


if __name__ == "__main__":
    sys.exit(main())
