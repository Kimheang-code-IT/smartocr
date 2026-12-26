"""Everything the file browser does with folders and documents (DEC-33).

The browser sends one list of ids that mixes folders and documents, so a request
is one unit of work here: all of it happens, or nothing. The SQL rules (names,
folder tree, account isolation) stay in the two existing repositories.

Rules from the approved design decisions (2026-12-21):

* Trash and permanent delete are refused while an OCR job is active for one of the
  documents (``document_busy``). The rows are changed first and checked second:
  starting a job locks the document row, so the check cannot miss one.
* Permanent delete works only on items in the trash. The stored file is written to
  ``object_deletions`` in the same transaction and removed later by the worker.
* Every change writes its audit entry in the same transaction.
"""

from __future__ import annotations

import re
import uuid
from collections.abc import Callable, Collection, Mapping, Sequence
from dataclasses import dataclass, replace
from typing import Any, BinaryIO

from sqlalchemy import delete, func, select, update
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.orm import Session

from app.db.uow import UnitOfWork
from app.modules.audit.recorder import change, record_workspace_audit
from app.modules.auth.context import SignedIn
from app.modules.documents.folder_repository import FolderRecord, NewFolder, SqlFolderRepository
from app.modules.documents.item_queries import Item, ItemFilters, ItemQueries
from app.modules.documents.models import Document, Folder, ObjectDeletion
from app.modules.documents.repository import DocumentRecord, NewDocument, SqlDocumentRepository
from app.modules.documents.upload_service import DocumentUploadService, IntakePolicy, UploadRequest
from app.modules.ocr.models import ExtractionCorrection, OcrJob
from app.shared.authorization import Authorizer
from app.shared.context import Scope
from app.shared.errors import Conflict, PermissionDenied, ResourceNotFound, StorageUnavailable, ValidationFailed
from app.shared.file_types import OCR_TYPES
from app.shared.pagination import Page, PageRequest
from app.shared.signed_links import LinkSigner
from app.shared.storage.port import StorageError, StoragePort
from app.shared.storage.upload import ObjectDeletionObligation

ACTIVE_JOB = ("pending", "queued", "processing")
REASON_PURGED = "document_purged"
MAX_NAME = 255
MAX_FIELDS = 200
MAX_FIELD_KEY = 100
MAX_FIELD_VALUE = 200_000  # a field can be the text of a whole page
#: The corrected text of all pages together, as the OCR page saves it (DEC-35).
WHOLE_TEXT = "text"
MAX_WHOLE_TEXT = 2_000_000


@dataclass(frozen=True, slots=True)
class ItemPolicy:
    intake: IntakePolicy
    batch_max_items: int


