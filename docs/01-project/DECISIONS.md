# SmartOCR — Engineering Decisions Register

**Status:** Decisions approved by Moeng Kimheang (project coordinator, API/security/DevOps owner) on 2026-12-21. Backend decisions marked *needs owner review* are coordinated with Un Vongvechika before implementation. **Approved ≠ Implemented ≠ Verified**: nothing below is implemented in `develop` unless the row says so.
**Requirements:** FR-01–FR-13 in [REQUIREMENTS.md](REQUIREMENTS.md) are unchanged by this register.

## Approved decisions
| ID | Decision | Condition / note |
|---|---|---|
| AD-01 | `main` synced into `develop` by merge commit | **Done**: PR #66 merged as `c93a41b` (2026-12-21); PR #62 auto-marked merged (commits reachable) |
| AD-02 | Three independent status fields: document `active`/`trashed`; OCR job `pending`/`queued`/`processing`/`completed`/`failed`; review `needs_review`/`in_review`/`reviewed` | Review status stored **per OCR result** (needs owner review: replaces PR #64 `documents.review_state`) |
| AD-03 | No `not_processed` job state; no `cancelled` in v1 | "Not processed" is a derived UI label for a document with no job |
| AD-04 | Review status exists only when an OCR result exists | |
| AD-05 | Uploads: PDF, PNG, JPEG; 20 MB/file; 50 PDF pages; 10 files/batch; configurable, server-enforced, content-sniffed | |
| AD-06 | dots.mOCR via vLLM is the single initial model, shown as fixed information (no selector) | |
| AD-07 | Modes "Full document" and "Plain text" | Hidden until the prompt-mode mapping is verified on the pinned model |
| AD-08 | Document language is metadata only; never sent to the model | |
| AD-09 | No claims of automatic language detection, Khmer accuracy, confidence scores or language-specific inference | Confidence columns stay `NULL` until a verified scoring method exists |
| AD-10 | Multi-file upload in v1; no cancel, no page selection | |
| AD-11 | FR-05 is a separate feature; no new model or external service without approval | |
| AD-12 | Navigation: Home, OCR, Documents, Usage, Logs, API, Models, Settings | "OCR", never "OCR Playground" |
| AD-13 | Usage › Reports; OCR › History (was Extraction); Logs › Audit; Admin is a separate administrator-only interface | Old routes redirect; none deleted silently |
| AD-14 | Geist for Latin; evaluate Noto Sans Khmer for Khmer | Khmer labels need native-speaker review |
| AD-15 | `completed` and `failed` are terminal; manual Retry/Reprocess creates a new job linked to the document and the previous job | Matches PR #64 `lifecycle.py` |
| AD-16 | Trash and permanent delete are blocked while any job for the document is pending/queued/processing, enforced in one DB transaction | Needs owner review: PR #64 `trash()` has no guard yet |
| AD-17 | Retry defaults: 3 attempts incl. first; delays 10 s, 30 s; 300 s per attempt; 2 processing jobs per account; 10 files per batch; transient errors only | Confirm after large-PDF performance tests |
| AD-18 | Explicit current-result reference; first success becomes current; later successes are candidates; Owner promotes; failures never replace; raw output, corrections and old results preserved; changes audited | Needs owner review (schema) |
| AD-19 | Account roles Owner, Developer, Member; Platform Administrator separate with no access to document contents; enforced at API and service layers | Matrix in [SECURITY_DESIGN.md](../04-security/SECURITY_DESIGN.md) |
| AD-20 | FR-05 v1 is rules-based over layout-aware OCR output | Subject to research and team review |
| AD-21 | `shared/data-table` is the primary table; `json-data-table` removed only after it has no consumers | Icon libraries removed only when no imports remain |
| AD-22 | OpenCode Console-inspired visual direction, original SmartOCR branding | No visual-match claims without the reference screenshot |
| AD-23 | Assistant deferred until FR-06 scope approval; Members deferred unless organization management is approved; Billing excluded from the thesis release | Code kept; hidden from navigation |
| AD-24 | Quotations excluded from navigation (no requirement); route kept until a removal PR | |
| AD-25 | Documentation changes go through a separate documentation PR | |
| AD-26 | Model licence review is not legally conclusive; supervisor and legal review before public or commercial deployment; notices preserved | |
| AD-27 | Job queue is the PostgreSQL `ocr_jobs` table, claimed by the existing OCR worker with PR #64's lease rules (`FOR UPDATE SKIP LOCKED`); no Redis or Celery | Fits the five-container design |
| AD-28 | Stack: PostgreSQL, Cloudflare R2 (private), dots.mOCR on vLLM (Vast.ai), existing Next.js app, FastAPI | |

## Proposed, blocked on approval
| ID | Proposal | Blocker |
|---|---|---|
| PD-01 | **Keycloak** as the OAuth 2.0 / OIDC provider | Self-hosting adds a **sixth container** (official image `quay.io/keycloak/keycloak`, Keycloak docs recommend a 2 GB memory limit for small production deployments). Approve either (a) a sixth `keycloak` container on the application VPS using its own database on the existing PostgreSQL server, after confirming VPS memory; or (b) Keycloak on a separate host, keeping the VPS at five containers. Until then, interactive auth stays mock. |

## Open decisions (not approved)
| ID | Decision | Recommended | Blocks |
|---|---|---|---|
| OD-03 | Who verifies the two modes on the pinned model, and when | Kimheang + Vongvechika before W11 | Mode control |
| OD-05 | Developer/Member document visibility | Own documents only | No (single-user accounts until Members) |
| OD-06 | Approve/promote beyond Owner | Owner only in v1 | No |
| OD-07 | Reuse page results across attempts | No reuse | No |
| OD-08 | Trash retention | Manual empty only | No |
| OD-09 | Promote an unreviewed candidate | Allowed with warning | No |
| OD-10 | FR-05 v1 types | Invoice, Receipt + one form template | FR-05 |
| OD-11 | Export formats | TXT/JSON/CSV; Markdown after verification; XLSX/PDF per FR-08 decision | No |
| OD-12 | Copy document | Remove from v1 | No |
| OD-13 | Licence open questions | Supervisor review | Public deployment |
| OD-14 | Extra test tooling (`user-event`, `jest-dom`, Playwright + axe) | Add the first two now | No |
| OD-15 | Khmer font and terminology | Noto Sans Khmer after specimen + native review | No |
| OD-16 | OpenCode Console reference screenshot | Provide it | Visual polish only |
| OD-19 | GPU capacity and total batch size | Set after measurement | Production |

[Current state](../07-agent/CURRENT_STATE.md) · [Architecture](../02-architecture/SYSTEM_ARCHITECTURE.md) · [OCR pipeline](../02-architecture/OCR_PIPELINE.md)
