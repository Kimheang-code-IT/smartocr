# B05-S4: Folder repository (implementation record)

| Field | Value |
|---|---|
| ID | B05-S4 (B05 plan §3.3; A02 §6 `create_folder`, `get_folder_path`, `list_folders`, `move_items` for folders, trash/restore) |
| Owner | Un Vongvechika (@Ladychka) |
| Author | **AI-drafted** (Claude Code) under `DEC-20`; design choices made by the agent under the owner's delegation `DEC-21`; student line-by-line review pending |
| Issue | #50 (DB/service), #52 (documents, shared). Issue text not re-read (`B-01`) |
| Branch / commits | `feature/49-backend-foundation`; feat `4d9e1d4`; related S3 fixes `4dff314` (`F-S4-01`), `e7108fc` (`F-S4-02`) |
| Design | **Proposed**, provisional. Built on the **unapproved** `folders`/`documents` tables (`B-04`); `B-05`/`B-09` open |
| Implementation | **Implemented** 2026-12-14 |
| Verification | **Passed for stated tests**: 6 static + 20 PostgreSQL; full suite 317 passed; mutation check 4/4 (`evidence-index/2026-12-14-B05-S4-pytest.md`) |

## 1. Scope

**In:** `add`, `get`, `list` (parent/trash filters, bounded pages), `path` (breadcrumb), `rename`, `move` (cycle-safe), `trash` and `restore` of a folder subtree, in `backend/app/modules/documents/folder_repository.py`.