class ItemService:
    def __init__(
        self,
        *,
        uow_factory: Callable[[], UnitOfWork],
        storage: StoragePort,
        authorizer: Authorizer,
        policy: ItemPolicy,
        obligation_sink: Callable[[ObjectDeletionObligation], None],
        links: LinkSigner,
    ) -> None:
        self._uow_factory = uow_factory
        self._storage = storage
        self._authorizer = authorizer
        self._policy = policy
        self._obligation_sink = obligation_sink
        self._links = links

    # -- reading -----------------------------------------------------------------

    def list(self, who: SignedIn, page: PageRequest, filters: ItemFilters) -> Page[Item]:
        scope = self._allow(who, "documents.list")
        with self._uow_factory() as uow:
            return ItemQueries(uow.session).list(scope, page, filters)

    def get(self, who: SignedIn, item_id: uuid.UUID) -> Item:
        scope = self._allow(who, "documents.get")
        with self._uow_factory() as uow:
            return _view(uow.session, scope, item_id)

    def path(self, who: SignedIn, folder_id: uuid.UUID) -> list[FolderRecord]:
        """The folders from the top level down to this one, also inside the trash."""
        scope = self._allow(who, "documents.list")
        with self._uow_factory() as uow:
            folders = SqlFolderRepository(uow.session)
            chain: list[FolderRecord] = []
            next_id: uuid.UUID | None = folder_id
            while next_id is not None:
                folder = folders.get(scope, next_id, include_trashed=True)
                if folder is None:
                    raise ResourceNotFound("folder")
                chain.insert(0, folder)
                next_id = folder.parent_id
            return chain

    def open_content(self, who: SignedIn, document_id: uuid.UUID) -> tuple[DocumentRecord, BinaryIO]:
        """The original file. The caller must close the stream."""
        return self._open(self._allow(who, "documents.get"), document_id)

    def content_link(self, account_id: uuid.UUID, document_id: uuid.UUID) -> str:
        """The proof for a file link. Only for documents this person was just shown."""
        return self._links.sign(account_id, document_id)

    def open_link(self, token: str, document_id: uuid.UUID) -> tuple[DocumentRecord, BinaryIO]:
        account_id = self._links.account_of(token, document_id)
        if account_id is None:
            raise PermissionDenied(
                "This file link has expired. Reload the page.", details={"reason": "link_expired"}
            )
        return self._open(Scope(account_id=account_id), document_id)

    def _open(self, scope: Scope, document_id: uuid.UUID) -> tuple[DocumentRecord, BinaryIO]:
        with self._uow_factory() as uow:
            document = SqlDocumentRepository(uow.session).get(scope, document_id, include_trashed=True)
        if document is None:
            raise ResourceNotFound("document")
        try:
            return document, self._storage.get(document.storage_key)
        except StorageError as error:
            raise StorageUnavailable("the file could not be read") from error

    # -- adding --------------------------------------------------------------------

    def create_folder(self, who: SignedIn, *, name: str, parent_id: uuid.UUID | None) -> Item:
        scope = self._allow(who, "documents.createFolder")
        name = _clean_name(name)
        with self._uow_factory() as uow:
            folder = SqlFolderRepository(uow.session).add(
                scope, NewFolder(owner_user_id=who.user_id, parent_id=parent_id, name=name)
            )
            self._audit(uow.session, who, folder, "Create", f'Folder "{name}" created', "folder_created")
            return _view(uow.session, scope, folder.id)

    def upload(self, who: SignedIn, stream: BinaryIO, *, name: str, parent_id: uuid.UUID | None) -> Item:
        return self._store_numbered(who, stream, name, parent_id, "{name} uploaded")

    def upload_with_key(self, who: SignedIn, stream: BinaryIO, *, name: str) -> Item:
        """Programs upload to run OCR, so only files that OCR can read are taken."""
        return self._store_numbered(
            who, stream, name, None, "{name} uploaded with an API key", source="api", allowed=OCR_TYPES
        )

    def _store_numbered(
        self, who: SignedIn, stream: BinaryIO, name: str, parent_id: uuid.UUID | None, details: str,
        source: str = "upload", allowed: frozenset[str] | None = None,
    ) -> Item:
        """An upload is never refused because of its name: the second "scan.pdf" becomes "scan (2).pdf"."""
        scope, name = self._allow(who, "documents.upload"), _clean_name(name)
        tries = 5
        while True:
            with self._uow_factory() as uow:
                free = _free_name(uow.session, scope, name, parent_id, first="", next_one=" ({number})")
            try:
                return self._store(who, stream, free, parent_id, details, source=source, allowed=allowed)
            except Conflict as error:  # another upload took the name in the meantime
                tries -= 1
                if error.details.get("field") != "name" or not tries:
                    raise
                stream.seek(0)

    def copy(self, who: SignedIn, item_id: uuid.UUID, *, parent_id: uuid.UUID | None) -> Item:
        """A copy has its own stored file and starts without OCR results."""
        scope = self._allow(who, "documents.copy")
        with self._uow_factory() as uow:
            source = _find(uow.session, scope, item_id)
            if isinstance(source, FolderRecord):
                raise ValidationFailed(
                    "Folders can't be copied yet. Copy the files inside instead.",
                    details={"reason": "folder_copy_unsupported"},
                )
            if source.trashed_at is not None:
                raise _trashed()
            # "scan.pdf" becomes "scan (copy).pdf", then "scan (copy 2).pdf" and so on.
            name = _free_name(
                uow.session, scope, source.name, parent_id, first=" (copy)", next_one=" (copy {number})"
            )
        _, stream = self.open_content(who, item_id)
        with stream:
            return self._store(who, stream, name, parent_id, f'Copy of "{source.name}" created')

    def _store(
        self, who: SignedIn, stream: BinaryIO, name: str, parent_id: uuid.UUID | None, details: str,
        *, source: str = "upload", allowed: frozenset[str] | None = None,
    ) -> Item:
        intake = self._policy.intake
        audit = self._audit

        class AuditedDocuments(SqlDocumentRepository):
            """Writes the audit entry in the transaction that adds the document."""

            def add(self, scope: Scope, data: NewDocument) -> DocumentRecord:
                document = super().add(scope, replace(data, source=source))
                text = details.replace("{name}", document.name)
                audit(self._session, who, document, "Create", text, "document_uploaded")
                return document

        uploads = DocumentUploadService(
            uow_factory=self._uow_factory, storage=self._storage, authorizer=self._authorizer,
            policy=replace(intake, allowed_mime_types=allowed) if allowed else intake, obligation_sink=self._obligation_sink,
            repository_factory=AuditedDocuments,
        )
        actor = who.actor()
        document = uploads.upload(actor, stream, UploadRequest(name=name, folder_id=parent_id))
        with self._uow_factory() as uow:
            return _view(uow.session, actor.scope(), document.id)

    # -- changing --------------------------------------------------------------------

    def rename(self, who: SignedIn, item_id: uuid.UUID, *, name: str, version: int | None) -> Item:
        """``version`` (documents only) refuses the change if somebody else was faster."""
        scope = self._allow(who, "documents.edit")
        name = _clean_name(name)
        with self._uow_factory() as uow:
            session = uow.session
            item = _find(session, scope, item_id)
            if item.trashed_at is not None:
                raise _trashed()
            if isinstance(item, FolderRecord):
                SqlFolderRepository(session).rename(scope, item.id, name=name)
            else:
                SqlDocumentRepository(session).rename(
                    scope, item.id, name=name, expected_version=version or item.version
                )
            self._audit(
                session, who, item, "Update", f'"{item.name}" renamed to "{name}"',
                changes=[change("Name", item.name, name)],
            )
            return _view(session, scope, item_id)

    def move(self, who: SignedIn, ids: Sequence[uuid.UUID], *, parent_id: uuid.UUID | None) -> None:
        scope = self._allow(who, "documents.edit")
        with self._uow_factory() as uow:
            session = uow.session
            folders, documents = SqlFolderRepository(session), SqlDocumentRepository(session)
            target = "My Documents"
            if parent_id is not None:
                folder = folders.get(scope, parent_id)
                if folder is None:
                    raise ResourceNotFound("folder")
                target = folder.name
            for item in self._find_all(session, scope, ids):
                if item.trashed_at is not None:
                    raise _trashed()
                if isinstance(item, FolderRecord):
                    folders.move(scope, item.id, target_parent_id=parent_id)
                else:
                    documents.move(scope, item.id, folder_id=parent_id)
                self._audit(session, who, item, "Update", f'"{item.name}" moved to "{target}"')

    def trash(self, who: SignedIn, ids: Sequence[uuid.UUID]) -> None:
        scope = self._allow(who, "documents.trash")
        with self._uow_factory() as uow:
            session = uow.session
            for item in self._find_all(session, scope, ids):
                if item.trashed_at is not None:
                    continue
                if isinstance(item, FolderRecord):
                    trashed = SqlFolderRepository(session).trash(scope, item.id)
                    affected = select(Document.id).where(
                        Document.account_id == scope.account_id, Document.trashed_at == trashed.trashed_at
                    )
                else:
                    SqlDocumentRepository(session).trash(scope, item.id)
                    affected = [item.id]
                _refuse_active_jobs(session, scope, affected)
                self._audit(
                    session, who, item, "Archive", f"{item.name} moved to trash", "document_trashed"
                )

    def restore(self, who: SignedIn, ids: Sequence[uuid.UUID]) -> None:
        """An item whose folder is still in the trash comes back at the top level."""
        scope = self._allow(who, "documents.restore")
        with self._uow_factory() as uow:
            session = uow.session
            folders = SqlFolderRepository(session)
            for item in self._find_all(session, scope, ids):
                current = _find(session, scope, item.id)  # its folder may just have been restored
                if current.trashed_at is None:
                    continue
                model, parent = (
                    (Folder, Folder.parent_id) if isinstance(item, FolderRecord) else (Document, Document.folder_id)
                )
                parent_id = _parent_of(current)
                if parent_id is not None and folders.get(scope, parent_id) is None:
                    session.execute(
                        update(model)
                        .where(model.id == item.id, model.account_id == scope.account_id)
                        .values({parent: None})
                    )
                if isinstance(item, FolderRecord):
                    folders.restore(scope, item.id)
                else:
                    SqlDocumentRepository(session).restore(scope, item.id)
                self._audit(session, who, item, "Update", f"{item.name} restored", "document_restored")

    def purge(self, who: SignedIn, ids: Sequence[uuid.UUID]) -> None:
        """Delete for good. A folder goes with everything that was trashed together with it."""
        scope = self._allow(who, "documents.purge")
        with self._uow_factory() as uow:
            session = uow.session
            SqlFolderRepository(session).lock_tree(scope)
            items = self._find_all(session, scope, ids)
            for item in items:
                if item.trashed_at is None:
                    raise Conflict(
                        f'Move "{item.name}" to the trash first.', details={"reason": "not_in_trash"}
                    )
            folders = [item for item in items if isinstance(item, FolderRecord)]
            contents = {folder.id: _trashed_with(session, scope, folder.id) for folder in folders}
            inside = [document for _, documents in contents.values() for document in documents]
            alone = [item for item in items if isinstance(item, DocumentRecord)]
            purge_documents(session, scope, list({document.id: document for document in [*alone, *inside]}.values()))
            _delete_folders(session, scope, {id for ids_, _ in contents.values() for id in ids_})
            for item in items:
                count = len(contents[item.id][0]) - 1 + len(contents[item.id][1]) if item.id in contents else 0
                more = f" with {count} {'item' if count == 1 else 'items'} inside" if count else ""
                self._audit(
                    session, who, item, "Delete", f"{item.name} deleted permanently{more}", severity="warning"
                )

    def empty_trash(self, who: SignedIn) -> None:
        """Delete everything in the workspace's trash for good."""
        scope = self._allow(who, "documents.purge")
        with self._uow_factory() as uow:
            session = uow.session
            SqlFolderRepository(session).lock_tree(scope)
            documents = session.scalars(
                select(Document)
                .where(Document.account_id == scope.account_id, Document.trashed_at.is_not(None))
                .order_by(Document.id)
                .with_for_update()
            ).all()
            folders = session.scalars(
                select(Folder.id).where(Folder.account_id == scope.account_id, Folder.trashed_at.is_not(None))
            ).all()
            if not documents and not folders:
                return
            purge_documents(session, scope, documents)
            _delete_folders(session, scope, folders)
            record_workspace_audit(
                session, who, action="Delete", target_type="Document", target_id=scope.account_id, resource="Trash",
                details=f"Trash emptied: files {len(documents)}, folders {len(folders)}",
                severity="warning",
            )

    def save_corrections(
        self, who: SignedIn, document_id: uuid.UUID, fields: Mapping[str, Any], *, reviewed: bool
    ) -> Item:
        """Keep what a person typed next to the OCR result; the result is not changed."""
        scope = self._allow(who, "documents.edit")
        _check_fields(fields)
        with self._uow_factory() as uow:
            session = uow.session
            # Two people saving at once: the second one waits, then adds to the first.
            locked = session.scalar(
                select(Document.id)
                .where(Document.id == document_id, Document.account_id == scope.account_id)
                .with_for_update()
            )
            if locked is None:
                raise ResourceNotFound("document")
            item = _view(session, scope, document_id)
            if item.trashed_at is not None:
                raise _trashed()
            if item.text_job_id is None:
                raise Conflict("Run OCR on this document first.", details={"reason": "no_result"})
            unknown = sorted(set(fields) - set(item.extracted_fields or {}) - {WHOLE_TEXT})
            if unknown:
                raise ValidationFailed(
                    "a corrected field is not part of the OCR result", details={"field": unknown[0]}
                )
            merged = {**(item.corrections or {}), **fields}
            session.execute(
                pg_insert(ExtractionCorrection)
                .values(
                    job_id=item.text_job_id, account_id=scope.account_id, fields=merged, updated_by=who.user_id
                )
                .on_conflict_do_update(
                    index_elements=[ExtractionCorrection.job_id],
                    set_={"fields": merged, "updated_by": who.user_id, "updated_at": func.now()},
                )
            )
            values: dict[str, Any] = {"version": Document.version + 1, "updated_at": func.now()}
            accept = reviewed and item.ocr_status == "needs_review"
            if accept:
                values["review_state"] = "accepted"
            session.execute(update(Document).where(Document.id == document_id).values(values))
            record = _find(session, scope, document_id)
            self._audit(
                session, who, record, "Review" if accept else "Update",
                f"Extraction corrections saved for {item.name}", "extraction_saved",
                changes=[change(name) for name in fields],  # names only: the values are document text
            )
            return _view(session, scope, document_id)

    # -- helpers ---------------------------------------------------------------------

    def _allow(self, who: SignedIn, action: str) -> Scope:
        actor = who.actor()
        self._authorizer.authorize(actor, action)
        return actor.scope()

    def _find_all(
        self, session: Session, scope: Scope, ids: Sequence[uuid.UUID]
    ) -> list[FolderRecord | DocumentRecord]:
        """Folders first, because changing a folder can also change its documents."""
        unique = list(dict.fromkeys(ids))
        if not 1 <= len(unique) <= self._policy.batch_max_items:
            raise ValidationFailed(
                f"choose between 1 and {self._policy.batch_max_items} items", details={"field": "ids"}
            )
        found = [_find(session, scope, item_id) for item_id in unique]
        return sorted(found, key=lambda item: isinstance(item, DocumentRecord))

    @staticmethod
    def _audit(
        session: Session, who: SignedIn, item: FolderRecord | DocumentRecord, action: str, details: str,
        activity_type: str | None = None, **extra: Any,
    ) -> None:
        record_workspace_audit(
            session, who, action=action, details=details, activity_type=activity_type, resource=item.name,
            target_type="Folder" if isinstance(item, FolderRecord) else "Document", target_id=item.id, **extra,
        )


