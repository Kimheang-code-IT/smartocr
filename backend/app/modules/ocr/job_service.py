"""Starting, retrying and following OCR jobs for the web app (DEC-33).

A retry is a new job (approved decision): it keeps the options of the old job, points
to it, and has the next run number. The old job stays as history. A result that waits
for review can be retried too, for example after a bad scan (DEC-35).
"""

from __future__ import annotations

import uuid
from collections.abc import Callable, Mapping, Sequence
from dataclasses import dataclass
from typing import Any

from sqlalchemy import exists, func, select, tuple_
from sqlalchemy.orm import Session, aliased

from app.db.uow import UnitOfWork
from app.modules.audit.recorder import record_workspace_audit
from app.modules.auth.context import SignedIn
from app.modules.documents.models import Document
from app.modules.documents.repository import SqlDocumentRepository
from app.modules.ocr.models import OcrJob, PageResult
from app.modules.ocr.options import resolve_options
from app.modules.ocr.repository import NewOcrJob, OcrJobRecord, SqlOcrJobRepository, _record
from app.modules.ocr.result_reader import derive_status_from
from app.modules.ocr.service import READ_ACTION, START_ACTION, JobPolicy, submit_and_queue
from app.modules.users.account_service import load_preferences
from app.shared.authorization import Authorizer
from app.shared.context import Scope
from app.shared.errors import Conflict, ResourceNotFound, UnsupportedMediaType
from app.shared.file_types import OCR_TYPES
from app.shared.pagination import Page, PageRequest


@dataclass(frozen=True, slots=True)
class JobView:
    job: OcrJobRecord
    document_name: str
    #: The document's status for its newest job; an older job shows its own state.
    status: str


@dataclass(frozen=True, slots=True)
class PageText:
    number: int
    text: str
    raw: str  # what the engine gave, before clean-up


@dataclass(frozen=True, slots=True)
class JobResult:
    view: JobView
    pages: list[PageText]


