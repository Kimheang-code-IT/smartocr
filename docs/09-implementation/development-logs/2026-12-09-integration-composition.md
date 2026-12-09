# Development Log — 2026-12-09 — Isolated composition check (session 15)

**Owner:** Un Vongvechika (@Ladychka)
**Starting point:** `ce77baa` on `feature/49-backend-foundation`
**Scope:** verification and review only. No production module changed, no schema, route, dependency or contract.
**Authority:** `DEC-14` mechanism work; `B-09` remains **open** — this is not supervisor authorization.

## Objective

Answer one question: can the already-implemented mechanism modules be exercised together in an isolated local flow (synthetic document, in-memory storage, injected callbacks) without inventing interfaces — and what breaks at the seams?

## Actions

1. Verified the start state: `HEAD=ce77baa`, branch `feature/49-backend-foundation`, tree clean except the excluded `frontend/.smoke.log`.
2. Read the nine modules and the existing tests; did not re-run the database suite (no schema change).
3. Confirmed the existing evidence: `44 passed` in the four mechanism modules; `134 passed + 30 skipped` for the no-DB suite.
4. Added `tests/test_mechanism_integration.py` (6 tests) composing intake → key → staged storage → injected commit → image header → lifecycle → result validation → normalization, plus the cross-module failure paths.
5. Ran it: 6 passed. Full no-DB suite: **140 passed + 30 skipped** (170 collected).
6. Probed the resource claim in `stage_document`: 2,097,160 bytes were read before a 1,024-byte limit rejected the upload.
7. Reconciled the test-count wording: 44 test functions vs 26 scenario IDs.
8. Recorded 7 findings (`F-INT-01…07`); fixed none, because the session's instruction was to evaluate and review, not to change completed mechanism implementations.

## Files created

| File | Purpose |
|---|---|
| `backend/tests/test_mechanism_integration.py` | 6-test isolated composition check (no DB, no R2) |
| `docs/09-implementation/evidence-index/2026-12-09-integration-composition.md` | Commands, results, failure matrix, findings, count reconciliation |
| `docs/09-implementation/development-logs/2026-12-09-integration-composition.md` | This log |

## Files updated

| File | Change |
|---|---|
| `backend/.../C04-D01-E01-mechanisms-2026-12-09.md` | §11 composition result, findings, count reconciliation; status row |
| `docs/09-implementation/PROGRESS.md` | Current position, session-15 entry, ledger |
| `docs/09-implementation/traceability/BLOCKERS_AND_DECISIONS.md` | Handling-log row |

No shared or teammate-owned file touched. Shared `smartocr/AGENTS.md` read only.

## Result

The database-free functional path **is** exercisable end to end at the mechanism level. It is not a demo of the product: no HTTP, no database, no R2, no model, and no real document. The composition proves the pieces agree on values and errors; it does not prove persistence, isolation or OCR quality.

## Findings that matter

- **`F-INT-01`** — `stage_document` buffers the entire stream before checking `max_bytes`. The docstring says the buffer is bounded; it is not. This must be fixed before any upload route uses it.
- **`F-INT-02`** — tenant separation is by key string, with **no authorization check** at the storage boundary. It must not be cited as isolation evidence; B05 owns the denial path.
- The rest are low/medium items (stream ownership, content-type verification in the future adapter, UUIDs in error strings, interrupt orphan, count wording).

## Test-authoring error

One integration assertion was wrong (`completed` *is* reachable from `processing`). The test was corrected; the production code was not touched. Recorded rather than hidden.

## Commits

| Order | Commit | Scope |
|---|---|---|
| 1 | `e5cbde6` | `test(ocr): [C04/D01/E01] add isolated mechanism composition tests` — test module + `tests/README.md` |
| 2 | `a591181` | `docs(implementation): [C04/D01/E01] record composition evidence and findings` — evidence, this log, mechanism record §11, registers |

## AI assistance

The integration test, the probe and this record were produced with AI assistance under `DEC-14`. `B-09` remains open: no supervisor approval exists, and the student's line-by-line review is still required and not yet claimed.

## Next step

The owner's review of `F-INT-01` decides whether the bounded-read fix is the next mechanism slice. Otherwise the next actions remain the student's code review and Kimheang's reply (`B-05`/`R-08`/`B-04`/`B-02`/`B-06`).
