"""Declarative base and constraint naming conventions.

A deterministic naming convention is required *before* the first migration:
without it Alembic cannot reliably name/drop constraints, and later migrations
become guesswork. The convention keys are the SQLAlchemy defaults documented at
https://docs.sqlalchemy.org/en/20/core/metadata.html#sqlalchemy.schema.MetaData
"""

from __future__ import annotations

from sqlalchemy import MetaData
from sqlalchemy.orm import DeclarativeBase

NAMING_CONVENTION: dict[str, str] = {
    "ix": "ix_%(table_name)s_%(column_0_N_name)s",
    "uq": "uq_%(table_name)s_%(column_0_N_name)s",
    "ck": "ck_%(table_name)s_%(constraint_name)s",
    "fk": "fk_%(table_name)s_%(column_0_N_name)s_%(referred_table_name)s",
    "pk": "pk_%(table_name)s",
}


class Base(DeclarativeBase):
    """Base class for all ORM models.

    No models are declared yet: the physical schema awaits approval (B-04).
    This class exists so that B-02 can be tested and B-03 can start cleanly.
    """

    metadata = MetaData(naming_convention=NAMING_CONVENTION)
