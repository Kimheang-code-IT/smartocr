# C02/C03 (mechanism slice) — Storage port, object keys and document-intake utilities

## 1. Identification

| Field | Value |
|---|---|
| Record ID | `C02`/`C03` **mechanism slice** (the tasks themselves stay open; this is not task completion) |
| Title | Storage port + in-memory fake, object-key format, document-intake inspection, image-header parsing |
| Owner | Un Vongvechika (@Ladychka) |
| Date | 2026-12-09 |
| Issue / requirement | #52 (documents/storage), #53 (OCR pipeline) — issue text **UNVERIFIED** (`B-01`) |
| Phase / week | P4 — V2.0 C-phase mechanism, developed in parallel with the pending Kimheang review |
| Status (design) | **Proposed** — internal mechanisms only; no public contract and no approved policy is encoded |
| Status (implementation) | **In progress — provisional mechanism slice** (AI-assisted under `DEC-14`; `B-09` open) |
| Status (verification) | **Passed for the stated unit tests** (2026-12-09; no database contacted — §7) |
| Branch / commit / PR | `feature/49-backend-foundation`; code/tests committed as `68d2a6c`; documentation in the following commit; no PR, not pushed |
| Reviewer | **Pending:** Kimheang (A02 §8 storage-port review, `B-05`); the student's line-by-line review (`B-09`) |

**Why this slice now.** The owner's 2026-12-09 instruction (`DEC-14`) switches personal
execution from strictly sequential to dependency-based parallel development and directs
independent functional work in the storage/document-intake/OCR-utility area. Three standing
records already sanction exactly this work while the review is pending:

- the V2.0 dependency map: C02–C06 storage gates list *"Fake-based checks with synthetic
  data if academically permitted"* as the activity that may continue while blocked;
- blocker `B-11`'s own row: *"Does not block: Storage-port design and key format (A02 §8)"*;
- `FOUNDATION_REVIEW-2026-12-08.md` §7: independent authorized tasks may continue.

**Scope (implemented in this slice):**

- **C02.01/C02.03/C02.05 (partial):** the `StoragePort` protocol (`put`/`get`/`head`/
  `delete`, idempotent delete), storage-internal error classes, an in-memory fake, and
  fake-based contract tests with synthetic data.
- **C03.01–C03.05 (mechanism):** document object-key construction, parsing and validation
  (account prefix, UUID segments, traversal defence, collision/retry semantics); C03.06
  partially (opaque keys only — presigned URLs are not modeled at all).
- **C01.02/C01.03/C01.04 mechanism** (`M-13`, `C01-I2`/`I3`/`I4`): content sniffing by
  signature, sha256 + size accounting over the stored bytes, and a validation function
  that takes the unapproved policy values as **required arguments**.
- **First stdlib slice of the OCR-preprocessing utilities:** PNG/JPEG pixel-dimension
  parsing — feeds `document_pages.width_px/height_px` (B03 draft) and later
  preprocessing; deliberately nothing more (see non-scope).

**Non-scope (deliberate, with reasons):**

- No concrete R2/S3 adapter, credentials, bucket configuration or live-bucket test
  (C02.06): `B-11` (no R2 account/credentials) and the reviewed storage contract.
- `presign_get` is **not** in the port: short-lived public object access is A02 Q12,
  unanswered, and no route may use it yet.
- No staging keys for the upload saga (C04): the staging prefix is A02 Q4, unanswered.
- No MIME allow-list, size limit or PDF-page limit appears anywhere in code (C01 §2.3;
  A02 Q3): `validate_intake` requires `allowed_mime_types` and `max_bytes` on every call
  and has no defaults.
