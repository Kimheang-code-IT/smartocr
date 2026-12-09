# Development Log — 2026-12-09 — F-INT-01 bounded-read remediation (session 16)

**Owner:** Un Vongvechika (@Ladychka)
**Starting point:** `a79882e` on `feature/49-backend-foundation`
**Scope:** one remediation slice (F-INT-01) plus an F-INT-03 assessment. No schema, route, contract, dependency or upload-policy value.
**Authority:** `DEC-14` mechanism work; owner approval of F-INT-01 as the next slice; `B-09` remains **open** (not supervisor authorization).

## Objective

Stop `stage_document` from buffering an entire oversized stream before applying `max_bytes`, while keeping SHA-256, size and MIME behaviour identical for accepted documents.

## Change

| File | Change |
|---|---|
| `app/shared/intake.py` | New `read_bounded(stream, *, max_bytes, chunk_size=65536)`: bounded incremental reads, at most `max_bytes + 1` consumed, short-read loop, no seek/rewind, `ValueError` on degenerate limits or a `None` read. `inspect_stream` docstring now states it is unbounded and points untrusted streams here. |
| `app/shared/storage/upload.py` | `stage_document` reads via `read_bounded`; hash/size/MIME/validation unchanged afterwards; storage and injected commit untouched. |
| `tests/test_bounded_read.py` | 9 regression tests with an instrumented synthetic stream. |
| `tests/README.md` | New suite listed; latest-run reference updated. |

No constant was added for upload policy (both values are arguments), no dependency, no schema/migration, no route or public contract, no compensation change.

## Measurement

| | Payload | Limit | Bytes consumed | Result |
|---|---|---|---|---|
| Before (`a79882e`) | 2,097,160 | 1,024 | **2,097,160** | rejected after full buffering |
| After | 2,097,160 | 1,024 | **1,025** | rejected at the boundary |

Other boundaries (executed): empty → 0 / `EmptyDocument`; 50 B → 50 / accepted; exactly 64 B at limit 64 → 64 / accepted (EOF probe consumes nothing); 65 B at limit 64 → 65 / `DocumentTooLarge`; non-seekable accepted; 7-byte short chunks accepted with exact SHA-256; oversize never reaches storage or the commit callback.

## Tests executed

| Command (cwd `backend/`) | Result |
|---|---|
| `python -m pytest tests/test_bounded_read.py -q` | **9 passed** |
| `python -m pytest tests/test_upload_saga.py tests/test_intake.py tests/test_mechanism_integration.py -q` | **28 passed** |
| `python -m pytest -q` | **149 passed, 30 skipped** |
| instrumented reproduction (§ above) | 1,025 bytes consumed |

Evidence: `evidence-index/2026-12-09-integration-composition.md` §8; design/limits: `backend/C04-D01-E01-mechanisms-2026-12-09.md` §12.

## Finding status

- **F-INT-01 — Closed.** Closure rests on the executed tests and the measured bound, not on inspection.
- **F-INT-03 — Open.** Precise eligible remediation identified: `read_object_bytes(storage, key)` with `try/finally close()`, or `contextlib.closing` at call sites. Both are additive and leave `StoragePort` unchanged. Not implemented because there is no production caller yet; an unused helper would be a speculative interface.

## Limitations

- Accepted payloads are still buffered up to `max_bytes` by design (hash and stored bytes must be provably identical); a true streaming path is A02 Q4.
- Non-blocking streams (`read()` returning `None`) are rejected explicitly rather than guessed at.
- `inspect_stream` remains unbounded; the docstring now says so.

## AI assistance

AI-assisted implementation and tests under `DEC-14`, recorded as such. `B-09` remains open; the student's line-by-line review of the diff is still required and not yet claimed.

## Next step

No further mechanism task is eligible without an unblocked dependency. Remaining candidates and why they stop: F-INT-03 (no caller), F-INT-04 (R2, `B-11`), F-INT-02/B05 (review), F-INT-06/C06 (retention policy), DB/worker tasks (`B-04`/`B-05`/`B-06`/`B-09`). The session stops here.

## Commits

| Order | Commit | Scope |
|---|---|---|
| 1 | `afeb571` | `fix(intake): [C04] enforce max_bytes while reading (F-INT-01)` — intake/upload changes, 9 tests, tests README |
| 2 | `2ddaa6f` | `docs(implementation): [C04] record F-INT-01 remediation and F-INT-03 disposition` — evidence, record §12, registers, this log |
