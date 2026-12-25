"""Recording an OCR attempt's outcome, and the per-job worker step (PROVISIONAL).

V2.0 D05 (persist per-page output), D06 (reject late worker overwrites), E01
(raw text immutable, normalized text separate, provenance) and E02 (persist
attempts; aggregate completion). Implements the drafted, lease-guarded
transitions **D01-T4** (completed), **T5** (retryable failure → queued) and
**T6** (terminal failure), checked with ``lifecycle.validate_transition``.

**Not here, because they are the queue mechanism (``queue.py``, ADR-003):**
how a job is claimed and its lease issued (D01-T3), lease renewal/heartbeat,
and recovery of expired leases (D01-T7). A ``ClaimedJob`` is the input, so
another queue could replace that module without changing this one.

Rules:

1. **Fencing.** The job row is locked ``FOR UPDATE`` and must be
   ``processing`` with the caller's ``lease_token`` and ``attempt_count ==
   attempt_number``. Otherwise ``StaleAttempt`` is raised and **nothing is
   written**: a late or duplicate worker can never overwrite a newer attempt.
   The claim must also name the job's own document (``F-ISO-01``).
2. **Idempotent re-send.** If this exact attempt (same number and token)
   already recorded an **identical** outcome (kind, error code and, for a
   completed attempt, every page's number, raw text, normalized text and
   normalization policy), the stored job is returned unchanged. This covers a
   worker that committed, crashed before acknowledging, and sends again. Any
   difference raises ``ConflictingReplay`` and writes nothing: the first
   recorded result stays authoritative (F-D05-01).
3. **All or nothing.** Page rows, the attempt row and the job transition are
   written in the caller's single unit of work. A unique ``(job_id,
   page_number, attempt_number)`` constraint blocks duplicate page rows.
4. **Provenance (E01).** ``raw_text`` is stored exactly; ``normalized_text``
   separately; ``unicode_policy`` = ``"<normal form>;<policy version>"``.
   ``confidence``, ``model_revision`` and ``duration_ms`` stay NULL until the
   output contract (D5) defines them.
5. **Tenant isolation.** Every statement filters on the claimed job's account.
6. **Retry guard.** A ``retry`` outcome is refused once the job's own
   ``max_attempts`` is reached (drafted D01 guard ``attempt < max``).

Status: AI-drafted under ``DEC-23``; student review pending; D3/D5/E02 open.
"""

from __future__ import annotations

import dataclasses
import uuid
from collections.abc import Callable, Iterable, Iterator
from dataclasses import dataclass

from sqlalchemy import and_, func, insert, select, update
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.orm import Session

from app.modules.documents.models import Document, DocumentPage

from app.db.uow import UnitOfWork
from app.modules.ocr.lifecycle import validate_transition
from app.modules.ocr.models import OcrJob, OcrJobAttempt, PageResult
from app.modules.ocr.processing import (
    AttemptOutcome,
    AttemptPolicy,
    OcrEngine,
    PageSource,
    ProcessedPage,
    run_attempt,
)
from app.modules.ocr.repository import OcrJobRecord, _record as _job_record

_JOBS = OcrJob.__table__
_ATTEMPTS = OcrJobAttempt.__table__
_PAGES = PageResult.__table__
_DOCUMENTS = Document.__table__
_DOCUMENT_PAGES = DocumentPage.__table__
_JOB_COLUMNS = tuple(_JOBS.c)

_TRANSITION = {
    "completed": ("completed", "worker_completed"),
    "retry": ("queued", "retryable_failure_requeued"),
    "failed": ("failed", "terminal_failure"),
}


@dataclass(frozen=True, slots=True)
class ClaimedJob:
    """What a claim (``queue.claim_next``) hands to a worker."""

    job_id: uuid.UUID
    account_id: uuid.UUID
    document_id: uuid.UUID
    attempt_number: int
    max_attempts: int
    lease_token: uuid.UUID
    # Where the original file is, so the worker needs no second query (Q-02).
    storage_key: str
    mime_type: str


class StaleAttempt(RuntimeError):
    """The worker no longer owns this job (lease moved on, job finished, or a
    different attempt is current). The result must be discarded. Not a
    ``DomainError``: no user sees it; the worker logs it and moves on."""