- No PDF page counting, DPI extraction or image transcoding: these need a new third-party
  dependency (`B-06` open — no new dependency may be added without Kimheang's agreement)
  and PDF-preprocessing ownership must be coordinated with Kimheang (V2 `D05.02`).
- No schema/model/migration change (schema frozen pending `B-04`/`R-08`), no HTTP route,
  no B05 shared error registry, no new dependency, no worker code.

## 2. Problem and objective

- **Problem.** Phase C/D work is blocked behind Kimheang's pending A02/schema review, but
  the *mechanisms* the documents/OCR modules will need — opaque private-bucket keys,
  a storage port to program against, intake inspection (sniffed MIME, sha256, size), and
  page/image metadata extraction — depend on no unapproved contract, on no credentials and
  on no schema change. Waiting for the review would leave all of it serialised behind B05.
- **Objective.** Implement and unit-test those mechanisms now, stdlib-only, so that the
  moment the review lands, the storage adapter, upload saga and worker can be built
  against tested primitives instead of new plumbing.
- **Acceptance criteria.**
  - AC-S1: keys satisfy the implemented provisional schema rule
    `storage_key LIKE '{account_id}/%'` (B03 `0003` CHECK `storage_key_prefix`), are
    filename-free and rejected when traversal-shaped, non-canonical or wrong-shaped.
  - AC-S2: the fake implements `StoragePort` structurally (protocol check) and honours
    the proposed contract: `head(missing) → None`, `get(missing) → typed error`,
    `delete` idempotent with a documented bool meaning, `put` counts/validates length.
  - AC-S3: intake inspection reproduces `hashlib` sha256 exactly across chunk
    boundaries, reports size, sniffs the seven supported signatures, and enforces only
    caller-supplied policy (no policy constants exist in the module).
  - AC-S4: PNG/JPEG dimension parsing reads crafted minimal headers, rejects truncated
    or unsupported bytes with typed errors, and rejects non-positive dimensions.
  - AC-S5: no schema/model/migration/route/dependency change; suite green without a
    database; evidence file records the real runs.

## 3. Context and dependencies

- **Inspected:** `A02-service-interface-sheet-2026-12-03.md` §5/§8/§12 (Q3, Q4, Q12);
  `C01-D01-E01-schema-inputs-2026-12-07.md` §2 (C01-I1…I4, §2.3 open values);
  `B05-repository-contracts-2026-12-07.md` §3.2 (planned shared error registry — NOT
  created here); `app/modules/documents/models.py` (`documents.storage_key` CHECK +
  `content_sha256`/`mime_type`/`size_bytes` columns, provisional); `app/core/config.py`;
  `tests/{conftest,test_db_guard}.py`; `tests/README.md`; `pyproject.toml` (markers);
  `backend/README.md` (shared/ placement, boundary rules).
- **Dependency on Kimheang:** the port is the internal face of his future route-layer
  usage; A02 §8 remains unreviewed (`B-05`). Nothing here is a public contract, and the
  concrete adapter remains his coordination point with `B-11`.
- **Open decisions respected, not resolved:** D8 (dedupe/metrics) — sha256 is computed,
  uniqueness not assumed; D5 (OCR output) — page parsing reads image headers only, no
  result shape implied; Q3/Q4/Q12 — no policy, no staging keys, no presigning.
- **No D1–D9 decision is taken by this record.**

## 4. Design

- **Key format.** `{account_id}/documents/{document_id}/{object_uuid}` with canonical
  lowercase UUID segments. Implemented against the *implemented provisional schema*
  (B03 `0003` CHECK `storage_key_prefix` requires the bare account UUID prefix), not the
  `accounts/{account_id}/...` shape sketched in A02 §8 — see finding `F-C02-01`.
  `object_uuid` defaults to UUID4; a retry simply calls again (new UUID ⇒ no collision,
  C03.05); it is a parameter only so tests can be deterministic. Validation rejects:
  empty/non-string, leading/trailing slash, backslash, control characters, whitespace,
  `.`/`..`/empty segments, wrong segment count, non-`documents` fixed segment, non-UUID
  and non-canonical (uppercase, braced, `urn:uuid:`) identifiers.
- **Port.** `StoragePort` (`typing.Protocol`, runtime-checkable) with `put`, `get`,
  `head`, `delete` per A02 §8. `presign_get` excluded (Q12) — documented in the module.
  Errors are storage-internal (`StorageError` base; `ObjectMissingError`;
  `StorageUnavailableError`) and are deliberately NOT the B05 §3.2 registry: B05
  implementation is gated (`B-05`), so these are provisional and will be reconciled into
  the shared registry when B05 lands (A02 §5 `STORAGE_UNAVAILABLE` mapping noted).
- **Fake.** `InMemoryStorage` stores `(bytes, content_type)` per key; `put` validates
  `content_length` against the actual stream length; `get` returns a fresh `BytesIO`
  per call; `delete` pops and returns existence; an injectable `failure_hook(operation)`
  raises `StorageUnavailableError` for outage simulation (needed later by C04
  compensation tests). Overwrite on `put` is permitted (S3-like) but documented as an
  upstream bug indicator for keys built by `build_document_key` (C03.04). Test/demo only
  — never a production adapter.
- **Intake.** `inspect_stream` streams once, never rewinds, computes sha256 + size and
  sniffs from the first 1024 bytes (PDF header window). `validate_intake` requires
  `allowed_mime_types` and `max_bytes` (no defaults — C01 §2.3), checks in a documented
  order (empty → size → type) and raises typed `IntakeValidationError` subclasses that
  map later to A02 §5 (`VALIDATION_FAILED`/`PAYLOAD_TOO_LARGE`/`UNSUPPORTED_MEDIA_TYPE`).
  The BMP signature (`BM`) is two bytes and therefore weak — recorded as a limitation;
  sniffing is a signature check, not deep file validation.
- **Image metadata.** stdlib `struct` parsers for PNG IHDR and JPEG SOF markers, with a
  signature dispatcher, positive-dimension checks and typed errors. Nothing else — see
  non-scope.
- **Alternatives rejected.** (a) Starting `app/shared/errors.py` now: that is B05 §3.2
  implementation, gated on `B-05`. (b) `accounts/...` key prefix: contradicts the
  implemented provisional CHECK; the mismatch is escalated as `F-C02-01` instead of
  being resolved silently. (c) pypdf/Pillow for pages/DPI: new dependencies, `B-06`
  open. (d) Abstract-base-class instead of Protocol: B05's draft style uses Protocols so
  tests can use fakes.

## 5. Database impact

**None.** No table, column, constraint, index, migration or model is added or changed.
`storage_key`/`mime_type`/`size_bytes`/`content_sha256`/`document_pages.width_px`/
`height_px` are consumers of these utilities; the provisional schema draft is untouched
(`B-04` frozen). No data dictionary change (and per the owner's 2026-12-09 instruction,
no provisional dictionary is generated in this session).

## 6. Interfaces and contracts

- Added internal interfaces: `StoragePort`, `ObjectMeta`, `StoredObject`,
  `ObjectKey`, `build_document_key`, `parse_object_key`, `InvalidObjectKey`,
  `sniff_content_type`, `inspect_stream`, `validate_intake`, `InspectedContent`,
  `ImageSize`, `read_png_size`, `read_jpeg_size`, `read_image_size`, plus the storage and
  intake error classes and `InMemoryStorage`.
- **Kimheang coordination status:** A02 §8 (port), Q3 (policy), Q4 (staging), Q12
  (presigning) and `F-C02-01`/`F-C02-02` below are added to the open-review surface;
  nothing is pre-decided. No HTTP route or public contract exists or is implied.
- **Contract tests:** the fake-based suite in §7 asserts the port semantics that C04/C06
  will rely on (missing-object indistinguishability, idempotent delete, outage raising).

**Findings raised by this slice (for the pending review — not resolved here):**

| ID | Finding |
|---|---|
| `F-C02-01` | A02 §8 sketches the key prefix `accounts/{account_id}/...`, but the implemented provisional schema (B03 `0003`, CHECK `storage_key_prefix`) requires the key to start with the bare `{account_id}/`. This slice implements the schema draft's shape; the two documents must be reconciled in review. |
| `F-C02-02` | A02 §8 specifies `delete → bool` with "idempotent: missing object is success" but does not say what the bool means. Implemented as: True = an object was removed, False = nothing existed, both success; failure raises. C06 orphan reconciliation depends on this reading and should confirm it. |

## 7. Tests

Executed 2026-12-09 (unit suite, no database). One test-design defect was found by the
first run and fixed before the recorded green run: the `T-C03-06` uppercase case used a
digit-only UUID, so `.upper()` was a no-op — `keys.py` was correct and unchanged
(evidence file §1):

| ID | Scenario | Type | Expected | Actual |
|---|---|---|---|---|
| `T-C03-01` | built key satisfies `{account_id}/…` prefix rule, fixed `documents` segment, 4 segments | unit | shape holds | **Passed** |
| `T-C03-02` | key contains no filename; different accounts never share a prefix | unit | disjoint namespaces | **Passed** |
| `T-C03-03` | retry (rebuild) yields a new key; injected UUID is deterministic | unit | collision-free retry | **Passed** |
| `T-C03-04` | parse roundtrip of a built key returns the original parts | unit | parts equal | **Passed** |
| `T-C03-05` | traversal-shaped and malformed keys rejected (leading/trailing slash, backslash, whitespace, control chars, `..`/`.`/empty segments, wrong count, wrong fixed segment) | unit | `InvalidObjectKey` | **Passed** |
| `T-C03-06` | non-UUID and non-canonical identifiers rejected (uppercase, braced, `urn:uuid:`) | unit | `InvalidObjectKey` | **Passed** |
| `T-C03-07` | non-UUID builder inputs rejected | unit | `TypeError` | **Passed** |
| `T-C02-01` | fake satisfies the `StoragePort` protocol structurally | unit | protocol check passes | **Passed** |
| `T-C02-02` | put → head reports size/type; get returns the exact bytes, fresh per call | unit | roundtrip holds | **Passed** |
| `T-C02-03` | head of a missing key → None; get of a missing key → `ObjectMissingError` | unit | indistinguishable absence | **Passed** |
| `T-C02-04` | delete idempotent: first True, second False, no error; head then None | unit | documented bool meaning | **Passed** |
| `T-C02-05` | put counts bytes when `content_length` is None; rejects mismatch when given | unit | counted / `ValueError` | **Passed** |
| `T-C02-06` | failure hook raises `StorageUnavailableError` per operation, others unaffected | unit | typed outage | **Passed** |
| `T-C01-01` | sha256/size match `hashlib` across chunk boundaries; stream consumed, not rewound | unit | exact match | **Passed** |
| `T-C01-02` | all seven signatures detected; junk-prefixed PDF detected; unknown → None | unit | detections hold | **Passed** |
| `T-C01-03` | validation order and typed errors: empty → `EmptyDocument`, oversize → `DocumentTooLarge`, unknown → `UnsupportedContentType`, disallowed → `UnsupportedContentType` | unit | typed errors | **Passed** |
| `T-C01-04` | policy arguments are required (omission → `TypeError`); allowed content passes and is returned unchanged | unit | no hidden defaults | **Passed** |
| `T-C01-05` | known limitation made explicit: text starting `BM` sniffs as BMP | unit | recorded limitation | **Passed** |
| `T-IMG-01` | crafted PNG IHDR dimensions parsed | unit | width/height exact | **Passed** |
| `T-IMG-02` | PNG rejects bad signature, truncation, zero dimensions | unit | `ImageMetadataError` | **Passed** |
| `T-IMG-03` | crafted JPEG (SOI + APP0 + SOF0) dimensions parsed | unit | width/height exact | **Passed** |
| `T-IMG-04` | JPEG rejects missing SOF and truncated SOF | unit | `ImageMetadataError` | **Passed** |
| `T-IMG-05` | dispatcher routes by signature; rejects non-PNG/JPEG bytes | unit | typed dispatch | **Passed** |

Related planned tests elsewhere: A02 §13 `T-DOC-001` (upload accept/reject by type, size,
content) remains open — it needs the C04 saga; this slice provides only its primitives.

Exact commands, environment and results (executed 2026-12-09):
`evidence-index/2026-12-09-C02-C03-unit-pytest.md`.

## 8. Decisions and approvals

- `DEC-14` (2026-12-09, workspace owner): parallel-execution instruction and the
  authorization for this AI-assisted slice, attributed as AI-assisted. **`B-09` remains
  open** — neither `DEC-12`, `DEC-13` nor `DEC-14` is supervisor authorization; the
  student's line-by-line review remains outstanding and unclaimed.
- No ADR: nothing here closes an open decision. `F-C02-01`/`F-C02-02` are added to the
  review surface (`B-05` scope), not resolved.

## 9. Limitations and follow-up

- Detection is signature-based, not deep validation; a corrupt file with a valid header
  passes sniffing. Deep validation (page limits, decompression safety) is C04+ work.
- `BM` is a weak BMP signature; recorded and tested as a known limitation (`T-C01-05`).
- The fake proves the port's *contract*, not R2 behaviour; no live-storage claim exists.
  `B-11` (credentials/adapter) and `B-05` (A02 review) keep the concrete adapter blocked.
- No coverage yet of: concurrent access (irrelevant for the fake), PDF pages (dependency
  gate), DPI (same), presigned access (Q12), staging keys (Q4).
- Re-run risk: if Kimheang's review changes the key shape (`F-C02-01`), `keys.py` and
  `test_storage_keys.py` change with it; that is the recorded rework risk of parallel
  work, accepted by the owner's instruction.
- Next concrete step: await Kimheang's A02/schema reply; then B05 implementation plus the
  concrete adapter decision. Independently, the next eligible mechanism slices under
  `DEC-14` can be evaluated against §1's non-scope list.

## 10. Change history

| Date | Change | Commit |
|---|---|---|
| 2026-12-09 | Plan recorded before implementation (C3); scope/non-scope fixed | — |
| 2026-12-09 | Implemented + unit-verified; record actualized with results and findings | `68d2a6c` (code/tests) + the docs commit carrying this record |
