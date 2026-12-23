"""Folder management service (C05.02, PROVISIONAL).

Wraps ``SqlFolderRepository`` with authorization and one unit of work per
call, mirroring ``documents/service.py``. Only operations the repository
already supports are here:

=========================  ==============================  ==================
Method                     Action (A02 operation name)     Transaction
=========================  ==============================  ==================
``list_folders``           ``documents.listAllFolders``     read-only
``get_folder_path``        ``documents.getPath``            read-only
``create_folder``          ``documents.createFolder``       one write
``rename_folder``          ``documents.renameFolder``       one write
``move_folders``           ``documents.move``               batch, all or none
``trash_folders``          ``documents.trashFolder``        batch, all or none
``restore_folders``        ``documents.restoreFolder``      batch, all or none
=========================  ==============================  ==================

Rules (walkthrough: ``ISO-repro-integration-2026-12-17.md`` §3.2):

* **Authorize first**, before opening the unit of work. For batches every id
  is authorized; a denial writes nothing.
* **Validate input before the transaction:** the name is cleaned, a batch is
  non-empty, de-duplicated and within ``BatchPolicy`` (policy value, no
  default).
* **One unit of work per call.** Leaving the block commits; an exception rolls
  back. Nothing here commits or rolls back itself.
* **All or nothing.** A missing id raises ``ResourceNotFound("folder")``
  inside the block, so earlier items of the same batch are rolled back with it.
* **The owner of a new folder is `actor.user_id`.** An API-key actor has no
  user and is refused until ``R4`` decides who owns such a folder.
* ``actor.scope()`` is passed down, never a bare ``account_id``.

Not here: copy, purge (needs ``object_deletions``), search (D6), and who may
do what (``Authorizer``, Kimheang, Q14). The repository's trashed-document
cascade means trashing a folder also trashes the documents inside it; the
service returns the folder, so the route layer must refresh the document list.

Status: AI-drafted under ``DEC-28`` (supervisor confirmation of the AI-use
understanding; student review and defence still required). Depends on the
provisional schema (``B-04``) and unreviewed contracts (``B-05``).
"""

from __future__ import annotations

import uuid
from collections.abc import Callable, Sequence
from dataclasses import dataclass

from sqlalchemy.orm import Session

from app.db.uow import UnitOfWork
from app.modules.documents.folder_repository import (
    FolderFilters,
    FolderRecord,
    FolderRepository,
    NewFolder,
    SqlFolderRepository,
)
from app.modules.documents.service import BatchPolicy
from app.shared.authorization import Authorizer
from app.shared.context import ActorContext
from app.shared.errors import PermissionDenied, ResourceNotFound, ValidationFailed
from app.shared.pagination import Page, PageRequest

LIST_ACTION = "documents.listAllFolders"
PATH_ACTION = "documents.getPath"
CREATE_ACTION = "documents.createFolder"
RENAME_ACTION = "documents.renameFolder"
MOVE_ACTION = "documents.move"
TRASH_ACTION = "documents.trashFolder"
RESTORE_ACTION = "documents.restoreFolder"


@dataclass(frozen=True, slots=True)
class FolderMove:
    """One requested re-parent; ``target_parent_id=None`` means the root."""

    folder_id: uuid.UUID
    target_parent_id: uuid.UUID | None = None


