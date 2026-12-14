# B05-S3: Document repository (implementation record)

| Field | Value |
|---|---|
| ID | B05-S3 (B05 plan §3.3; A02 §6 `DocumentService` needs) |
| Owner | Un Vongvechika (@Ladychka) |
| Author | **AI-drafted** (Claude Code) under `DEC-20`; student line-by-line review pending |
| Issue | #50 (DB/service), #52 (documents, shared). Issue text not re-read (`B-01`) |
| Branch | `feature/49-backend-foundation` |
| Design | **Proposed**, provisional. Built on the **unapproved** `documents` table (`B-04`); `B-05`/`B-09` open |
| Implementation | **Implemented** 2026-12-14 |
| Verification | **Passed for stated tests**: 5 static + 24 PostgreSQL; full suite 289 passed; 3 of 3 deliberate defects caught (`evidence-index/2026-12-14-B05-S3-pytest.md`) |

## 1. Scope

**In:** `add`, `get`, `list` (folder/trash filters, bounded pages), `rename` (optimistic version), `trash`, `restore` for the `documents` table.

**Not in this slice:** folders (S4), move/copy/purge (need folders and the storage-deletion obligation), `update_extraction` (needs the D5 field contract), search (D6), authorization (service + Kimheang's RBAC), and the page/OCR tables.

## 2. Design (as implemented), `backend/app/modules/documents/repository.py`

| Element | Behaviour | Why |
|---|---|---|
| `DocumentRepository` (Protocol) + `SqlDocumentRepository(session)` | The service depends on the protocol; unit tests can use fakes | Plan §3.3 |
| `Scope` on every method | Every statement filters `account_id = scope.account_id`; the INSERT takes the account **only** from the scope (`NewDocument` has no `account_id`) | AC-B05-02; tenant isolation at the data layer, not only in the router (AGENTS C2) |
| Other account = missing | `get`/`rename`/`trash`/`restore` return `None` for a row in another account, exactly as for a missing id | A02 §5 `NOT_FOUND`: no tenant probing |
| `DocumentRecord` (frozen) | Returned instead of ORM objects; built from `RETURNING`/`SELECT` mappings | No lazy loading after the session closes |
| SAVEPOINT per write (`begin_nested`) | A rejected write undoes only itself; the caller's unit of work stays usable | Without it, PostgreSQL aborts the whole transaction after any error. Mutation M3 proves the tests detect this |
| Constraint → error mapping | `uq_documents_root_name`/`uq_documents_child_name` → `Conflict(field=name)`; `fk_documents_folder_id_account_id_folders` → `ResourceNotFound("folder")`; any `ck_documents_*` → `ValidationFailed(constraint=…)`; **anything else re-raised** (for example an unknown owner user is a bug) | Typed errors for expected outcomes; bugs stay loud |
| Cross-account folder | Rejected by the existing composite FK `(folder_id, account_id)` and reported as folder-not-found | Defence in depth already in the schema; no existence leak |
| Trashed folder (`F-S4-01`, added 2026-12-14 evening) | `add` first reads the folder with `account_id = scope` and `trashed_at IS NULL` under `FOR SHARE`; no row → `ResourceNotFound("folder")` | The FK proves only that the folder exists in the account, not that it is active. The share lock makes a concurrent `trash` of that folder wait, so the check cannot go stale before the insert |
| `rename(..., expected_version)` | `UPDATE … WHERE id, account, active, version = expected … SET version = version + 1`. If no row matched: `None` when the document is not visible, else `Conflict(field=version)` | Optimistic concurrency, plan §3.3 rule 3 |
| `trash`/`restore` | Idempotent (repeat returns the current row, version unchanged); each real change bumps `version`; `restore` raises `Conflict` if the name was reused meanwhile | The batch operations (A02 §6) carry no versions |
| `restore` into a trashed folder (`F-S4-02`, added 2026-12-14 evening) | Reads the document first; if its folder is not active, raises `Conflict(field=folder_id, reason=parent_trashed)` and the document stays in the trash | Otherwise an active document would sit inside a trashed folder. Same rule and reason code as a folder restore under a trashed parent (S4) |
| `list` order | `updated_at DESC, id DESC` with `LIMIT/OFFSET` from `PageRequest`; separate `COUNT` | A stable tiebreaker means no duplicates or gaps across pages (AC-B05-05) |
| Timestamps | `now()`, the transaction start time | All writes in one unit share one timestamp, which is why the `id` tiebreaker matters |

## 3. Tests

Static (`test_b05_s3_document_repository.py`): S3-01 no `commit`/`rollback`/`close` calls (AC-B05-03) · S3-02 every method takes `scope` and none takes `account_id` (AC-B05-02) · S3-03 `NewDocument` has no account field · S3-04 no import of another module's repository (AC-B05-06) · S3-05 the SQL class matches the protocol signatures.

PostgreSQL (`test_b05_s3_document_repository_db.py`, real migrations):

| ID | Scenario |
|---|---|
| 01 | `add` takes the account from the scope; defaults (version 1, `not_required`, timestamps) |
| 02 | Another account's folder → `ResourceNotFound("folder")`; the unit of work continues and commits |
| 03 | Case-insensitive duplicate name → `Conflict`; same name allowed in another folder and another account |
| 04 | Storage key of another account → `ValidationFailed` (`ck_documents_storage_key_prefix`) |
| 05 ×3 | Blank name / zero size / unknown source → `ValidationFailed` with the constraint name |
| 06 | Unknown owner user → raw `IntegrityError` (not hidden) |
| 07 | Rolled-back unit leaves no row (no hidden commit) |
| 08 | Trashed folder → `ResourceNotFound("folder")`; the unit of work continues (`F-S4-01` regression; failed before the fix: 1 failed, 24 passed) |
| 10–11 | `get` is tenant-scoped; trashed hidden unless `include_trashed` |
| 20 | `list` never includes another account's rows |
| 21 | Folder filter (all / root / folder) and trash filter |
| 22 | 7 rows in pages of 3: sizes 3/3/1, no overlap, complete, repeatable, totals |
| 23 | Newest change first across transactions |
| 30–33 | Rename bumps version; stale version → `Conflict` with no change; other account / trashed → `None`; name clash → `Conflict` |
| 34 | Lost update refused: second editor holding version 1 gets `Conflict` after the first committed (sequential, see §4) |
| 40–43 | Trash idempotent and frees the name; restore conflicts on a reused name; restore idempotent; both respect the account |
| 44 | Restore while the folder is trashed → `Conflict(reason=parent_trashed)`; document stays trashed (`F-S4-02` regression; failed before the fix: 1 failed, 25 passed) |

**Mutation check** (deliberate defects, file restored afterwards): M1 account filter removed from single-row lookups → 3 failures; M2 account filter removed from `list` → 1 failure; M3 SAVEPOINT removed → 3 failures. Each targeted defect was detected.

## 4. Limitations

- **Unapproved schema** (`B-04`): if Kimheang changes `documents`, this slice changes with it.
- No truly parallel test. Test 34 runs the two writers one after the other. The `UPDATE … WHERE version = …` is atomic in PostgreSQL, but no two-connection race test was run.
- `updated_at` uses the transaction time, so two edits in one unit of work cannot be ordered by time.
- No authorization: any caller with a valid scope can rename or trash. Role checks belong to the service (S5) and Kimheang's RBAC.
- Name normalisation (trimming, Unicode/Khmer case rules) is not defined. Uniqueness uses PostgreSQL `lower()`, which has not been evaluated for Khmer.
- `OFFSET` pagination slows down on very deep pages. That is acceptable for the MVP (plan §3.3 rule 5).

## 5. Defence questions (for the student)

1. Why is a row from another account reported exactly like a missing row?
2. What would happen without the SAVEPOINT after a duplicate-name error, and why does PostgreSQL behave like that?
3. Why is an unknown owner re-raised instead of translated to a typed error?
4. Explain the lost-update problem and how `expected_version` prevents it.
5. Why does `list` sort by `id` as well as `updated_at`?
6. Which part of tenant isolation is enforced by the database itself (composite FK, storage-key CHECK), and which by this repository?

## 6. Change history

| Date | Change |
|---|---|
| 2026-12-14 | Implemented and verified (AI-drafted, `DEC-20`) |
| 2026-12-14 (evening) | `F-S4-01` fixed: `add` refused a missing/foreign folder but accepted a **trashed** one. Found while designing S4. Test 08 written first and observed failing, then the fix; full suite 290 passed on disposable PG 16.13 (`EV-2026-12-14-05`) |
| 2026-12-14 (evening) | `F-S4-02` fixed: `restore` brought a document back into a still-trashed folder. Test 44 written first and observed failing, then the fix; full suite 317 passed with S4 (`EV-2026-12-14-05`) |
