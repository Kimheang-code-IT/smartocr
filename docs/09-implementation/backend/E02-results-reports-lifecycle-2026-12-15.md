# E02/E05/F05/C06: result reading, account snapshot, object audit, attempt-recording review (implementation record)

| Field | Value |
|---|---|
| IDs | V2.0 **E02** (aggregation, read side), **E05** (tenant reads), **F05.02/.04/.05** (snapshot aggregates), **C06.01/.05** (missing-object detection, dry run), **D06** review fixes `F-D05-01`, `F-D05-02`; ADR-003 §8 |
| Owner | Un Vongvechika (@Ladychka) |
| Author | **AI-drafted** (Claude Code) under `DEC-24`; student line-by-line review pending (not claimed) |
| Commits | `e67a904` (review fixes), `6a2efaa` (result reader), `23a2a18` (snapshot), `1a5509f` (object audit) |
| Design | **Proposed**, provisional. Status mapping awaits Kimheang (A02 Q10); metric definitions await review; D3/D5/D6/E02-policy open |
| Verification | **Passed for stated tests**: full suite **442 passed** on disposable PostgreSQL 16.13 (`evidence-index/2026-12-15-E02-results-pytest.md`) |

## 1. Eligibility check (what can proceed without D3 or an approved contract)

| Requirement | Eligible now? | Reason |
|---|---|---|
| D06 review of the attempt recorder | Yes | Own code; defects fixed (§2) |
| E02 result retrieval, page order, raw/normalized, document-level text | **Yes** | Tables exist (rev. 0003); drafted A02 §9 rules exist |
| Review-state changes (`pending` → `accepted`) | No | Who or what sets `pending` is undecided; the transitions are not drafted |
| E03 corrections, provenance, concurrent edits | **No** | No corrections table in the approved-for-draft schema; adding one is a schema change (`B-04`) |
| E04 versioned retrieval | Partly | Depends on E03 |
| E05 tenant-safe reads | Yes, for the new reads | Every new query scoped; negative tests added |
| F01/F02/F03 extraction, classification | **No** | Field contract (F01, D5), extracted-fields table, D7 |
| F04 text search | **No** | D6 (search method) not reviewed; no Khmer search claim allowed |
| F05 aggregates, "as of now" | **Yes** | Counts need no time-zone rule |
| F05 date-window reports, usage | No | F05.01 time-zone rule; F05.03 usage is Kimheang's |
| F06 export feed | No | Export contract and F04/F05 prerequisites |
| C05.05 permanent purge | **No** | The drafted design (A03 §9) needs an `object_deletions` table in the same transaction (schema review) |
| C06 missing-object detection, dry run | **Yes** | Read-only; uses `head`/`get` |
| C06 orphan objects, cleanup | No | No `list` in `StoragePort`; grace period and retention (Q17) undecided |

## 2. Focused review of attempt persistence

