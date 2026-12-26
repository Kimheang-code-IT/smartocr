# Evidence: trash retention and OCR limits, 2026-12-25

**Record:** EV-2026-12-25-LIMITS
**Record of work:** `backend/D07-trash-and-ocr-limits-2026-12-25.md`. Code and tests AI-drafted.

**Partly replaced on 2026-12-26:** the automatic emptying of the trash and its 5 tests were removed (`DEC-37`, `EV-2026-12-26-TRASH`).

| Item | Value |
|---|---|
| Where | A Linux x86_64 **copy** of the repository, run by the AI assistant. Not run on the owner's Mac and never against the owner's database |
| Python / PostgreSQL | 3.11 / 16.16, disposable databases |
| Command | `python scripts/run_db_tests.py --pg-bin <path> -- -q` from `backend/`, split over four databases |

| Run | Result |
|---|---|
| Before this work | 674 passed |
| After, full suite in four parts | 202 + 164 + 155 + 160 = **681 passed**, 0 failed |

| New test | Checks |
|---|---|
| `test_trash_retention_db.py` (5) | Off by default; each owner's days; file and audit entry; nested folders and a restored document; a waiting job; the batch size |
| `test_d03_queue_db.py` (2) | A third job waits until one ends; five claims at the same moment start only two jobs |

## Not measured

Real OCR time per page, load, deleting on a database with real documents.