def purge_documents(session: Session, scope: Scope, documents: Sequence[DocumentRecord | Document]) -> None:
    """Delete document rows and put their files on the deletion list."""
    if not documents:
        return
    ids = [document.id for document in documents]
    session.execute(  # lock first, so that no OCR job can start in between
        select(Document.id)
        .where(Document.account_id == scope.account_id, Document.id.in_(ids))
        .order_by(Document.id)
        .with_for_update()
    ).all()
    _refuse_active_jobs(session, scope, ids)
    session.execute(
        pg_insert(ObjectDeletion)
        .values(
            [
                {"account_id": scope.account_id, "storage_key": document.storage_key, "reason": REASON_PURGED}
                for document in documents
            ]
        )
        .on_conflict_do_nothing(index_elements=[ObjectDeletion.storage_key])
    )
    session.execute(delete(Document).where(Document.account_id == scope.account_id, Document.id.in_(ids)))


def _find(session: Session, scope: Scope, item_id: uuid.UUID) -> FolderRecord | DocumentRecord:
    item = SqlDocumentRepository(session).get(scope, item_id, include_trashed=True)
    if item is None:
        item = SqlFolderRepository(session).get(scope, item_id, include_trashed=True)
    if item is None:
        raise ResourceNotFound("item")
    return item


