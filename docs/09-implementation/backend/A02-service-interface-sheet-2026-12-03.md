# A02 — Service Interface Sheet (documents / ocr / storage)

## 1. Identification

| Field | Value |
|---|---|
| Record ID | A02 |
| Title | Service interface sheet and review questions for the API/security owner |
| Owner | Un Vongvechika (@Ladychka) |
| Date | 2026-12-03 |
| Issue / requirement | Backend foundation #49, database #50, documents #52, OCR pipeline #53, extraction #54, search/reporting #55 — issue text **UNVERIFIED** (no GitHub client this session). Scope taken from `docs/BACKEND_WORKSTREAMS.md:16-27` and checklist A02 |
| Phase / week | P3 (Weeks 6–8), planning |
| Status (design) | **Proposed** — nothing here is approved |
| Status (implementation) | **Not started** — this record contains no Python, SQL or configuration |
| Status (verification) | **Not run** — nothing executable was produced |
| Branch / commit / PR | None. Working tree `main@c8487f5` + untracked `docs/09-implementation/`; branch base still blocked (`B-02`) |
| Reviewer | **Pending:** Moeng Kimheang (services consumed by routes, identity, errors, idempotency) |
| Depends on | A01 (`backend/A01-backend-audit-2026-12-03.md`), `docs/04-security/API_SECURITY.md`, `docs/02-architecture/{API_DESIGN,DATABASE_DESIGN,OCR_PIPELINE}.md`, `frontend/lib/{types.ts,api/contracts.ts}` |

**Scope:** define the Python service boundary that Kimheang's FastAPI routers will call, the identity context it receives, the typed errors it raises, the job-state proposal it exposes, and the questions that must be answered before code.
**Non-scope:** writing routes, Pydantic response schemas, security middleware, SQLAlchemy models, migrations, tests, or resolving D1–D9.

> **Why this document exists rather than code:** checklist A02 is a *confirmation* task ("confirm service inputs … with Kimheang"). Its exit evidence is a reviewed interface sheet. `B-05` (A02 not agreed) and `B-09` (AI-assisted implementation authorization undocumented) both still hold, so implementation remains blocked.

---

## 2. Problem

The backend plan says a module "never calls another module's repository" and that authorization is enforced at service *and* repository level (`backend/README.md:56-66`). It does not say:

- what a service method receives besides its business arguments (account, actor, role, scopes, request id);
- which layer opens and commits the transaction around a multi-step write;
- how a service tells the route layer "not found" versus "not yours";
- how a retried request is recognised as the same intent;
- which states the worker may write and which the API may present.

Without those answers, every module invents its own convention, and the first migration would encode guesses. A02 fixes the vocabulary before any table is created.

---

## 3. Sources inspected for this record

| Source | Used for |
|---|---|
| `docs/04-security/API_SECURITY.md:6-28` | auth modes, authorization duty, key handling, quota, mandatory negatives |
| `docs/02-architecture/API_DESIGN.md:6-39` | 13 candidate routes, error envelope, 202 job creation, API/service separation |
| `docs/02-architecture/OCR_PIPELINE.md:18-34` | 5-state job proposal, retry/recovery, per-page output |
| `docs/02-architecture/DATABASE_DESIGN.md:7-60` | candidate entities and the "candidate, not migrated" caveat |
| `docs/01-project/REQUIREMENTS.md:7-22` | FR-01–FR-13 acceptance wording |
| `docs/03-development/MODULE_SPECIFICATIONS.md:7-29,64-78` | per-module responsibilities and design controls |
| `docs/06-testing/TEST_STRATEGY.md:18-38` | test-case format and boundary list |
| `backend/README.md:12-66`, `backend/worker/README.md:1-25`, `backend/tests/README.md:1-5` | module layout, ownership, worker split, stale issue refs |
| `frontend/lib/types.ts:9-339`, `frontend/lib/api/contracts.ts:37-136` | the 19 operations in this workstream, field names, 12 error codes, pagination shape, statuses |

---

## 4. Proposed identity context

One frozen value object crosses the route → service boundary. Services never read `Request`, headers, cookies or the body to find out who is calling.

