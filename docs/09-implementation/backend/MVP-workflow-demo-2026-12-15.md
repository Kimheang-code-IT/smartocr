# MVP workflow demonstration, document service, requirement status and decision queue (implementation record)

| Field | Value |
|---|---|
| IDs | Synthetic demonstration toward V2.0 **D07/G05/I01**; **D05** fix `F-MVP-01`; **C05** document service; V2.0 status review; consolidated decision queue |
| Owner | Un Vongvechika (@Ladychka) |
| Author | **AI-drafted** (Claude Code) under `DEC-25`; student line-by-line review pending (not claimed) |
| Commits | `3e9acbd` (demo + storage classification), `ffef679` (document service) |
| Design | **Proposed**, provisional; nothing here is a team or supervisor approval |
| Verification | **Passed for stated tests**: full suite **461 passed** on disposable PostgreSQL 16.13 (`evidence-index/2026-12-15-MVP-demo-pytest.md`) |

## 1. The demonstration

**What it is:** `backend/tests/test_mvp_workflow_db.py::test_mvp_01`, an executable pytest scenario on real Alembic migrations and real services. **It is not production integration:** there is no HTTP layer, queue, inference service or R2.

**How to run** (macOS; the script creates a disposable cluster, marks it, runs, and deletes it):

```sh
cd smartocr/backend
<scratchpad>/run_pg_suite.sh tests/test_mvp_workflow_db.py -v
```

Any disposable PostgreSQL 16 database also works, as long as it satisfies the B04-R01 guard: `SMARTOCR_TEST_DATABASE_URL`, `SMARTOCR_TEST_ALLOW_DESTRUCTIVE=yes`, and the database marker `smartocr.test_disposable='yes'`.

| Step | Component exercised (real) | Synthetic substitute |
|---|---|---|
| 1 Account, user, membership | ORM models, `tests.tenancy.make_member` | Test role per membership |
| 2–4 Upload, validate, hash, store | `DocumentUploadService` → `stage_document` (type sniff, size limit, SHA-256) | `InMemoryStorage` (R2) |
| 5 Metadata | `SqlDocumentRepository.add` (R2 membership check, constraints); `verify_stored_object` | — |
| 6 Submit OCR | `OcrSubmissionService.start_job` (created + queued in one transaction) | `AllowAll` authorizer |
| 7 Claimed job | — | `simulate_claim` (D3 open) |
| 8 Worker step | `process_claimed_job` → `run_attempt` | `ScriptedEngine` (dots.mOCR/vLLM); `WholeFilePage` (PDF rendering) |
| 9 Validate, normalize | `validate_page_results`, `normalize_text` (NFC, versioned) | — |
| 10 Persist | `AttemptRecorder` (fencing, atomic pages + attempt + job) | — |
| 11 Status and text | `OcrResultService.document_view` | — |
| 12 Account counts | `ReportRepository.account_snapshot` | — |
| 13 Reconciliation | `audit_document_objects(verify_content=True)` | `InMemoryStorage` |

The scripted text is mixed Khmer and English, with a decomposed "é". The test shows the raw text kept exactly and the normalized text in NFC with the `NFC;demo-v1` provenance. **This is not an OCR-quality result:** no model ran.

## 2. Failure-scenario coverage

| Scenario | Evidence (test) | Level |
|---|---|---|
| Invalid document | `s6_u05`; **`mvp_02[invalid-document]`** (new: no row, no object) | unit + db |
| Oversized upload | `s6_u05`; **`mvp_02[oversized]`** | unit + db |
| Storage unavailable (upload) | `s6_u06`; **`mvp_03`** | unit + db |
| DB transaction failure | `s6_db_02` (duplicate name, no orphan); `d05_db_15` (page insert rolls back) | db |
| Upload compensation failure | `s6_u08`; **`mvp_04`** (real unique index + failing delete → obligation) | unit + db |
| Duplicate OCR submission | `s5_db_*` replay, `s6_ocr_db_02` | db |
| Failed OCR processing | `d05_db_03`, `d05_04/07` | unit + db |
| Retry exhaustion | `d05_03`, `d05_db_21`; **`mvp_05`** (three real attempts → failed; counts) | unit + db |
| Stale worker ownership | `d05_db_10/11` | db |
| Conflicting result replay | `d05_db_17/18/19` | db |
| Cross-account access | `e02_db_08`, `f05_db_04`, `c06_db_06`, `s6_ocr_db_03/05`; **`mvp_08`** across reader, jobs, counts and audit | db |
| Missing stored object | `c06_db_02` (audit); **`mvp_06`** (processing) | db |
| Incomplete reconciliation | `c06_db_05` | db |
| Storage outage during processing | **`mvp_07`** (new) | db |

### Defect found by the demonstration: `F-MVP-01`