class OcrJobService:
    def __init__(
        self, *, uow_factory: Callable[[], UnitOfWork], authorizer: Authorizer, policy: JobPolicy
    ) -> None:
        self._uow_factory = uow_factory
        self._authorizer = authorizer
        self._policy = policy

    def start(
        self, who: SignedIn, document_id: uuid.UUID, overrides: Mapping[str, Any], *, request_key: str | None
    ) -> JobView:
        """``request_key``: sending the same key twice starts only one job."""
        scope = self._allow(who, START_ACTION)
        with self._uow_factory() as uow:
            options = resolve_options(load_preferences(uow.session, who.user_id)["documents"], overrides)
            return self._submit(uow.session, who, scope, document_id, options, request_key=request_key)

    def retry(self, who: SignedIn, job_id: uuid.UUID) -> JobView:
        scope = self._allow(who, START_ACTION)
        with self._uow_factory() as uow:
            view = _one(uow.session, scope, job_id)
            job = view.job
            if view.status == "completed":
                raise Conflict(
                    "This job already completed. Start a new OCR run instead.",
                    details={"reason": "invalid_transition"},
                )
            if view.status not in ("failed", "needs_review"):
                raise _already_active()
            return self._submit(uow.session, who, scope, job.document_id, job.options, previous=job)

    def get(self, who: SignedIn, job_id: uuid.UUID) -> JobView:
        scope = self._allow(who, READ_ACTION)
        with self._uow_factory() as uow:
            return _one(uow.session, scope, job_id)

    def find_by_request_key(self, who: SignedIn, request_key: str) -> JobView | None:
        """The job that an earlier request with this key started."""
        scope = self._allow(who, READ_ACTION)
        with self._uow_factory() as uow:
            job_id = uow.session.scalar(
                select(OcrJob.id).where(
                    OcrJob.account_id == scope.account_id, OcrJob.idempotency_key == request_key
                )
            )
            return _one(uow.session, scope, job_id) if job_id is not None else None

    def result(self, who: SignedIn, job_id: uuid.UUID) -> JobResult:
        """What a completed job read, page by page."""
        scope = self._allow(who, READ_ACTION)
        with self._uow_factory() as uow:
            view = _one(uow.session, scope, job_id)
            job = view.job
            if job.status != "completed":
                raise Conflict("This job has no result.", details={"reason": "no_result"})
            rows = uow.session.execute(
                select(
                    PageResult.page_number,
                    func.coalesce(PageResult.normalized_text, PageResult.raw_text),
                    PageResult.raw_text,
                )
                .where(PageResult.job_id == job.id, PageResult.attempt_number == job.attempt_count)
                .order_by(PageResult.page_number)
            )
            return JobResult(view, [PageText(*row) for row in rows])

    def list(self, who: SignedIn, page: PageRequest, *, document_id: uuid.UUID | None = None) -> Page[JobView]:
        """Newest first."""
        scope = self._allow(who, READ_ACTION)
        where = [OcrJob.account_id == scope.account_id]
        with self._uow_factory() as uow:
            session = uow.session
            if document_id is not None:
                if SqlDocumentRepository(session).get(scope, document_id, include_trashed=True) is None:
                    raise ResourceNotFound("document")
                where.append(OcrJob.document_id == document_id)
            total = session.scalar(select(func.count()).select_from(OcrJob).where(*where)) or 0
            ids = session.scalars(
                select(OcrJob.id)
                .where(*where)
                .order_by(OcrJob.created_at.desc(), OcrJob.id.desc())
                .limit(page.page_size)
                .offset(page.offset)
            ).all()
            return Page.of(_views(session, scope, ids), request=page, total=total)

    def _submit(
        self, session: Session, who: SignedIn, scope: Scope, document_id: uuid.UUID,
        options: dict[str, Any] | None, *, previous: OcrJobRecord | None = None, request_key: str | None = None,
    ) -> JobView:
        document = SqlDocumentRepository(session).get(scope, document_id, include_trashed=True)
        if document is None:
            raise ResourceNotFound("document")
        if document.trashed_at is not None:
            raise Conflict(
                "Restore this document from the trash before running OCR.",
                details={"reason": "document_trashed"},
            )
        if document.mime_type not in OCR_TYPES:
            raise UnsupportedMediaType("OCR reads PDF, PNG and JPEG files only.")
        try:
            submission = submit_and_queue(
                SqlOcrJobRepository(session), scope,
                NewOcrJob(
                    document_id=document_id,
                    idempotency_key=request_key or str(uuid.uuid4()),
                    max_attempts=self._policy.max_attempts,
                    run_number=previous.run_number + 1 if previous else 1,
                    previous_job_id=previous.id if previous else None,
                    options=options,
                ),
            )
        except Conflict as error:
            raise _already_active() if error.details.get("reason") == "active_job" else error
        if submission.created:
            record_workspace_audit(
                session, who, action="Start", target_type="OCR Job", target_id=submission.job.id,
                resource=document.name, details=f"OCR queued for {document.name}", activity_type="ocr_started",
            )
        return _one(session, scope, submission.job.id)

    def _allow(self, who: SignedIn, action: str) -> Scope:
        actor = who.actor()
        self._authorizer.authorize(actor, action)
        return actor.scope()


def _already_active() -> Conflict:
    return Conflict(
        "OCR is already queued or running for this document. Open the Extraction queue to follow it.",
        details={"reason": "job_active"},
    )


def _one(session: Session, scope: Scope, job_id: uuid.UUID) -> JobView:
    found = _views(session, scope, [job_id])
    if not found:
        raise ResourceNotFound("job")
    return found[0]


def _views(session: Session, scope: Scope, ids: Sequence[uuid.UUID]) -> list[JobView]:
    """The jobs in the order of ``ids``; an unknown id is left out."""
    newer = aliased(OcrJob)
    replaced = exists().where(
        newer.document_id == OcrJob.document_id,
        tuple_(newer.created_at, newer.id) > tuple_(OcrJob.created_at, OcrJob.id),
    )
    rows = session.execute(
        select(
            *OcrJob.__table__.c, Document.name.label("document_name"), Document.review_state,
            replaced.label("replaced"),
        )
        .join(Document, Document.id == OcrJob.document_id)
        .where(OcrJob.id.in_(ids), OcrJob.account_id == scope.account_id)
    ).mappings()
    views = {}
    for row in rows:
        review_state = "not_required" if row["replaced"] else row["review_state"]
        status = derive_status_from(row["status"], review_state)
        views[row["id"]] = JobView(_record(row), row["document_name"], status)
    return [views[job_id] for job_id in ids if job_id in views]
