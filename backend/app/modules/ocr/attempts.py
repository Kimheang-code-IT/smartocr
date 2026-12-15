"""Recording an OCR attempt's outcome, and the per-job worker step (PROVISIONAL).

V2.0 D05 (persist per-page output), D06 (reject late worker overwrites), E01
(raw text immutable, normalized text separate, provenance) and E02 (persist
attempts; aggregate completion). Implements the drafted, lease-guarded
transitions **D01-T4** (completed), **T5** (retryable failure → queued) and
**T6** (terminal failure), checked with ``lifecycle.validate_transition``.

**Not here, because they are the queue mechanism (D3, team + supervisor):**
how a job is claimed and its lease issued (D01-T3), lease renewal/heartbeat,
and recovery of expired leases (D01-T7). A ``ClaimedJob`` is the input: whatever
mechanism D3 chooses must produce one. The D1–D9 register lists attempt
history and result tables as *not* blocked by D3.

Rules:

1. **Fencing.** The job row is locked ``FOR UPDATE`` and must be
   ``processing`` with the caller's ``lease_token`` and ``attempt_count ==
   attempt_number``. Otherwise ``StaleAttempt`` is raised and **nothing is
   written**: a late or duplicate worker can never overwrite a newer attempt.
2. **Idempotent re-send.** If this exact attempt (same number and token)
   already recorded the same outcome, the stored job is returned unchanged.
   This covers a worker that committed, crashed before acknowledging, and
   sends again.
3. **All or nothing.** Page rows, the attempt row and the job transition are
   written in the caller's single unit of work. A unique ``(job_id,
   page_number, attempt_number)`` constraint blocks duplicate page rows.
4. **Provenance (E01).** ``raw_text`` is stored exactly; ``normalized_text``
   separately; ``unicode_policy`` = ``"<normal form>;<policy version>"``.
   ``confidence``, ``model_revision`` and ``duration_ms`` stay NULL until the
   output contract (D5) defines them.
5. **Tenant isolation.** Every statement filters on the claimed job's account.

Status: AI-drafted under ``DEC-23``; student review pending; D3/D5/E02 open.
"""

from __future__ import annotations

import dataclasses
import uuid
from collections.abc import Callable, Iterable, Iterator
from dataclasses import dataclass

from sqlalchemy import and_, func, insert, select, update
from sqlalchemy.orm import Session

from app.db.uow import UnitOfWork
from app.modules.ocr.lifecycle import validate_transition
from app.modules.ocr.models import OcrJob, OcrJobAttempt, PageResult
from app.modules.ocr.processing import (
    AttemptOutcome,
    AttemptPolicy,
    OcrEngine,
    PageSource,
    run_attempt,
)
from app.modules.ocr.repository import OcrJobRecord, _record as _job_record

_JOBS = OcrJob.__table__
_ATTEMPTS = OcrJobAttempt.__table__
_PAGES = PageResult.__table__
_JOB_COLUMNS = tuple(_JOBS.c)

_TRANSITION = {
    "completed": ("completed", "worker_completed"),
    "retry": ("queued", "retryable_failure_requeued"),
    "failed": ("failed", "terminal_failure"),
}


@dataclass(frozen=True, slots=True)
class ClaimedJob:
    """What a claim (D3, not implemented here) hands to a worker."""

    job_id: uuid.UUID
    account_id: uuid.UUID
    document_id: uuid.UUID
    attempt_number: int
    max_attempts: int
    lease_token: uuid.UUID


class StaleAttempt(RuntimeError):
    """The worker no longer owns this job (lease moved on, job finished, or a
    different attempt is current). The result must be discarded. Not a
    ``DomainError``: no user sees it; the worker logs it and moves on."""