class ConflictingReplay(StaleAttempt):
    """The same attempt was already recorded with a DIFFERENT result. Nothing
    is written; the first result stays. Distinct from a plain stale lease so a
    worker or an operator can tell "duplicate" from "two different answers for
    one attempt" (a worker bug, or a non-deterministic engine re-run)."""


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
        if job["document_id"] != claimed.document_id:
            # F-ISO-01: page rows must belong to the job's own document. The
            # composite FKs only prove "same account", so check it here.
            raise StaleAttempt("the claim names a different document than the job")

        owns_it = (
            job["status"] == "processing"
            and job["lease_token"] == claimed.lease_token
            and job["attempt_count"] == claimed.attempt_number
        )
        if not owns_it:
            stored = self._stored_outcome(claimed)
            if stored is None:
                raise StaleAttempt("the lease is no longer held by this attempt")
            if stored != _fingerprint(outcome):
                raise ConflictingReplay("this attempt was already recorded with a different result")
            return _job_record(job)

        if outcome.kind == "retry" and job["attempt_count"] >= job["max_attempts"]:
            # D01 guard for processing -> queued is attempt < max. run_attempt
            # already turns the last retry into "failed"; this is the domain
            # check for any other caller (F-D05-02). Nothing is written.
            raise ValueError("a retry is not allowed: the job's retry budget is spent")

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

    def _stored_outcome(self, claimed: ClaimedJob) -> tuple[object, ...] | None:
        """The fingerprint of this exact attempt's recorded result, or ``None``
        if this attempt (same number and token) has not finished."""
        attempt = self._session.execute(
            select(_ATTEMPTS.c.outcome, _ATTEMPTS.c.error_code).where(
                _ATTEMPTS.c.job_id == claimed.job_id,
                _ATTEMPTS.c.account_id == claimed.account_id,
                _ATTEMPTS.c.attempt_number == claimed.attempt_number,
                _ATTEMPTS.c.lease_token == claimed.lease_token,
                _ATTEMPTS.c.finished_at.is_not(None),
            )
        ).one_or_none()
        if attempt is None:
            return None
        pages = self._session.execute(
            select(
                _PAGES.c.page_number,
                _PAGES.c.raw_text,
                _PAGES.c.normalized_text,
                _PAGES.c.unicode_policy,
            )
            .where(
                _PAGES.c.job_id == claimed.job_id,
                _PAGES.c.account_id == claimed.account_id,
                _PAGES.c.attempt_number == claimed.attempt_number,
            )
            .order_by(_PAGES.c.page_number)
        ).all()
        return (attempt.outcome, attempt.error_code, tuple(tuple(row) for row in pages))

    def _insert_pages(self, claimed: ClaimedJob, outcome: AttemptOutcome) -> None:
        if not outcome.pages:
            raise ValueError("a completed outcome must carry pages")
        # Review #25 (DEC-29): page_results must reference document_pages, so the
        # page facts are written first in this same transaction. A re-run of the
        # same document keeps the existing rows (no dimensions are known here).
        self._session.execute(
            pg_insert(_DOCUMENT_PAGES)
            .values(
                [
                    dict(
                        document_id=claimed.document_id,
                        account_id=claimed.account_id,
                        page_number=page.page_number,
                    )
                    for page in outcome.pages
                ]
            )
            .on_conflict_do_nothing(
                index_elements=[_DOCUMENT_PAGES.c.document_id, _DOCUMENT_PAGES.c.page_number]
            )
        )
        # Kimheang review §3: page_count and review_state move in the same
        # transaction as the successful result.
        page_count = self._session.execute(
            select(func.count())
            .select_from(_DOCUMENT_PAGES)
            .where(
                _DOCUMENT_PAGES.c.document_id == claimed.document_id,
                _DOCUMENT_PAGES.c.account_id == claimed.account_id,
            )
        ).scalar_one()
        self._session.execute(
            update(_DOCUMENTS)
            .where(
                _DOCUMENTS.c.id == claimed.document_id,
                _DOCUMENTS.c.account_id == claimed.account_id,
            )
            .values(page_count=page_count, review_state="pending", updated_at=func.now())
        )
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
                    unicode_policy=_unicode_policy(page),
                )
                for page in outcome.pages
            ],
        )


def _unicode_policy(page: ProcessedPage) -> str:
    return f"{page.normalized.normal_form};{page.normalized.policy_version}"


def _fingerprint(outcome: AttemptOutcome) -> tuple[object, ...]:
    """What ``_stored_outcome`` would read back had ``outcome`` been recorded."""
    pages = tuple(
        (p.page_number, p.raw_text, p.normalized.value, _unicode_policy(p))
        for p in sorted(outcome.pages, key=lambda p: p.page_number)
    ) if outcome.kind == "completed" else ()
    return (outcome.kind, outcome.error_code, pages)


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
    ``StaleAttempt`` when the result arrives after the lease moved on, and
    ``AttemptAbandoned`` when ``pages_for`` reports that before the end.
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