class FolderService:
    def __init__(
        self,
        *,
        uow_factory: Callable[[], UnitOfWork],
        authorizer: Authorizer,
        batch_policy: BatchPolicy,
        repository_factory: Callable[[Session], FolderRepository] = SqlFolderRepository,
    ) -> None:
        self._uow_factory = uow_factory
        self._authorizer = authorizer
        self._batch = batch_policy
        self._repository_factory = repository_factory

    def list_folders(
        self, actor: ActorContext, page: PageRequest, filters: FolderFilters
    ) -> Page[FolderRecord]:
        self._authorizer.authorize(actor, LIST_ACTION)
        with self._uow_factory() as uow:
            return self._repository_factory(uow.session).list(actor.scope(), page, filters)

    def get_folder_path(self, actor: ActorContext, folder_id: uuid.UUID) -> list[FolderRecord]:
        self._authorizer.authorize(actor, PATH_ACTION, resource=folder_id)
        with self._uow_factory() as uow:
            chain = self._repository_factory(uow.session).path(actor.scope(), folder_id)
        if chain is None:
            raise ResourceNotFound("folder")
        return chain

    def create_folder(
        self,
        actor: ActorContext,
        *,
        name: str,
        parent_id: uuid.UUID | None = None,
    ) -> FolderRecord:
        self._authorizer.authorize(actor, CREATE_ACTION, resource=parent_id)
        owner_user_id = _owner_of(actor)
        clean = _clean_folder_name(name)
        with self._uow_factory() as uow:
            return self._repository_factory(uow.session).add(
                actor.scope(),
                NewFolder(owner_user_id=owner_user_id, parent_id=parent_id, name=clean),
            )

    def rename_folder(
        self, actor: ActorContext, folder_id: uuid.UUID, *, name: str
    ) -> FolderRecord:
        self._authorizer.authorize(actor, RENAME_ACTION, resource=folder_id)
        clean = _clean_folder_name(name)
        with self._uow_factory() as uow:
            renamed = self._repository_factory(uow.session).rename(
                actor.scope(), folder_id, name=clean
            )
        if renamed is None:
            raise ResourceNotFound("folder")
        return renamed

    def move_folders(
        self, actor: ActorContext, moves: Sequence[FolderMove]
    ) -> list[FolderRecord]:
        planned = self._validated_moves(moves)
        for move in planned:
            self._authorizer.authorize(actor, MOVE_ACTION, resource=move.folder_id)
        with self._uow_factory() as uow:
            repository = self._repository_factory(uow.session)
            return [
                _found(
                    repository.move(
                        actor.scope(), move.folder_id, target_parent_id=move.target_parent_id
                    )
                )
                for move in planned
            ]

    def trash_folders(
        self, actor: ActorContext, folder_ids: Sequence[uuid.UUID]
    ) -> list[FolderRecord]:
        ids = self._validated_ids(folder_ids)
        for folder_id in ids:
            self._authorizer.authorize(actor, TRASH_ACTION, resource=folder_id)
        with self._uow_factory() as uow:
            repository = self._repository_factory(uow.session)
            return [_found(repository.trash(actor.scope(), i)) for i in ids]

    def restore_folders(
        self, actor: ActorContext, folder_ids: Sequence[uuid.UUID]
    ) -> list[FolderRecord]:
        ids = self._validated_ids(folder_ids)
        for folder_id in ids:
            self._authorizer.authorize(actor, RESTORE_ACTION, resource=folder_id)
        with self._uow_factory() as uow:
            repository = self._repository_factory(uow.session)
            return [_found(repository.restore(actor.scope(), i)) for i in ids]

    def _validated_ids(self, folder_ids: Sequence[uuid.UUID]) -> list[uuid.UUID]:
        ids = list(dict.fromkeys(folder_ids))
        if not ids:
            raise ValidationFailed("at least one folder is required", details={"field": "ids"})
        if len(ids) > self._batch.max_items:
            raise ValidationFailed(
                "too many folders in one request",
                details={"field": "ids", "max_items": self._batch.max_items},
            )
        if not all(isinstance(i, uuid.UUID) for i in ids):
            raise ValidationFailed("folder ids must be UUIDs", details={"field": "ids"})
        return ids

    def _validated_moves(self, moves: Sequence[FolderMove]) -> list[FolderMove]:
        planned = list(moves)
        if not planned:
            raise ValidationFailed("at least one move is required", details={"field": "moves"})
        if len(planned) > self._batch.max_items:
            raise ValidationFailed(
                "too many moves in one request",
                details={"field": "moves", "max_items": self._batch.max_items},
            )
        seen: set[uuid.UUID] = set()
        for move in planned:
            if not isinstance(move, FolderMove):
                raise ValidationFailed("each move must be a FolderMove", details={"field": "moves"})
            if not isinstance(move.folder_id, uuid.UUID):
                raise ValidationFailed("folder ids must be UUIDs", details={"field": "folder_id"})
            if move.folder_id in seen:
                raise ValidationFailed(
                    "a folder may appear only once per request",
                    details={"field": "folder_id", "reason": "duplicate"},
                )
            seen.add(move.folder_id)
        return planned


def _clean_folder_name(name: str) -> str:
    if not isinstance(name, str) or not name.strip():
        raise ValidationFailed("a folder name is required", details={"field": "name"})
    return name.strip()


def _owner_of(actor: ActorContext) -> uuid.UUID:
    if actor.user_id is None:
        raise PermissionDenied(
            "folders with an API key are not supported yet",
            details={"reason": "api_key_owner_undecided"},
        )
    return actor.user_id


def _found(record: FolderRecord | None) -> FolderRecord:
    # Raising inside the unit of work rolls back every earlier item (all or none).
    if record is None:
        raise ResourceNotFound("folder")
    return record
