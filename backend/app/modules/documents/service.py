"""Document management service (A02 §6 subset, V2.0 C05; PROVISIONAL).

Wraps the existing ``SqlDocumentRepository`` with authorization and one unit
of work per call, the same pattern as the upload and OCR services. Only the
operations the repository already supports are here:

=========================  =====================  ============================
Method                     Action (A02 contract)  Transaction
=========================  =====================  ============================
``list_documents``         ``documents.list``     read-only
``get_document``           ``documents.get``      read-only
``rename_document``        ``documents.rename``   one write, optimistic version
``trash_documents``        ``documents.trash``    one transaction, all or none
``restore_documents``      ``documents.restore``  one transaction, all or none
=========================  =====================  ============================

Rules (drafted in A02 §6, recorded in ``DEC-25``):

* **Batches are all-or-nothing.** If any id is missing, in another account,
  or (for restore) conflicts, the whole unit of work rolls back and the error
  is raised: the caller never has to describe a partial result.
* **Batch input is validated:** at least one id, duplicates removed (order
  kept), and at most ``BatchPolicy.max_items`` (a policy value with no default).
* Trash and restore stay **idempotent per item** (repository behaviour).
* Another account's document is reported as ``ResourceNotFound``, exactly
  like a missing one.

Not here: folders, move, copy, purge (needs the ``object_deletions`` table),
extraction updates (F01/F02), search (D6), and who may do what (``Authorizer``,
Kimheang, Q14).

Status: AI-drafted under ``DEC-25``; student review pending; Kimheang's
contract review (``B-05``) pending.
"""

from __future__ import annotations

import uuid
from collections.abc import Callable, Sequence
from dataclasses import dataclass

from sqlalchemy.orm import Session

from app.db.uow import UnitOfWork
from app.modules.documents.repository import (
    DocumentFilters,
    DocumentRecord,
    DocumentRepository,
    SqlDocumentRepository,
)
from app.modules.documents.upload_service import _clean_name
from app.shared.authorization import Authorizer
from app.shared.context import ActorContext
from app.shared.errors import ResourceNotFound, ValidationFailed
from app.shared.pagination import Page, PageRequest

LIST_ACTION = "documents.list"
GET_ACTION = "documents.get"
RENAME_ACTION = "documents.rename"
TRASH_ACTION = "documents.trash"
RESTORE_ACTION = "documents.restore"


@dataclass(frozen=True, slots=True)
class BatchPolicy:
    """Largest accepted batch (pending review; no default in code)."""

    max_items: int

    def __post_init__(self) -> None:
        if not isinstance(self.max_items, int) or self.max_items < 1:
            raise ValueError("max_items must be a positive int")


class DocumentService:
    def __init__(
        self,
        *,
        uow_factory: Callable[[], UnitOfWork],
        authorizer: Authorizer,
        batch_policy: BatchPolicy,
        repository_factory: Callable[[Session], DocumentRepository] = SqlDocumentRepository,
    ) -> None:
        self._uow_factory = uow_factory
        self._authorizer = authorizer
        self._batch = batch_policy
        self._repository_factory = repository_factory

    def list_documents(
        self, actor: ActorContext, page: PageRequest, filters: DocumentFilters
    ) -> Page[DocumentRecord]:
        self._authorizer.authorize(actor, LIST_ACTION)
        with self._uow_factory() as uow:
            return self._repository_factory(uow.session).list(actor.scope(), page, filters)

    def get_document(
        self, actor: ActorContext, document_id: uuid.UUID, *, include_trashed: bool = False
    ) -> DocumentRecord:
        self._authorizer.authorize(actor, GET_ACTION, resource=document_id)
        with self._uow_factory() as uow:
            found = self._repository_factory(uow.session).get(
                actor.scope(), document_id, include_trashed=include_trashed
            )
        if found is None:
            raise ResourceNotFound("document")
        return found

    def rename_document(
        self, actor: ActorContext, document_id: uuid.UUID, *, name: str, expected_version: int
    ) -> DocumentRecord:
        self._authorizer.authorize(actor, RENAME_ACTION, resource=document_id)
        clean = _clean_name(name)
        with self._uow_factory() as uow:
            renamed = self._repository_factory(uow.session).rename(
                actor.scope(), document_id, name=clean, expected_version=expected_version
            )
        if renamed is None:
            raise ResourceNotFound("document")
        return renamed

    def trash_documents(
        self, actor: ActorContext, document_ids: Sequence[uuid.UUID]
    ) -> list[DocumentRecord]:
        ids = self._validated(document_ids)
        for document_id in ids:
            self._authorizer.authorize(actor, TRASH_ACTION, resource=document_id)
        with self._uow_factory() as uow:
            repository = self._repository_factory(uow.session)
            return [_found(repository.trash(actor.scope(), i)) for i in ids]

    def restore_documents(
        self, actor: ActorContext, document_ids: Sequence[uuid.UUID]
    ) -> list[DocumentRecord]:
        ids = self._validated(document_ids)
        for document_id in ids:
            self._authorizer.authorize(actor, RESTORE_ACTION, resource=document_id)
        with self._uow_factory() as uow:
            repository = self._repository_factory(uow.session)
            return [_found(repository.restore(actor.scope(), i)) for i in ids]

    def _validated(self, document_ids: Sequence[uuid.UUID]) -> list[uuid.UUID]:
        ids = list(dict.fromkeys(document_ids))
        if not ids:
            raise ValidationFailed("at least one document is required", details={"field": "ids"})
        if len(ids) > self._batch.max_items:
            raise ValidationFailed(
                "too many documents in one request",
                details={"field": "ids", "max_items": self._batch.max_items},
            )
        if not all(isinstance(i, uuid.UUID) for i in ids):
            raise ValidationFailed("document ids must be UUIDs", details={"field": "ids"})
        return ids


def _found(record: DocumentRecord | None) -> DocumentRecord:
    # Raising inside the unit of work rolls back every earlier item (all or none).
    if record is None:
        raise ResourceNotFound("document")
    return record
