# Evidence: HTTP API and browser run (API-S1 to S3), 2026-12-25

**Record:** EV-2026-12-25-API
**Record of work:** `backend/API-http-api-2026-12-25.md`. Code and tests AI-drafted.

| Item | Value |
|---|---|
| Where | A Linux x86_64 **copy** of the repository, run by the AI assistant. The API tests have **not been run on the owner's Mac** (they need `httpx`) |
| Code | Base `e9f92ed` + the API commits of 2026-12-25 |
| Python / PostgreSQL | 3.11 / 16.16, disposable databases |
| Command | `python scripts/run_db_tests.py --pg-bin <path> -- -q` from `backend/`, split over four databases |

| Run | Result |
|---|---|
| Before this work | 546 passed |
| After, full suite in four parts | 163 + 191 + 151 + 169 = **674 passed**, 0 failed, 0 skipped |
| Frontend unit and integration tests with the patch | 112 passed |

## Browser run

Next.js development server with the patch, the API, the worker and the seeded demo data; Google Chrome through Playwright (`tests/e2e/http-mode.spec.ts`).

| Test | Result |
|---|---|
| Wrong password refused, right password opens the dashboard, session survives a reload | Passed |
| Upload, OCR by the worker (**placeholder text**), correction, still there later | Passed |
| Folder: create, refuse a duplicate name, rename, trash, restore | Passed |
| API key made on the screen, used by a program to upload | Passed |
| Viewer cannot upload; a suspended person is signed out | Passed |

The five tests passed, but not all in one run: the last one was corrected and run again by itself. 16 pages of the two demo accounts were also opened. No request failed except the expected "not signed in" check on the login page.

## Defects found by running it

| Defect | Result |
|---|---|
| Menu items in the frontend did nothing when clicked (`onSelect` with Base UI) | Fixed in the patch. Present on `main` |
| Editing page text in a one-line input deleted the line breaks | Fixed in the patch |

## Not measured

Real OCR quality or speed, load, production settings, other browsers.
