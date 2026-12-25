"""Test fixtures for the database foundation.

Tests run against a **real PostgreSQL** database supplied via
``SMARTOCR_TEST_DATABASE_URL``. There is no in-memory substitute: B-08's whole
point is that PostgreSQL semantics (constraints, transactions, locking) cannot
be verified by SQLite.

If the variable is absent the database tests are skipped with an explicit
reason. A skip is never reported as a pass.

If the variable **is** set, the B04-R01 guard must pass first
(``db_guard.authorize`` + ``db_guard.verify_identity``): the suite executes
``alembic downgrade base`` before and after every database test, so the target
must be an explicitly authorized, operator-provisioned disposable database.
A set-but-dangerous target is a failure (``pytest.fail``), never a skip.
"""

from __future__ import annotations

import os
from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config
from sqlalchemy import text
from sqlalchemy.engine import Engine

from app.db.session import create_db_engine
from db_guard import UnsafeTestDatabaseError, authorize, verify_identity

BACKEND_DIR = Path(__file__).resolve().parents[1]


def _env_flag(name: str) -> bool:
    """True only when the variable equals 'yes' (case-insensitive, trimmed)."""
    return os.environ.get(name, "").strip().lower() == "yes"


def _resolve_database_url() -> str:
    """The B04-R01 choke point: validate the target before anything destructive.

    Returns the validated URL string. Skips (unchanged behaviour) when the
    variable is unset; fails closed via ``pytest.fail`` when a set target does
    not pass all four guard layers (``db_guard`` raises
    ``UnsafeTestDatabaseError`` with the masked target and the refusal
    reason). Extracted as a plain function because pytest 9 rejects direct
    fixture calls; the session-scoped fixture below is the only entry point
    used by the suite.
    """
    raw = os.environ.get("SMARTOCR_TEST_DATABASE_URL", "").strip()
    if not raw:
        pytest.skip(
            "SMARTOCR_TEST_DATABASE_URL is not set; PostgreSQL tests were not run. "
            "This is a skip, not a pass."
        )
    try:
        target = authorize(raw, os.environ.get("SMARTOCR_TEST_ALLOW_DESTRUCTIVE"))
        probe = create_db_engine(raw, pool_size=1, max_overflow=0)
        try:
            verify_identity(
                probe,
                target,
                allow_remote=_env_flag("SMARTOCR_TEST_ALLOW_REMOTE_SERVER"),
            )
        finally:
            probe.dispose()
    except UnsafeTestDatabaseError as exc:
        pytest.fail(str(exc), pytrace=False)
    return raw


@pytest.fixture(scope="session")
def database_url() -> str:
    return _resolve_database_url()


@pytest.fixture()
def engine(database_url: str) -> Engine:
    engine = create_db_engine(database_url, pool_size=1, max_overflow=0)
    try:
        yield engine
    finally:
        engine.dispose()


@pytest.fixture()
def probe_table(engine: Engine):
    """A throwaway table, not a domain model.

    It exists only to prove commit/rollback behaviour before the real schema is
    approved (B-04). It is dropped after each test — but only if the fixture
    actually reached the point where the table exists (B04-R01).
    """

    validated = False
    try:
        with engine.begin() as connection:
            connection.execute(
                text(
                    "CREATE TABLE IF NOT EXISTS _b02_probe ("
                    "  id integer PRIMARY KEY,"
                    "  value text NOT NULL"
                    ")"
                )
            )
            connection.execute(text("DELETE FROM _b02_probe"))
        validated = True
        yield
    finally:
        if validated:
            with engine.begin() as connection:
                connection.execute(text("DROP TABLE IF EXISTS _b02_probe"))


def _build_alembic_config(database_url: str) -> Config:
    config = Config(str(BACKEND_DIR / "alembic.ini"))
    config.set_main_option("script_location", str(BACKEND_DIR / "alembic"))
    # ConfigParser interpolation: escape percent signs in the URL.
    config.set_main_option("sqlalchemy.url", database_url.replace("%", "%%"))
    # B04-R01 target binding: the validated fixture value is asserted into the
    # option, so alembic/env.py's DATABASE_URL fallback is unreachable in tests.
    assert config.get_main_option("sqlalchemy.url"), "sqlalchemy.url must be non-empty"
    return config


@pytest.fixture()
def alembic_config(database_url: str) -> Config:
    return _build_alembic_config(database_url)


@pytest.fixture()
def migrated_engine(database_url: str, alembic_config: Config):
    """Run the real migrations, yield an engine, then downgrade to base.

    Each test starts from an empty schema; this is slow but proves the
    upgrade/downgrade path and prevents cross-test data leakage.

    B04-R01: the teardown downgrade runs only if the setup completed
    (``validated``), and the whole fixture can only start after the
    ``database_url`` guard passed — so no destructive operation can run
    against a target that was not validated first.
    """

    validated = False
    engine: Engine | None = None
    try:
        command.downgrade(alembic_config, "base")
        command.upgrade(alembic_config, "head")
        validated = True
        engine = create_db_engine(database_url, pool_size=2, max_overflow=0)
        yield engine
    finally:
        if engine is not None:
            engine.dispose()
        if validated:
            command.downgrade(alembic_config, "base")


@pytest.fixture()
def api(migrated_engine: Engine, database_url: str, tmp_path: Path):
    """The HTTP API on the disposable database, with files in a temporary folder."""
    from tests.api_client import Api

    running = Api(migrated_engine, database_url, tmp_path)
    try:
        yield running
    finally:
        running.close()
