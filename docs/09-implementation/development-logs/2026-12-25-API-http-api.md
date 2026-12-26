# Development log: 2026-12-25, HTTP API for the frontend

**Owner:** Un Vongvechika (@Ladychka)
**AI assistance:** Claude Opus 5.6 wrote the code, tests, frontend patch and records under `DEC-33`. **The owner has not reviewed this code yet.**

## Actions
1. Compared the live site and `main` `d5ea859` with the backend, and listed what each screen asks for.
2. Built login, members and settings (`0005`), then documents and OCR (`0006`), then keys, reports, assistant and administration (`0007`), with tests after each part.
3. Connected a copy of the frontend and used it in a browser.

## Problems found and resolved
- A list query joined the documents table twice and failed. Found by the first API test.
- Saving an old version of a document gave a general conflict. It now gives `stale_version`.
- Two frontend defects: see the evidence file.

## Result
674 tests passed on a Linux copy (`EV-2026-12-25-API`). Local commits, not pushed.

## Next
Owner: section G of the review checklist. Kimheang: the handoff of 2026-12-25. Then the real OCR adapter, the OIDC login and R2.