def _view(session: Session, scope: Scope, item_id: uuid.UUID) -> Item:
    item = ItemQueries(session).get(scope, item_id)
    if item is None:
        raise ResourceNotFound("item")
    return item


def _parent_of(item: FolderRecord | DocumentRecord) -> uuid.UUID | None:
    return item.parent_id if isinstance(item, FolderRecord) else item.folder_id


def _refuse_active_jobs(session: Session, scope: Scope, document_ids: Any) -> None:
    busy = session.scalar(
        select(Document.name)
        .join(OcrJob, OcrJob.document_id == Document.id)
        .where(
            Document.account_id == scope.account_id,
            Document.id.in_(document_ids),
            OcrJob.status.in_(ACTIVE_JOB),
        )
        .limit(1)
    )
    if busy is not None:
        raise Conflict(
            f'OCR is still running for "{busy}". Wait for it to finish.', details={"reason": "document_busy"}
        )


def _trashed_with(session: Session, scope: Scope, folder_id: uuid.UUID) -> tuple[list[uuid.UUID], list[Document]]:
    """A trashed folder, and the folders and documents that went to the trash as part of it.

    They have the same trash time. Something inside that was trashed on its own before
    is a separate item in the trash, so deleting the folder must not delete it.
    """
    part = (
        select(Folder.id, Folder.trashed_at)
        .where(Folder.account_id == scope.account_id, Folder.id == folder_id)
        .cte("part", recursive=True)
    )
    part = part.union(
        select(Folder.id, Folder.trashed_at).where(
            Folder.account_id == scope.account_id,
            Folder.parent_id == part.c.id, Folder.trashed_at == part.c.trashed_at,
        )
    )
    folders = session.execute(select(part.c.id, part.c.trashed_at)).all()
    documents = session.scalars(
        select(Document)
        .where(
            Document.account_id == scope.account_id,
            Document.folder_id.in_([folder.id for folder in folders]), Document.trashed_at == folders[0].trashed_at,
        )
        .order_by(Document.id)
        .with_for_update()
    ).all()
    return [folder.id for folder in folders], list(documents)


