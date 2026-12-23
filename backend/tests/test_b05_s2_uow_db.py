"""B05-S2 database tests: UnitOfWork against a real, disposable PostgreSQL.

Spec: docs/09-implementation/backend/B05-S2-unit-of-work-2026-12-14.md
AI-written under DEC-20. Uses the B02 probe table (not a domain model) under
the B04-R01 guard.
"""

from __future__ import annotations

import pytest
from sqlalchemy import text
from sqlalchemy.engine import Engine

from app.db.session import create_session_factory
from app.db.uow import UnitOfWork, UnitOfWorkError

pytestmark = pytest.mark.db


def _values(engine: Engine) -> list[str]:
    with engine.connect() as connection:
        return list(
            connection.execute(text("SELECT value FROM _b02_probe ORDER BY id")).scalars()
        )


def test_s2_db_01_clean_exit_commits(engine: Engine, probe_table: None) -> None:
    with UnitOfWork(create_session_factory(engine)) as uow:
        uow.session.execute(text("INSERT INTO _b02_probe (id, value) VALUES (1, 'kept')"))
    assert _values(engine) == ["kept"]


def test_s2_db_02_exception_leaves_no_row(engine: Engine, probe_table: None) -> None:
    with pytest.raises(RuntimeError):
        with UnitOfWork(create_session_factory(engine)) as uow:
            uow.session.execute(text("INSERT INTO _b02_probe (id, value) VALUES (1, 'a')"))
            uow.session.execute(text("INSERT INTO _b02_probe (id, value) VALUES (2, 'b')"))
            raise RuntimeError("fails after two writes")
    assert _values(engine) == []


def test_s2_db_03_refused_nesting_discards_the_outer_writes(
    engine: Engine, probe_table: None
) -> None:
    factory = create_session_factory(engine)
    with pytest.raises(UnitOfWorkError):
        with UnitOfWork(factory) as outer:
            outer.session.execute(text("INSERT INTO _b02_probe (id, value) VALUES (1, 'outer')"))
            with UnitOfWork(factory):
                pass  # pragma: no cover - never reached
    assert _values(engine) == []


def test_s2_db_04_connection_is_returned_to_the_pool(engine: Engine, probe_table: None) -> None:
    factory = create_session_factory(engine)
    with UnitOfWork(factory) as uow:
        uow.session.execute(text("SELECT 1"))
        assert engine.pool.checkedout() == 1
    assert engine.pool.checkedout() == 0

    with pytest.raises(RuntimeError):
        with UnitOfWork(factory) as uow:
            uow.session.execute(text("SELECT 1"))
            raise RuntimeError
    assert engine.pool.checkedout() == 0


def test_s2_db_05_sequential_units_are_independent_transactions(
    engine: Engine, probe_table: None
) -> None:
    """The saga pattern: step 1 commits, step 2 fails; step 1 stays durable."""
    factory = create_session_factory(engine)
    with UnitOfWork(factory) as first:
        first.session.execute(text("INSERT INTO _b02_probe (id, value) VALUES (1, 'step1')"))
    with pytest.raises(RuntimeError):
        with UnitOfWork(factory) as second:
            second.session.execute(text("INSERT INTO _b02_probe (id, value) VALUES (2, 'step2')"))
            raise RuntimeError("remote call failed")
    assert _values(engine) == ["step1"]


def test_s2_db_06_constraint_violation_rolls_back_the_whole_unit(
    engine: Engine, probe_table: None
) -> None:
    from sqlalchemy.exc import IntegrityError

    with pytest.raises(IntegrityError):
        with UnitOfWork(create_session_factory(engine)) as uow:
            uow.session.execute(text("INSERT INTO _b02_probe (id, value) VALUES (1, 'first')"))
            uow.session.execute(text("INSERT INTO _b02_probe (id, value) VALUES (1, 'dup')"))
    assert _values(engine) == []
