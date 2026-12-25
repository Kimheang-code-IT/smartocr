"""OCR job repository (B05 plan §3.3, slice B05-S5, PROVISIONAL).

Persistence for the **submission and read side** of ``ocr_jobs`` (A02
``start_job``/``get_job``; D01-T1 and D01-T2). It keeps the S3 rules: every
statement is tenant-scoped through ``Scope``, no commit or rollback, a
SAVEPOINT per write, frozen records, expected violations become typed errors.

**Deliberately not here: claiming, leasing, completing, failing, retrying,
lease-expiry recovery, page-result writes.** Those are the worker side of the
queue, and the queue mechanism is open decision **D3** (team + supervisor). The
state changes this module does perform are checked against the drafted state
machine in ``lifecycle.py`` (``validate_transition``), so both stay in step.

Rules:

1. **Idempotent submission** (A02 §11 rule 6). ``submit`` inserts with
   ``ON CONFLICT (account_id, idempotency_key) DO NOTHING``. A replay with the
   same key and the same document returns the original job with
   ``created=False``; the same key for a *different* document is a
   ``Conflict(field=idempotency_key)``. Concurrent duplicates are safe: the
   second insert waits for the first and then does nothing.
2. **The document must be active in the account** (``FOR SHARE`` read, as in
   S3 ``F-S4-01``); otherwise ``ResourceNotFound("document")``.
3. **Policy values are caller-supplied.** ``max_attempts`` has no default
   here (the schema's ``3`` is illustrative, D04 review pending), and the key
   itself comes from the route (header name and retention are Q7, Kimheang's).
4. ``mark_queued`` (D01-T2) only moves ``pending → queued``. It is idempotent
   for a job already ``queued``; any other state is a ``Conflict``.

Depends on the provisional schema (``B-04``); contracts unreviewed
(``B-05``); D3/D5 open (``B-07``). AI-drafted under ``DEC-20``; student review
pending.
"""

from __future__ import annotations

import uuid
from collections.abc import Mapping
from dataclasses import dataclass
from datetime import datetime
from typing import Any, Protocol

from sqlalchemy import and_, func, null, select, update
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session
from sqlalchemy.sql.elements import ColumnElement

from app.modules.documents.models import Document
from app.modules.ocr.lifecycle import InvalidTransition, validate_transition
from app.modules.ocr.models import OcrJob
from app.shared.context import Scope
from app.shared.errors import Conflict, ResourceNotFound, ValidationFailed
from app.shared.pagination import Page, PageRequest

_TABLE = OcrJob.__table__
_DOCUMENTS = Document.__table__
_COLUMNS = tuple(_TABLE.c)

_CHECK_VIOLATION = "23514"
_UNIQUE_VIOLATION = "23505"
_ACTIVE_JOB_INDEX = "uq_ocr_jobs_active_document"


@dataclass(frozen=True, slots=True)
class OcrJobRecord:
    """One ``ocr_jobs`` row, detached from the session."""

    id: uuid.UUID
    account_id: uuid.UUID
    document_id: uuid.UUID
    status: str
    idempotency_key: str
    attempt_count: int
    max_attempts: int
    lease_owner: str | None
    lease_token: uuid.UUID | None
    lease_expires_at: datetime | None
    next_retry_at: datetime | None
    last_error_code: str | None
    queued_at: datetime | None
    started_at: datetime | None
    finished_at: datetime | None
    created_at: datetime
    updated_at: datetime
    # Added with migration 0004 (DEC-29 review #10); NULL until D5 supplies it.
    result_schema_version: str | None = None
    # Added with migration 0006 (DEC-33).
    run_number: int = 1
    previous_job_id: uuid.UUID | None = None
    options: dict[str, Any] | None = None


@dataclass(frozen=True, slots=True)
class NewOcrJob:
    """A submission. No ``account_id`` (it comes from the ``Scope``) and no
    default ``max_attempts`` (a policy value awaiting review)."""

    document_id: uuid.UUID
    idempotency_key: str
    max_attempts: int
    run_number: int = 1
    previous_job_id: uuid.UUID | None = None
    options: dict[str, Any] | None = None


@dataclass(frozen=True, slots=True)
class Submission:
    """``created`` is ``False`` when the key was replayed."""

    job: OcrJobRecord
    created: bool


class OcrJobRepository(Protocol):
    """The contract services depend on (fakes implement it in unit tests)."""

    def submit(self, scope: Scope, data: NewOcrJob) -> Submission: ...

    def mark_queued(self, scope: Scope, job_id: uuid.UUID) -> OcrJobRecord | None: ...

    def get(self, scope: Scope, job_id: uuid.UUID) -> OcrJobRecord | None: ...

    def list_for_document(
        self, scope: Scope, document_id: uuid.UUID, page: PageRequest
    ) -> Page[OcrJobRecord]: ...


def _record(mapping: Mapping[str, Any]) -> OcrJobRecord:
    return OcrJobRecord(**{column.name: mapping[column.name] for column in _COLUMNS})