```text
ActorContext
  account_id:  UUID            # tenant boundary; mandatory on every call
  user_id:     UUID | None     # None only for API-key calls
  role:        Role            # vocabulary OPEN (Q-14): owner|admin|member|viewer|developer
  auth_method: "oidc_session" | "api_key"
  scopes:      frozenset[str]  # API-key scopes; empty for interactive sessions
  request_id:  str             # correlation id, generated or accepted by the route layer
  api_key_id:  UUID | None     # set when auth_method == "api_key"
```

Rules proposed for review:

1. The route layer builds `ActorContext` **only** from verified credentials. Body/query fields may never supply `account_id`, `user_id`, `role` or `scopes`.
2. Every service method requires it; there is no default and no `Optional[ActorContext]`. Omitting it is a programming error, not a 401.
3. `account_id` is the only tenant key. `user_id` is an actor, not a tenant: a member of account A must never be able to name account B in a payload and reach B's rows.
4. Repository queries take a `Scope(account_id, ...)` derived from `ActorContext`, never a raw id filter that the caller could forget.
5. `request_id` is propagated into logs and the error envelope (`API_DESIGN.md:11`); it is never used for authorization.

**Open coupling:** the account/user tables belong to Kimheang's `users` module; the documents/ocr repositories only store `account_id`/`user_id` values and must not query `users` directly. Resolving the values is the route layer's job. This is the interface consequence of A01 §5 item 1.

---

## 5. Proposed typed-error taxonomy

Internal services raise typed domain errors; the route layer maps them to HTTP. No service returns `False`, `None` or a string to mean failure.

| Proposed code | HTTP | Raised when | Frontend code today |
|---|---|---|---|
| `UNAUTHENTICATED` | 401 | no/invalid session or key (raised by route layer, not services) | `unauthorized`, `invalid_credentials` |
| `FORBIDDEN` | 403 | authenticated but role/scope/ownership denies | `forbidden` |
| `NOT_FOUND` | 404 | resource absent **or** outside the caller's account (deliberately indistinguishable) | `not_found` |
| `VALIDATION_FAILED` | 422 | malformed field, empty name, bad page index | `validation`, `empty_name` |
| `CONFLICT` | 409 | unique-name clash, folder cycle, stale version, duplicate intent | `duplicate_name`, `cycle`, `conflict` |
| `UNSUPPORTED_MEDIA_TYPE` | 415 | content sniffing rejects the file | `unsupported_type` |
| `PAYLOAD_TOO_LARGE` | 413 | size/page/decompression limit exceeded | `too_large` |
| `QUOTA_EXCEEDED` | 429 | account/key quota exhausted (`API_SECURITY.md:21-22`) | *(absent)* |
| `STORAGE_UNAVAILABLE` | 503 | R2 put/get/delete failed | *(absent)* |
| `NOT_IMPLEMENTED` | 501 | feature explicitly out of approved scope | `not_implemented` |

Findings that follow from building this table:

| ID | Finding | Evidence |
|---|---|---|
| F-A02-01 | The frontend usage model can only represent statuses `200/400/401/404/413/429`; 403, 409, 415, 422, 500 and 503 cannot be charted, although the backend needs them | `frontend/lib/types.ts:204` vs §5 above |
| F-A02-02 | Two error vocabularies exist (lowercase UI codes vs the proposed `DOCUMENT_NOT_FOUND` style). One registry must win and the other must be a mapping layer, not a second source | `frontend/lib/types.ts:302-328`, `API_DESIGN.md:11` |
| F-A02-03 | `Document` has no version/ETag field and `updateExtraction` takes no expected-version argument, so concurrent reviewers silently lose each other's corrections | `frontend/lib/types.ts:101-132`, `contracts.ts:51-55` |

F-A02-02 is A01 `Q2`; F-A02-03 is a new, concrete requirement for the correction work (`E03`) and needs a frontend contract change owned by Kimheang.

---

## 6. Proposed `DocumentService`

Return types are service DTOs (proposed in §9), **not** ORM entities and **not** FastAPI schemas (`API_DESIGN.md:39`).

