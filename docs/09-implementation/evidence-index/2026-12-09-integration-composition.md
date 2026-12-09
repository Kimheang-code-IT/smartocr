# Evidence — 2026-12-09 — Isolated composition of the provisional mechanism modules

**Record:** EV-2026-12-09-02
**Supports:** `backend/C04-D01-E01-mechanisms-2026-12-09.md`, `backend/C02-C03-storage-intake-utilities-2026-12-09.md`
**Type:** executed test run + review. **No database, no R2, no HTTP.**

---

## 1. Environment and tree

| Item | Value |
|---|---|
| Date | 2026-12-09 |
| Branch / HEAD at start | `feature/49-backend-foundation` / `ce77baa` |
| OS / Python | Windows, PowerShell 5.1 · Python 3.13.5 |
| Working tree | clean except untracked `frontend/.smoke.log` (excluded, untouched) |
| Shared `smartocr/AGENTS.md` | read only; not modified |
| Database | **not used** — every test here is database-free |
| Storage | `InMemoryStorage` fake only; **no R2** |

---

## 2. Executed commands and observed results

| # | Command (cwd `backend/`) | Observed | Exit |
|---|---|---|---|
| 1 | `python -m pytest --collect-only -q` | **170 tests collected** (164 before this session + 6 new) | 0 |
| 2 | `python -m pytest -q` | **140 passed, 30 skipped** in 1.35s (skips = `SMARTOCR_TEST_DATABASE_URL` not set) | 0 |
| 3 | `python -m pytest tests/test_upload_saga.py tests/test_job_lifecycle.py tests/test_page_results.py tests/test_normalization.py -q` | **44 passed** in 0.61s | 0 |
| 4 | `python -m pytest tests/test_mechanism_integration.py -q` | **6 passed** in 0.53s | 0 |
| 5 | buffering probe (inline Python, §4) | 2,097,160 bytes read before a 1,024-byte policy rejected the upload | 0 |

Per-module collection (test functions): upload saga **8**, job lifecycle **22**, page results **10**, normalization **4** = **44**; integration **6**.

### Test-authoring errors during this run

One: the first integration run asserted `"completed" not in next_states("processing")`, which is false — `completed` is a legal target from `processing`. The **test was wrong, not the code**; the assertion was corrected to the drafted reachable set and the suite re-ran green. No production module was changed.

---

## 3. What was actually composed

`tests/test_mechanism_integration.py` runs the nine modules in one flow, using only existing capabilities:

| Step | Module | Observed |
|---|---|---|
| 1 | `app/shared/intake.py` | synthetic PNG sniffed as `image/png`; size and SHA-256 match the bytes |
| 2 | `app/shared/storage/keys.py` | key round-trips to the same account/document; no filename, no `..` |
| 3 | `app/shared/storage/upload.py` | stage → injected commit returns the row handle; object retained |
| 4 | `app/shared/storage/memory.py` | stored bytes are byte-identical to the upload |
| 5 | `app/shared/imaging.py` | PNG IHDR dimensions read as 1200×800 from the same bytes |
| 6 | `app/modules/ocr/lifecycle.py` | creation → pending → queued → processing → completed via the drafted triggers only |
| 7 | `app/modules/ocr/results.py` | out-of-order pages validated, de-duplicated and returned page-sorted |
| 8 | `app/modules/ocr/normalization.py` | NFC applied as a separate value with `policy_version`; raw text and stored bytes unchanged |

**Failure scenarios executed (all green):**

| Scenario | Test | Observed behaviour |
|---|---|---|
| Persistence callback failure | `test_persistence_callback_failure_removes_the_staged_object` | original `RuntimeError` re-raised; store empty |
| Storage outage during staging | `test_storage_outage_prevents_any_commit` | typed `StorageUnavailableError`; nothing stored; no commit called |
| Compensation failure | `test_failed_compensation_reports_a_deletion_obligation` | `CompensationFailedError` carries key + reason + both errors; orphan remains |
| Invalid job transitions | `test_invalid_transitions_and_results_are_rejected_at_the_boundary` | `completed→processing`, `queued→failed`, `pending→processing`, `None→queued` all rejected |
| Invalid OCR results | same test | duplicate page, page 0 and undecodable bytes rejected |
| Two tenants in one store | `test_two_accounts_share_a_store_without_key_collision` | distinct keys; deleting one leaves the other |

---

## 4. Resource probe (reproduction for F-INT-01)

```python
class Counting(io.BytesIO):
    def read(self, *a):
        chunk = super().read(*a); self.read_bytes += len(chunk); return chunk

payload = b"\x89PNG\r\n\x1a\n" + b"\x00" * (2 * 1024 * 1024)
stage_document(storage, account, document, Counting(payload),
               allowed_mime_types={"image/png"}, max_bytes=1024)
```

Observed: `DocumentTooLarge` raised **after** `bytes_read_before_rejection = 2097160` with a `max_bytes` policy of **1024**. The module docstring says the buffer is "bounded by the caller's `max_bytes`"; it is not.

---

## 5. Review findings (recorded, not fixed)

