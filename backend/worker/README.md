# OCR Worker — separate process (structure prepared, NOT implemented)

**Status: Proposed.** The OCR worker runs as a separate entrypoint from the
FastAPI HTTP process so long GPU-bound jobs never block API responses. It
shares approved backend domain models and contracts (from `backend/app/`)
rather than being a second, unrelated backend application.

**Owner: Ladychka** (worker queue & job lifecycle, per root AGENTS.md).
Requirements tracked in issue **#26** (OCR job queue, lifecycle and retries)
and [docs/02-architecture/OCR_PIPELINE.md](../docs/02-architecture/OCR_PIPELINE.md).

## Future responsibilities (documentation only — do not implement here yet)

- Claim queued OCR jobs safely (concurrency-safe claim, bounded retries).
- Read authorized document metadata through module services, not raw DB access.
- Process PDF pages and invoke the approved inference endpoint
  (dots.ocr served with vLLM on Vast.ai).
- Record results and safe error states; recover stranded jobs.
- Preserve idempotency (a retried job must not corrupt prior results).

## Entry point convention

A future `backend/worker/main.py` (or equivalent) will start the worker with
the same `core/` settings as the API. Deployment as a dedicated container is
described in [infrastructure/README.md](../infrastructure/README.md).
