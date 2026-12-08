"""Test fixtures for the database foundation.

Tests run against a **real PostgreSQL** database supplied via
``SMARTOCR_TEST_DATABASE_URL``. There is no in-memory substitute: B-08's whole
point is that PostgreSQL semantics (constraints, transactions, locking) cannot
be verified by SQLite.

If the variable is absent the database tests are skipped with an explicit
reason. A skip is never reported as a pass.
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

BACKEND_DIR = Path(__file__).resolve().parents[1]


@pytest.fixture(scope="session")
def database_url() -> str:
    url = os.environ.get("SMARTOCR_TEST_DATABASE_URL", "").strip()
    if not url:
        pytest.skip(
            "SMARTOCR_TEST_DATABASE_URL is not set; PostgreSQL tests were not run. "
            "This is a skip, not a pass."
        )
    return url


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
    approved (B-04). It is dropped after each test.
    """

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

    try:
        yield
    finally:
        with engine.begin() as connection:
            connection.execute(text("DROP TABLE IF EXISTS _b02_probe"))


@pytest.fixture()
def alembic_config(database_url: str) -> Config:
    config = Config(str(BACKEND_DIR / "alembic.ini"))
    config.set_main_option("script_location", str(BACKEND_DIR / "alembic"))
    # ConfigParser interpolation: escape percent signs in the URL.
    config.set_main_option("sqlalchemy.url", database_url.replace("%", "%%"))
    return config


@pytest.fixture()
def migrated_engine(database_url: str, alembic_config: Config):
    """Run the real migrations, yield an engine, then downgrade to base.

    Each test starts from an empty schema; this is slow but proves the
    upgrade/downgrade path and prevents cross-test data leakage.
    """

    command.downgrade(alembic_config, "base")
    command.upgrade(alembic_config, "head")
    engine = create_db_engine(database_url, pool_size=2, max_overflow=0)
    try:
        yield engine
    finally:
        engine.dispose()
        command.downgrade(alembic_config, "base")