**Symptom.** A job whose original had been deleted was retried as `engine_unexpected` until the budget was spent, then failed with a misleading code. A storage outage while opening pages was likewise reported as an engine problem.

**Confirmed cause.** `run_attempt` classified every non-engine exception as `engine_unexpected`.

**Fix.**
- `ObjectMissingError` now fails the attempt at once with `source_missing`, so no engine call is made.
- `StorageUnavailableError` is retried while the budget lasts, with `storage_unavailable`.

**Regression evidence.** `mvp_06` and `mvp_07` failed before the fix. Unit tests `d05_12` and `d05_13` were added. Removing the branch (mutation) fails `mvp_06` and `d05_12`.

## 3. Document service (`app/modules/documents/service.py`)

A02 §6 subset over the existing repository: `list_documents`, `get_document`, `rename_document` (cleaned name, optimistic `expected_version`), `trash_documents`, `restore_documents`.

- **Batches are all-or-nothing:** a missing id, another account's id, or a restore conflict rolls back the whole unit of work.
- **Input is checked before any write:** the batch must be non-empty and is de-duplicated; its size is capped by `BatchPolicy.max_items`, which has no default; each item is authorized.

**Deliberately not done by AI: the folder service.** `SqlFolderRepository` already supports add, get, list, path, rename, move, trash and restore. A `FolderService` would follow exactly the pattern of `DocumentService`. It is left as a small, well-specified piece for the student to write and defend. The documents module is otherwise approaching a complete subsystem, which A3 says AI must not deliver alone.

## 4. V2.0 requirement status (2026-12-15)

Statuses follow C5. "Implemented" means implemented and verified by the stated tests only, and never approved.

| Category | Tasks |
|---|---|
| **Implemented** (provisional, review pending) | B02; B03 and B04 (provisional schema); B05 (repositories, UoW, services); C01 (draft); C03; C04 (upload saga) |
| **Partially implemented** | C02 (port, fake, contract suite; no R2 adapter); C05 (document service; folder service, move/copy and purge missing); C06 (missing-object audit; orphans and cleanup missing); D01 (drafted transition table; T7b proposed); D02 (done; Q7 transport open); D04 (backoff and budget done; heartbeat needs D3); D05 (worker step and persistence; real adapter missing); D06 (fencing and replay done; stale-lease recovery needs D3); E01 (raw/normalized/provenance; limits E01-P7 open); E02 (all-or-nothing attempts, reading, aggregation; partial-failure policy open); E05 (new reads scoped and tested; full query audit E05.01 not run); F05 ("as of now" counts; date windows and usage missing); H01 (461 tests; CI missing) |
| **Independently executable now** | Folder service (**student-authored**, §3); E05.01 tenant-isolation matrix over every query; H05 data dictionary from actual migrations (**student-authored**); I04 runbook draft (setup, migration, demo, audit) |
| **Integration-dependent** (Kimheang) | D05 inference adapter, timeouts and page rendering; D07 end-to-end browser → API → worker; routes for every service; H02 API negative tests; F06 endpoints |
| **Team- or supervisor-approval-dependent** | D03 claim/renew/recover (D3, ADR-003); E03 corrections and E04 versions (table design); F01/F02 extraction (D5); F03 (D7); F04 search (D6); C05.05 purge and C06 cleanup (`object_deletions`, Q17); A02 §9 status mapping (Q10); R4 API-key owner; Q7; B-04 schema; B-05 contracts; B-09 AI authorization |
| **Infrastructure-dependent** | C02 R2 adapter (B-06, B-11); G02 tuning; G03 backup/restore; CI (B-08); H03 metrics (consented data, D9, real model) |
| **Student-authorship-dependent** | All review of AI-drafted code (S1–S6, D05, E02, MVP); folder service; H05; I01–I03 defence material; thesis text (Sokry coordinates) |

## 5. Consolidated decision queue (recommendations; none approved)