def _delete_folders(session: Session, scope: Scope, ids: Collection[uuid.UUID]) -> None:
    """Items that stay in the trash move out of these folders first."""
    if not ids:
        return
    for model, parent in ((Document, Document.folder_id), (Folder, Folder.parent_id)):
        session.execute(
            update(model)
            .where(model.account_id == scope.account_id, parent.in_(ids), model.id.not_in(ids))
            .values({parent: None})
        )
    session.execute(delete(Folder).where(Folder.account_id == scope.account_id, Folder.id.in_(ids)))


def _free_name(
    session: Session, scope: Scope, name: str, folder_id: uuid.UUID | None, *, first: str, next_one: str
) -> str:
    """Put ``first`` or ``next_one`` before the extension until the name is not used."""
    in_folder = Document.folder_id.is_(None) if folder_id is None else Document.folder_id == folder_id
    used = set(
        session.scalars(
            select(func.lower(Document.name)).where(
                Document.account_id == scope.account_id, in_folder, Document.trashed_at.is_(None)
            )
        )
    )
    if not first and name.lower() not in used:
        return name
    stem, extension = re.fullmatch(r"(.+?)(\.[^.]+)?", name, re.DOTALL).groups()
    number = 1
    while True:
        mark = first if number == 1 else next_one.format(number=number)
        candidate = f"{stem[: MAX_NAME - 40]}{mark}{extension or ''}"
        if candidate.lower() not in used:
            return candidate
        number += 1


def _clean_name(name: str) -> str:
    name = name.strip()
    if not name:
        raise ValidationFailed("The name cannot be empty.", details={"field": "name"})
    if len(name) > MAX_NAME or any(ord(char) < 32 for char in name):
        raise ValidationFailed(f"Use a name of at most {MAX_NAME} characters.", details={"field": "name"})
    return name


def _check_fields(fields: Mapping[str, Any]) -> None:
    if not 1 <= len(fields) <= MAX_FIELDS:
        raise ValidationFailed(f"send between 1 and {MAX_FIELDS} fields", details={"field": "fields"})
    for key, value in fields.items():
        if not key.strip() or len(key) > MAX_FIELD_KEY:
            raise ValidationFailed("a field name is not valid", details={"field": "fields"})
        # NUL cannot be stored in PostgreSQL.
        limit = MAX_WHOLE_TEXT if key == WHOLE_TEXT else MAX_FIELD_VALUE
        if isinstance(value, str) and (len(value) > limit or "\x00" in value):
            raise ValidationFailed("a field value is not valid", details={"field": key})


def _trashed() -> Conflict:
    return Conflict("Restore this item from the trash first.", details={"reason": "document_trashed"})