| ID | Area | Finding | Severity / impact |
|---|---|---|---|
| `F-INT-01` | File parsing / resource cleanup | `stage_document` (and `inspect_stream` when called directly) reads the stream to EOF **before** `max_bytes` is enforced. A caller can force unbounded memory with one oversized upload. Proposed fix: bounded read loop of at most `max_bytes + 1` bytes, reject on overflow, keep the hash==stored-bytes guarantee; add a regression test. | **Closed 2026-12-09 (§8)** — was high for the future upload route; unreachable from HTTP today |
| `F-INT-02` | Tenant isolation | The storage boundary validates key **format**, not caller **scope**: `parse_object_key` returns whatever account the key names, and the fake stores by full key. Two tenants coexist without collision, but **no denial path exists** here. Isolation must be enforced in B05's service/repository layer; this must not be read as isolation evidence. | **Partially addressed 2026-12-09** — `require_object_key_scope` exists; B05 must call it |
| `F-INT-03` | Resource cleanup | `StoragePort.get()` returns an open stream with no context-manager wrapper; callers must close it. The fake's `BytesIO` is safe, a future R2 stream may not be. | **Closed 2026-12-09** — `read_object_bytes` closes the stream in `finally` |
| `F-INT-04` | Data integrity | The sniffed content type is passed to `put`, but the port does not verify it; a future R2 adapter must store/compare the server-sniffed value, not a client claim (M-13). | Medium, deferred to `B-11` |
| `F-INT-05` | Credential/data exposure | Error strings embed the full object key (account and document UUIDs). Not a secret, but log-redaction policy should confirm it. | Low |
| `F-INT-06` | Compensation failure | `commit_staged_object` compensates `Exception`, not `BaseException`; `SystemExit`/`KeyboardInterrupt` leave the documented orphan (C04.05). Correctly documented, not fixed. | Accepted, C06 owns reconciliation |
| `F-INT-07` | Documentation | The mechanism record's prose ("8/22/10/4") counts **test functions**, while its §7 matrix counts **scenario IDs**. Both are true; §6 below reconciles them. | Documentation only |

No credential, token, private URL, real document or personal data appears in any test or this file.

---

## 6. Count reconciliation: 44 vs 26

The two numbers measure different units; neither replaces the other.

| Module | Test functions (pytest) | Scenario IDs in the record's §7 matrix |
|---|---|---|
| C04 upload saga | 8 | 8 (`T-C04-01…08`) |
| D01 lifecycle | 22 | 7 (`T-D01-01…07`) |
| D04 helpers | *(inside lifecycle file)* | 2 (`T-D04-01…02`) |
| Result validation | 10 | 6 (`T-RES-01…06`) |
| Normalization | 4 | 3 (`T-E01-01…03`) |
| **Total** | **44** | **26** |

Why they differ: `T-D01-04` is one scenario implemented as a parametrised inverse matrix (many pairs, one test), and one scenario ID can be covered by several focused test functions (e.g. the D01 guard-flag and drift-canary checks). The **44** is the pytest result; the **26** is the design-scenario inventory. This session's run confirms **44 passed** in those four modules (command 3), so the "44 new passing tests" statement is accurate; the "26" is the matrix, not a lower test result.

---

## 7. What this evidence does **not** prove

- No database row, migration, constraint or transaction was exercised (all `db` tests skipped: 30).
- No R2, credential, network, HTTP route or public contract exists or was used.
- No real document was processed; the "document" is a synthetic PNG header.
- No OCR model, inference call or OCR text contract was used; the "results" are literals.
- No concurrency, lease, crash-recovery or multi-process behaviour was tested.
- Khmer normalization is **not** evaluated; NFC was applied as a caller choice, not a policy.
- `B-04`, `B-05`, `B-06`, `B-09`, `B-11` and D1–D9 remain open; nothing here is approved.

---

## 8. Post-remediation verification — F-INT-01 (2026-12-09, session 16)

**Change:** `app/shared/intake.py` gained `read_bounded(...)` (limit enforced during reading, ≤ `max_bytes + 1` consumed, short-read loop, no seek); `stage_document` now reads through it. Full design and boundary matrix: `backend/C04-D01-E01-mechanisms-2026-12-09.md` §12.

| # | Command (cwd `backend/`) | Observed | Exit |
|---|---|---|---|
| 1 | `python -m pytest tests/test_bounded_read.py -q` | **9 passed** | 0 |
| 2 | `python -m pytest tests/test_upload_saga.py tests/test_intake.py tests/test_mechanism_integration.py -q` | **28 passed** (no regression) | 0 |
| 3 | `python -m pytest -q` | **149 passed, 30 skipped** (179 collected; DB skips unchanged) | 0 |
| 4 | instrumented reproduction: 2,097,160-byte payload, 1,024-byte limit | rejected after **1,025 bytes consumed** (previous run: 2,097,160) | 0 |

Boundary results recorded in the mechanism record §12.3: empty→0 bytes/`EmptyDocument`; 50 B→50; 64 B at a 64 B limit→64 (EOF probe consumes nothing); 65 B at 64→65/`DocumentTooLarge`; non-seekable accepted; 7-byte short chunks accepted with exact SHA-256; oversize leaves storage untouched and never reaches the commit callback.

**F-INT-03 disposition:** precise eligible remediation identified (a `read_object_bytes(storage, key)` helper with `try/finally close()`, or `contextlib.closing` at call sites — additive, no `StoragePort` change) and deliberately **left open**: no production caller exists, so adding it now would be a speculative interface.
