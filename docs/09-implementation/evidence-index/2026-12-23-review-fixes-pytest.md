# Evidence: review-fix schema slice (2026-12-23)

| Field | Value |
|---|---|
| Task | B04 schema fixes from `KIMHEANG-TECHNICAL-REVIEW-2026-12-23.md` + recorder publication |
| Owner | Un Vongvechika (@Ladychka); AI-drafted under `DEC-29` |
| Status | **Passed for the stated tests**; DDL not signed off; student review pending |

## Command

```text
backend/.venv/bin/python scripts/run_db_tests.py --pg-bin "$HOME/.local/pgsql16/bin" -- -q
```

## Result (observed)

| Run | Result |
|---|---|
| Full suite (db + unit) | **496 passed**, 0 failed, 0 errors, 0 skipped |
| Unit only (`-m "not db"`) | 302 passed, 194 deselected |
| New review tests (`tests/test_review_fixes_db.py`) | 15 passed |
| Migration tests (`test_migrations.py`, `test_migration_steps.py`) | 7 passed, including upgrade/downgrade of `0004` with pre-existing rows |

Environment: Darwin 24.1.0 arm64, Python 3.11.18, PostgreSQL 16.13, disposable
`smartocr_run_test_*` on loopback, cleaned up. Base commit `c5253c1` with the
slice uncommitted.

## Constraints the run proves

| Test | Proves |
|---|---|
| `test_review_02_*` | Same subject across issuers allowed; duplicate (issuer, subject) rejected |
| `test_review_11_*` | A membership cannot reference another account's role |
| `test_review_12_*` | Role keys are case-insensitive per account and independent across accounts |
| `test_review_20_*` | `max_attempts > 0` and `attempt_count <= max_attempts` |
| `test_review_23_*` | `processing` without a complete lease is rejected |
| `test_review_24_*` | One active job per document; a finished job does not block the next |
| `test_review_21_*`, `test_review_25_*` | Page results need an existing attempt and document page |
| `test_review_06_*` | Cleanup rows are unique per key and account-prefixed |
| `test_review_10_*` | `result_schema_version` round-trips per job |

## Limitations

- The reviewer has not signed off the `0004` DDL; it stays provisional.
- Downgrading `0004` recreates `uq_users_oidc_subject`; a database holding two
  users with the same subject under different issuers would fail that
  downgrade. Recorded, not handled.
- `document_pages` keeps extra pages from an earlier run when a later run
  produces fewer pages; `page_count` reflects the stored rows.
- Cursor pagination, `StoragePort.delete`, the cleanup sink/purge and EXPLAIN
  evidence are not in this slice (see the slice record §4).

## Second run: `oidc_issuer` required (`DEC-31`, 2026-12-23)

Run by the AI assistant on a **copy** of the backend, not on the owner's Mac.

| Run | Result |
|---|---|
| Copy before any change, full suite | 496 passed |
| After the change, full suite | **497 passed**, 0 failed, 0 errors, 0 skipped |

Command: `python scripts/run_db_tests.py --pg-bin /usr/lib/postgresql/16/bin -- -q`.
Environment: Linux x86_64, Python 3.11.18, PostgreSQL 16.16, disposable
database, cleaned up. Code: base `c5253c1` plus the uncommitted slice.
New proof: `test_review_02_a_user_without_an_issuer_is_rejected`.
