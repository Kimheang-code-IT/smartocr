# Development log: 2026-12-17, integration readiness and reproducibility

**Owner:** Un Vongvechika (@Ladychka)
**AI assistance:** Claude Code (Claude Opus 5.5) wrote the fixes, runner, tests and records under `DEC-26`. **The student has not reviewed this code yet.** The folder service was deliberately **not** written by AI.
**Checkpoints:** start `253d0bf` → end: the commit containing this log.

## Actions
1. Account-isolation audit of every repository, service, worker, report and audit statement. Findings:
   - `F-ISO-01` confirmed: page rows could be filed under another document of the same account. Fixed test-first.
   - `F-ISO-02`: hardening of the breadcrumb query.
   - Five suspected or policy items recorded.
2. The session-local test script became `backend/scripts/run_db_tests.py`, with 7 unit tests. Full suite 469 passed through it.
3. Folder-service walkthrough for the student (record §3).
4. Integration handoff for Kimheang (draft, not sent).

## Next
Student: write the folder service; review the code; send the handoff; push.

## Later the same day: integration continuation (`DEC-27`)
- State verified: no student folder-service code; D3 not approved; `B-09` open. **No code was written.**
- ADR-003 §9: review of the drafted queue against the live code (Q-01..Q-08), post-approval implementation guide, shutdown behaviour, tests and pending values.
- Integration handoff §5: R2 facts and the OCR pipeline gaps. Main gap: nothing writes `documents.page_count` / `document_pages`.
- Baseline re-run: 469 passed via `scripts/run_db_tests.py` at `5d30398`.