class SqlOcrJobRepository:
    """``OcrJobRepository`` on the session of the caller's ``UnitOfWork``."""

    def __init__(self, session: Session) -> None:
        self._session = session

    # -- helpers --------------------------------------------------------

    @staticmethod
    def _in_scope(scope: Scope, job_id: uuid.UUID) -> ColumnElement[bool]:
        return and_(_TABLE.c.id == job_id, _TABLE.c.account_id == scope.account_id)

    def _require_active_document(self, scope: Scope, document_id: uuid.UUID) -> None:
        found = self._session.execute(
            select(_DOCUMENTS.c.id)
            .where(
                _DOCUMENTS.c.id == document_id,
                _DOCUMENTS.c.account_id == scope.account_id,
                _DOCUMENTS.c.trashed_at.is_(None),
            )
            .with_for_update(read=True)
        ).one_or_none()
        if found is None:
            raise ResourceNotFound("document")

    def _find_by_key(self, scope: Scope, key: str) -> OcrJobRecord | None:
        row = self._session.execute(
            select(*_COLUMNS).where(
                _TABLE.c.account_id == scope.account_id, _TABLE.c.idempotency_key == key
            )
        ).mappings().one_or_none()
        return _record(row) if row is not None else None

    @staticmethod
    def _replay(existing: OcrJobRecord, data: NewOcrJob) -> Submission:
        if existing.document_id != data.document_id:
            raise Conflict(
                "this idempotency key was already used for another document",
                details={"field": "idempotency_key"},
            )
        return Submission(job=existing, created=False)

    # -- writes ---------------------------------------------------------

    def submit(self, scope: Scope, data: NewOcrJob) -> Submission:
        """Create the job in ``pending`` (D01-T1), or return the original on replay."""
        validate_transition(None, "pending")
        if not data.idempotency_key or not data.idempotency_key.strip():
            raise ValidationFailed(
                "an idempotency key is required", details={"field": "idempotency_key"}
            )
        if data.max_attempts < 1:
            raise ValidationFailed(
                "max_attempts must be at least 1", details={"field": "max_attempts"}
            )
        # A replay returns the original job even if the document has since
        # been trashed (A02 §11 rule 6; review finding R3). Only a NEW key
        # needs an active document.
        existing = self._find_by_key(scope, data.idempotency_key)
        if existing is not None:
            return self._replay(existing, data)
        self._require_active_document(scope, data.document_id)
        statement = (
            pg_insert(_TABLE)
            .values(
                id=uuid.uuid4(),
                account_id=scope.account_id,
                document_id=data.document_id,
                status="pending",
                idempotency_key=data.idempotency_key,
                max_attempts=data.max_attempts,
                run_number=data.run_number,
                previous_job_id=data.previous_job_id,
                options=data.options if data.options is not None else null(),
            )
            .on_conflict_do_nothing(constraint="uq_ocr_jobs_account_id_idempotency_key")
            .returning(*_COLUMNS)
        )
        try:
            with self._session.begin_nested():
                row = self._session.execute(statement).mappings().one_or_none()
        except IntegrityError as error:
            original = error.orig
            constraint = getattr(getattr(original, "diag", None), "constraint_name", None)
            pgcode = getattr(original, "pgcode", None)
            if pgcode == _CHECK_VIOLATION and constraint:
                raise ValidationFailed(
                    "job values are invalid", details={"constraint": constraint}
                ) from error
            if pgcode == _UNIQUE_VIOLATION and constraint == _ACTIVE_JOB_INDEX:
                # Review #24: only one active job per document (MVP).
                raise Conflict(
                    "a job is already active for this document",
                    details={"reason": "active_job"},
                ) from error
            raise
        if row is not None:
            return Submission(job=_record(row), created=True)

        # Lost the race to a concurrent first submission of the same key:
        # ON CONFLICT waited for it, so the row is now committed and visible.
        existing = self._find_by_key(scope, data.idempotency_key)
        if existing is None:  # pragma: no cover - the conflict proves a row exists
            raise RuntimeError("idempotency conflict without a committed row")
        return self._replay(existing, data)

    def mark_queued(self, scope: Scope, job_id: uuid.UUID) -> OcrJobRecord | None:
        """D01-T2: the submission committed; the job may now be picked up.
        Returns ``None`` when the job is not in this account."""
        validate_transition("pending", "queued", trigger="submission_committed")
        with self._session.begin_nested():
            row = self._session.execute(
                update(_TABLE)
                .where(self._in_scope(scope, job_id), _TABLE.c.status == "pending")
                .values(status="queued", queued_at=func.now(), updated_at=func.now())
                .returning(*_COLUMNS)
            ).mappings().one_or_none()
        if row is not None:
            return _record(row)
        current = self.get(scope, job_id)
        if current is None or current.status == "queued":
            return current
        try:
            validate_transition(current.status, "queued", trigger="submission_committed")
        except InvalidTransition as error:
            raise Conflict(
                f"the job is already {current.status}",
                details={"field": "status", "status": current.status},
            ) from error
        raise RuntimeError("unreachable: pending job was not updated")  # pragma: no cover

    # -- queries --------------------------------------------------------

    def get(self, scope: Scope, job_id: uuid.UUID) -> OcrJobRecord | None:
        row = self._session.execute(
            select(*_COLUMNS).where(self._in_scope(scope, job_id))
        ).mappings().one_or_none()
        return _record(row) if row is not None else None

    def list_for_document(
        self, scope: Scope, document_id: uuid.UUID, page: PageRequest
    ) -> Page[OcrJobRecord]:
        """Jobs of one document, newest first. Another account's document
        simply has no jobs here (an empty page, not an error)."""
        where = and_(
            _TABLE.c.account_id == scope.account_id, _TABLE.c.document_id == document_id
        )
        total = self._session.execute(
            select(func.count()).select_from(_TABLE).where(where)
        ).scalar_one()
        rows = self._session.execute(
            select(*_COLUMNS)
            .where(where)
            .order_by(_TABLE.c.created_at.desc(), _TABLE.c.id.desc())
            .limit(page.page_size)
            .offset(page.offset)
        ).mappings()
        return Page.of((_record(row) for row in rows), request=page, total=total)
