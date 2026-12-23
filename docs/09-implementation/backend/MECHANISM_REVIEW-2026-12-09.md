# Mechanism Review — 2026-12-09 (overnight session)

**Owner:** Un Vongvechika (@Ladychka)
**Scope:** review of the nine provisional mechanism modules and their tests; find and fix defects that affect actual behaviour. **No new interfaces, contracts or architecture.**
**Authority:** `DEC-14`; owner's overnight delegation. **`B-09` remains open** — nothing here is supervisor-approved, and no student review is claimed.

---

## 1. Method

Each module was read against its tests and then probed with executable checks: boundary values, malformed inputs, overflow, ambiguous transitions, and silent-truncation paths. Findings that were genuine defects were fixed with a regression test; everything else was recorded. Commands and results are in §6.

**Result:** 4 behavioural defects found, 4 fixed. Full no-database suite: **153 passed + 30 skipped** (183 collected).

---

## 2. Defects found and fixed

| ID | Module | Defect | Fix | Commit |
|---|---|---|---|---|
| `F-REV-01` | `intake.py` | `inspect_stream` treated a `None` read as EOF, silently hashing a truncated document while `read_bounded` raised. | Raise `ValueError`; docstring states it. | `529bb2c` |
| `F-REV-02` | `lifecycle.py` | `retry_backoff_seconds(10_000, …)` raised `OverflowError` instead of returning the cap. | Catch overflow and return `maximum_seconds`. | `d1b7aab` |
| `F-REV-03` | `lifecycle.py` | `processing→queued` has two drafted rows (retry vs lease expiry) with different lease guards; `validate_transition` silently returned the first, giving expiry callers the wrong guard. | Optional keyword-only `trigger` selects the exact row; 2-arg call unchanged. | `d1b7aab` |
| `F-REV-04` | `results.py` | Non-`str` `raw_text` raised bare `AttributeError`. | Typed `ResultValidationError`. | `d1b7aab` |

Process note: `F-REV-02/03/04` share commit `d1b7aab` because two `git add`/`git commit` calls ran concurrently and the first staged both files. No history was rewritten; the commit contents and this note are the accurate record. `f8857e0` adds a boundary test for the PDF window.

---

## 3. Module reviews

### 3.1 Document intake — `app/shared/intake.py`

