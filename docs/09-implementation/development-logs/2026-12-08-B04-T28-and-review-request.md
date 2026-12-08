# Development log — 2026-12-08 (tenth session): T-B04-28 and the Kimheang review request

**Owner:** Un Vongvechika (@Ladychka)
**Branch:** `feature/49-backend-foundation` (local; not pushed, no PR)
**Authorization:** `DEC-13` (send the review request; add `DEF-B04-03`/`T-B04-28` to scope). `B-09` open and unchanged; this task approval is not broader academic authorization.
**AI assistance:** the agent (Claude Code) wrote the test module, ran the verification and drafted the record and message updates under the owner's instruction. The student has not yet reviewed the code line by line.

## 1. Objectives

1. Finalize and send the schema/service-contract review request to Kimheang (Phase 1).
2. Remediate `DEF-B04-03` with `T-B04-28`: intermediate downgrade and non-empty upgrade (Phase 2).
3. Identify further eligible functional V2.0 work (Phase 3).

## 2. T-B04-28 (Phase 2)

- **Plan:** taken from the existing review record (`backend/B04-verification-review-2026-12-08.md` §DEF-B04-03). No new planning document. Constraints: tests only, B04-R01 guard, disposable PG 16, no change to `0001`–`0003`, models or `env.py`.
- **Change:** `backend/tests/test_migration_steps.py` (3 tests, `db` marker) and one tuple entry in `T-B04-31` (`tests/test_db_guard.py`).
- **Design choice:** one catalog fingerprint per revision, recorded on the climb and compared on every arrival. This is stronger than comparing table names, because a wrong `downgrade()` usually leaves an index, type, function or default behind. The alternative, hand-written per-revision expectations, was rejected because it duplicates the migrations and goes stale.
- **Problem found before running:** `ocr_jobs.id` has no server default (read from `0003`), so the raw-SQL insert supplies the id.
- **Evidence:** `evidence-index/2026-12-08-B04-T28-pytest.md`.
  - New module: 3 passed.
  - Full suite: 67 passed.
  - `-m db` 32; `-m "not db"` 35.
  - Without the database: 37 passed + 30 skipped.
  - Sensitivity probe: 5/5 drifts detected.
  - The cluster was deleted afterwards.
- **Commit:** `18acbec`. The first commit attempt failed with nothing committed: PowerShell split a here-string at an embedded `"not db"`. It was retried with a message file.

## 3. Review request (Phase 1)

- **Updated against the live state:**
  - Obsolete test counts, checkpoint-only commit references and the unguarded run instructions were replaced.
  - Questions 23–25 were added (`DEF-B03-01`, `DEF-B03-06`, `DEF-B03-07`).
  - `B-02` and the `B-06` marker agreement were added.
  - A concise, paste-ready message was written (handoff §0.2). It separates what blocks B05 from what can wait.
- **Questions 1–22:** none removed. No schema, model or migration changed since the draft, so every finding is still current.
- **Sending:** no verified channel was available.
  - `gh` is absent (`B-01`).
  - The Gmail connector returned "needs you to sign in again" on two attempts, the second this session.
  - No recipient address could be verified, and none was guessed.
- **Actual status: prepared, NOT sent.** It is recorded in handoff §0.1 and against `B-02`/`B-04`/`B-05`/`B-06`.

## 4. Phase 3 — eligibility check (V2.0, single-file plan per `B-12`)

| Candidate | Gate (V2.0 dependency map / FOUNDATION_REVIEW §8) | Eligible? |
|---|---|---|
| B05 repository layer | A02 contracts (`B-05`), `R-08` | No — awaiting Kimheang |
| C02 R2 adapter, C03 object keys | B05; C01 review; reviewed R2 interface; `B-11` | No |
| C04–C06 upload saga, CRUD, reconciliation | B03/B05, C02/C03, D02 contract | No |
| D02–D06 submission, queue, retries, recovery | D01 agreement, `D3`, `D5` | No |
| E02–E05, F01–F06 | Reviewed schema/contracts; `D5`/`D6`/`D7` | No |
| Further schema tests (`DEF-B04-05` negative matrix) | Behind the schema review (`B-04`) | No |
| H05 data dictionary from migrations | Documentation only, built from unapproved migrations | Not functional; deferred so it is not redone after `B-04` changes |

**Result:** no functional task is eligible without a decision from Kimheang (`B-04`, `B-05`, `R-08`, `B-02`) and, for agent-written code, without `B-09`. No optional remediation task was invented.

## 5. Next step

1. The owner sends handoff §0.2 to Kimheang and records the date and channel in §0.1.
2. Kimheang's answers unblock B05.
3. Separately, Gmail can be re-authenticated (`/mcp`) if the agent should send future messages.

## 6. Learning points (for the student to verify)

- Why can a `head → base` downgrade pass while a `0003 → 0002` downgrade is broken?
- What does `pg_get_indexdef` print, and why are OIDs excluded from the fingerprint?