| Method | Arguments (after `ctx`) | Returns | Authorization | Transaction | Errors | Contract op |
|---|---|---|---|---|---|---|
| `list_items` | `query: ItemQuery` | `Page[ItemSummary]` | any role in account | read-only | `VALIDATION_FAILED` | `documents.list` |
| `get_item` | `item_id` | `ItemSummary` (folder\|document) | account + item | read-only | `NOT_FOUND` | `documents.get` |
| `get_folder_path` | `folder_id: UUID \| None` | `list[FolderSummary]` | account | read-only | `NOT_FOUND` | `documents.getPath` |
| `list_folders` | — | `list[FolderSummary]` | account | read-only | — | `documents.listAllFolders` |
| `create_folder` | `parent_id: UUID \| None`, `name` | `FolderSummary` | role may create | single write | `NOT_FOUND`, `VALIDATION_FAILED`, `CONFLICT` | `documents.createFolder` |
| `finalize_upload` | `staged_key`, `metadata: UploadMetadata`, `idempotency_key` | `DocumentSummary` | role may create | one write + outbox/intent row | `CONFLICT`, `STORAGE_UNAVAILABLE`, `VALIDATION_FAILED` | `documents.upload` |
| `rename_item` | `item_id`, `name` | `ItemSummary` | account + item | single write | `NOT_FOUND`, `VALIDATION_FAILED`, `CONFLICT` | `documents.rename` |
| `move_items` | `ids: list[UUID]`, `target_folder_id: UUID \| None` | `None` | account + every item | one transaction, all-or-nothing | `NOT_FOUND`, `CONFLICT` (cycle) | `documents.move` |
| `copy_item` | `item_id`, `target_folder_id` | `ItemSummary` | account + item | one transaction | `NOT_FOUND`, `CONFLICT` | `documents.copy` |
| `trash_items` | `ids: list[UUID]` | `None` | account + item | one transaction | `NOT_FOUND` | `documents.trash` |
| `restore_items` | `ids: list[UUID]` | `None` | account + item | one transaction | `NOT_FOUND`, `CONFLICT` | `documents.restore` |
| `purge_items` | `ids: list[UUID]` | `PurgeTicket` | role may delete permanently | DB delete + storage-delete obligation | `NOT_FOUND`, `CONFLICT` | `documents.removePermanently` |
| `update_extraction` | `document_id`, `fields`, `mark_reviewed: bool`, `expected_version: int` | `DocumentSummary` | account + document | one transaction | `NOT_FOUND`, `CONFLICT`, `VALIDATION_FAILED` | `documents.updateExtraction` |
| `search_documents` | `term`, `limit` | `list[DocumentSummary]` | account | read-only | `VALIDATION_FAILED` | `documents.searchAll` |
| `get_document_for_worker` | `document_id` | `WorkerDocument` (key, mime, pages, version) | service worker identity only | read-only | `NOT_FOUND` | *(internal)* |

Design decisions embedded above, each needing review:

- **`finalize_upload`, not `upload`.** The service does not receive bytes. `Q4` (browser → FastAPI, or presigned R2 PUT?) decides the preceding step; either way the service's job is to turn a *stored object* plus metadata into a consistent DB record. This keeps the R2 call outside a long DB transaction (`C04`).
- **Batch operations are all-or-nothing.** The frontend sends arrays (`contracts.ts:46-50`); partial success would leave the UI unable to describe the outcome.
- **`purge_items` returns a ticket, not `None`.** DB rows and R2 objects live in two systems, so deletion cannot be atomic; `DATABASE_DESIGN.md:29-31` already separates transactional consistency from object lifecycle. A durable delete-obligation row is the only honest design; the route may then answer 202 or 204 depending on `Q-20`.
- **Worker reads go through a service, not a repository.** This satisfies `backend/worker/README.md:15` while still letting the worker own its claim loop.

---

## 7. Proposed `OcrService`

Public methods:

