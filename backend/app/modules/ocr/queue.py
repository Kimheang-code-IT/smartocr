"""The PostgreSQL job queue: claim, renew and recover (V2.0 D03/D04/D06, ADR-003).

The ``ocr_jobs`` table IS the queue, so a job's status and its place in the
queue are one row and can never disagree. Three operations live here; finishing
a job is ``AttemptRecorder`` in ``attempts.py``.

* ``claim_next``: ``queued -> processing`` (D01-T3). Takes the oldest ready job,
  gives it a fresh lease token and opens its attempt row.
* ``renew``: the heartbeat. Pushes the lease's end further away, but only for
  the worker that still holds it.
* ``recover_expired``: a lease that ran out means the worker died or hung. The
  job goes back to ``queued`` with a delay (D01-T7), or to ``failed`` when its
  attempts are used up (T7b, ``F-D06-01``).

Rules:

1. **One worker per job.** ``FOR UPDATE SKIP LOCKED`` locks the chosen row and
   makes other workers skip it instead of waiting for it.
2. **Fencing.** Every claim makes a new ``lease_token``. Recovery clears it, so
   a worker that wakes up late no longer matches and cannot write.
3. **Only the database clock** (``now()``) decides when a lease ends, so two
   computers with different clocks cannot disagree.
4. **No commit here.** The caller's unit of work owns the transaction, which
   must be short and never stay open while OCR runs.
5. **The claim and the recovery sweep are the only statements that are not
   limited to one account** (ADR-003 Q-01): a worker serves every account. They
   run under the worker only, never for a user request. Everything after the
   claim is limited to ``ClaimedJob.account_id``.

Status: AI-drafted under ``DEC-32``; the owner's line-by-line review is pending.
The owner approved building this; no team or supervisor approval of ADR-003 is
recorded.
"""

from __future__ import annotations

import uuid
from dataclasses import dataclass

from sqlalchemy import Row, Select, and_, func, insert, or_, select, update
from sqlalchemy.orm import Session
from sqlalchemy.sql.elements import ColumnElement

from app.modules.documents.models import Document
from app.modules.ocr.attempts import ClaimedJob
from app.modules.ocr.lifecycle import retry_allowed, retry_backoff_seconds, validate_transition
from app.modules.ocr.models import OcrJob, OcrJobAttempt
from app.modules.ocr.processing import AttemptPolicy

_JOBS = OcrJob.__table__
_ATTEMPTS = OcrJobAttempt.__table__
_DOCUMENTS = Document.__table__

#: Written to the job and the attempt when a lease ran out.
ERROR_LEASE_EXPIRED = "lease_expired"
OUTCOME_LEASE_EXPIRED = "lease_expired"


@dataclass(frozen=True, slots=True)
class RecoveryResult:
    """What one recovery sweep did."""

    requeued: int
    failed: int


def _from_now(seconds: float) -> ColumnElement:
    """The database's current time plus ``seconds``."""
    return func.now() + func.make_interval(0, 0, 0, 0, 0, 0, seconds)


def _within_account_limit(session: Session, ready: Select, limit: int) -> Row | None:
    """The first ready job of an account that has fewer than ``limit`` jobs running.

    Two workers could both count one running job and both start a second. So the
    account is locked until commit and counted again before the job is taken.
    """
    running = _JOBS.alias("running")
    count = select(func.count()).where(running.c.status == "processing")
    ready = ready.where(count.where(running.c.account_id == _JOBS.c.account_id).scalar_subquery() < limit)
    while (job := session.execute(ready).one_or_none()) is not None:
        session.execute(select(func.pg_advisory_xact_lock(func.hashtextextended(f"ocr-jobs:{job.account_id}", 0))))
        if session.scalar(count.where(running.c.account_id == job.account_id)) < limit:
            return job
        # Another worker was faster. The next search leaves this account out.
    return None


