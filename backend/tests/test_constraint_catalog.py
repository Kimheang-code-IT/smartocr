"""B04-R02/R03 catalog tests: constraint-name assertions and CHECK-drift detection.

`alembic check` cannot compare CHECK constraints (DEF-B04-02) and no test ever
read a constraint name (DEF-B04-04). These tests read the PostgreSQL catalog
directly and compare it with ``Base.metadata``:

* T-B04-29 asserts the stable name set from DEF-B04-04 and the naming
  convention from ``app/db/base.py`` across the whole catalog.
* T-B04-27 asserts CHECK inventory equality and normalized definition
  equality between the models and the applied schema.

Normalization (documented, conservative, applied to BOTH sides):
protect string literals verbatim → remove whitespace → strip ::type casts →
fold PostgreSQL's printed ``= ANY (ARRAY[...])`` back to ``IN (...)`` → map
``~~`` to ``LIKE`` → remove parentheses → case-fold outside literals.
Limitation: parenthesis removal makes grouping-only rewrites
(A OR (B AND C) vs (A OR B) AND C) indistinguishable — recorded in
``backend/B04-R02-R05-test-hardening-spec-2026-12-08.md`` §3; manual review
remains required for token-order-preserving rewrites.

Run against a disposable PostgreSQL (SMARTOCR_TEST_DATABASE_URL). The B04-R01
guard protects every destructive operation behind these tests.
"""

from __future__ import annotations

import re

import pytest
import sqlalchemy as sa
from sqlalchemy import text
from sqlalchemy.engine import Engine

import app.db.models  # noqa: F401 — registers every ORM model on Base.metadata
from app.db.base import Base

pytestmark = pytest.mark.db

# --- T-B04-29: constraint-name assertions (DEF-B04-04) ------------------------

STABLE_NAMES = {
    "pk_documents",
    "fk_documents_folder_id_account_id_folders",
    "ck_documents_review_state",
    "ix_folders_account_id_parent_id",
    "uq_documents_root_name",
    "uq_users_email_lower",
}


def _constraint_names(engine: Engine, contype: str) -> set[str]:
    with engine.connect() as connection:
        rows = connection.execute(
            text(
                "SELECT conname FROM pg_catalog.pg_constraint "
                "WHERE contype = :contype AND connamespace = 'public'::pg_catalog.regnamespace"
            ),
            {"contype": contype},
        )
        return {row[0] for row in rows}


def _index_facts(engine: Engine) -> list[dict[str, object]]:
    """One row per index: name, table, ordered columns, expression/partial flags."""
    query = text(
        "SELECT ic.relname AS index_name, tc.relname AS table_name, "
        "  (SELECT string_agg(a.attname, '_' ORDER BY k.ord) "
        "     FROM unnest(i.indkey) WITH ORDINALITY AS k(attnum, ord) "
        "     JOIN pg_catalog.pg_attribute a "
        "       ON a.attrelid = i.indrelid AND a.attnum = k.attnum) AS columns, "
        "  i.indexprs IS NOT NULL AS has_expression, "
        "  i.indpred IS NOT NULL AS is_partial "
        "FROM pg_catalog.pg_index i "
        "JOIN pg_catalog.pg_class ic ON ic.oid = i.indexrelid "
        "JOIN pg_catalog.pg_class tc ON tc.oid = i.indrelid "
        "WHERE tc.relnamespace = 'public'::pg_catalog.regnamespace "
        "  AND NOT EXISTS (SELECT 1 FROM pg_catalog.pg_constraint pc "
        "                  WHERE pc.conindid = i.indexrelid)"
        # standalone indexes only: constraint-backing indexes are named by
        # their constraints (pk_/uq_/...) and governed by the constraint checks
    )
    with engine.connect() as connection:
        rows = connection.execute(query)
        return [dict(row._mapping) for row in rows]


def test_tb04_29_stable_constraint_names_present(migrated_engine: Engine) -> None:
    names = set().union(
        *(_constraint_names(migrated_engine, contype) for contype in ("p", "f", "c"))
    )
    names |= {fact["index_name"] for fact in _index_facts(migrated_engine)}
    missing = STABLE_NAMES - names
    assert not missing, f"expected stable constraint names missing: {sorted(missing)}"


