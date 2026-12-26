"""B04 / DEF-B04-03: stepped (intermediate) downgrade and non-empty upgrade.

The older migration test only goes ``head -> base -> head``. Dropping everything
at once hides a broken intermediate ``downgrade()`` (wrong drop order, a
forgotten index/type/function, an altered column not restored). T-B04-28 closes
that gap with two tests:

* ``test_each_step_restores_the_catalog_of_that_revision`` — climbs one revision
  at a time recording a full catalog fingerprint per revision, then walks down
  one revision at a time and back up, asserting that every arrival at a revision
  reproduces that revision's fingerprint exactly (this includes
  ``head -> 0002 -> head``).
* ``test_upgrade_and_downgrade_preserve_existing_rows`` — inserts rows at
  revision ``0002``, upgrades to head, uses the pre-existing rows from a new
  table, then downgrades to ``0002`` and checks the original rows survived.

Scope: tests only. No revision, model or ``env.py`` is changed; the B04-R01
guard (``conftest._resolve_database_url``) validates the target before any of
the destructive operations below. Run against a disposable PostgreSQL
(SMARTOCR_TEST_DATABASE_URL); a skip is not a pass.
"""

from __future__ import annotations

import uuid

import pytest
from alembic import command
from alembic.config import Config
from alembic.script import ScriptDirectory
from sqlalchemy import text
from sqlalchemy.engine import Connection, Engine

pytestmark = pytest.mark.db

BASE = "base"

# Catalog fingerprint queries, all restricted to the ``public`` schema.
# OIDs differ after a drop/re-create, so only names and printed definitions
# are compared.
_FINGERPRINT_QUERIES: dict[str, str] = {
    "relations": (
        "SELECT c.relname, c.relkind::text FROM pg_catalog.pg_class c "
        "WHERE c.relnamespace = 'public'::pg_catalog.regnamespace"
    ),
    "columns": (
        "SELECT c.relname, a.attname, pg_catalog.format_type(a.atttypid, a.atttypmod), "
        "  a.attnotnull::text, "
        "  COALESCE(pg_catalog.pg_get_expr(d.adbin, d.adrelid), '') "
        "FROM pg_catalog.pg_attribute a "
        "JOIN pg_catalog.pg_class c ON c.oid = a.attrelid "
        "LEFT JOIN pg_catalog.pg_attrdef d ON d.adrelid = a.attrelid AND d.adnum = a.attnum "
        "WHERE c.relnamespace = 'public'::pg_catalog.regnamespace "
        "  AND c.relkind IN ('r', 'p') AND a.attnum > 0 AND NOT a.attisdropped"
    ),
    "constraints": (
        "SELECT c.relname, con.conname, pg_catalog.pg_get_constraintdef(con.oid) "
        "FROM pg_catalog.pg_constraint con "
        "JOIN pg_catalog.pg_class c ON c.oid = con.conrelid "
        "WHERE con.connamespace = 'public'::pg_catalog.regnamespace"
    ),
    "indexes": (
        "SELECT ic.relname, pg_catalog.pg_get_indexdef(i.indexrelid) "
        "FROM pg_catalog.pg_index i "
        "JOIN pg_catalog.pg_class ic ON ic.oid = i.indexrelid "
        "WHERE ic.relnamespace = 'public'::pg_catalog.regnamespace"
    ),
    # Stand-alone types (enums, domains, free composite types); the implicit
    # row type of every table is excluded via typrelid / relkind.
    "types": (
        "SELECT t.typname, t.typtype::text FROM pg_catalog.pg_type t "
        "LEFT JOIN pg_catalog.pg_class c ON c.oid = t.typrelid "
        "WHERE t.typnamespace = 'public'::pg_catalog.regnamespace "
        "  AND t.typelem = 0 AND (t.typrelid = 0 OR c.relkind = 'c')"
    ),
    "functions": (
        "SELECT p.proname, pg_catalog.pg_get_function_identity_arguments(p.oid) "
        "FROM pg_catalog.pg_proc p "
        "WHERE p.pronamespace = 'public'::pg_catalog.regnamespace"
    ),
    "triggers": (
        "SELECT c.relname, tg.tgname FROM pg_catalog.pg_trigger tg "
        "JOIN pg_catalog.pg_class c ON c.oid = tg.tgrelid "
        "WHERE c.relnamespace = 'public'::pg_catalog.regnamespace AND NOT tg.tgisinternal"
    ),
}


def _fingerprint(engine: Engine) -> dict[str, frozenset[tuple[str, ...]]]:
    with engine.connect() as connection:
        return {
            key: frozenset(tuple(row) for row in connection.execute(text(query)))
            for key, query in _FINGERPRINT_QUERIES.items()
        }


def _current_revision(connection: Connection) -> str | None:
    exists = connection.execute(text("SELECT to_regclass('public.alembic_version')")).scalar()
    if exists is None:
        return None
    return connection.execute(text("SELECT version_num FROM alembic_version")).scalar()


def _assert_at(engine: Engine, revision: str) -> None:
    with engine.connect() as connection:
        actual = _current_revision(connection)
    assert actual == (None if revision == BASE else revision)


def _diff(expected: dict, actual: dict) -> str:
    lines = []
    for key in expected:
        missing = sorted(expected[key] - actual[key])
        extra = sorted(actual[key] - expected[key])
        if missing:
            lines.append(f"{key} missing: {missing}")
        if extra:
            lines.append(f"{key} unexpected: {extra}")
    return "\n".join(lines)


