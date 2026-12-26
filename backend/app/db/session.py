"""Explicit database engine and session lifecycle (B02).

Design constraints from the roadmap:

* B02: "no implicit global mutable session". This module therefore exposes
  *factories* only. It never creates a module-level ``Engine`` or ``Session``,
  and never commits behind a caller's back except in the documented
  ``session_scope`` unit-of-work helper.
* Transactions have one explicit boundary. Repositories must not call
  ``commit()``; the caller (service layer, B05) owns the unit of work.
* Failures roll back and always close the connection, so a leaked session
  cannot keep serving the next request.

The engine is intentionally synchronous (psycopg2) for the first foundation
slice. Whether the API layer becomes async is part of B01/B02 agreement with
Kimheang and is recorded as unresolved; this module does not decide it.
"""

from __future__ import annotations

import json
import logging
from collections.abc import Iterator
from contextlib import contextmanager
from functools import partial

from sqlalchemy import create_engine, text
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session, sessionmaker

logger = logging.getLogger(__name__)

_POSTGRES_PREFIXES = ("postgresql", "postgresql+psycopg2", "postgresql+psycopg")


def create_db_engine(
    database_url: str,
    *,
    echo: bool = False,
    pool_size: int = 5,
    max_overflow: int = 5,
    pool_timeout: int = 30,
    pool_recycle: int = 1800,
) -> Engine:
    """Create a PostgreSQL engine with explicit, bounded pooling.

    Raises ``ValueError`` for any non-PostgreSQL URL instead of falling back to
    SQLite: the project depends on PostgreSQL semantics (partial indexes, JSONB,
    ``FOR UPDATE SKIP LOCKED``, TIMESTAMPTZ) and a silent fallback would make
    tests pass while production behaviour differs.
    """

    if not database_url.startswith(_POSTGRES_PREFIXES):
        raise ValueError(
            f"Unsupported database URL {database_url.split(':', 1)[0]!r}: "
            "the SmartOCR backend requires PostgreSQL."
        )

    return create_engine(
        database_url,
        echo=echo,
        pool_pre_ping=True,
        pool_size=pool_size,
        max_overflow=max_overflow,
        pool_timeout=pool_timeout,
        pool_recycle=pool_recycle,
        # Khmer text must also work in a database that was created without UTF-8
        # (SQL_ASCII, which initdb chooses on a computer without a language setting).
        connect_args={"client_encoding": "utf8"},
        json_serializer=partial(json.dumps, ensure_ascii=False),
    )


def create_session_factory(engine: Engine) -> sessionmaker[Session]:
    """Return a session factory bound to ``engine``.

    ``expire_on_commit=False`` keeps already-loaded, committed objects readable
    so the service layer can build response DTOs without an implicit reload.
    Services must still not rely on lazy loading after the session closes.
    """

    return sessionmaker(
        bind=engine,
        class_=Session,
        autoflush=False,
        expire_on_commit=False,
    )


@contextmanager
def session_scope(
    session_factory: sessionmaker[Session],
    *,
    commit_on_success: bool = True,
) -> Iterator[Session]:
    """One unit of work: yield a session, commit or roll back, always close.

    Usage::

        with session_scope(factory) as session:
            session.add(...)

    Exceptions propagate after the rollback; callers must map domain errors.
    """

    session = session_factory()
    try:
        yield session
        if commit_on_success:
            session.commit()
    except BaseException:
        # BaseException (not Exception) so KeyboardInterrupt/SystemExit also
        # release the transaction instead of leaving it idle in transaction.
        session.rollback()
        if commit_on_success:
            logger.debug("db_session_rolled_back")
        raise
    finally:
        session.close()


def check_database_connection(engine: Engine) -> None:
    """Raise if the database is unreachable.

    Intended for startup/readiness checks only; it deliberately does not mutate
    anything.
    """

    with engine.connect() as connection:
        connection.execute(text("SELECT 1"))
