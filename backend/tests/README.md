# Backend tests — how to run, and the destructive-fixture safety policy

Suites (all under `backend/`, tracked in issues #37 and #50–#52; owner: Ladychka for database/service tests, Kimheang for API/security tests):

| File | Covers |
|---|---|
| `test_db_session.py` | B02 engine/session lifecycle, unit of work, rollback behaviour (**db**) |
| `test_migrations.py` | B03/B04 upgrade/downgrade/revision-consistency against the real migrations (**db**) |
| `test_core_schema.py` | B03/B04 constraints (uniqueness, composite FKs, CHECK rejections) (**db**) |
| `test_constraint_catalog.py` | B04-R02/R03: constraint names + naming convention; CHECK inventory + drift (**db**) |
| `test_migration_steps.py` | B04 `T-B04-28` (`DEF-B04-03`): one-step downgrade/re-upgrade with catalog fingerprint per revision; non-empty upgrade/downgrade (**db**) |
| `test_db_guard.py` | B04-R01 disposable-database guard — runs **without any database** (unit) |
| `test_storage_keys.py` | C03 mechanism: object-key build/parse/validate, traversal defence, canonical UUID segments, account-scope check (F-INT-02) (unit) |
| `test_storage_port.py` | C02 mechanism: `StoragePort` contract via the in-memory fake — missing-object semantics, idempotent delete, outage injection (unit) |
| `test_intake.py` | C01-I2/I3/I4 mechanism: sha256/size accounting, signature sniffing, caller-supplied policy enforcement (unit) |
| `test_upload_saga.py` | C04 mechanism: staged upload, commit/compensation, deletion obligation, no-store-before-validation (unit) |
| `test_job_lifecycle.py` | D01/D04 mechanism: drafted five-state transitions, lease guards, backoff/retry-bound helpers, schema drift canary (unit) |
| `test_page_results.py` | E01-P1/P2/P8 mechanism: untrusted page-result validation before persistence, strict decoding, caller-supplied limits (unit) |
| `test_normalization.py` | E01-P3/P4/P5 mechanism: deterministic versioned Unicode normalization, provenance, raw untouched (unit) |
| `test_imaging.py` | stdlib PNG/JPEG dimension parsing for OCR preprocessing (unit) |
| `test_mechanism_integration.py` | Isolated composition of the mechanism modules (intake → storage → injected commit → lifecycle → results → normalization) and their cross-module failure paths; no database, synthetic data (unit) |
| `test_bounded_read.py` | F-INT-01 regression: bounded intake reading — limit enforced while reading, ≤ max_bytes+1 consumed, short/non-seekable streams, no storage or callback on rejection (unit) |
| `test_pagination.py` | B05 §3.3 mechanism: bounded `PageRequest`, offset, `Page.total_pages` matching the frontend, invalid input rejection (unit) |
| `test_storage_integrity.py` | C01-I3/C06 mechanism: verify stored size/SHA-256, close `get()` streams (F-INT-03), typed integrity errors, outage passthrough (unit) |
| `test_b05_s1_errors_context.py` | B05-S1: typed domain errors and `ActorContext`/`Scope` validation (unit) |
| `test_b05_s2_uow.py` | B05-S2: `UnitOfWork` commit/rollback/close order, single-use, nesting refusal, thread isolation, with a fake session (unit) |
| `test_b05_s2_uow_db.py` | B05-S2: `UnitOfWork` on PostgreSQL: commit, rollback, refused nesting, pool return, sequential saga steps, constraint rollback (**db**) |
| `test_b05_s3_document_repository.py` | B05-S3: static rules for the document repository: no commit/rollback, `Scope` everywhere, no bare `account_id`, no cross-module repository import (unit) |
| `test_b05_s3_document_repository_db.py` | B05-S3: document repository on the real migrations: tenant isolation, constraint→typed-error mapping, SAVEPOINT recovery, filters, stable pagination, optimistic version, trash/restore (**db**) |
| `test_b05_s4_folder_repository.py` | B05-S4: static rules for the folder repository: no commit/rollback, `Scope` everywhere, protocol match, account lock on every tree-changing write (unit) |
| `test_b05_s4_folder_repository_db.py` | B05-S4: folder repository on the real migrations: tenant isolation, typed errors, name-ordered pages, breadcrumb path, cycle refusal incl. a two-connection race, subtree trash/restore by shared timestamp (**db**) |
| `test_b05_s5_ocr_job_repository.py` | B05-S5: static rules for the OCR job repository, plus the D3 guard (no claim/lease API, no `SKIP LOCKED`) and no default `max_attempts` (unit) |
| `test_b05_s5_ocr_job_repository_db.py` | B05-S5: OCR job submission on the real migrations: idempotent replay incl. a two-connection duplicate, key/document conflict, active-document check, `pending → queued`, scoped newest-first pages (**db**) |
| `test_b05_s6_upload_service.py` | B05-S6/C04: upload saga with fakes: authorization first, owner from the actor, intake errors → domain errors, storage failure, compensation and the deletion obligation (unit) |
| `test_b05_s6_upload_service_db.py` | B05-S6/C04: upload saga on the real repository: row and object agree; refused commits leave no orphan object (**db**) |
| `test_b05_s6_ocr_service_db.py` | B05-S6/D02: OCR submission service: upload → `start_job` → `queued` in one transaction, replay not re-queued, scoped reads, denial creates nothing (**db**) |
| `test_d05_ocr_processing.py` | D05: worker attempt core with a fake engine: stream closing, untrusted-output validation, raw + normalized text, retry/backoff vs terminal classification, page limit before engine spend, policy validation, missing original fails at once / storage outage retried as storage (unit) |
| `test_d05_attempt_recording_db.py` | D05/D06/E02: recording attempt outcomes: completed/retry/failed, fencing by lease token, late-worker refusal, idempotent and concurrent re-send, conflicting re-send refused (content, error code, normalization policy), retry refused on the final attempt, claim naming another document refused, all-or-nothing rollback, tenant filter, upload → results end to end (**db**; `simulate_claim` is a test-only way to claim one chosen job) |
| `test_d05_attempts_static.py` | D05: no claim or lease-issuing code in the recorder; that belongs to `ocr/queue.py` (unit) |
| `test_d03_queue_db.py` | D03/D04/D06: claim order, retry delay, attempt limit, `SKIP LOCKED` with two open transactions, lease renewal fencing, recovery to `queued` or `failed`, late worker refused (**db**) |
| `test_d04_worker_loop.py` | D04: worker settings, loop surviving a database outage, recovery interval, heartbeat outage, lost lease and deadline, with fakes (unit) |
| `test_d06_worker_db.py` | D03/D04/D06: real worker loops: 6 workers x 24 jobs, retry exhaustion, heartbeat, stuck engine, a killed worker process, SIGTERM (**db**; synthetic engine, in-memory storage) |
| `worker_process.py` | Helper: a real worker process with a synthetic engine, started by `test_d06_worker_db.py` |
| `test_e02_result_reader.py` | E02: derived OCR status (A02 §9 mapping, unknown values refused) and page-text joining (unit) |
| `test_e02_result_reader_db.py` | E02/E05: document OCR view: status from the latest job, page-ordered raw + normalized text with provenance, previous text kept during a re-run, only the completing attempt read, other account and trashed document hidden (**db**) |
| `test_f05_report_repository_db.py` | F05: account snapshot counts ("as of now"): empty account, reconciliation against fixture rows (derived statuses sum to active documents, re-runs counted, trashed documents), completing-attempt pages only, no cross-account leakage (**db**) |
| `test_api_auth_db.py` | HTTP: signup, login, sessions, reauthentication, email and password change, error format, Origin check (**db**) |
| `test_api_members_db.py` | HTTP: members, roles, platform users and audit (**db**) |
| `test_api_documents_db.py` | HTTP: folders, upload, lists, trash, OCR jobs, corrections, isolation, worker with the placeholder engine (**db**) |
| `test_api_developer_db.py` | HTTP: API keys, scopes, monthly limit with parallel requests, usage (**db**) |
| `test_api_reports_db.py` | HTTP: dashboard, reports, activity, assistant, privacy, platform numbers (**db**) |
| `test_seed_demo_db.py` | The demo data script (**db**) |
| `test_preferences.py`, `test_roles.py`, `test_storage_contract_local.py` | Settings validation, role rules, local file storage (unit) |
| `test_c06_object_audit_db.py` | C06: dry-run object audit: healthy account, missing / size / type / checksum mismatch (trashed included), malformed key, keyset paging checks each document once, outage stops the audit and is never reported as missing, tenant scope, nothing written (**db**) |
| `test_mvp_workflow_db.py` | **Synthetic end-to-end demonstration**: account → upload → checksum → job → simulated claim → worker step → page results → status/text → account counts → object audit; plus invalid/oversized/storage-down uploads, DB failure with failed compensation, retry exhaustion over three attempts, missing original, storage outage during processing, cross-account denial (**db**; in-memory storage, scripted engine, `simulate_claim`) |
| `test_c05_document_service_db.py` | C05: document service: scoped list/get, rename with name/version/account checks, all-or-nothing trash and restore batches (missing id, other account, restore conflict roll back the batch), batch validation and per-item authorization before any write (**db**) |
| `test_run_db_tests_script.py` | `scripts/run_db_tests.py` helpers: generated database name/URL pass the B04-R01 guard, no password, inherited `SMARTOCR_TEST_*` variables dropped, JUnit counts, missing binaries stop before anything is created (unit) |
| `tenancy.py` | Helper: active membership for fixture users (R2) |
| `storage_contract.py` + `test_storage_contract_memory.py` | C02.05: reusable `StoragePort` contract (byte-exact round trip, length checks, typed missing object, idempotent delete, integrity verification, key independence) run against the in-memory fake; the R2 adapter will run the same class (unit) |
| `conftest.py` | Shared fixtures; the B04-R01 guard choke point |
| `db_guard.py` | B04-R01 guard module (four-layer validation; see `docs/09-implementation/backend/B04-R01-fixture-safety-spec-2026-12-08.md`) |

Database-dependent modules are marked `db` (B04-R04), so the two suites can be selected
explicitly: `python -m pytest -m db` (PostgreSQL suite) and `python -m pytest -m "not db"`
(unit suite, ~1s, no database).

## The two required variables

Database tests execute `alembic downgrade base` before and after every test —
this **drops every table in the target database**. The guard therefore refuses
to run (a failure, never a silent pass) unless all of the following hold:

1. `SMARTOCR_TEST_DATABASE_URL` is a PostgreSQL URL (`postgresql`,
   `postgresql+psycopg2` or `postgresql+psycopg` only) whose database name
   matches `^[a-z0-9_]+_test(?:_[a-z0-9_]+)?$` and is not on the protected
   deny-list (`postgres`, `template0/1`, `smartocr`, `smartocr_dev/_staging/_prod/_production`).
2. `SMARTOCR_TEST_ALLOW_DESTRUCTIVE=yes` is set **only in your shell for this
   run** — never in any committed file. Unset URL → the database tests skip
   explicitly (a skip is not a pass); set URL without the flag → the run fails
   with `authorization_missing`.
3. The database carries the operator-provisioned marker (set once by the
   operator, never by the suite):

   ```sql
   CREATE DATABASE smartocr_<slice>_test;
   ALTER DATABASE smartocr_<slice>_test SET smartocr.test_disposable = 'yes';
   ALTER DATABASE smartocr_<slice>_test SET smartocr.test_provisioned_at = '<ISO-8601>';
   ```

4. Server-side checks pass on one read-only connection: `current_database()`
   matches, the server is not in recovery, the listener is loopback (or a
   unix socket), only `public` with the known draft tables exists, and no
   extension beyond `plpgsql`. A non-loopback server additionally requires
   `SMARTOCR_TEST_ALLOW_REMOTE_SERVER=yes` **and** a connection role whose
   name begins with `smartocr_test`.

## Commands

### Recommended: the repository runner (any OS with PostgreSQL 16 binaries)

```sh
cd backend
python scripts/run_db_tests.py                        # whole suite on a throw-away cluster
python scripts/run_db_tests.py -- -m db -q            # pytest arguments go after --
python scripts/run_db_tests.py --report run.md        # also write the evidence summary
# binaries not on PATH?  --pg-bin <dir with initdb/pg_ctl>  or  SMARTOCR_PG_BIN=<dir>
```

It creates a new cluster in a temporary directory, listening on 127.0.0.1 only, with no password. It provisions and marks one database
(`smartocr_run_test_<random>`) and runs pytest with the two variables set in the child process only, so every guard layer still runs.
It prints platform, Python, PostgreSQL, git commit, counts and exit status, then stops that server and deletes that directory only.
It cannot target any other database (there is no URL option). Setup failures exit 90–94 with no test run.

### Manual (the operator steps the runner automates)

```powershell
cd backend
python -m pytest -q                       # without env vars: DB tests skip, guard unit tests run
# disposable run (create + mark the database first; delete the cluster afterwards):
$env:SMARTOCR_TEST_DATABASE_URL='postgresql+psycopg2://postgres@127.0.0.1:<port>/smartocr_<slice>_test'
$env:SMARTOCR_TEST_ALLOW_DESTRUCTIVE='yes'
python -m pytest -q
```

Refusals fail closed with a reason code and a masked target (credentials are
never echoed). If a check fails for your environment, do not widen a pattern
or "repair" a marker — the refusal is the guard working as specified.

Evidence of executed runs: `docs/09-implementation/evidence-index/` (latest unit run:
`2026-12-09-integration-composition.md` §8 — F-INT-01 remediation, 9 new bounded-read
tests, no-database full run **149 passed + 30 skipped**; earlier same-day
`2026-12-09-integration-composition.md` (6 composition tests; 140 + 30),
`2026-12-09-mechanisms-unit-pytest.md` (44 passed / 134 + 30) and
`2026-12-09-C02-C03-unit-pytest.md`; latest database run remains
`2026-12-08-B04-T28-pytest.md`: 67 passed).
