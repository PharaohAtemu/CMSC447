"""Time helpers.

MySQL DATETIME columns store no timezone and the driver hands back *naive*
datetimes, so the whole app writes and compares naive UTC. Always use
`utcnow()` instead of `datetime.now()` / `datetime.utcnow()` for anything that
touches the database; mixing naive and aware values raises TypeError.
"""

from datetime import UTC, datetime


def utcnow() -> datetime:
    """Current UTC time as a naive datetime."""
    return datetime.now(UTC).replace(tzinfo=None)
