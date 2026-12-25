# OCR Worker — separate process

**Status (2026-12-23): the queue and the loop are implemented and tested with
fakes. The worker cannot process real documents yet**: the OCR engine adapter,
the page renderer and the R2 storage adapter do not exist. `python -m worker.main`
says so and exits. Owner's code review and ADR-003 approval by the team and
supervisor are pending (`DEC-32`).

The OCR worker runs as a separate entrypoint from the
FastAPI HTTP process so long GPU-bound jobs never block API responses. It
shares approved backend domain models and contracts (from `backend/app/`)
rather than being a second, unrelated backend application.

**Owner: Ladychka** (worker queue & job lifecycle, per root AGENTS.md).
Requirements tracked in issue **#26** (OCR job queue, lifecycle and retries)
and [docs/02-architecture/OCR_PIPELINE.md](../docs/02-architecture/OCR_PIPELINE.md).

## Responsibilities

- Claim queued OCR jobs safely (concurrency-safe claim, bounded retries).
- Read authorized document metadata through module services, not raw DB access.
- Process PDF pages and invoke the approved inference endpoint
  (dots.ocr served with vLLM on Vast.ai).
- Record results and safe error states; recover stranded jobs.
- Preserve idempotency (a retried job must not corrupt prior results).

## Entry point convention

| File | Content |
|---|---|
| `../app/modules/ocr/queue.py` | Claim, renew and recover jobs in PostgreSQL |
| `loop.py` | Worker loop and heartbeat |
| `main.py` | Signals, grace period and exit status |
| `settings.py` | Timing values, changed with `OCR_WORKER_*` environment variables |

Docker stops a container after 10 seconds by default. Set `stop_grace_period`
above `OCR_WORKER_SHUTDOWN_GRACE_SECONDS` (120) so a job can finish. Deployment as a dedicated container is
described in [infrastructure/README.md](../infrastructure/README.md).
