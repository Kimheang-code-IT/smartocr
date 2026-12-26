# Development log: 2026-12-23, job queue and worker loop

**Owner:** Un Vongvechika (@Ladychka)
**AI assistance:** Claude Opus 5.6 wrote the code, tests and records under `DEC-32`. **The owner has not reviewed this code yet.**

## Actions
1. Read the rules, ADR-003 and the D05 code; built on the `0004` slice after it was saved.
2. Wrote `ocr/queue.py` (claim, renew, recover) and `worker/` (loop, heartbeat, shutdown, settings).
3. Added transition T7b, which closes `F-D06-01`.
4. Tested on real PostgreSQL, including a killed worker process, and checked the tests with ten deliberate bugs.

## Problems found and resolved
- `F-D04-01`: text with a NUL character was retried until the attempts ran out. It now fails at once as `invalid_output`.
- A heartbeat alone would keep a stuck job alive forever, so the attempt has a deadline.
- One new test failed because of Alembic's logging setup, not because of the worker. The test was corrected.

## Result
528 tests passed on a Linux copy (`EV-2026-12-23-D03`). Not committed, not pushed, not run on the Mac.

## Next
Owner: section E of the review checklist. Team and supervisor: ADR-003 approval. With Kimheang: engine adapter and page renderer.
