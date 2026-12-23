# B04-R02…R05 — test-hardening specification (constraint names, CHECK drift, test classification, fresh verification)

## 1. Identification

| Field | Value |
|---|---|
| Record ID | B04-R02 / B04-R03 / B04-R04 / B04-R05 (one record; the four slices share one design pass) |
| Owner | Un Vongvechika (@Ladychka) |
| Date | 2026-12-08 (specification, same-day implementation per the owner's V2.0 §4 continuation) |
| Remediates | `DEF-B04-04` (R02), `DEF-B04-02` (R03), `DEF-B04-06` (R04), fresh-verification requirement of `FOUNDATION_REVIEW` §5/§7 (R05) — all in `backend/B04-verification-review-2026-12-08.md` |
| Authorization | Owner's "Continue Implementation V2.0" instruction (continuation of `DEC-12`; recorded there); `B-09` still open; AI-assisted work explicitly attributed. R04 touches `backend/pyproject.toml` (the B01 proposal, `B-06` open — Kimheang review required, provisional checkpoint only) |
| Boundary | Tests and test configuration only. No schema change, no migration change, no `alembic/env.py` change, no CI workflow (`B-08`, Kimheang), no `.env.example` change, no app-code change |
| Predecessor | B04-R01 implemented + verified (`evidence-index/2026-12-08-B04-R01-pytest.md`); the guard protects every destructive operation these slices perform |

## 2. R02 — constraint-name assertions (`T-B04-29`, `DEF-B04-04`)

1. **Stable name set** (exactly the `DEF-B04-04` resolution, read from the catalog):
   `pk_documents` (primary key), `fk_documents_folder_id_account_id_folders` (composite FK),
   `ck_documents_review_state` (CHECK), and index names `ix_folders_account_id_parent_id`,
   `uq_documents_root_name` (partial expression index), `uq_users_email_lower` (expression index).
2. **Naming-convention conformance** (`app/db/base.py:14-20`), asserted across the whole catalog:
   every primary key is `pk_<table>`; every foreign key is
   `fk_<table>_<cols joined by '_'>_<referred table>`; every unique constraint is
   `uq_<table>_<cols joined by '_'>`; every index name has prefix `ix_` or `uq_`; and every
   **non-partial, non-expression** index is exactly `ix_<table>_<cols joined by '_'>`.
   Partial/expression indexes keep the prefix rule only (their names carry business meaning,
   e.g. `ix_ocr_jobs_claim`, and cannot be derived from `column_0_N_name`).
   Closes the test half of the corrected `AC-08` (`DEC-11`); closes `DEF-B04-04`.

## 3. R03 — CHECK-definition drift (`T-B04-27`, `DEF-B04-02`)

Alembic autogenerate cannot compare `CHECK` constraints, so a green `alembic check` proves
nothing about them. Two catalog tests close that gap against `Base.metadata`
(23 `CheckConstraint` objects — the review's "15" is corrected to **23** by inspection):

1. **Inventory equality**: the set of `(table, constraint_name)` pairs read from
   `pg_constraint` (`contype='c'`) must equal the metadata-derived set — catches added,
   removed and renamed checks.
2. **Definition equality** after a documented, conservative normalization applied to both
   sides (model `str(check.sqltext)` vs `pg_get_constraintdef`):
   protect string literals verbatim → remove whitespace → strip `::<type>` casts
   (incl. `(0)::numeric`, `::text[]`) → fold PostgreSQL's printed
   `= ANY (ARRAY[...])` back to `IN (...)` → map `~~` to `LIKE` → remove parentheses →
   case-fold everything outside literals.
   **Known limitation (recorded, accepted):** parenthesis removal makes
   grouping-only rewrites (e.g. `A OR (B AND C)` vs `(A OR B) AND C`) indistinguishable;
   literal values are compared verbatim; the normalization is a drift detector, not a
   semantic-equivalence prover — manual review remains required for rewrites that preserve
   the paren-free token sequence. Anything the normalization cannot reconcile FAILS the
   test (no silent exemptions beyond the stated limitation).

## 4. R04 — unit/database test classification (`T-B04-31`, `DEF-B04-06`)

1. Register a `db` marker in `backend/pyproject.toml`
   (`markers = ["db: requires a disposable PostgreSQL via SMARTOCR_TEST_DATABASE_URL"]`).
2. `pytestmark = pytest.mark.db` on every module that needs the database:
   `test_migrations.py`, `test_core_schema.py`, `test_db_session.py`, and the new
   `test_constraint_catalog.py`. `test_db_guard.py` stays unmarked (unit, no database).
3. `T-B04-31` (in `test_db_guard.py`, no DB needed): asserts via `tomllib` that the marker
   is registered, that the four DB modules declare it, and that the guard module does not.
4. CI-side wiring (run the DB job explicitly, fail on zero collected DB tests) remains
   Kimheang's (`B-08`); this slice records the selection evidence (`pytest -m db` /
   `-m "not db"`) so CI can adopt it unchanged.

## 5. R05 — fresh verification

Fresh disposable PostgreSQL 16.13 cluster (loopback, trust, marked database
`smartocr_r05_test`), then: full suite, DB-selection run (`-m db`), unit-selection run
(`-m "not db"`), and the no-database run — all recorded in
`evidence-index/2026-12-08-B04-R05-pytest.md` with commands, counts, exit statuses,
limitations. Cluster deleted afterwards. No refusal re-runs (proven in the R01 evidence;
the guard is unchanged).

## 6. Acceptance criteria

| ID | Criterion |
|---|---|
| AC-R02-01 | `T-B04-29` asserts the six stable names from the catalog; passes only on the migrated schema |
| AC-R02-02 | Convention conformance passes for all PK/FK/UQ constraints and all indexes on `0001`–`0003` |
| AC-R03-01 | Inventory equality: metadata `(table, name)` set == catalog set, with the difference named in the failure |
| AC-R03-02 | Normalized definition equality holds for all 23 checks; the normalization rules are documented in the test module and this record |
| AC-R03-03 | The §3 limitation is recorded here and in the evidence; no silent exemptions |
| AC-R04-01 | `db` marker registered; DB modules marked; `T-B04-31` green without a database |
| AC-R04-02 | `-m db` collects > 0 DB tests and `-m "not db"` runs the guard unit tests — recorded in the R05 evidence |
| AC-R05-01 | Fresh full-suite run green on the marked disposable cluster; new evidence file with counts and limitations |
| AC-R05-02 | No schema, migration, model, env.py or app change anywhere in the slice (diff-verifiable) |
