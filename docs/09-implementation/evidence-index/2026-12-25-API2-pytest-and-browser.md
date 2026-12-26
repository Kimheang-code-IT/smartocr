# Evidence: the API with the frontend of main, 2026-12-25

**Record:** EV-2026-12-25-API2
**Record of work:** `backend/API2-frontend-contract-2026-12-25.md`. Code and tests AI-drafted.

| Item | Value |
|---|---|
| Where | A Linux x86_64 **copy** of the repository, run by the AI assistant. Not run on the owner's Mac and never against the owner's database |
| Versions | Python 3.11, PostgreSQL 16.16 (disposable databases), frontend `main` `a675d03`, Chrome |
| Backend command | `python scripts/run_db_tests.py --pg-bin <path> -- -q` from `backend/`, split over four databases |
| Browser command | `E2E_HTTP_PASSWORD=<seed password> pnpm test:e2e http-mode`, with the API, worker and demo data running |

| Run | Result |
|---|---|
| Backend, whole suite | 715 passed, 1 failed: the list of expected tables in `test_migrations.py` did not have the two new tables |
| After correcting that list, and with one new test for Khmer text | `test_migrations.py` and `test_db_session.py`: 12 passed. Together **717 passed**; the whole suite was not repeated |
| Frontend type check | No errors |
| Frontend unit tests | 293 passed |
| All 19 pages of the demo account and 12 pages of the administrator | Opened with data from the API, no failed request |
| `http-mode.spec.ts` (8) | 7 passed, 1 failed: Khmer corrections gave an error 500 (record, section 4). After the fix that test passed |
| After the change for repeated uploads: the seven API and seed test files that use documents | 72 passed, with two new tests; the rest was not repeated |
| After the change for more file types (`DEC-36`): backend, whole suite | 738 passed, 1 skipped (it needs the frontend folder). That file run alone in the full repository: 19 passed |
| The frontend's own 24 browser tests against the API, on a copy with only the sign-in details changed | 18 passed. The other 6 need sample data or demo-only behaviour (below) |
| Upload of CSV, HTML, SVG, DOCX and a false XLSX in Chrome | First four stored and previewed, the false one refused |

The six: two open sample documents by their fixed number; one uploads a broken image that only the sample version accepts; one clears the browser's storage to sign out; one expects "no account with this email", which the API deliberately does not reveal; one failed because an earlier test had changed the language of the account.

The eight browser tests: login and wrong password; upload, OCR, correction in Khmer, search, download; folders and trash; assistant with "Confirm"; new workspace; API key used by a program; platform settings; suspending a person.

## Not measured

Real OCR, load, security by a person, other browsers, the owner's Mac.
