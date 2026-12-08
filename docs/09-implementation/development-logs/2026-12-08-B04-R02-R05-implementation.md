# Development Log — 2026-12-08 (ninth session) — B04-R02…R05 test hardening

| Field | Value |
|---|---|
| Task | **B04-R02** (constraint names, `DEF-B04-04`), **B04-R03** (CHECK drift, `DEF-B04-02`), **B04-R04** (unit/DB classification, `DEF-B04-06`), **B04-R05** (fresh verification) |
| Authorization | Owner's V2.0 continuation instruction (recorded in `DEC-12`); `B-09` still open; AI-assisted work attributed in commits and records. R04 touches `backend/pyproject.toml` — the B01 proposal, `B-06` open (Kimheang review required, provisional) |
| Specification | `backend/B04-R02-R05-test-hardening-spec-2026-12-08.md` (recorded first, same day) |
| Result | All four slices implemented and verified on a fresh marked disposable PostgreSQL 16.13; 64 passed full suite; guard defect found by execution and fixed |

## What was implemented

| File | Content |
|---|---|
| `backend/tests/test_constraint_catalog.py` | `T-B04-29` stable-name set + naming-convention conformance (all PK/FK/UQ + standalone indexes; `alembic_version` excluded as suite infrastructure); `T-B04-27` CHECK inventory equality + normalized definition equality (23 checks) |
| `backend/tests/db_guard.py` | **Fix (R01 follow-up):** `_read_catalog` no longer classifies relation kinds `'i'`/`'I'` as unexpected objects — every PK/UNIQUE/INDEX creates an index, and the spec's L3 vocabulary is views/matviews/sequences. Found when the guard refused the first populated-schema run |
| `backend/pyproject.toml` | `db` marker registered (`B-06` open — provisional B01 proposal change) |
| `backend/tests/test_{db_session,migrations,core_schema}.py` | `pytestmark = pytest.mark.db` on the database modules |
| `backend/tests/test_db_guard.py` | `T-B04-31`: marker registered via `tomllib`; four DB modules marked; guard module unmarked (unit) |

## Defects found and fixed during the run (honest record)

1. **Guard (R01 follow-up, code):** index relations classified as unexpected objects → any populated schema refused. Fixed in `db_guard._read_catalog`; all subsequent runs validated the guard against a populated schema — a path the R01 evidence never exercised (its §8 flow validates the empty database before migrations run).
2. **Test-side:** `alembic_version`/`alembic_version_pkc` must be excluded from convention conformance (alembic's own bookkeeping).
3. **Test-side:** standalone-index selection must use `NOT EXISTS (... pg_constraint.conindid ...)`; `pg_index.conindid` exists only on PostgreSQL 17+, this cluster is 16.13.

The CHECK normalization (spec §3) matched all 23 definitions on the first live comparison.

## Tests executed (all observed this session)

| Command | Result |
|---|---|
| `pytest tests/test_constraint_catalog.py -q` (DB) | first invocation refused by the guard (index defect) → **4 passed** after the three fixes |
| `pytest -q` (full, marked DB, populated at session start) | **64 passed, exit 0** |
| `pytest -m db -q` | **29 passed, 35 deselected, exit 0** |
| `pytest -m "not db" -q` | **35 passed, 29 deselected, exit 0** (~1s) |
| `pytest -q` (no env) | **37 passed, 27 skipped, exit 0** — skip message unchanged |
| `pytest -m "not db" -q` (no env) | **35 passed, exit 0** |

Cluster deleted afterwards (`pg_isready` → no response).

## Corrections to earlier records

- The B04 verification review's DEF-B04-02 impact text said "all 15 CHECK constraints"; inspection of `Base.metadata` and the migrations shows **23**. Corrected in the review row.
- The R01 evidence remains accurate for what it ran (empty-database guard validation + refusals); the populated-schema path is now additionally evidenced in `evidence-index/2026-12-08-B04-R05-pytest.md` §1.

## What was deliberately NOT done

No schema, migration, model, `alembic/env.py` or app change; no CI workflow (Kimheang, `B-08`); no `.env.example` change; no push/PR/merge; shared `smartocr/AGENTS.md` read-only; `frontend/.smoke.log` left untracked. No claim that `B-09`, `B-04` or `B-06` are resolved; student line-by-line review of the new tests (especially the CHECK normalization) remains outstanding and required.

## Follow-up

Records updated (review rows DEF-B04-02/04/06, FOUNDATION_REVIEW, PROGRESS slices, register Part 3, tests/README); commits created under `DEC-10`/C9 (hashes in `PROGRESS.md` §7). Next eligible task: the Kimheang review request (needs separate authorisation) and, behind the schema review, the B04-R05 extension of constraint coverage (`DEF-B04-05` negative matrix).
