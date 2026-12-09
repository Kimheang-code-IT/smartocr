# Evidence EV-2026-12-09-mechanisms — C04/D01/E01 unit suite

**Records:** `backend/C04-D01-E01-mechanisms-2026-12-09.md` (`DEC-14` continuation session)
**Date:** 2026-12-09
**Owner:** Un Vongvechika (@Ladychka)
**Kind:** executed test runs — **unit only; no database was contacted**
**Attribution:** AI-assisted implementation by the agent under the owner's 2026-12-09 continuation instruction (`DEC-14`); `B-09` remains open; the student's line-by-line review is outstanding
**Source commits:** `071f5af` (C04 saga), `9973149` (D01/D04 lifecycle), `e546f6f` (E01 result validation), `8c19486` (E01 normalization)

## Environment

Python 3.13.5 (`C:\Users\vechika\miniconda3\python.exe`), pytest 9.0.2, Windows 11, workdir
`backend/`, branch `feature/49-backend-foundation`. The 30 database-marked tests skipped
with the unchanged explicit message ("…This is a skip, not a pass."); no disposable
PostgreSQL was provisioned because no schema, model or migration changed.

## 1. Per-module runs (each immediately after its implementation cycle)

| Module | Command | Result | Exit |
|---|---|---|---|
| `tests/test_upload_saga.py` | `python -m pytest tests/test_upload_saga.py -q -p no:cacheprovider` | **8 passed** in 0.17s | 0 |
| `tests/test_job_lifecycle.py` | same pattern | **22 passed** in 0.26s | 0 |
| `tests/test_page_results.py` | same pattern | **10 passed** in 0.15s | 0 |
| `tests/test_normalization.py` | same pattern | **4 passed** in 0.15s | 0 |

Unlike the morning's C02/C03 first run, **no test defect was found in these four
modules**; every cycle was green on its first execution.

## 2. Full battery (after all four cycles)

| Command | Result | Exit |
|---|---|---|
| `python -m pytest -q -p no:cacheprovider` (no env vars) | **134 passed, 30 skipped** in 0.54s | 0 |
| `python -m pytest -q -m "not db" -p no:cacheprovider` | **132 passed, 32 deselected** in 0.73s | 0 |

Delta vs the morning evidence (`2026-12-09-C02-C03-unit-pytest.md`: no-DB 90 passed +
30 skipped; unit selection 88): **+44 new unit tests** (8+22+10+4); no existing test
changed result. The battery ran with all four new modules present in the working tree;
the files were then committed byte-identical (`8c19486` — committed after the battery,
content unchanged between run and commit; the other three were committed before it).
The **database suite was NOT executed** — no schema/migration change; the latest database
evidence remains `2026-12-08-B04-T28-pytest.md` (67 passed on a disposable PostgreSQL
16.13, cluster deleted).

Process note, recorded honestly: the first `git add` for the normalization cycle was run
from the wrong working directory (repo-root pathspecs under `backend/`), so nothing was
staged and **no commit was created**; the command was re-run correctly from the
repository root. No history was rewritten.

## 3. What these runs prove

- **C04 (upload saga):** validation precedes any storage write (rejected content stores
  nothing); staged bytes/sha256/size/content-type are exactly the inspected values and
  the key parses; a successful commit passes through and keeps the object; a failed
  commit deletes the object and re-raises the **original** error unmasked; a failed
  compensation raises `CompensationFailedError` with the deletion-obligation value while
  the orphan remains; a staging failure never reaches the commit boundary; restaging
  produces distinct keys and never overwrites.
- **D01/D04 (lifecycle):** exactly the drafted D01-T1…T8 behaviour — creation only into
  `pending`; the full inverse matrix (all 20 undocumented pairs) rejected; terminal
  states sealed; lease guards only on the three worker writes; the `next_states` map is
  exact; the drift canary pins `JOB_STATES` to the provisional schema's `JOB_STATUSES`;
  backoff is deterministic, capped and parameter-only; `retry_allowed`'s boundary
  (`attempt_count == max_attempts → False`) is exact.
- **E01 (validation):** 1-based page numbers with `bool` rejected; batch uniqueness;
  required caller limits enforced (per-page bytes, count); the input is never mutated;
  gaps are allowed (the E02 aggregate policy stays open); strict UTF-8 decoding
  including Khmer; undecodable bytes raise the typed page-failure error.
- **E01 (normalization):** NFC composes deterministically and idempotently; the
  synthetic Khmer sample is canonically stable under NFC/NFD (mechanism determinism
  only — **no Khmer policy claim**); provenance (`normal_form`, `policy_version`) is
  recorded; invalid form/version rejected; the raw text is never modified.

## 4. What they do NOT prove

Anything the gates own: real R2/S3 behaviour (`B-11`); claim/lease concurrency (D3
open; D03/D06 blocked); the D5 output contract; E02 persistence and aggregation;
approved policy values (Q3/Q7/Q12, D04 retry policy); OCR accuracy or the Khmer
normalization policy (D5/D9 — consented samples required). The injected `commit`
callable proves the saga mechanism only against the in-memory fake.