def test_tb04_29_naming_convention_holds(migrated_engine: Engine) -> None:
    """Every catalog name must follow app/db/base.py's convention (AC-R02-02)."""
    with migrated_engine.connect() as connection:
        constraints = connection.execute(
            text(
                "SELECT conrelid::pg_catalog.regclass::text AS table_name, conname, contype, "
                "  (SELECT string_agg(a.attname, '_' ORDER BY k.ord) "
                "     FROM unnest(c.conkey) WITH ORDINALITY AS k(attnum, ord) "
                "     JOIN pg_catalog.pg_attribute a "
                "       ON a.attrelid = c.conrelid AND a.attnum = k.attnum) AS columns, "
                "  confrelid::pg_catalog.regclass::text AS ref_table "
                "FROM pg_catalog.pg_constraint c "
                "WHERE connamespace = 'public'::pg_catalog.regnamespace"
            )
        )
        rows = [dict(r._mapping) for r in constraints]

    violations: list[str] = []
    for row in rows:
        table, name, columns = row["table_name"], row["conname"], row["columns"]
        if table == "alembic_version":
            continue  # alembic's own bookkeeping table, outside the app convention
        contype = row["contype"]
        if contype == "p":
            expected = f"pk_{table}"
        elif contype == "f":
            expected = f"fk_{table}_{columns}_{row['ref_table']}"
        elif contype == "u":
            expected = f"uq_{table}_{columns}"
        else:
            continue  # CHECK names are covered by T-B04-27
        if name != expected:
            violations.append(f"{name} != {expected}")
    assert not violations, f"naming convention violations: {violations}"

    for fact in _index_facts(migrated_engine):
        name = str(fact["index_name"])
        if str(fact["table_name"]) == "alembic_version":
            continue  # alembic's own bookkeeping index, outside the app convention
        assert name.startswith(("ix_", "uq_")), f"index name without ix_/uq_ prefix: {name}"
        if not fact["has_expression"] and not fact["is_partial"]:
            expected = f"ix_{fact['table_name']}_{fact['columns']}"
            assert name == expected, f"index {name} != convention name {expected}"


# --- T-B04-27: CHECK-drift detection (DEF-B04-02) -----------------------------


def _cast_regex() -> re.Pattern[str]:
    return re.compile(r"::[A-Za-z_]+(?:\(\d+(?:,\s*\d+)?\))?(?:\[\])?")


def _normalize(expr: str) -> str:
    """Documented conservative normalization (spec §3); applied to both sides."""
    s = expr.strip()
    if s[:5].upper() == "CHECK":  # pg_get_constraintdef wrapper
        s = s[5:]
    literals: list[str] = []

    def _stash(match: re.Match[str]) -> str:
        literals.append(match.group(0))
        return f"\x00{len(literals) - 1}\x00"

    s = re.sub(r"'(?:[^']|'')*'", _stash, s)
    s = re.sub(r"\s+", "", s)
    s = _cast_regex().sub("", s)
    # PostgreSQL prints `col = ANY (ARRAY['a', 'b'])` for authored `col IN ('a','b')`.
    s = re.sub(r"=ANY\(ARRAY\[(.*?)\]\)", r"IN(\1)", s, flags=re.IGNORECASE)
    s = s.replace("~~", "LIKE")  # PostgreSQL prints LIKE as ~~ in constraint defs
    s = re.sub(r"[()]", "", s)  # documented limitation: grouping-only parens dropped
    s = s.lower()
    return re.sub(r"\x00(\d+)\x00", lambda m: literals[int(m.group(1))], s)


def _metadata_checks() -> dict[tuple[str, str], str]:
    return {
        (table.name, constraint.name): str(constraint.sqltext)
        for table in Base.metadata.sorted_tables
        for constraint in table.constraints
        if isinstance(constraint, sa.CheckConstraint)
    }


def _catalog_checks(engine: Engine) -> dict[tuple[str, str], str]:
    with engine.connect() as connection:
        rows = connection.execute(
            text(
                "SELECT conrelid::pg_catalog.regclass::text AS table_name, conname, "
                "pg_get_constraintdef(oid) AS definition "
                "FROM pg_catalog.pg_constraint "
                "WHERE contype = 'c' AND connamespace = 'public'::pg_catalog.regnamespace"
            )
        )
        return {(r[0], r[1]): r[2] for r in rows}


def test_tb04_27_check_inventory_matches_metadata(migrated_engine: Engine) -> None:
    expected = _metadata_checks()
    actual = _catalog_checks(migrated_engine)
    missing = sorted(set(expected) - set(actual))
    extra = sorted(set(actual) - set(expected))
    assert not missing, f"checks in metadata but missing from the database: {missing}"
    assert not extra, f"checks in the database but absent from metadata: {extra}"


def test_tb04_27_check_definitions_match_metadata(migrated_engine: Engine) -> None:
    expected = {key: _normalize(expr) for key, expr in _metadata_checks().items()}
    actual = {key: _normalize(expr) for key, expr in _catalog_checks(migrated_engine).items()}
    assert set(expected) == set(actual)  # guarded by the inventory test; keeps KeyError out
    drift = {
        key: (expected[key], actual[key])
        for key in expected
        if expected[key] != actual[key]
    }
    assert not drift, "CHECK definitions drifted from the metadata:\n" + "\n".join(
        f"  {key}:\n    metadata: {pair[0]}\n    database: {pair[1]}"
        for key, pair in drift.items()
    )