| Method | Arguments | Returns | Authorization | Transaction | Errors | Contract op |
|---|---|---|---|---|---|---|
| `start_job` | `document_id`, `idempotency_key: str` | `JobSummary` | account + document; scope `ocr:submit` for keys | one transaction (job row + intent) | `NOT_FOUND`, `CONFLICT`, `VALIDATION_FAILED` | `ocr.start` |
| `get_job` | `job_id` | `JobSummary` | account + job | read-only | `NOT_FOUND` | `ocr.getJob` |
| `list_jobs` | `filter: JobQuery` | `Page[JobSummary]` | account | read-only | `VALIDATION_FAILED` | `ocr.listJobs` |
| `list_jobs_for_document` | `document_id` | `list[JobSummary]` | account + document | read-only | `NOT_FOUND` | `ocr.listJobsForDocument` |
| `retry_job` | `job_id` | `JobSummary` | account + job; failed only | one transaction | `NOT_FOUND`, `CONFLICT` | `ocr.retry` |

Worker-only methods (not reachable from HTTP):

| Method | Arguments | Returns | Notes |
|---|---|---|---|
| `claim_next_job` | `worker_id`, `lease_seconds` | `ClaimedJob \| None` | `FOR UPDATE SKIP LOCKED` or equivalent; **D3 unresolved** |
| `heartbeat` | `job_id`, `lease_token` | `None` | extends lease; rejects a stale token |
| `record_page_result` | `job_id`, `lease_token`, `page_index`, `PageResult` | `None` | idempotent on `(job_id, page_index, attempt)` |
| `complete_job` | `job_id`, `lease_token` | `None` | only from `processing` |
| `fail_job` | `job_id`, `lease_token`, `error_code`, `retryable: bool` | `None` | decides requeue vs terminal `failed` |

`lease_token` is the fencing value: every write that can follow a stale claim carries it and is rejected if it no longer matches. This is the interface shape required by `D06`; the concurrency proof is still untested.

---

## 8. Proposed `StorageService` port

| Method | Arguments | Returns | Rule |
|---|---|---|---|
| `put` | `key`, `stream`, `content_type`, `content_length` | `StoredObject` | private bucket only; no ACL widening |
| `get` | `key` | `BinaryIO` | server-side fetch only; never proxied as a public URL |
| `head` | `key` | `ObjectMeta \| None` | existence/size/checksum checks |
| `delete` | `key` | `bool` | idempotent: missing object is success |
| `presign_get` | `key`, `ttl_seconds` | `str` | short-lived; **`Q12` unanswered**, so not used by any route yet |

Proposed key shape: `accounts/{account_id}/documents/{document_id}/{object_uuid}` — opaque, account-prefixed, no user-supplied filename, no traversal (`C03`). The original filename lives only in the DB.

---

## 9. Proposed job-state model (input to D5 / `D01`)

A01 found three vocabularies (`M-07`). This record proposes **one internal axis plus one presentation axis**, and explicitly does *not* decide `D5`.

**Internal `ocr_jobs.status`** (proposal, 5 values, `OCR_PIPELINE.md:19`): `pending → queued → processing → completed | failed`.

| From | To | Trigger | Guard |
|---|---|---|---|
| — | `pending` | job row created by `start_job` | unique idempotency key |
| `pending` | `queued` | submission transaction commits | document exists and is readable |
| `queued` | `processing` | `claim_next_job` | lease acquired, attempt ≤ max |
| `processing` | `completed` | `complete_job` | matching lease token, all pages terminal |
| `processing` | `queued` | `fail_job(retryable=True)` | attempt < max, backoff elapsed |
| `processing` | `failed` | `fail_job(retryable=False)` or attempts exhausted | matching lease token |
| `processing` | `queued` | lease expiry recovery | no heartbeat within lease |

**Presentation axis** (new proposal): `documents.review_state ∈ {not_required, pending, accepted}`.

Mapping offered for approval:

| UI `OcrStatus` | Derivation |
|---|---|
| `not_processed` | no job for the document |
| `queued` | latest job `pending`/`queued` |
| `processing` | latest job `processing` |
| `needs_review` | latest job `completed` **and** `review_state = pending` |
| `completed` | latest job `completed` **and** `review_state ∈ {not_required, accepted}` |
| `failed` | latest job `failed` |

Consequences to confirm: `documents.ocr_status` becomes a **derived read model**, not an independently written column (`M-08`); `needs_review` is never a job state; no "cancelled" state exists in MVP, so `PermissionAction.cancel` (`types.ts:50`) has no backend meaning yet.

