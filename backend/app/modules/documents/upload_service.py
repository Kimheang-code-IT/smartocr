"""Document upload service: the C04 upload saga (B05-S6, PROVISIONAL).

Joins the pieces that already exist into one business operation
(A02 §6 ``finalize_upload``, V2.0 C04.01–C04.05):

1. **Authorize** ``documents.upload`` through the injected ``Authorizer``
   (Kimheang's policy; nothing decided here).
2. **Resolve the owner** from the verified actor, never from the request.
3. **Pre-allocate the document id**, because the storage key contains it
   (C03, review finding R1).
4. **Validate and stage the bytes** with ``stage_document``: size bounded
   while reading, content type sniffed from the bytes, SHA-256 of exactly the
   stored bytes. Nothing is stored if validation fails.
5. **Commit the row** in one ``UnitOfWork`` through ``commit_staged_object``.
   If the commit fails (for example a duplicate name or a trashed folder),
   the staged object is deleted and the original error is raised.
6. If that **compensating delete also fails**, the deletion obligation is
   handed to the injected ``obligation_sink`` and the original error is
   still raised. Wire ``DeletionQueue.record`` (``object_cleanup.py``) as the
   sink to save it in ``object_deletions``. If the sink fails as well, the key
   is logged as an error, because then no other record of the file exists.

7. If the error comes from COMMIT itself, the row may exist (for example, the
   connection broke before the answer arrived). The object is then kept and
   handed to the sink too; the clean-up deletes it only if no document uses it
   (``F-C04-01``).

Errors are translated to domain errors: intake policy → ``ValidationFailed`` /
``PayloadTooLarge`` / ``UnsupportedMediaType``; storage failure →
``StorageUnavailable`` (no key in the message).

Not decided here (left open on purpose):

- the intake policy values (A02 Q3): ``IntakePolicy`` is required and has no
  default;
- **upload idempotency** (C04.06, A02 Q7): the ``documents`` table has no
  idempotency column, so a client retry creates a second document. Needs the
  schema review;
- **API-key uploads**: an API-key actor has no user, but ``owner_user_id`` is
  ``NOT NULL``. Refused with ``PermissionDenied(reason=api_key_owner_undecided)``
  until Kimheang decides who owns such documents;
- the crash window between ``put`` and commit (C04.05) is left to C06
  reconciliation, which is blocked on the retention review.

Status: AI-drafted under ``DEC-22``; student review pending; ``B-04``/``B-05``/
``B-09``/``B-11`` open.
"""

from __future__ import annotations

import logging
import uuid
from collections.abc import Callable
from dataclasses import dataclass
from functools import partial
from typing import BinaryIO

from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.db.uow import UnitOfWork
from app.modules.documents.repository import (
    DocumentRecord,
    DocumentRepository,
    NewDocument,
    SqlDocumentRepository,
)
from app.shared.authorization import Authorizer
from app.shared.context import ActorContext
from app.shared.errors import (
    PayloadTooLarge,
    PermissionDenied,
    StorageUnavailable,
    UnsupportedMediaType,
    ValidationFailed,
)
from app.shared.intake import (
    DocumentTooLarge,
    EmptyDocument,
    IntakeValidationError,
    UnsupportedContentType,
)
from app.shared.storage.port import StorageError, StoragePort
from app.shared.storage.upload import (
    CommitOutcomeUnknownError,
    CompensationFailedError,
    ObjectDeletionObligation,
    commit_staged_object,
    stage_document,
)

logger = logging.getLogger(__name__)

UPLOAD_ACTION = "documents.upload"

_SOURCE_BY_AUTH_METHOD = {"oidc_session": "upload", "api_key": "api"}


@dataclass(frozen=True, slots=True)
class IntakePolicy:
    """Approved intake limits, supplied by configuration (A02 Q3 is open)."""

    allowed_mime_types: frozenset[str]
    max_bytes: int
    #: ``(file name, bytes) -> content type``; without it only signatures count.
    recognize: Callable[[str, bytes], str | None] | None = None

    def __post_init__(self) -> None:
        if not isinstance(self.allowed_mime_types, frozenset) or not self.allowed_mime_types:
            raise ValueError("allowed_mime_types must be a non-empty frozenset")
        if not isinstance(self.max_bytes, int) or self.max_bytes < 1:
            raise ValueError("max_bytes must be a positive int")


