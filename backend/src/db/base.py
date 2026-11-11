"""Shared SQLAlchemy declarative base.

Every ORM model (src/models/*.py) should inherit from this `Base` so they
all register into the same `Base.metadata` -- that's what main.py's
`create_all` (and any future Alembic setup) uses to discover every table.
"""

from sqlalchemy.orm import DeclarativeBase


class Base(DeclarativeBase):
    pass