def claim_next(
    session: Session, *, worker_id: str, lease_seconds: float, max_per_account: int | None = None
) -> ClaimedJob | None:
    """Take the oldest ready job for this worker, or return ``None``.

    Ready means: ``queued``, attempts left, and any retry delay has passed. A
    job whose document was moved to the trash after submission is still
    processed, because trash can be undone (ADR-003 Q-03, option a).

    ``max_per_account``: an account with this many jobs in ``processing`` waits,
    so one account cannot use every worker (AD-17). ``None`` means no limit.
    """
    if max_per_account is not None and max_per_account < 1:
        raise ValueError("max_per_account must be >= 1")
    if not worker_id.strip():
        raise ValueError("worker_id is required")
    if lease_seconds <= 0:
        raise ValueError("lease_seconds must be > 0")
    validate_transition("queued", "processing", trigger="claim_acquired_lease")

    # Step 1: choose one row and lock it. Only the job row is locked, not the
    # document, so a claim never blocks a user who is renaming the document.
    ready = (
        select(
            _JOBS.c.id,
            _JOBS.c.account_id,
            _JOBS.c.document_id,
            _JOBS.c.attempt_count,
            _JOBS.c.max_attempts,
            _DOCUMENTS.c.storage_key,
            _DOCUMENTS.c.mime_type,
        )
        .join(
            _DOCUMENTS,
            and_(
                _DOCUMENTS.c.id == _JOBS.c.document_id,
                _DOCUMENTS.c.account_id == _JOBS.c.account_id,
            ),
        )
        .where(
            _JOBS.c.status == "queued",
            or_(_JOBS.c.next_retry_at.is_(None), _JOBS.c.next_retry_at <= func.now()),
            _JOBS.c.attempt_count < _JOBS.c.max_attempts,
        )
        .order_by(func.coalesce(_JOBS.c.next_retry_at, _JOBS.c.queued_at), _JOBS.c.id)
        .limit(1)
        .with_for_update(of=_JOBS, skip_locked=True)
    )
    if max_per_account is None:
        job = session.execute(ready).one_or_none()
    else:
        job = _within_account_limit(session, ready, max_per_account)
    if job is None:
        return None

    # Step 2: the row is ours until commit, so mark it and open the attempt.
    claimed = ClaimedJob(
        job_id=job.id,
        account_id=job.account_id,
        document_id=job.document_id,
        attempt_number=job.attempt_count + 1,
        max_attempts=job.max_attempts,
        lease_token=uuid.uuid4(),
        storage_key=job.storage_key,
        mime_type=job.mime_type,
    )
    session.execute(
        update(_JOBS)
        .where(_JOBS.c.id == claimed.job_id, _JOBS.c.account_id == claimed.account_id)
        .values(
            status="processing",
            attempt_count=claimed.attempt_number,
            lease_owner=worker_id,
            lease_token=claimed.lease_token,
            lease_expires_at=_from_now(lease_seconds),
            started_at=func.coalesce(_JOBS.c.started_at, func.now()),
            next_retry_at=None,
            updated_at=func.now(),
        )
    )
    session.execute(
        insert(_ATTEMPTS).values(
            id=uuid.uuid4(),
            job_id=claimed.job_id,
            account_id=claimed.account_id,
            attempt_number=claimed.attempt_number,
            worker_id=worker_id,
            lease_token=claimed.lease_token,
        )
    )
    return claimed


def renew(session: Session, claimed: ClaimedJob, *, lease_seconds: float) -> bool:
    """Extend the lease. ``False`` means this worker no longer holds the job.

    The conditions are the same fence the recorder uses (ADR-003 Q-04). A lease
    that ran out but was not recovered yet can still be renewed: the token is
    unchanged, so no other worker has taken the job.
    """
    if lease_seconds <= 0:
        raise ValueError("lease_seconds must be > 0")
    row = session.execute(
        update(_JOBS)
        .where(
            _JOBS.c.id == claimed.job_id,
            _JOBS.c.account_id == claimed.account_id,
            _JOBS.c.status == "processing",
            _JOBS.c.lease_token == claimed.lease_token,
            _JOBS.c.attempt_count == claimed.attempt_number,
        )
        .values(lease_expires_at=_from_now(lease_seconds), updated_at=func.now())
        .returning(_JOBS.c.id)
    ).one_or_none()
    return row is not None


def recover_expired(session: Session, *, limit: int, policy: AttemptPolicy) -> RecoveryResult:
    """Release up to ``limit`` jobs whose lease ran out.

    Safe to run from several workers at once: ``SKIP LOCKED`` gives each job to
    one sweep only. The job's own ``max_attempts`` decides between another try
    and ``failed``; ``policy`` supplies only the backoff values.
    """
    if limit < 1:
        raise ValueError("limit must be >= 1")
    expired = session.execute(
        select(
            _JOBS.c.id,
            _JOBS.c.account_id,
            _JOBS.c.attempt_count,
            _JOBS.c.max_attempts,
            _JOBS.c.lease_token,
        )
        .where(_JOBS.c.status == "processing", _JOBS.c.lease_expires_at < func.now())
        .order_by(_JOBS.c.lease_expires_at)
        .limit(limit)
        .with_for_update(skip_locked=True)
    ).all()

    requeued = failed = 0
    for job in expired:
        values: dict[str, object] = dict(
            lease_owner=None,
            lease_token=None,
            lease_expires_at=None,
            last_error_code=ERROR_LEASE_EXPIRED,
            updated_at=func.now(),
        )
        if retry_allowed(job.attempt_count, max_attempts=job.max_attempts):
            validate_transition("processing", "queued", trigger="lease_expired_requeued")
            delay = retry_backoff_seconds(
                job.attempt_count,
                base_seconds=policy.backoff_base_seconds,
                multiplier=policy.backoff_multiplier,
                maximum_seconds=policy.backoff_max_seconds,
            )
            values.update(status="queued", next_retry_at=_from_now(delay))
            requeued += 1
        else:
            validate_transition("processing", "failed", trigger="lease_expired_exhausted")
            values.update(status="failed", next_retry_at=None, finished_at=func.now())
            failed += 1

        session.execute(
            update(_JOBS)
            .where(_JOBS.c.id == job.id, _JOBS.c.account_id == job.account_id)
            .values(**values)
        )
        session.execute(
            update(_ATTEMPTS)
            .where(
                _ATTEMPTS.c.job_id == job.id,
                _ATTEMPTS.c.account_id == job.account_id,
                _ATTEMPTS.c.attempt_number == job.attempt_count,
                _ATTEMPTS.c.lease_token == job.lease_token,
                _ATTEMPTS.c.finished_at.is_(None),
            )
            .values(
                finished_at=func.now(),
                outcome=OUTCOME_LEASE_EXPIRED,
                error_code=ERROR_LEASE_EXPIRED,
            )
        )
    return RecoveryResult(requeued=requeued, failed=failed)