@dataclass(frozen=True, slots=True)
class UploadRequest:
    """What the route passes on. The original file name is display metadata
    only; it never becomes part of the storage key (C03.02)."""

    name: str
    folder_id: uuid.UUID | None = None


class DocumentUploadService:
    """``upload(actor, stream, request) -> DocumentRecord``."""

    def __init__(
        self,
        *,
        uow_factory: Callable[[], UnitOfWork],
        storage: StoragePort,
        authorizer: Authorizer,
        policy: IntakePolicy,
        obligation_sink: Callable[[ObjectDeletionObligation], None],
        repository_factory: Callable[[Session], DocumentRepository] = SqlDocumentRepository,
    ) -> None:
        self._uow_factory = uow_factory
        self._storage = storage
        self._authorizer = authorizer
        self._policy = policy
        self._obligation_sink = obligation_sink
        self._repository_factory = repository_factory

    def upload(
        self, actor: ActorContext, stream: BinaryIO, request: UploadRequest
    ) -> DocumentRecord:
        self._authorizer.authorize(actor, UPLOAD_ACTION, resource=request.folder_id)
        owner_user_id = _owner_of(actor)
        name = _clean_name(request.name)
        document_id = uuid.uuid4()

        try:
            staged = stage_document(
                self._storage,
                actor.account_id,
                document_id,
                stream,
                allowed_mime_types=self._policy.allowed_mime_types,
                max_bytes=self._policy.max_bytes,
                recognize=partial(self._policy.recognize, name) if self._policy.recognize else None,
            )
        except IntakeValidationError as error:
            raise _intake_error(error) from error
        except StorageError as error:
            raise StorageUnavailable("the document could not be stored") from error

        new_document = NewDocument(
            id=document_id,
            owner_user_id=owner_user_id,
            folder_id=request.folder_id,
            name=name,
            mime_type=staged.content.detected_mime_type or "",
            size_bytes=staged.content.size_bytes,
            content_sha256=staged.content.content_sha256,
            source=_SOURCE_BY_AUTH_METHOD[actor.auth_method],
            storage_key=staged.key,
        )

        commit_started = False

        def commit() -> DocumentRecord:
            nonlocal commit_started
            with self._uow_factory() as uow:
                record = self._repository_factory(uow.session).add(actor.scope(), new_document)
                commit_started = True  # leaving this block sends COMMIT
            return record

        def outcome_unknown(error: Exception) -> bool:
            # Before COMMIT, an error always means a rollback. During COMMIT,
            # only a constraint error proves that nothing was saved.
            return commit_started and not isinstance(error, IntegrityError)

        try:
            return commit_staged_object(
                self._storage, staged.key, commit, outcome_unknown=outcome_unknown
            )
        except (CompensationFailedError, CommitOutcomeUnknownError) as failure:
            # The object could not be deleted, or must not be deleted yet: hand
            # it over for later, then report the ORIGINAL failure to the caller.
            try:
                self._obligation_sink(failure.obligation)
            except Exception as sink_error:
                # Often the same database outage. The key holds only random
                # IDs, and this line is the last trace of the file.
                logger.error(
                    "object_deletion_not_recorded key=%s error=%s",
                    failure.obligation.key, type(sink_error).__name__,
                )
            raise failure.commit_error from failure


def _owner_of(actor: ActorContext) -> uuid.UUID:
    if actor.user_id is None:
        raise PermissionDenied(
            "uploads with an API key are not supported yet",
            details={"reason": "api_key_owner_undecided"},
        )
    return actor.user_id


def _clean_name(name: str) -> str:
    if not isinstance(name, str) or not name.strip():
        raise ValidationFailed("a document name is required", details={"field": "name"})
    return name.strip()


def _intake_error(error: IntakeValidationError) -> Exception:
    if isinstance(error, DocumentTooLarge):
        return PayloadTooLarge(str(error), details={"field": "file"})
    if isinstance(error, UnsupportedContentType):
        return UnsupportedMediaType(
            "This type of file can't be used here, or the file doesn't match its name.", details={"field": "file"}
        )
    if isinstance(error, EmptyDocument):
        return ValidationFailed(str(error), details={"field": "file", "reason": "empty"})
    return ValidationFailed(str(error), details={"field": "file"})