| # | Decision | Recommendation | Alternatives | Reasoning | Risks | Affects |
|---|---|---|---|---|---|---|
| 1 | **D3 queue** | Approve ADR-003 option A: PostgreSQL `FOR UPDATE SKIP LOCKED`, lease token, attempt number, heartbeat, recovery, and T7b (expired final attempt → `failed`, `lease_expired`) | pgmq; procrastinate; Redis/broker | No new container or dependency (C1). The schema and fencing already exist and are tested | Polling load; long inference vs lease length (needs Kimheang's timeouts) | D03, D04, D06, D07, I01 |
| 2 | **E03/E04 corrections** | New table `page_corrections(id, account_id, document_id, page_number, source_page_result_id, corrected_text, actor_user_id, reason, revision, created_at)`, append-only. The current correction is the highest revision. Optimistic concurrency via `documents.version` or `revision`. Raw text never changes; reprocessing never touches corrections (shown as "corrected against an older run") | Mutable corrected column on `page_results`; JSON history | Append-only keeps provenance and audit; one row per change is simple to defend | Choosing what search/export reads (raw, normalized or corrected); unbounded growth | E03, E04, F04, F06 |
| 3 | **C05/C06 deletion obligations** | Approve the drafted `object_deletions(id, account_id, storage_key, reason, created_at, attempts, last_error, completed_at)`, written in the purge transaction and also by the upload saga's failed compensation. A sweeper deletes objects with bounded attempts | In-memory obligation sink only (today); synchronous delete in the request | The only design where a DB commit cannot leave an untracked object behind | Sweeper scheduling (worker task vs cron) | C05.05, C06, G04, mvp_04 |
| 4 | **Q17 trash retention** | Indefinite trash until an explicit purge for the MVP. Make automatic purge a later, configurable value | 30-day automatic purge (illustrative in A02) | Nothing deletes user data without an explicit action; no value is invented | Storage growth (small at thesis scale) | C05, C06, G04 |
| 5 | **Q7 upload idempotency** | `Idempotency-Key` header (Kimheang) stored in a new `documents.upload_key` column, unique per account, retained with the document | Dedupe by content hash (D8); no idempotency | A client retry must not create a second document (R6). The hash is not identity | Header name and retention are Kimheang's API contract | C04, D02, R6 |
| 6 | **F05 reporting time zone** | Store UTC (already). Reports take an explicit IANA time zone per request or account, defaulting to `Asia/Phnom_Penh`; day windows are `[start, end)` in that zone | UTC-only reports | Users read dates in local time; half-open windows avoid double counting | Account-level time-zone setting needs a column | F05, F06 |
| 7 | **D6 search** | Run a small measured experiment first: PostgreSQL FTS (`simple` config) vs `pg_trgm` on normalized text, with synthetic Khmer and English. Decide only from the measurements | External index (container or dependency, C1) | Khmer has no spaces, so word-based FTS is doubtful; trigram is language-neutral but heavier. No claim without data | Synthetic text is not real data (D9) | F04, F06 |
| 8 | **D7 classification and extraction** | MVP: keep `documents.category` as a user-set label only and drop automatic classification from the claims. Agree an extraction contract only after D5 shows real output | Build a rule or model classifier | Without D5 output, any field contract would be invented | Proposal scope change needs the supervisor | F01–F03 |
| 9 | **D5/D9 output and normalization** | Capture one real, versioned dots.mOCR response on a consented sample. Keep NFC with an explicit policy version (current code). Write the limits E01-P7 from that response | Assume a contract now | Everything downstream depends on the real shape | Needs GPU spend (authorization) and consent | D05, E01, F01, H03 |
| 10 | **Q10 status mapping** | Confirm the A02 §9 mapping, already implemented in the reader | Store a status column | Derived status cannot drift from the jobs | Frontend adapter change (`needs_review`) | E02, frontend |
| 11 | **Who sets `review_state = pending`** | For the MVP, every completed job sets `pending` and the user accepts. Add a confidence threshold later, after D5 | Never pending; threshold now | Simple and honest without confidence data | More clicks for users | E02–E04 |
| 12 | **R4 API-key uploads** | The document owner is the user who created the key | Service user per account | Keeps the R2 membership rule meaningful | The key creator may leave the account (decide then) | C04, developer API |

Gating items not in the table because they are not technical choices: **B-09** (supervisor authorization of AI-assisted coding), the student's review, B-04/B-05 (Kimheang's schema and contract review), B-06/B-11 (R2), B-08 (CI).

## 6. Demonstration vs production

| Area | Demonstration | Production need |
|---|---|---|
| Entry point | Direct service calls in pytest | Kimheang's FastAPI routes, auth, OpenAPI |
| Authorization | `AllowAll` | Real `Authorizer` (roles, Q14) |
| Storage | `InMemoryStorage` | R2 adapter passing `StoragePortContract` (B-06/B-11) |
| Queue | `simulate_claim` SQL | Claim/renew/recover module + worker loop (D3) |
| Engine | `ScriptedEngine` | Inference adapter with timeouts (Kimheang), real model (D5) |
| Pages | Whole file per "page" | PDF/image page rendering (Kimheang) |
| Data | Synthetic | Consented documents (D9) |
| Runtime | One process, disposable DB | Five containers (C1), CI, deployment (Kimheang) |

## 7. Limitations

- The demo test reaches into `InMemoryStorage` internals (`_objects`, `_failure_hook`) to inject failures. This is test-only.
- No performance or OCR-quality claim.
- `review_state` is set only by tests.

## 8. Change history

| Date | Change |
|---|---|
| 2026-12-15 | Demonstration, `F-MVP-01` fix, document service, status review and decision queue (AI-drafted, `DEC-25`) |