---

## 10. Proposed minimal DTOs

Names only; every field is provisional and belongs to `schemas.py`/`models.py` review, not to this record.

| DTO | Fields (proposed) |
|---|---|
| `ItemSummary` | `id, kind, parent_id, name, owner_id, created_at, updated_at, trashed_at` + document-only: `mime_type, size_bytes, source, category, ocr_status, review_state, page_count, version` |
| `Page[T]` | `items, page, page_size, total, total_pages` (`types.ts:174-180`) |
| `UploadMetadata` | `name, mime_type, size_bytes, parent_id, source, content_sha256` |
| `JobSummary` | `id, document_id, status, attempt, created_at, started_at, finished_at, error_code` |
| `ClaimedJob` | `job_id, document_id, lease_token, attempt, deadline, storage_key, page_count` |
| `PageResult` | `page_index, raw_text, normalized_text, confidence, model_revision, duration_ms` |
| `PurgeTicket` | `ticket_id, pending_object_keys` |

`version` (F-A02-03) is the optimistic-concurrency token; it is not in the frontend type today.

---

## 11. Boundary rules proposed to Kimheang

1. **Route layer owns:** HTTP parsing, authentication, `ActorContext` construction, Pydantic request/response models, status codes, `Retry-After`/rate-limit headers, OpenAPI.
2. **Service layer owns:** business rules, ownership re-checks, state transitions, transaction boundaries, domain errors.
3. **Repository owns:** parameterised queries already constrained by `Scope`; never commits.
4. **No ORM entity leaves the service.** No R2 key without an authorization decision. No public bucket URL ever.
5. **One transaction per service call** unless the method documents a two-phase saga (only `finalize_upload`, `purge_items`).
6. **Idempotency** is a route-supplied key stored with a unique constraint; replay returns the original result, not a duplicate row. Header name is `Q7` and remains open.

---

## 12. Questions — consolidated, with recommended defaults

A01 `Q1–Q12` all remain open. The table adds what this interface work exposed. Recommended defaults exist only to make review cheap; they are **not** decisions.

| ID | Question | Proposed default (for rejection/approval) | If unanswered |
|---|---|---|---|
| Q1 | Identity payload route → service | §4 `ActorContext` | every module invents a signature |
| Q2 | One error registry | §5 uppercase codes; UI codes map in the adapter | duplicate vocabularies harden |
| Q3 | Who validates upload, and limits | route validates; service re-checks size/hash; limits still unapproved (`M-13`) | upload path cannot be built |
| Q4 | Bytes path | presigned PUT to a staging prefix, then `finalize_upload` | C01/C04 blocked |
| Q5 | Submission response | 202 + `JobSummary` (`API_DESIGN.md:9`) | route/worker contract mismatch |
| Q6 | Pagination | §10 `Page[T]`, cap 100 (proposal) | `list_items` shape unstable |
| Q7 | Idempotency transport | `Idempotency-Key` header, 24 h retention | retries duplicate jobs/rows |
| Q8 | API-key verification | route verifies, passes `api_key_id`; service never sees the secret | scope checks misplaced |
| Q9 | Request-id propagation | route generates, `ActorContext.request_id` | logs cannot be joined |
| Q10 | Exposed job states | §9 mapping | `needs_review` conflated with job state |
| Q11 | State-machine location | `OcrService`, not router | transitions duplicated |
| Q12 | Presigned GET lifetime | 60 s, generated by route only | private-bytes access undefined |
| Q13 | Tenant model | one account per user at MVP, schema still account-scoped | `account_id` semantics unclear |
| Q14 | Role vocabulary | map `owner→Admin`, `member→User`, `viewer→Viewer`; `developer` is a scope set, not a role | RBAC checks ambiguous |
| Q15 | Is a job created automatically on upload? | explicit `start_job`; `ocrAutoRunOnUpload` triggers it from the route | double submission risk |
| Q16 | Does `PATCH /documents/{id}` carry rename + extraction + metadata? | separate sub-resources; one route per intent | one route, three transaction shapes |
| Q17 | Trash retention / who purges | 30 days, scheduled worker task | restore vs purge ambiguity |
| Q18 | Permanent delete: sync or async? | 202 + `PurgeTicket`, reconciliation retries | request blocks on R2 |
| Q19 | Worker identity | dedicated service credential, account-scoped like a user | worker cannot authorize reads |
| Q20 | Response envelope | bare resource on success, `{error:{…}}` on failure | frontend adapter churn |