def _revisions_in_order(alembic_config: Config) -> list[str]:
    script = ScriptDirectory.from_config(alembic_config)
    return [rev.revision for rev in reversed(list(script.walk_revisions(BASE, "heads")))]


def test_revision_chain_is_linear(alembic_config: Config) -> None:
    """Precondition for stepping: one head, one base, no branches."""
    revisions = _revisions_in_order(alembic_config)
    assert revisions == ["0001", "0002", "0003", "0004", "0005", "0006", "0007", "0008"]


def test_each_step_restores_the_catalog_of_that_revision(
    migrated_engine: Engine, alembic_config: Config
) -> None:
    revisions = _revisions_in_order(alembic_config)
    path = [BASE, *revisions]

    command.downgrade(alembic_config, BASE)
    _assert_at(migrated_engine, BASE)
    expected = {BASE: _fingerprint(migrated_engine)}

    # Climb one step at a time and record each revision's fingerprint.
    for revision in revisions:
        command.upgrade(alembic_config, revision)
        _assert_at(migrated_engine, revision)
        expected[revision] = _fingerprint(migrated_engine)

    # Each revision must actually change the catalog, or the check is vacuous.
    for lower, upper in zip(path, path[1:]):
        assert expected[lower] != expected[upper], f"{upper} added nothing over {lower}"

    # Walk down one step at a time (head -> 0002 -> 0001 -> base) ...
    for target in reversed(path[:-1]):
        command.downgrade(alembic_config, "-1")
        _assert_at(migrated_engine, target)
        actual = _fingerprint(migrated_engine)
        assert actual == expected[target], f"downgrade to {target}:\n" + _diff(expected[target], actual)

    # ... and back up one step at a time (base -> 0001 -> 0002 -> head).
    for target in path[1:]:
        command.upgrade(alembic_config, "+1")
        _assert_at(migrated_engine, target)
        actual = _fingerprint(migrated_engine)
        assert actual == expected[target], f"re-upgrade to {target}:\n" + _diff(expected[target], actual)


def test_upgrade_and_downgrade_preserve_existing_rows(
    migrated_engine: Engine, alembic_config: Config
) -> None:
    """Non-empty upgrade 0002 -> head and non-empty downgrade head -> 0002.

    Raw SQL on purpose: the ORM models describe head, not revision 0002.
    """

    command.downgrade(alembic_config, "0002")
    _assert_at(migrated_engine, "0002")

    account_id, user_id, document_id = uuid.uuid4(), uuid.uuid4(), uuid.uuid4()
    with migrated_engine.begin() as connection:
        connection.execute(
            text("INSERT INTO accounts (id, name) VALUES (:id, 'Pre-existing account')"),
            {"id": account_id},
        )
        connection.execute(
            text(
                "INSERT INTO users (id, oidc_subject, email, display_name) "
                "VALUES (:id, 'sub-pre', 'pre@example.com', 'Pre User')"
            ),
            {"id": user_id},
        )
        connection.execute(
            text(
                "INSERT INTO documents (id, account_id, owner_user_id, name, mime_type, "
                "  size_bytes, content_sha256, source, storage_key) "
                "VALUES (:id, :account, :owner, 'pre.pdf', 'application/pdf', 2048, "
                "  :sha, 'upload', :key)"
            ),
            {
                "id": document_id,
                "account": account_id,
                "owner": user_id,
                "sha": "b" * 64,
                "key": f"{account_id}/objects/{uuid.uuid4().hex}",
            },
        )
        connection.execute(
            text(
                "INSERT INTO document_pages (document_id, account_id, page_number) "
                "VALUES (:doc, :account, 1), (:doc, :account, 2)"
            ),
            {"doc": document_id, "account": account_id},
        )

    def snapshot_0002_rows() -> dict[str, list[tuple]]:
        with migrated_engine.connect() as connection:
            return {
                "accounts": connection.execute(text("SELECT id, name FROM accounts")).all(),
                "users": connection.execute(text("SELECT id, email FROM users")).all(),
                "documents": connection.execute(
                    text("SELECT id, account_id, name, size_bytes FROM documents")
                ).all(),
                "document_pages": connection.execute(
                    text("SELECT document_id, page_number FROM document_pages ORDER BY page_number")
                ).all(),
            }

    before = snapshot_0002_rows()

    # Upgrade a database that already holds data.
    command.upgrade(alembic_config, "head")
    _assert_at(migrated_engine, "0008")
    assert snapshot_0002_rows() == before

    # The new revision's tables accept rows referencing pre-existing data,
    # including the composite tenant FK (document_id, account_id).
    with migrated_engine.begin() as connection:
        connection.execute(
            text(
                "INSERT INTO ocr_jobs (id, account_id, document_id, idempotency_key) "
                "VALUES (:id, :account, :doc, :key)"
            ),
            {"id": uuid.uuid4(), "account": account_id, "doc": document_id, "key": uuid.uuid4().hex},
        )
        assert connection.execute(text("SELECT count(*) FROM ocr_jobs")).scalar() == 1

    # Downgrade with rows in both the dropped and the surviving revisions.
    command.downgrade(alembic_config, "0002")
    _assert_at(migrated_engine, "0002")
    assert snapshot_0002_rows() == before
    with migrated_engine.connect() as connection:
        assert connection.execute(text("SELECT to_regclass('public.ocr_jobs')")).scalar() is None
