# Account-isolation audit, reproducible database runner, folder-service walkthrough (implementation record)

| Field | Value |
|---|---|
| IDs | V2.0 **E05.01/E05.02/E05.06** (isolation audit), **H01/B04** (reproducible runner), **C05.02** (folder service, student walkthrough) |
| Owner | Un Vongvechika (@Ladychka) |
| Author | **AI-drafted** (Claude Code) under `DEC-26`; student review pending (not claimed) |
| Commits | `46cba7f` (F-ISO-01/02), `ea830c1` (runner) |
| Design | Proposed, provisional |
| Verification | **Passed for stated tests**: full suite **469 passed** through `scripts/run_db_tests.py` on PostgreSQL 16.13 (`evidence-index/2026-12-17-ISO-runner-pytest.md`) |
| Integration handoff | `handoffs/2026-12-17-integration-handoff.md` |

## 1. Account-isolation audit (E05)

The live code was read on 2026-12-17: every statement in `documents/repository.py`, `documents/folder_repository.py`, `documents/service.py`, `documents/upload_service.py`, `documents/object_audit.py`, `ocr/repository.py`, `ocr/service.py`, `ocr/attempts.py`, `ocr/result_reader.py`, `reports/repository.py` and `users/membership.py`.

### 1.1 Matrix

| Path | Account filter on every statement | Cross-account result | Existing negative test |
|---|---|---|---|
| Document get/list/rename/trash/restore | Yes (`_in_scope`, list conditions) | Same as missing (`None` → `ResourceNotFound`) | `s3_db_*` isolation, `c05_svc_db_01/02/04` |
| Document add | Yes; folder `FOR SHARE` in-account; owner membership (R2); DB `CHECK storage_key LIKE account_id/%` | `ResourceNotFound("folder")` / `PermissionDenied` | `s3_db_45`, folder tests |
| Folder get/list/path/add/rename/move/trash/restore | Yes; recursive CTEs filter both parts. **`path` final SELECT had no account filter → fixed (`F-ISO-02`)** | Same as missing; move target in another account → `ResourceNotFound` | `s4_db_*`, `s4_db_46` |
| Folder trash/restore cascade to documents | Yes (`account_id` + subtree ids) | n/a | `s4_db_*` cascade tests |
| Document service batches | Through the repository | Whole batch rolls back | `c05_svc_db_04` |
| OCR submit / mark_queued / get / list_for_document | Yes; document `FOR SHARE` in-account | Not found / empty page | `s5_db_*`, `s6_ocr_db_03/05` |
| **Attempt recorder** | Yes (job, attempts, pages by `claimed.account_id`). **Page rows used `claimed.document_id` without checking it against the job → fixed (`F-ISO-01`)** | `StaleAttempt`, nothing written | `d05_db_14`, **`d05_db_25`** |
| Result reader | Yes; the document through the repository | `None` → `ResourceNotFound` | `e02_db_08/09`, `mvp_08` |
| Account snapshot | Yes; every subquery and the `latest` CTE | Zero counts | `f05_db_04`, `mvp_08` |
| Object audit | Yes (`storage_refs`); key-prefix check per object | Zero checked | `c06_db_03/06` |
| Upload saga | Key built from `actor.account_id`; DB CHECK on the prefix | n/a | `s6_*`, `mvp_02..04` |
| Membership check | Yes (`account_id = scope.account_id`, `status = 'active'`) | `PermissionDenied` | `s3_db_45`, `s4_db_46` |

### 1.2 Confirmed defects (fixed in `46cba7f`)

| ID | Defect | Impact | Fix and evidence |
|---|---|---|---|
| **F-ISO-01** | `AttemptRecorder` inserted page rows with `ClaimedJob.document_id`, never compared with the locked job's `document_id`. The composite FKs only prove "same account". | A wrong or buggy claim could file OCR text under **another document of the same account**. Not a cross-account leak, but a data-integrity error that the future D3 claim module could trigger | Refused with `StaleAttempt`, nothing written. `d05_db_25` failed before the fix; mutation (check removed) fails it again |
| **F-ISO-02** | Folder `path` read the breadcrumb rows by `id IN (...)` only | Not exploitable: ids come from an account-filtered walk, and the composite parent FK keeps parents in the account. It broke the "every statement is scoped" rule | Account filter added; existing path tests pass |

### 1.3 Suspected issues and policy items (not defects in this code)

| ID | Observation | Why not fixed here | Owner |
|---|---|---|---|
| S-ISO-01 | Services trust `ActorContext.account_id`. No service re-checks that the **actor** is an active member; only document and folder **owners** are checked (R2) | Building `ActorContext` from verified credentials is the route/auth layer's job (B05-S1). It must check the active membership there. This is an integration requirement | Kimheang |
| S-ISO-02 | Denial semantics differ by call: `get` → `ResourceNotFound`, `list_for_document` on a foreign document → empty page | Both leak nothing; which one the API shows is E05.04 (API security policy) | Kimheang |
| S-ISO-03 | The per-account advisory lock uses `hashtext(account_id)`; two accounts can collide | Only extra waiting, no data exposure | none (recorded) |
| S-ISO-04 | `DocumentService.get_document(include_trashed=True)` lets a caller read trashed documents | Intended (trash view); which roles may is the `Authorizer` | Kimheang (Q14) |
| S-ISO-05 | Folder rename is last write wins (R7) | Needs a `version` column (schema review) | B-04 |

### 1.4 Coverage conclusion

Each path has at least one database-level negative test. The audit added one test (`d05_db_25`) for the only gap that could be reproduced. No duplicate scenarios were added.

## 2. Reproducible database runner (`backend/scripts/run_db_tests.py`)