Q17's 30 days is **illustrative**; no retention value is approved anywhere in the repository.

---

## 13. Traceability seeds (incomplete on purpose)

| Requirement | Service entry point | Frontend op | Planned test | Status |
|---|---|---|---|---|
| FR-01 | `DocumentService.finalize_upload` | `documents.upload` | `T-DOC-001` accept/reject by type, size, content | NOT RUN |
| FR-02 | `OcrService.start_job`, worker `claim_next_job` | `ocr.start` | `T-OCR-001` state matrix, duplicate submit | NOT RUN |
| FR-03 | `DocumentService.update_extraction` | `documents.updateExtraction` | `T-COR-001` version conflict, history | NOT RUN |
| FR-07 | `list_items`, `move_items`, `trash_items`, `search_documents` | 8 document ops | `T-DOC-002` cross-account denial | NOT RUN |
| FR-11/FR-12 | `start_job` + key scopes | `ocr.*`, `keys.*` | `T-SEC-001` revoked key, quota race | NOT RUN |
| FR-13 | migrations/backup (later) | — | `T-OPS-001` restore drill | NOT RUN |

`FR-04` (classification) and `FR-06` (assistant) are deliberately absent: `D7` is unresolved and the assistant is stretch scope.

---

## 14. Review request (paste-ready for Kimheang)

> **A02 review — service boundary for documents/ocr (docs only, no code).**
> Record: `docs/09-implementation/backend/A02-service-interface-sheet-2026-12-03.md`.
> Please confirm or reject: (a) `ActorContext` fields in §4; (b) one uppercase error registry mapped in the adapter (§5, Q2); (c) `finalize_upload` receiving a staged object key rather than bytes (§6, Q4); (d) the two-axis state model with `needs_review` as a presentation flag (§9, Q10); (e) batch semantics for move/trash/restore and 202 for permanent delete (§6, Q18).
> The answers I most need to unblock schema work are **Q4, Q10, Q13, Q15, Q19**. Nothing is implemented; `B-05` stays open until you reply.

---

## 15. A02 acceptance criteria — result

| ID | Criterion | Result |
|---|---|---|
| AC-01 | Every document/OCR frontend operation in this workstream has a proposed service entry point | Met — 14 document + 5 OCR ops in §6–§7 |
| AC-02 | Every method states authorization, transaction boundary, returns and typed errors | Met |
| AC-03 | Identity, error, state and storage contracts proposed without resolving D1–D9 | Met — §4, §5, §9, §8; D5 explicitly left open |
| AC-04 | Every open question has a recommended default and a stated consequence | Met — §12 |
| AC-05 | No application code, migration, schema or deployment artifact produced | Met |
| AC-06 | Findings that require frontend/API changes are reported, not silently patched | Met — F-A02-01…03 |
| AC-07 | Traceability seeds use real identifiers only; unknowns marked | Met — §13 |

**Status:** Implemented as **documentation**, design **Proposed**, verification **Not run**, review **Pending (Kimheang)**.

---

## 16. Next steps

| Step | Depends on | Can start now? |
|---|---|---|
| Send §14 to Kimheang; record answers in this file as decisions | Kimheang | Yes (handoff ready) |
| A03 — candidate 3NF logical model incl. folders, review_state, version, delete-obligation | Q4/Q10/Q13 + D5/D7 direction | Partially — entity level only |
| A04 — constraint/index/retention checklist | A03 | No |
| B01 — Python/runtime/test conventions | Kimheang (`B-06`) | No |
| Update `docs/README.md` to index `docs/09-implementation/` | Sokry (`B-10`, R-01) | No |

No branch was created, nothing was committed, and no teammate-owned file was modified in producing this record.