| Check | Result |
|---|---|
| Stale lease rejected | Already covered (d05_db_10/11) |
| Attempt-number validation | Worked but was untested; **test added** (d05_db_23) |
| Atomic persistence / rollback on DB failure | Already covered (d05_db_15) |
| Concurrent duplicate completion | Already covered (d05_db_16) |
| **Repeated result with different content** | **Defect `F-D05-01`**: a re-send was accepted as an identical replay when only the outcome **kind** matched, so different page text, error code or normalization policy was silently dropped. **Fixed:** the stored result (outcome, error code, every page's number, raw text, normalized text and `unicode_policy`) is compared with the re-sent one. A difference raises `ConflictingReplay` (a `StaleAttempt`) and writes nothing; the first result stays. Tests d05_db_17/18/19; a mutation comparing only the kind fails all three |
| Tenant boundaries | Already covered (d05_db_14) |
| Raw text preserved / normalization provenance | Already covered (d05_db_01); also compared on replay now |
| **Retry-limit consistency** | **Defect `F-D05-02`**: the recorder accepted a `retry` on the job's final attempt. The drafted D01 guard is `attempt < max`; only `run_attempt` enforced it. **Fixed:** refused, nothing written (d05_db_24 failed before the fix) |

## 3. Result reader (`app/modules/ocr/result_reader.py`)

- `OcrResultReader(session).view(scope, document_id, include_trashed=False) -> DocumentOcrView | None`, and `OcrResultService.document_view(actor, document_id)` (authorizes `ocr.read`, maps a missing document to `ResourceNotFound("document")`).
- **Status:** `derive_status` / `derive_status_from` implement the drafted A02 §9 table from the latest job (newest `created_at`, then `id`) and `review_state`. Unknown values raise instead of guessing.
- **Text:** `DocumentText(job_id, attempt_number, pages)`. The pages come from the **newest completed job**, completing attempt only (`attempt_number = attempt_count`), ordered by `page_number`. Each page has raw text, normalized text and `unicode_policy`. `joined(kind)` concatenates pages with a form feed (`\f`). For `normalized`, a page without normalized text gives `""`; raw text is never substituted.
- **Decision (`DEC-24`):** while a re-run is queued or running, or after it fails, the previous completed text stays readable and the status shows the newer run. The alternative (no text unless the latest job completed) would make text vanish during every re-run. This is reversible in one query.
- **Isolation:** the document is looked up through `SqlDocumentRepository.get` with the caller's `Scope` (no new cross-module table read). Another account's document, a missing one and a trashed one (by default) all give `None`. Every OCR query also filters on `account_id`.
- **Consistency:** statements run in one READ COMMITTED transaction. A job finishing between statements can show `processing` with the previous text. Committed page rows never change, so the text itself is always one consistent run.

## 4. Account snapshot (`app/modules/reports/repository.py`)

Placement: `backend/README.md` gives each module's `repository.py` to Ladychka; the `reports` service, routes and export remain Kimheang's. Metric dictionary in the module docstring. Main rules:

- **"As of now" only**; no date windows until F05.01 is decided.
- Active documents by derived status (same function as the reader, so the two cannot disagree; the six statuses sum to `documents_active`).
- Jobs by state include jobs of trashed documents (operational count).
- `pages_recognized` counts completing-attempt pages of completed jobs; **every run counts**.
- **One SQL statement**, so all numbers come from one snapshot.
- Deleted (purged) rows leave the counts; no history (F05.06).

## 5. Object audit (`app/modules/documents/object_audit.py`)

- `audit_document_objects(scope, storage=, uow_factory=, page_size=, verify_content=False) -> ObjectAuditReport(documents_checked, findings, complete)`.
- Finding kinds: `foreign_key`, `missing`, `size_mismatch`, `type_mismatch`, `checksum_mismatch` (only with `verify_content`). Trashed documents are included and flagged.
- `SqlDocumentRepository.storage_refs(scope, after=, limit=)`: keyset paging by `id`, so rows changing during the scan do not shift pages.
- **No DB transaction is open during storage calls.**
- **An outage stops the audit:** `complete=False`, never reported as `missing`.
- No writes, no deletions, no retries.
- **Not detectable:** orphan objects, because `StoragePort` has no `list`.

## 6. Tests

| Module | Count | Mutations detected |
|---|---|---|
| `test_d05_attempt_recording_db.py` (added) | +5 db (17, 18, 19, 23, 24) | compare-kind-only → 17/18/19 |
| `test_e02_result_reader.py` | 10 unit | n/a |
| `test_e02_result_reader_db.py` | 9 db | attempt filter removed → db_07; no fallback to previous completed job → db_06 |
| `test_f05_report_repository_db.py` | 4 db | page account filter removed → db_04; attempt filter removed → db_03 |
| `test_c06_object_audit_db.py` | 6 db | outage reported as missing → db_05; trashed skipped → db_02 |

All mutated files were restored and checked identical with `cmp`.

## 7. Limitations

- No running worker (D3). Results in tests come from `simulate_claim`.
- `review_state` is set by SQL in tests; no service changes it.
- No corrections, so "corrected vs raw" (E04.04) cannot exist yet. The reader returns raw and normalized only.
- Snapshot counts are unindexed aggregates over one account; no `EXPLAIN` or latency measured (none claimed).
- Object audit runs against the in-memory fake only; R2 behaviour is unverified (`B-06`/`B-11`).

## 8. Defence questions (for the student)

1. Why must a re-send with different text be refused rather than accepted or merged?
2. Why does the reader keep showing the previous text during a re-run? What would a user see with the alternative?
3. Why are all report counts computed in one SQL statement?
4. Why must a storage outage never appear as "missing objects"?
5. Why can't this audit find orphan objects?

## 9. Change history

| Date | Change |
|---|---|
| 2026-12-15 | Implemented and verified (AI-drafted, `DEC-24`) |