**Replaces** the session-local `run_pg_suite.sh` (procedure EV-2026-12-14-01).

**Approach.** Portable Python (stdlib + the existing `psycopg2`) instead of zsh, because the team works on Windows and macOS.

**Safety, layer by layer:**

| Requirement | How |
|---|---|
| Explicitly marked disposable database | Creates `smartocr_run_test_<random>` and sets `smartocr.test_disposable='yes'` + `test_provisioned_at`; unit test proves the name/URL pass the guard's L2 rules |
| Guard preserved | Nothing bypassed: pytest still runs `tests/db_guard.py` L0–L3 on the real connection |
| Never another database | There is no URL option. Inherited `SMARTOCR_TEST_*` variables are dropped from the child environment (unit test) |
| Migrations + full suite | The suite's own fixtures run `alembic upgrade/downgrade` per test |
| Results + environment | JUnit-based summary: date, platform, Python, PostgreSQL, commit, dirty state, arguments, counts, exit status; `--report` writes it |
| Cleanup of own resources only | Stops the server whose data directory it created, then deletes only that `mkdtemp` directory, and only after the stop succeeded |
| No credentials | Loopback-only listener, `trust` auth, no password exists; on POSIX the socket sits in the private temp directory |

**Commands:** `backend/tests/README.md` → "Commands".

**Exit codes:** pytest's own status, or 90 (no binaries), 91 (initdb), 92 (start), 93 (provisioning), 94 (stop failed).

**Limitations:**
- Needs PostgreSQL 16 server binaries locally.
- Not run on Windows yet. Its Windows branch (no unix socket, `.exe`) is unverified.
- CI adoption is Kimheang's decision (`B-08`).

## 3. Folder service: student implementation walkthrough (C05.02)

**Not implemented by AI** (`DEC-25`, A3). This section explains what exists and what the service must do; the student writes the code and tests.

### 3.1 What already exists (`SqlFolderRepository`)

| Method | Behaviour to rely on |
|---|---|
| `add(scope, NewFolder(owner_user_id, parent_id, name))` | Takes the account tree lock; owner must be an active member (`PermissionDenied`); parent must be active in the account (`ResourceNotFound("folder")`); duplicate active name under the same parent → `Conflict(field="name")` |
| `get(scope, id, include_trashed=False)` / `list(scope, PageRequest, FolderFilters(parent, trashed))` | `None` when missing or in another account; list is alphabetical, ties broken by id |
| `path(scope, id)` | Breadcrumb root → folder, or `None` |
| `rename(scope, id, name=)` | Last write wins (no version; R7); `None` when not active |
| `move(scope, id, target_parent_id=)` | Tree lock; target must be active; moving into itself or a descendant → `Conflict(reason="cycle")`; same parent → no write |
| `trash(scope, id)` | Trashes the subtree **and its documents** with one timestamp; idempotent |
| `restore(scope, id)` | `Conflict(reason="parent_trashed")` while the parent is trashed; restores only what was trashed with it; a name clash → `Conflict`, nothing restored |

### 3.2 The service to write (mirror `documents/service.py`)

Suggested methods and action names: `list_folders` (`documents.listAllFolders`), `get_folder_path` (`documents.getPath`), `create_folder` (`documents.createFolder`), `rename_folder`, `move_folders` (`documents.move`), `trash_folders`, `restore_folders`.

For each method:
1. **Authorize first** (`self._authorizer.authorize(actor, ACTION, resource=...)`), before opening the unit of work. For batches, authorize every id.
2. **Validate input before the transaction:** clean the name (reuse `_clean_name`); batches must be non-empty, de-duplicated and within `BatchPolicy`.
3. **One `with self._uow_factory() as uow:` per call.** Do the repository calls inside it. Never commit yourself: leaving the block commits, and an exception rolls back.
4. **Map `None` to `ResourceNotFound("folder")` inside the block,** so a batch rolls back everything (all-or-nothing, as in `_found`).
5. **The owner of a new folder is `actor.user_id`.** An API-key actor (`user_id is None`) must be refused, as in the upload service (R4 is open).
6. **Never pass `actor.account_id` directly;** always `actor.scope()`.

### 3.3 Things to think through (defence questions)

- **Circular references.** Why does the repository check the target's *ancestors* (not the folder's descendants), and why does it need the account tree lock while checking? What happens without the lock if two moves cross?
- **Batch move.** A batch of moves runs in one transaction under one tree lock. Must the order of items matter when one moved folder becomes the target of another?
- **Trash.** Trashing a folder also trashes its documents. What should the service return, and how does the UI learn which documents went with it?
- **Restore conflicts.** Why does restore refuse instead of renaming automatically?
- **Errors.** Which errors should the route map to 404, 409 and 422? (That mapping is Kimheang's, Q2.)

### 3.4 Tests the student should write (in `tests/test_c05_folder_service_db.py`)

1. Create at the root and under a parent.
2. Duplicate name → `Conflict`.
3. Parent in another account → `ResourceNotFound`.
4. API-key actor refused.
5. Breadcrumb.
6. Move into a descendant → `Conflict`, nothing changed.
7. Batch move with one bad id → nothing moved.
8. Trash a folder with documents, then restore it.
9. Restore while the parent is trashed → `Conflict`.
10. Authorization denied → nothing written.
11. Another account sees nothing.

Use the `demo` fixture from `tests/test_mvp_workflow_db.py`. Run with `python scripts/run_db_tests.py -- tests/test_c05_folder_service_db.py -v`.

## 4. Change history

| Date | Change |
|---|---|
| 2026-12-17 | Audit with F-ISO-01/02 fixed, runner, walkthrough (AI-drafted, `DEC-26`) |
