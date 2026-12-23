# Evidence: C05.02 folder management service (2026-12-23)

| Field | Value |
|---|---|
| Task | V2.0 **C05.02** folder management service (walkthrough `ISO-repro-integration-2026-12-17.md` §3) |
| Owner | Un Vongvechika (@Ladychka) |
| Author | **AI-drafted** under `DEC-28`; student review and line-by-line defence pending |
| Status | Implementation **provisional**; verification **passed for the stated tests only** |
| Branch | `feature/49-backend-foundation` (not pushed; no PR) |

## Changes

| File | Change |
|---|---|
| `backend/app/modules/documents/folder_service.py` | New `FolderService` + `FolderMove`: list, path, create, rename, batch move, batch trash, batch restore — the walkthrough's method list, mirroring `documents/service.py` |
| `backend/tests/test_c05_folder_service_db.py` | New 11 database tests covering §3.4 items 1–11 plus batch de-duplication and idempotent trash/restore |

No schema, migration, model, route, dependency or policy value changed.

## Command

```text
backend/.venv/bin/python scripts/run_db_tests.py --pg-bin "$HOME/.local/pgsql16/bin" -- -q
```

## Result (observed)

| Run | Result |
|---|---|
| New file only | 11 passed, 0 failed, 0 skipped |
| Full suite (`-q`) | **480 passed**, 0 failed, 0 errors, 0 skipped (baseline was 469 at `464b4e1` + 11 new) |
| Unit suite (`-m "not db"`) | 302 passed, 178 deselected |

Environment reported by the runner: Darwin 24.1.0 arm64, Python 3.11.18,
PostgreSQL 16.13, disposable `smartocr_run_test_*` on loopback, cleaned up.
Commit at run time: `464b4e1` with uncommitted changes (this slice).

## Limitations

- Two initial test expectations were wrong and were corrected, not the code:
  a trashed document must be read with `include_trashed=True`, and restoring
  a parent also restores the child trashed with it (`ISO` record §3.1).
- Only synthetic data; no storage or inference service involved.
- The service returns the folder only; the route layer must refresh the
  document list after a folder trash (documents are trashed with it).
- `Authorizer` is a fake in tests; the real policy is Kimheang's (Q14).
- Provisional schema (`B-04`) and contracts (`B-05`) are still unreviewed; the
  supervisor confirmed the AI-use understanding (`DEC-28`) but requires the
  FST wording to be verified by the student.
