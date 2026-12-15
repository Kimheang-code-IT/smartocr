"""Reading a document's OCR status and text (V2.0 E02 aggregation, E05; PROVISIONAL).

Read side of the persisted results (``attempts.py`` writes them). Implements
the drafted, **not yet approved** rules of A02 §9 / C01-D01-E01 §3.4:

* **Derived status.** There is no ``ocr_status`` column. The status shown to a
  user comes from the *latest* job (newest ``created_at``, ties broken by
  ``id``) and ``documents.review_state``:

  ================  ==========================================================
  ``not_processed``  no job for the document
  ``queued``         latest job ``pending`` or ``queued``
  ``processing``     latest job ``processing``
  ``needs_review``   latest job ``completed`` and ``review_state = pending``
  ``completed``      latest job ``completed`` and ``review_state`` ∈
                     {``not_required``, ``accepted``}
  ``failed``         latest job ``failed``
  ================  ==========================================================

* **Which text** (decision ``DEC-24``, reversible): the pages of the newest
  *completed* job. Usually that is the latest job. While a re-run is queued,
  running or after it failed, the previous text stays readable; the status
  tells the user that a newer run did not (yet) succeed.
* **Page order** is ``page_number`` ascending. Only the completing attempt's
  rows are read (``attempt_number = attempt_count``).
* **Raw and normalized** text are both returned with the normalization
  provenance (``unicode_policy``); nothing is re-normalized on read (E01-P2/P3).
* **Tenant isolation (E05).** The document is looked up through the documents
  repository with the caller's ``Scope``; another account's document, a
  missing one and (by default) a trashed one all give ``None``. Every OCR
  query also filters on the account.

Not here: corrections (E03, no approved table), the "corrected vs raw"
choice for search/export (E04.04), review-state changes (who sets
``pending`` is undecided), and who may read (``Authorizer``, Kimheang).

Status: AI-drafted under ``DEC-24``; student review pending; the status
mapping awaits Kimheang's confirmation (A02 Q10).
"""

from __future__ import annotations

import uuid
from collections.abc import Callable
from dataclasses import dataclass
from typing import Literal

from sqlalchemy import and_, select
from sqlalchemy.orm import Session

from app.db.uow import UnitOfWork
from app.modules.documents.repository import SqlDocumentRepository
from app.modules.ocr.models import OcrJob, PageResult
from app.modules.ocr.repository import OcrJobRecord, _record as _job_record
from app.modules.ocr.service import READ_ACTION
from app.shared.authorization import Authorizer
from app.shared.context import ActorContext, Scope
from app.shared.errors import ResourceNotFound

_JOBS = OcrJob.__table__
_PAGES = PageResult.__table__
_JOB_COLUMNS = tuple(_JOBS.c)

PAGE_SEPARATOR = "\f"  # form feed: the conventional page break of plain-text OCR output

OcrStatus = Literal["not_processed", "queued", "processing", "needs_review", "completed", "failed"]
TextKind = Literal["raw", "normalized"]


@dataclass(frozen=True, slots=True)
class PageText:
    page_number: int
    raw_text: str
    normalized_text: str | None
    unicode_policy: str | None


@dataclass(frozen=True, slots=True)
class DocumentText:
    """The pages of one completed job, in page order."""

    job_id: uuid.UUID
    attempt_number: int
    pages: tuple[PageText, ...]

    def joined(self, kind: TextKind = "raw", separator: str = PAGE_SEPARATOR) -> str:
        """The whole document's text. A page without normalized text
        contributes an empty string for ``kind="normalized"``; raw text is
        never substituted for it (the caller asked for normalized)."""
        if kind == "raw":
            return separator.join(page.raw_text for page in self.pages)
        if kind == "normalized":
            return separator.join(page.normalized_text or "" for page in self.pages)
        raise ValueError(f"unknown text kind: {kind!r}")


@dataclass(frozen=True, slots=True)
class DocumentOcrView:
    document_id: uuid.UUID
    status: OcrStatus
    latest_job: OcrJobRecord | None
    text: DocumentText | None


def derive_status(latest_job: OcrJobRecord | None, review_state: str) -> OcrStatus:
    """A02 §9 mapping (proposed). Pure, so it is unit-tested on its own."""
    return derive_status_from(latest_job.status if latest_job is not None else None, review_state)


def derive_status_from(job_status: str | None, review_state: str) -> OcrStatus:
    """The same mapping from bare values (``None`` = no job); used by aggregate
    reports so a count and a single document can never disagree."""
    if job_status is None:
        return "not_processed"
    if job_status in ("pending", "queued"):
        return "queued"
    if job_status == "processing":
        return "processing"
    if job_status == "failed":
        return "failed"
    if job_status == "completed":
        if review_state == "pending":
            return "needs_review"
        if review_state in ("not_required", "accepted"):
            return "completed"
        raise ValueError(f"unknown review_state: {review_state!r}")
    raise ValueError(f"unknown job status: {job_status!r}")


class OcrResultReader:
    """Read-only queries on the caller's session (no commit, no writes)."""

    def __init__(self, session: Session) -> None:
        self._session = session

    def view(
        self, scope: Scope, document_id: uuid.UUID, *, include_trashed: bool = False
    ) -> DocumentOcrView | None:
        document = SqlDocumentRepository(self._session).get(
            scope, document_id, include_trashed=include_trashed
        )
        if document is None:
            return None
        of_document = and_(_JOBS.c.account_id == scope.account_id, _JOBS.c.document_id == document_id)
        newest_first = (_JOBS.c.created_at.desc(), _JOBS.c.id.desc())
        latest = self._session.execute(
            select(*_JOB_COLUMNS).where(of_document).order_by(*newest_first).limit(1)
        ).mappings().one_or_none()
        latest_job = _job_record(latest) if latest is not None else None

        if latest_job is not None and latest_job.status == "completed":
            source: OcrJobRecord | None = latest_job
        else:
            done = self._session.execute(
                select(*_JOB_COLUMNS)
                .where(of_document, _JOBS.c.status == "completed")
                .order_by(*newest_first)
                .limit(1)
            ).mappings().one_or_none()
            source = _job_record(done) if done is not None else None

        return DocumentOcrView(
            document_id=document_id,
            status=derive_status(latest_job, document.review_state),
            latest_job=latest_job,
            text=self._text_of(scope, source) if source is not None else None,
        )

    def _text_of(self, scope: Scope, job: OcrJobRecord) -> DocumentText:
        rows = self._session.execute(
            select(
                _PAGES.c.page_number,
                _PAGES.c.raw_text,
                _PAGES.c.normalized_text,
                _PAGES.c.unicode_policy,
            )
            .where(
                _PAGES.c.account_id == scope.account_id,
                _PAGES.c.job_id == job.id,
                _PAGES.c.attempt_number == job.attempt_count,
            )
            .order_by(_PAGES.c.page_number)
        ).all()
        return DocumentText(
            job_id=job.id,
            attempt_number=job.attempt_count,
            pages=tuple(PageText(*row) for row in rows),
        )


class OcrResultService:
    """Authorize ``ocr.read``, then read in one unit of work."""

    def __init__(self, *, uow_factory: Callable[[], UnitOfWork], authorizer: Authorizer) -> None:
        self._uow_factory = uow_factory
        self._authorizer = authorizer

    def document_view(self, actor: ActorContext, document_id: uuid.UUID) -> DocumentOcrView:
        self._authorizer.authorize(actor, READ_ACTION, resource=document_id)
        with self._uow_factory() as uow:
            view = OcrResultReader(uow.session).view(actor.scope(), document_id)
        if view is None:
            raise ResourceNotFound("document")
        return view
