"""B02 acceptance tests: engine factory and scoped session lifecycle.

Expected results are recorded in
``docs/09-implementation/backend/B02-db-session-2026-12-07.md``.
"""

from __future__ import annotations

import importlib

import pytest
from sqlalchemy import Column, MetaData, Table, Text, text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.engine import Engine

from app.db import session as session_module
from app.db.session import (
    check_database_connection,
    create_db_engine,
    create_session_factory,
    session_scope,
)

pytestmark = pytest.mark.db


def test_engine_rejects_non_postgresql_url() -> None:
    with pytest.raises(ValueError, match="requires PostgreSQL"):
        create_db_engine("sqlite:///smartocr.db")


def test_no_module_level_engine_or_session() -> None:
    """B02: sessions must be created by a factory, never a shared global."""

    module = importlib.reload(session_module)
    assert not isinstance(getattr(module, "engine", None), Engine)
    assert getattr(module, "engine", None) is None
    assert getattr(module, "SessionLocal", None) is None


def test_khmer_works_in_a_database_without_utf8(engine: Engine) -> None:
    """``initdb`` makes a SQL_ASCII database on a computer without a language setting."""

    name = "smartocr_ascii_test"
    with engine.connect().execution_options(isolation_level="AUTOCOMMIT") as admin:
        admin.execute(text(f"CREATE DATABASE {name} ENCODING 'SQL_ASCII' TEMPLATE template0"))
        ascii_engine = create_db_engine(engine.url.set(database=name).render_as_string(hide_password=False))
        try:
            with ascii_engine.begin() as connection:
                connection.execute(text("CREATE TABLE t (plain text, data jsonb)"))
                table = Table("t", MetaData(), Column("plain", Text), Column("data", JSONB))
                connection.execute(table.insert().values(plain="ខ្មែរ", data={"text": "ខ្មែរ"}))
                assert connection.execute(table.select()).one() == ("ខ្មែរ", {"text": "ខ្មែរ"})
        finally:
            ascii_engine.dispose()
            admin.execute(text(f"DROP DATABASE {name}"))


def test_connection_check(engine: Engine) -> None:
    check_database_connection(engine)


def test_commit_persists(engine: Engine, probe_table: None) -> None:
    factory = create_session_factory(engine)

    with session_scope(factory) as session:
        session.execute(text("INSERT INTO _b02_probe (id, value) VALUES (1, 'kept')"))

    with engine.connect() as connection:
        row = connection.execute(text("SELECT value FROM _b02_probe WHERE id = 1")).one()
    assert row.value == "kept"


def test_exception_rolls_back(engine: Engine, probe_table: None) -> None:
    factory = create_session_factory(engine)

    class Boom(RuntimeError):
        pass

    with pytest.raises(Boom):
        with session_scope(factory) as session:
            session.execute(text("INSERT INTO _b02_probe (id, value) VALUES (2, 'discarded')"))
            raise Boom("simulated service failure")

    with engine.connect() as connection:
        count = connection.execute(text("SELECT count(*) FROM _b02_probe WHERE id = 2")).scalar_one()
    assert count == 0


def test_sessions_are_independent(engine: Engine, probe_table: None) -> None:
    """Two units of work must not share identity or an open transaction."""

    factory = create_session_factory(engine)

    with session_scope(factory) as first:
        assert first.is_active
        first.execute(text("INSERT INTO _b02_probe (id, value) VALUES (3, 'first')"))

    with session_scope(factory) as second:
        assert second is not first
        assert second.is_active
        second.execute(text("INSERT INTO _b02_probe (id, value) VALUES (4, 'second')"))

    with engine.connect() as connection:
        values = connection.execute(
            text("SELECT value FROM _b02_probe WHERE id IN (3, 4) ORDER BY id")
        ).scalars().all()
    assert values == ["first", "second"]


def test_session_scope_can_be_read_only(engine: Engine, probe_table: None) -> None:
    """commit_on_success=False discards writes without leaking a transaction."""

    factory = create_session_factory(engine)

    with session_scope(factory, commit_on_success=False) as session:
        session.execute(text("INSERT INTO _b02_probe (id, value) VALUES (5, 'uncommitted')"))

    with engine.connect() as connection:
        count = connection.execute(text("SELECT count(*) FROM _b02_probe WHERE id = 5")).scalar_one()
    assert count == 0
