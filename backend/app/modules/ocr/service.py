"""OCR job submission service (V2.0 D02, B05-S6, PROVISIONAL).

``start_job`` is A02 §7's submission operation: authorize ``ocr.start``,
then in **one unit of work** create the job (D01-T1, idempotent on the
caller's key) and mark it queued (D01-T2). Committing both together means a
worker can never observe a job that was created but not yet submitted.

Decision recorded for review (``DEC-22``): with no queue transport and no
outbox (D3 open), ``pending`` is never visible outside the transaction. When
D3 adds an outbox/intent row, it is written in this same unit of work, and
``pending`` gains its meaning ("created, enqueue not yet confirmed").

A replay (same key, same document) returns the original job unchanged; it
is not queued a second time. ``get_job`` reports a job in another account
exactly like a missing one.

Not here: who may start or read jobs (``Authorizer``, Kimheang's policy),
the retry budget value (``JobPolicy.max_attempts``, no default, D04), and
anything on the worker side (D3).

Status: AI-drafted under ``DEC-22``; student review pending; ``B-04``/``B-05``/
``B-07``/``B-09`` open.
"""

from __future__ import annotations

import uuid
from collections.abc import Callable
from dataclasses import dataclass

from sqlalchemy.orm import Session

from app.db.uow import UnitOfWork
from app.modules.ocr.repository import (
    NewOcrJob,
    OcrJobRecord,
    OcrJobRepository,
    SqlOcrJobRepository,
    Submission,
)
from app.shared.authorization import Authorizer
from app.shared.context import ActorContext, Scope
from app.shared.errors import ResourceNotFound

START_ACTION = "ocr.start"
READ_ACTION = "ocr.read"


@dataclass(frozen=True, slots=True)
class JobPolicy:
    """The approved retry budget (D04 pending), supplied by configuration."""

    max_attempts: int

    def __post_init__(self) -> None:
        if not isinstance(self.max_attempts, int) or self.max_attempts < 1:
            raise ValueError("max_attempts must be a positive int")


def submit_and_queue(jobs: OcrJobRepository, scope: Scope, data: NewOcrJob) -> Submission:
    """Create the job and queue it, inside the caller's unit of work."""
    submission = jobs.submit(scope, data)
    if not submission.created:
        return submission  # replay: the original job, untouched
    queued = jobs.mark_queued(scope, submission.job.id)
    if queued is None:  # pragma: no cover - created in this same transaction
        raise RuntimeError("a job created in this unit of work vanished")
    return Submission(job=queued, created=True)


class OcrSubmissionService:
    def __init__(
        self,
        *,
        uow_factory: Callable[[], UnitOfWork],
        authorizer: Authorizer,
        policy: JobPolicy,
        repository_factory: Callable[[Session], OcrJobRepository] = SqlOcrJobRepository,
    ) -> None:
        self._uow_factory = uow_factory
        self._authorizer = authorizer
        self._policy = policy
        self._repository_factory = repository_factory

    def start_job(
        self, actor: ActorContext, document_id: uuid.UUID, idempotency_key: str
    ) -> Submission:
        self._authorizer.authorize(actor, START_ACTION, resource=document_id)
        scope = actor.scope()
        with self._uow_factory() as uow:
            jobs = self._repository_factory(uow.session)
            return submit_and_queue(
                jobs,
                scope,
                NewOcrJob(
                    document_id=document_id,
                    idempotency_key=idempotency_key,
                    max_attempts=self._policy.max_attempts,
                ),
            )

    def get_job(self, actor: ActorContext, job_id: uuid.UUID) -> OcrJobRecord:
        self._authorizer.authorize(actor, READ_ACTION, resource=job_id)
        with self._uow_factory() as uow:
            job = self._repository_factory(uow.session).get(actor.scope(), job_id)
        if job is None:
            raise ResourceNotFound("job")
        return job
