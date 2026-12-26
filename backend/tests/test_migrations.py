"""B03/B04 migration tests: upgrade from empty, revision check, drift, downgrade.

Run against a disposable PostgreSQL (SMARTOCR_TEST_DATABASE_URL). Skips when no
database is configured; a skip is not a pass.
"""

from __future__ import annotations

import pytest
from alembic import command
from alembic.config import Config
from alembic.runtime.migration import MigrationContext
from alembic.script import ScriptDirectory
from sqlalchemy import inspect
from sqlalchemy.engine import Engine

pytestmark = pytest.mark.db

CORE_TABLES = {
    "accounts",
    "users",
    "roles",
    "role_permissions",
    "memberships",
    "folders",
    "documents",
    "document_pages",
    "ocr_jobs",
    "ocr_job_attempts",
    "page_results",
    "object_deletions",
    "user_profiles",
    "user_preferences",
    "password_credentials",
    "user_sessions",
    "login_events",
    "email_changes",
    "audit_events",
    "extraction_corrections",
    "api_keys",
    "usage_events",
    "assistant_threads",
    "assistant_messages",
    "password_resets",
    "shared_settings",
}


def test_upgrade_from_empty_creates_core_tables(migrated_engine: Engine) -> None:
    tables = set(inspect(migrated_engine).get_table_names())
    assert CORE_TABLES <= tables
    assert tables == CORE_TABLES | {"alembic_version"}


def test_single_head_and_current_revision(migrated_engine: Engine, alembic_config: Config) -> None:
    script = ScriptDirectory.from_config(alembic_config)
    assert len(script.get_heads()) == 1

    with migrated_engine.connect() as connection:
        current = MigrationContext.configure(connection).get_current_revision()
    assert current == script.get_current_head()


def test_no_autogenerate_drift(migrated_engine: Engine, alembic_config: Config) -> None:
    """ORM metadata and applied DDL must agree (B03.06)."""

    command.check(alembic_config)


def test_downgrade_base_then_upgrade(migrated_engine: Engine, alembic_config: Config) -> None:
    command.downgrade(alembic_config, "base")
    assert set(inspect(migrated_engine).get_table_names()) == {"alembic_version"}

    command.upgrade(alembic_config, "head")
    assert CORE_TABLES <= set(inspect(migrated_engine).get_table_names())