- **Responsibility:** turn untrusted bytes into `(size, sha256, detected MIME)` and enforce the caller's size/type policy.
- **Why:** C01-I2 (sniff, don't trust the client), C01-I3 (hash covers stored bytes), C01-I4 (non-empty), plus F-INT-01 (bounded read).
- **How:** `stage_document` calls `read_bounded` → `inspect_stream(BytesIO)` → `validate_intake`. `read_bounded` loops while `total <= max_bytes`, requesting `min(chunk_size, max_bytes + 1 - total)`; at the limit it probes one byte, so an exact-limit stream is accepted after `max_bytes` and a one-over stream is rejected after `max_bytes + 1`. `inspect_stream` hashes in chunks and keeps the first 1024 bytes for sniffing. `sniff_content_type` checks fixed signatures first, then searches `%PDF-` in the window.
- **Inputs/outputs:** `BinaryIO` + policy → `bytes`/`InspectedContent`; typed `EmptyDocument`, `DocumentTooLarge`, `UnsupportedContentType`; `ValueError` for bad limits or `None` reads.
- **Failure paths:** empty → `EmptyDocument`; oversized → `DocumentTooLarge`; unknown/disallowed signature → `UnsupportedContentType`; non-blocking `None` → `ValueError`.
- **Security/resource:** server-side type only; signature-level, not structural, validation; BMP's 2-byte `BM` can match text; memory bounded by `max_bytes` on the upload path; `inspect_stream` itself is unbounded (documented).
- **Dependencies:** stdlib only; consumed by `storage/upload.py`.
- **Limitations:** no deep PDF/page/decompression validation; PDF header must fit inside 1024 bytes; no shared error registry yet.
- **Tests:** `test_intake.py` (16), `test_bounded_read.py` (9).
- **Defend:** why sniff from bytes; why `max_bytes + 1`; why the exact-limit case needs a one-byte probe; why `inspect_stream` is still unbounded.

### 3.2 Storage port, keys, in-memory fake — `storage/{port,memory,keys}.py`

- **Responsibility:** an internal object-storage boundary (`put/get/head/delete`) over opaque keys, plus a test fake and key construction/validation.
- **Why:** keeps R2 out of domain code and prevents filename/path input from reaching a key.
- **How:** `StoragePort` is a `Protocol`; `InMemoryStorage` stores `{key: (bytes, content_type)}` and injects failures through a hook; `build_document_key` emits `{account}/{documents}/{document}/{uuid}`; `parse_object_key` rejects leading/trailing slashes, backslashes, control/whitespace characters, empty/`.`/`..` segments, wrong segment count, wrong fixed segment, and non-canonical UUIDs.
- **Inputs/outputs:** key + stream → `StoredObject`/`ObjectMeta`/`bool`; invalid keys → `InvalidObjectKey`; storage failures → `StorageUnavailableError`.
- **Failure paths:** missing object → `ObjectMissingError`; delete of missing key → `False` (still success); injected outage → `StorageUnavailableError`.
- **Security/resource:** no public URL or ACL widening; opaque keys contain no filename; **format validation is not authorization** (F-INT-02) — a key naming another account parses fine, so B05 must deny by scope.
- **Dependencies:** `port.py` is standalone; `memory.py` implements it; `keys.py` standalone.
- **Limitations:** no list/presign (Q12, Q4); fake is single-process and non-durable; `get()` returns an unmanaged stream (F-INT-03).
- **Tests:** `test_storage_port.py` (6), `test_storage_keys.py` (many parametrised cases), integration tests.
- **Defend:** why the key has no filename; what `delete` returning `False` means; why two tenants can coexist yet still be unsafe without a scope check.

### 3.3 Upload lifecycle and compensation — `storage/upload.py`

- **Responsibility:** validate → stage bytes → run the injected DB commit → compensate on failure.
- **Why:** a DB rollback cannot undo an object write, so the saga must delete the object when the commit fails.
- **How:** `stage_document` reads via `read_bounded`, inspects the bounded bytes, validates policy, builds the key, puts with the **sniffed** type and the inspected length. `commit_staged_object(storage, key, commit)` returns the commit result; on exception it deletes the object and re-raises the **original** error; if delete also fails it raises `CompensationFailedError` carrying `ObjectDeletionObligation(key, reason)` and both errors.
- **Inputs/outputs:** `StoragePort`, UUIDs, stream, policy, callable → `StagedDocument` / commit result.
- **Failure paths:** validation failure → no write; put failure → nothing stored; commit failure → object deleted; commit+delete failure → obligation value, orphan kept.
- **Security/resource:** no policy constants; private port only; error messages contain the object key but no payload/credentials.
- **Dependencies:** intake, keys, port.
- **Limitations:** the crash window between a successful put and the commit is owned by C06; `BaseException` (interrupt) is not compensated; the payload is buffered up to `max_bytes` by design.
- **Tests:** `test_upload_saga.py` (8), integration failure tests.
- **Defend:** why compensation exists; what the obligation means; why the original commit error is re-raised rather than replaced.

### 3.4 OCR job lifecycle and retry — `modules/ocr/lifecycle.py`

- **Responsibility:** the drafted five-state machine and retry/backoff arithmetic, with no persistence or claiming.
- **Why:** transitions must be domain logic, not ad-hoc writes; the UI states are not the execution states.
- **How:** `ALLOWED_TRANSITIONS` encodes creation→pending, pending→queued, queued→processing, processing→completed/queued/failed, and lease-expiry requeue. `validate_transition` rejects unknown states, non-pending creation and every undocumented pair; `trigger` disambiguates the two `processing→queued` rows. `next_states` lists reachable states. `retry_backoff_seconds` is bounded exponential with caller-supplied values; `retry_allowed` uses `attempt_count < max_attempts`.
- **Inputs/outputs:** state strings/ints → `JobTransition`/`frozenset`/`float`/`bool`; failures → `InvalidTransition`/`ValueError`.
- **Security/resource:** no constants that encode unapproved policy; overflow now capped; no queue/locking claims.
- **Dependencies:** none at runtime; a test-only drift canary imports the provisional ORM tuple.
- **Limitations:** no claiming/leasing (D3), no UI mapping (R-04), no persistence.
- **Tests:** `test_job_lifecycle.py` (23), integration path test.
- **Defend:** why `needs_review` is not a job state; why a re-run is a new job; what `lease_guard` means; why the retry boundary is `<` not `<=`.

### 3.5 OCR result validation — `modules/ocr/results.py`

- **Responsibility:** validate untrusted per-page output before persistence.
- **Why:** malformed model output must become a page failure, not a partial row; page order and uniqueness matter.
- **How:** `decode_raw_bytes` strictly decodes; `validate_page_results` rejects non-int/bool/zero page numbers, duplicates, over-limit text and too many pages, and returns a **new** page-sorted tuple. Gaps are allowed (partial batches).
- **Inputs/outputs:** iterable of `PageResultInput` + required limits → sorted tuple; typed errors.
- **Security/resource:** size checked in UTF-8 bytes; input never mutated; no OCR contract invented (D5).
- **Dependencies:** none.
- **Limitations:** no confidence/fields/model metadata; partial-batch policy is E02's open question.
- **Tests:** `test_page_results.py` (11), integration test.
- **Defend:** why gaps are allowed; why empty text is allowed; why the return is a new tuple.

### 3.6 Normalization — `modules/ocr/normalization.py`

- **Responsibility:** apply a **caller-chosen** Unicode form and record provenance.
- **Why:** Khmer NFC vs NFKC is an open research question; raw text must stay untouched.
- **How:** `normalize_text(text, form=..., policy_version=...)` validates the form against NFC/NFD/NFKC/NFKD, requires a non-empty version, and returns `NormalizedText(value, normal_form, policy_version)`; the input string is unchanged.
- **Inputs/outputs:** `str` + form + version → frozen value; `ValueError` for bad form/version.
- **Security/resource:** no policy claim; no Khmer accuracy claim; pure function.
- **Dependencies:** `unicodedata` only.
- **Limitations:** Khmer policy needs consented samples (D5/D9); non-`str` input fails with `TypeError` (typed contract).
- **Tests:** `test_normalization.py` (4), integration test.
- **Defend:** why `form` has no default; why normalization returns a separate value; why this is not an accuracy claim.

### 3.7 Integration composition — `tests/test_mechanism_integration.py`

- **Responsibility:** prove the modules agree when composed: intake → key → staged object → injected commit → image header → lifecycle → results → normalization.
- **Why:** unit tests can pass while the seams disagree.
- **How:** synthetic PNG header, `InMemoryStorage`, dict-backed commit, literal page results, NFC. Failure tests cover commit failure, put outage, compensation failure, invalid transitions and invalid results.
- **Limitations:** no DB, R2, HTTP or model; no concurrency; one process.
- **Defend:** what the composition proves and what it explicitly does not.

---

## 4. What the student must review (not claimed as done)

1. Re-derive `read_bounded`'s `max_bytes + 1` bound on paper and explain the exact-limit probe.
2. Explain why `stage_document` uses two passes (bounded read, then inspect) and the memory/CPU trade-off.
3. Explain the compensation error precedence (`CompensationFailedError` vs the original commit error).
4. Explain why the two `processing→queued` rows exist and why a trigger is needed to select one.
5. Explain why gaps in page numbers are allowed but duplicates are not.
6. Explain why normalization has no default form and no Khmer policy.
7. Explain why key-format validation is not tenant authorization.

## 5. Verification limits

- No database was contacted: all 30 `db` tests skipped for the unchanged reason (`SMARTOCR_TEST_DATABASE_URL` absent).
- No R2, HTTP, model or real document; no concurrency; no Khmer accuracy evaluation.
- Fixes are AI-assisted under `DEC-14`; **`B-09` is still open**, and the student's line-by-line review is outstanding.

## 6. Commands executed (2026-12-09)

| Command (cwd `backend/`) | Result |
|---|---|
| `pytest tests/test_intake.py tests/test_job_lifecycle.py tests/test_page_results.py -q` | 48 passed (before the PDF-window test) |
| `pytest tests/test_job_lifecycle.py -q` | 23 passed |
| `pytest tests/test_intake.py -q` | 16 passed |
| `pytest tests/test_bounded_read.py -q` | 9 passed (unchanged) |
| `pytest -q` | **153 passed, 30 skipped** (183 collected) |