**Not in this slice:** moving or copying documents, copying folders, purge and the storage-deletion obligation, authorization (service + Kimheang's RBAC), the service layer (S5).

## 2. Design (as implemented)

| Element | Behaviour | Why |
|---|---|---|
| Shared S3 rules | `Scope` on every statement; `NewFolder` has no account field; no commit/rollback; SAVEPOINT per write; frozen `FolderRecord`; constraint name → typed error; unknown violations re-raise | AC-B05-02/03/06, same as S3 |
| Error mapping | `uq_folders_root_name`/`uq_folders_child_name` → `Conflict(field=name)`; `fk_folders_parent_id_account_id_folders` → `ResourceNotFound("folder")`; `ck_folders_*` → `ValidationFailed(constraint=…)`; a document name clash during restore → `Conflict(field=name)` | Typed errors for expected outcomes |
| `add` | Parent must be active in the account (`FOR SHARE` read); else `ResourceNotFound("folder")` | The composite FK cannot see the trash |
| `list` | Ordered by `lower(name), id`; `parent` filter = all / root / one folder; `trashed` flag | File-browser order; `id` makes pages stable when names differ only in case |
| `path` | Ancestor walk (recursive CTE with `UNION`), ordered root → folder in Python; `None` if the folder is not active in the account; `RuntimeError` on a stored cycle | `UNION` drops repeated rows, so the query ends even on corrupt data |
| `move` | Folder must be active (else `None`); target active (else `ResourceNotFound("folder")`); target is the folder or a descendant → `Conflict(reason=cycle)`; same parent → returned unchanged, no write | Closes `F-B03-05` (the schema only forbids self-parenting) |
| Account tree lock | `add`, `move`, `trash`, `restore` first call `pg_advisory_xact_lock(0x534F46, hashtext(account_id))`, held until the unit of work ends | Two crossing moves on disjoint rows each pass their cycle check on their own snapshot. Without the lock this creates the 4-folder loop in test 35 (mutation M2) |
| `trash` | The folder, its active sub-folders and their active documents get one `trashed_at` (transaction time). Documents also get `version + 1`. Idempotent | One action in the UI trashes one subtree |
| `restore` | Restores exactly the folders and documents whose `trashed_at` equals the folder's. Refuses while the parent is trashed (`Conflict(reason=parent_trashed)`). On a name clash nothing is restored (single SAVEPOINT). Idempotent | Items trashed separately earlier stay in the trash |
| `rename` | Last write wins | `folders` has no `version` column; adding one is a schema change (`B-04`) |

### Related fixes to S3 found while designing S4

- `F-S4-01` (`4dff314`): `SqlDocumentRepository.add` accepted a **trashed** folder. Now refused as `ResourceNotFound("folder")`, with a `FOR SHARE` read that makes a concurrent trash wait.
- `F-S4-02` (`e7108fc`): `SqlDocumentRepository.restore` brought a document back into a **still-trashed** folder. Now `Conflict(field=folder_id, reason=parent_trashed)`.

Both regression tests were written first and observed failing.

## 3. Tests

Static (`test_b05_s4_folder_repository.py`): S4-01 no commit/rollback/close · S4-02 every method takes `scope`, none takes `account_id` · S4-03 `NewFolder` has no account field · S4-04 no other module's repository imported · S4-05 SQL class matches the protocol · S4-06 `add`/`move`/`trash`/`restore` take the account lock.

PostgreSQL (`test_b05_s4_folder_repository_db.py`, real migrations):

| ID | Scenario |
|---|---|
| 01 | Root and child created; account from the scope |
| 02 | Parent in another account, trashed, or missing → `ResourceNotFound("folder")`; unit of work continues |
| 03 | Case-insensitive duplicate → `Conflict(field=name)`; allowed under another parent and in another account |
| 04 | Blank name → `ValidationFailed(ck_folders_name_not_blank)` |
| 05 | `get` scoped; trashed hidden unless requested |
| 10 | Parent filter, name order, pages 2/2/1 without overlap, account B excluded |
| 11 | `path` root → leaf; another account or missing → `None` |
| 20 | Rename scoped; name clash → `Conflict` |
| 30 | Move into itself, child or grandchild → `Conflict(cycle)`; nothing changed |
| 31 | Move sideways and to the root |
| 32 | Foreign, trashed or missing target → `ResourceNotFound`; foreign or missing folder → `None` |
| 33 | Name clash at the target → `Conflict(field=name)` |
| 34 | Move to the current parent writes nothing (record identical) |
| 35 | **Two real connections**: T1 moves X under Y and stays open; T2 moves Z under W (disjoint rows). T2 is observed blocked while T1 is open, then refuses with `cycle` |
| 40 | Trash covers sub-folders and their documents with one stamp; document versions bumped; sibling untouched; name freed |
| 41 | Trash idempotent |
| 42 | Restore returns only what was trashed together; a document trashed earlier stays trashed; restore idempotent |
| 43 | Restore under a trashed parent → `Conflict(parent_trashed)` |
| 44 | Name clash on restore → `Conflict`; nothing restored; unit of work still usable |
| 45 | Rolled-back unit leaves the tree unchanged |

**Mutation check** (deliberate defects, original restored and `cmp`-identical): M1 no cycle check → 2 failed; M2 `move` without the account lock → 1 failed (test 35); M3 restore ignores the stamp → 1 failed; M4 trash skips documents → 2 failed.

**Process note (honesty):** the first version of test 35 moved A under B and B under A. Mutation M2 **survived** it: T2's target was the row T1 had updated, so PostgreSQL's row lock serialized them without the advisory lock. The test was rewritten to the disjoint-rows case, and M2 then failed as intended.

## 4. Limitations

- **Unapproved schema** (`B-04`); changes there change this slice.
- The account lock serializes all tree changes (and folder creation) within one account. That is fine at thesis scale but is a throughput limit.
- Restore matches by timestamp. Items trashed separately **in the same transaction** as their folder share the stamp and are restored with it.
- Rename is last-write-wins (no `version` on `folders`); `R-07` covers the document side only.
- The race test relies on a 0.5 s wait to observe the block. It can only fail if the database is slower than that to start T2's query, and then it fails loudly rather than passing falsely.
- Moving or copying **documents**, folder copy and purge are not implemented.
- No authorization; Khmer case-folding for `lower(name)` is not evaluated.

## 5. Defence questions (for the student)

1. Why can't the schema alone prevent a cycle deeper than a self-parent?
2. Draw the X/W/Z/Y example from test 35 and explain why both cycle checks pass without the lock.
3. Why did the first A/B race test pass even without the advisory lock?
4. Why is the advisory lock transaction-level, not session-level?
5. How does restore tell "trashed with the folder" from "trashed earlier on its own"? Where does that rule break?
6. Why does `trash` update folders before documents (see the comment on the share lock)?

## 6. Change history

| Date | Change |
|---|---|
| 2026-12-14 | Implemented and verified (AI-drafted, `DEC-20`; design decisions `DEC-21`) |