class AttemptRecorder:
    """Writes one attempt's outcome on the caller's session (no commit here)."""

    def __init__(self, session: Session) -> None:
        self._session = session

    def record(self, claimed: ClaimedJob, outcome: AttemptOutcome) -> OcrJobRecord:
        if outcome.attempt_number != claimed.attempt_number:
            raise ValueError("the outcome belongs to a different attempt")
        target, trigger = _TRANSITION[outcome.kind]
        validate_transition("processing", target, trigger=trigger)

        in_account = and_(_JOBS.c.id == claimed.job_id, _JOBS.c.account_id == claimed.account_id)
        job = self._session.execute(
            select(*_JOB_COLUMNS).where(in_account).with_for_update()
        ).mappings().one_or_none()
        if job is None:
            raise StaleAttempt("job not found in the claimed account")

        owns_it = (
            job["status"] == "processing"
            and job["lease_token"] == claimed.lease_token
            and job["attempt_count"] == claimed.attempt_number
        )
        if not owns_it:
            if self._already_recorded(claimed, outcome):
                return _job_record(job)
            raise StaleAttempt("the lease is no longer held by this attempt")

        if outcome.kind == "completed":
            self._insert_pages(claimed, outcome)

        finished = self._session.execute(
            update(_ATTEMPTS)
            .where(
                _ATTEMPTS.c.job_id == claimed.job_id,
                _ATTEMPTS.c.account_id == claimed.account_id,
                _ATTEMPTS.c.attempt_number == claimed.attempt_number,
                _ATTEMPTS.c.lease_token == claimed.lease_token,
                _ATTEMPTS.c.finished_at.is_(None),
            )
            .values(finished_at=func.now(), outcome=outcome.kind, error_code=outcome.error_code)
            .returning(_ATTEMPTS.c.id)
        ).one_or_none()
        if finished is None:
            # The claim must have written the attempt row; without it there is
            # no durable attempt history, so refuse rather than guess.
            raise RuntimeError("no open attempt row for the claimed attempt")

        values: dict[str, object] = dict(
            status=target,
            lease_owner=None,
            lease_token=None,
            lease_expires_at=None,
            last_error_code=outcome.error_code,
            updated_at=func.now(),
        )
        if outcome.kind == "retry":
            values["next_retry_at"] = func.now() + func.make_interval(
                0, 0, 0, 0, 0, 0, outcome.retry_after_seconds or 0
            )
        else:
            values["finished_at"] = func.now()
            values["next_retry_at"] = None
        row = self._session.execute(
            update(_JOBS).where(in_account).values(**values).returning(*_JOB_COLUMNS)
        ).mappings().one()
        return _job_record(row)

    def _already_recorded(self, claimed: ClaimedJob, outcome: AttemptOutcome) -> bool:
        stored = self._session.execute(
            select(_ATTEMPTS.c.outcome).where(
                _ATTEMPTS.c.job_id == claimed.job_id,
                _ATTEMPTS.c.account_id == claimed.account_id,
                _ATTEMPTS.c.attempt_number == claimed.attempt_number,
                _ATTEMPTS.c.lease_token == claimed.lease_token,
                _ATTEMPTS.c.finished_at.is_not(None),
            )
        ).scalar_one_or_none()
        return stored == outcome.kind

    def _insert_pages(self, claimed: ClaimedJob, outcome: AttemptOutcome) -> None:
        if not outcome.pages:
            raise ValueError("a completed outcome must carry pages")
        self._session.execute(
            insert(_PAGES),
            [
                dict(
                    id=uuid.uuid4(),
                    job_id=claimed.job_id,
                    account_id=claimed.account_id,
                    document_id=claimed.document_id,
                    page_number=page.page_number,
                    attempt_number=claimed.attempt_number,
                    raw_text=page.raw_text,
                    normalized_text=page.normalized.value,
                    unicode_policy=f"{page.normalized.normal_form};{page.normalized.policy_version}",
                )
                for page in outcome.pages
            ],
        )


def process_claimed_job(
    claimed: ClaimedJob,
    *,
    pages_for: Callable[[ClaimedJob], Iterable[PageSource]],
    engine: OcrEngine,
    policy: AttemptPolicy,
    uow_factory: Callable[[], UnitOfWork],
) -> OcrJobRecord:
    """Run one attempt for an already-claimed job and record it.

    No transaction is open while the engine runs (no long DB transaction
    across a remote inference call, AGENTS C2). The job's own ``max_attempts``
    (fixed at submission) overrides the worker's configured budget. Raises
    ``StaleAttempt`` when the result arrives after the lease moved on.
    """
    job_policy = dataclasses.replace(policy, max_attempts=claimed.max_attempts)

    def lazy_pages() -> Iterator[PageSource]:
        # Opening the document happens inside run_attempt's error handling,
        # so a storage failure is classified like any other attempt failure.
        yield from pages_for(claimed)

    outcome = run_attempt(
        engine, lazy_pages(), attempt_number=claimed.attempt_number, policy=job_policy
    )
    with uow_factory() as uow:
        return AttemptRecorder(uow.session).record(claimed, outcome)
