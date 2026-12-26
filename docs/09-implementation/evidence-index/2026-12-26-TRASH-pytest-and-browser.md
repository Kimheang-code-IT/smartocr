# Evidence: only people empty the trash, 2026-12-26

**Record:** EV-2026-12-26-TRASH
**Record of work:** `backend/D07-trash-and-ocr-limits-2026-12-25.md` (`DEC-37`). Code and tests AI-drafted.

| Item | Value |
|---|---|
| Where | A Linux x86_64 **copy** of the repository, run by the AI assistant. Not run on the owner's Mac and never against the owner's database |
| Python / PostgreSQL | 3.11 / 16, disposable databases |

| Run | Result |
|---|---|
| Backend, whole suite in four parts | 194 + 204 + 144 + 192 = **734 passed**, 1 skipped, 0 failed. Before: 738; five tests of the removed clean-up are gone, one is new |
| Frontend: `tsc`, `eslint` on the changed folders, `vitest` | No errors; 295 passed |
| Browser tests against the real API (`http-mode.spec.ts`) | 8 of 9 passed in the first run. The new one failed twice because of mistakes in the test itself (wrong field name, wrong menu name) and passed when run again alone |

| New test | Checks |
|---|---|
| `test_a_trashed_folder_is_deleted_with_its_content` | Nested content goes with the folder; items trashed earlier stay and can be restored; stored files are listed for deletion; audit text |
| `test_only_the_person_empties_the_trash` | The worker leaves 1000-day-old trash alone; a member is refused; other workspaces and normal files are not touched |
| Browser: "only the person deletes for good" | Delete a folder with a file, empty the trash, no "Empty my trash after" in Settings |

## Not measured

A trash with thousands of files.
