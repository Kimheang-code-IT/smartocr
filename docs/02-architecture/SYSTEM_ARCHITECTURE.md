# SmartOCR — System Architecture

**Status:** Proposed architecture; not evidence of implementation
**Owner:** Moeng Kimheang; data design reviewed by Un Vongvechika

## System context
```mermaid
flowchart LR
  User[Authorized user] --> Web[Next.js UI]
  Dev[Developer client] --> API[FastAPI REST API]
  Web --> API
  API --> Auth[OIDC provider]
  API --> DB[(PostgreSQL)]
  API --> Storage[(Private Cloudflare R2)]
  API --> Q[Background job service]
  Q --> OCR[vLLM dots.mOCR inference]
  OCR --> GPU[Vast.ai GPU]
  Q --> DB
```

This is a **conceptual diagram**. Final OIDC, queue/worker, networking and inference deployment must be chosen and measured during system design.

## Responsibilities
Kimheang: frontend, API endpoints/contracts, API security, inference gateway, TLS/CI/CD. Vongvechika: persistence and transactions, service functions, job state and workers, R2 storage service. Sokry: student-authored SDD and diagrams with engineer review.

## Trust boundaries and data flows
1. Browser/developer authenticates to FastAPI (session/OIDC access token or API key as appropriate).
2. API validates identity, role, account ownership and upload constraints.
3. Service records a document and stores private bytes in R2.
4. Worker gets only authorized private object references and dispatches OCR to GPU endpoint.
5. Job state/result saved transactionally, then retrieved by authenticated owner.
6. Corrections, exports and developer usage remain tenant/account scoped.

## Technology decisions (2026-12-21, [DECISIONS](../01-project/DECISIONS.md))
| Area | Decision | Status | Container impact |
|---|---|---|---|
| Queue | PostgreSQL `ocr_jobs` table claimed by the OCR worker (`FOR UPDATE SKIP LOCKED`, PR #64 lease and idempotency rules); no Redis or Celery | Approved (AD-27) | None: worker + PostgreSQL already in the five |
| Database | PostgreSQL | Approved | Existing container 5 |
| Storage | Private Cloudflare R2 | Approved | External service |
| OCR inference | dots.mOCR on vLLM (Vast.ai GPU) | Approved; capabilities limited to what is verified | External service |
| Frontend | Existing Next.js app | Approved | Existing container 2 |
| Identity | Keycloak (OAuth 2.0 / OIDC) | **Proposed — blocked (PD-01)** | Self-hosted = a **sixth container** (`quay.io/keycloak/keycloak`; Keycloak's container guide recommends a 2 GB memory limit for small production deployments; supports PostgreSQL 14–18; runs behind Nginx with edge TLS using `http-enabled` and `proxy-headers`). Needs approval of a sixth container on the VPS, or hosting outside it |

Still pending: model serving auth, PDF rendering limits, data retention, GPU connectivity, backup RPO/RTO. Record decisions with evidence and responsible owner.

## Quality
No secrets in source control; TLS in transit, RBAC in API and data layers, bounded retries, job idempotency, restricted document access and measured OCR outcomes. Maintain separate staging and production environments.

[OCR pipeline](OCR_PIPELINE.md) · [Database](DATABASE_DESIGN.md) · [API](API_DESIGN.md) · [Security](../04-security/SECURITY_DESIGN.md)

## Eraser architecture and thesis SDD
The **proposed** architecture is also maintained as an editable [Eraser diagram](https://app.eraser.io/workspace/h1FVCoCQXDctHBC8dYp4?diagram=EBiovuZ30Z97Dcwnm6M9w&layout=canvas), with the current live system-design diagrams in the [current diagram registry](ERASER_DIAGRAMS.md). The approved engineering design stays in this repository; Google Docs contains the student-authored [SDD](https://docs.google.com/document/d/1Um01HfIaRB1uBNZ8CMVxq1q5etyvnVNSiqVYZJYnXvk/edit). Diagrams and prose are linked, **not automatically synchronized**.

## Simplified deployment — exactly five Docker containers (diagram ARC-01)
The [five-container Eraser architecture](https://app.eraser.io/workspace/h1FVCoCQXDctHBC8dYp4?diagram=EBiovuZ30Z97Dcwnm6M9w&layout=canvas) now shows **exactly five Docker container nodes** on the proposed application VPS, ordered from edge to persistence:

1. **Nginx / Edge** — HTTPS, reverse proxy and security headers (Kimheang).
2. **Next.js Frontend** — upload, review, dashboard, reports and developer portal (Kimheang).
3. **FastAPI Backend** — HTTP routes, authorization, OIDC/API keys/quotas (Kimheang); domain services and repository logic (Vongvechika).
4. **OCR Worker** — job processing, PDF/image preparation, bounded retry, secure inference dispatch (worker/service: Vongvechika; GPU integration: Kimheang).
5. **PostgreSQL** — user/document/job/results/usage data, migrations and backup plan (Vongvechika).

**Not Docker containers in this design:** Cloudflare R2, Vast.ai with vLLM/dots.mOCR, and the OIDC provider. They are external managed/inference/identity services and connect securely to the five containers. The queue is the PostgreSQL job table worked by container 4 (AD-27), so it adds no container. Keycloak is the proposed OIDC provider; running it on this VPS would be a sixth container and needs explicit approval first (PD-01). This is a design proposal, not evidence of deployed Compose services. Detailed functional diagrams remain available separately.

## Editable Freeform deployment architecture (2026-12-01)

[Open the **SmartOCR Freeform System Architecture** in Eraser](https://app.eraser.io/workspace/h1FVCoCQXDctHBC8dYp4?diagram=EBiovuZ30Z97Dcwnm6M9w&layout=canvas).

This is a visually arranged C4-style **container-level proposed architecture**, containing exactly five Docker container boundaries with internal module cards: Nginx, Next.js, FastAPI, Python OCR worker, PostgreSQL. Users, OIDC provider (undecided), private Cloudflare R2, and Vast.ai/vLLM/dots.mOCR are visually separated as external nodes, not extra containers. Includes short protocol/data-flow labels and owner names. The historical DSL diagram is no longer in the live Eraser workspace; use the current freeform diagram as the reference. Seab Sokry is responsible for student-authored SDD and evidence. All architecture choices remain subject to implementation/security/supervisor review.

## Production-oriented diagram review (2026-12-01)
The current [18-diagram registry](ERASER_DIAGRAMS.md) is the canonical list of saved designs. The five-container boundary remains a **proposal**, not a deployed Compose verification. Preserve least-privilege credentials and private network boundaries, restrict GPU inference endpoints, recover stranded idempotent OCR jobs, and reconcile private R2 objects with PostgreSQL metadata. Final queue, OIDC, monitoring and RPO/RTO decisions require recorded approval. Successful SVG rendering does **not** establish implementation readiness.
