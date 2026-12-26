"""Document repository (B05 plan §3.3, slice B05-S3, PROVISIONAL).

Persistence for the ``documents`` table only. Folder queries are slice S4;
move, copy and purge come with S4/S5.

Rules this module keeps (B05 plan §3.3, AC-B05-02/03/06):

1. **Every query is tenant-scoped.** Each method takes a ``Scope`` and filters
   on ``scope.account_id``. No method takes a bare ``account_id``, and the
   account is never read from the caller's data. A row in another account is
   indistinguishable from a missing row (``None``).
2. **No commit or rollback here.** The service's ``UnitOfWork`` owns the
   transaction. Each write runs inside a SAVEPOINT, so a rejected write (for
   example a duplicate name) undoes only itself and the caller's unit of work
   stays usable.
3. **Records, not ORM objects.** Methods return frozen ``DocumentRecord``
   values, so nothing lazy-loads after the session closes.
4. **Expected failures become typed errors**, mapped by constraint name:
   duplicate name → ``Conflict``; a folder that is not in the account →
   ``ResourceNotFound("folder")``; a CHECK violation → ``ValidationFailed``.
   Anything else re-raises unchanged because it is a bug, not a user error.
5. **Optimistic concurrency:** ``rename`` takes ``expected_version``. A
   mismatch raises ``Conflict``, and every successful write increments
   ``version``.

Timestamps use PostgreSQL ``now()``, which is the **transaction start** time,
so all writes in one unit of work share one timestamp.

Not decided here (left to the service and the reviews): who may write
(authorization, Kimheang's RBAC), name normalisation, and what to show for a
trashed document. Depends on the provisional schema (``B-04``).

Status: provisional, AI-drafted under ``DEC-20``; student review and
Kimheang's review (``B-05``) pending.
"""

from __future__ import annotations

import enum
import uuid
from collections.abc import Mapping
from dataclasses import dataclass
from datetime import datetime
from typing import Any, Literal, Protocol

from sqlalchemy import and_, func, insert, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session
from sqlalchemy.sql.elements import ColumnElement

from app.modules.documents.models import Document, Folder
from app.modules.users.membership import require_active_member
from app.shared.context import Scope
from app.shared.errors import Conflict, ResourceNotFound, ValidationFailed
from app.shared.pagination import Page, PageRequest

_TABLE = Document.__table__
_COLUMNS = tuple(_TABLE.c)

# PostgreSQL SQLSTATE codes (https://www.postgresql.org/docs/16/errcodes-appendix.html)
_UNIQUE_VIOLATION = "23505"
_FOREIGN_KEY_VIOLATION = "23503"
_CHECK_VIOLATION = "23514"

_NAME_UNIQUE_INDEXES = frozenset({"uq_documents_root_name", "uq_documents_child_name"})
_FOLDER_FK = "fk_documents_folder_id_account_id_folders"


class _AllFolders(enum.Enum):
    ALL = "all"


ALL_FOLDERS: Literal[_AllFolders.ALL] = _AllFolders.ALL
"""Filter value meaning "documents in any folder, including the root"."""


@dataclass(frozen=True, slots=True)
class DocumentRecord:
    """One ``documents`` row, detached from the session."""

    id: uuid.UUID
    account_id: uuid.UUID
    owner_user_id: uuid.UUID
    folder_id: uuid.UUID | None
    name: str
    mime_type: str
    size_bytes: int
    content_sha256: str
    source: str
    category: str | None
    review_state: str
    page_count: int | None
    version: int
    storage_key: str
    trashed_at: datetime | None
    created_at: datetime
    updated_at: datetime


@dataclass(frozen=True, slots=True)
class NewDocument:
    """Values for a new document. There is no ``account_id`` field on purpose:
    the account always comes from the ``Scope``."""

    owner_user_id: uuid.UUID
    folder_id: uuid.UUID | None
    name: str
    mime_type: str
    size_bytes: int
    content_sha256: str
    source: str
    storage_key: str
    page_count: int | None = None
    category: str | None = None
    id: uuid.UUID | None = None
    """Pre-allocated by the upload service, because the storage key (C03)
    contains the document id and is built before the insert. ``None`` lets
    the repository generate one."""


@dataclass(frozen=True, slots=True)
class DocumentFilters:
    """``folder``: ``ALL_FOLDERS`` (default), ``None`` for the root only, or a
    folder id. ``trashed``: ``False`` lists active documents, ``True`` lists
    the trash."""

    folder: uuid.UUID | None | Literal[_AllFolders.ALL] = ALL_FOLDERS
    trashed: bool = False


class DocumentRepository(Protocol):
    """The contract services depend on (fakes implement it in unit tests)."""

    def add(self, scope: Scope, data: NewDocument) -> DocumentRecord: ...

    def get(
        self, scope: Scope, document_id: uuid.UUID, *, include_trashed: bool = False
    ) -> DocumentRecord | None: ...

    def list(
        self, scope: Scope, page: PageRequest, filters: DocumentFilters
    ) -> Page[DocumentRecord]: ...

    def rename(
        self, scope: Scope, document_id: uuid.UUID, *, name: str, expected_version: int
    ) -> DocumentRecord | None: ...

    def trash(self, scope: Scope, document_id: uuid.UUID) -> DocumentRecord | None: ...

    def restore(self, scope: Scope, document_id: uuid.UUID) -> DocumentRecord | None: ...

    def storage_refs(
        self, scope: Scope, *, after: uuid.UUID | None, limit: int
    ) -> list[DocumentRecord]: ...


def _record(mapping: Mapping[str, Any]) -> DocumentRecord:
    return DocumentRecord(**{column.name: mapping[column.name] for column in _COLUMNS})


def _constraint_and_code(error: IntegrityError) -> tuple[str | None, str | None]:
    original = error.orig
    code = getattr(original, "pgcode", None)
    diag = getattr(original, "diag", None)
    return code, getattr(diag, "constraint_name", None)


def _translate(error: IntegrityError) -> Exception:
    """Map an expected constraint violation to a typed error, else return it."""
    code, constraint = _constraint_and_code(error)
    if code == _UNIQUE_VIOLATION and constraint in _NAME_UNIQUE_INDEXES:
        return Conflict(
            "a document with this name already exists in this folder",
            details={"field": "name"},
        )
    if code == _FOREIGN_KEY_VIOLATION and constraint == _FOLDER_FK:
        # The composite FK (folder_id, account_id) also rejects another
        # account's folder, so this never reveals that such a folder exists.
        return ResourceNotFound("folder")
    if code == _CHECK_VIOLATION and constraint is not None and constraint.startswith("ck_documents_"):
        return ValidationFailed(
            "document values are invalid", details={"constraint": constraint}
        )
    return error


class SqlDocumentRepository:
    """``DocumentRepository`` on the session of the caller's ``UnitOfWork``."""

    def __init__(self, session: Session) -> None:
        self._session = session

    # -- helpers --------------------------------------------------------

    @staticmethod
    def _in_scope(scope: Scope, document_id: uuid.UUID) -> ColumnElement[bool]:
        return and_(_TABLE.c.id == document_id, _TABLE.c.account_id == scope.account_id)

    def _write_one(self, statement: Any) -> DocumentRecord | None:
        """Run one RETURNING write inside a SAVEPOINT, translating violations."""
        try:
            with self._session.begin_nested():
                row = self._session.execute(statement).mappings().one_or_none()
        except IntegrityError as error:
            translated = _translate(error)
            if translated is error:
                raise
            raise translated from error
        return _record(row) if row is not None else None

    # -- queries --------------------------------------------------------

    def get(
        self, scope: Scope, document_id: uuid.UUID, *, include_trashed: bool = False
    ) -> DocumentRecord | None:
        condition = self._in_scope(scope, document_id)
        if not include_trashed:
            condition = and_(condition, _TABLE.c.trashed_at.is_(None))
        row = self._session.execute(select(*_COLUMNS).where(condition)).mappings().one_or_none()
        return _record(row) if row is not None else None

    def list(
        self, scope: Scope, page: PageRequest, filters: DocumentFilters
    ) -> Page[DocumentRecord]:
        conditions: list[ColumnElement[bool]] = [_TABLE.c.account_id == scope.account_id]
        conditions.append(
            _TABLE.c.trashed_at.is_not(None) if filters.trashed else _TABLE.c.trashed_at.is_(None)
        )
        if filters.folder is None:
            conditions.append(_TABLE.c.folder_id.is_(None))
        elif filters.folder is not ALL_FOLDERS:
            conditions.append(_TABLE.c.folder_id == filters.folder)
        where = and_(*conditions)

        total = self._session.execute(
            select(func.count()).select_from(_TABLE).where(where)
        ).scalar_one()
        rows = self._session.execute(
            select(*_COLUMNS)
            .where(where)
            # Stable order: newest change first; id breaks ties so pages never
            # overlap or skip rows that share a timestamp.
            .order_by(_TABLE.c.updated_at.desc(), _TABLE.c.id.desc())
            .limit(page.page_size)
            .offset(page.offset)
        ).mappings()
        return Page.of((_record(row) for row in rows), request=page, total=total)

    def storage_refs(
        self, scope: Scope, *, after: uuid.UUID | None, limit: int
    ) -> list[DocumentRecord]:
        """Every document of the account, **trashed included** (its object must
        still exist until purge), in ``id`` order after ``after``. Keyset
        paging, so rows inserted or trashed during a long scan never shift
        the pages (C06 object audit)."""
        if limit < 1:
            raise ValueError("limit must be >= 1")
        condition: ColumnElement[bool] = _TABLE.c.account_id == scope.account_id
        if after is not None:
            condition = and_(condition, _TABLE.c.id > after)
        rows = self._session.execute(
            select(*_COLUMNS).where(condition).order_by(_TABLE.c.id).limit(limit)
        ).mappings()
        return [_record(row) for row in rows]

    # -- writes ---------------------------------------------------------

    def _require_active_folder(self, scope: Scope, folder_id: uuid.UUID) -> None:
        """Raise ``ResourceNotFound("folder")`` unless the folder is active in
        this account (F-S4-01). ``FOR SHARE`` keeps a concurrent ``trash`` of
        that folder waiting until this transaction ends, so the check cannot
        go stale before the insert."""
        folders = Folder.__table__
        found = self._session.execute(
            select(folders.c.id)
            .where(
                folders.c.id == folder_id,
                folders.c.account_id == scope.account_id,
                folders.c.trashed_at.is_(None),
            )
            .with_for_update(read=True)
        ).one_or_none()
        if found is None:
            raise ResourceNotFound("folder")

    def add(self, scope: Scope, data: NewDocument) -> DocumentRecord:
        require_active_member(self._session, scope, data.owner_user_id)  # R2
        if data.folder_id is not None:
            self._require_active_folder(scope, data.folder_id)
        statement = (
            insert(_TABLE)
            .values(
                id=data.id if data.id is not None else uuid.uuid4(),
                account_id=scope.account_id,
                owner_user_id=data.owner_user_id,
                folder_id=data.folder_id,
                name=data.name,
                mime_type=data.mime_type,
                size_bytes=data.size_bytes,
                content_sha256=data.content_sha256,
                source=data.source,
                storage_key=data.storage_key,
                page_count=data.page_count,
                category=data.category,
            )
            .returning(*_COLUMNS)
        )
        record = self._write_one(statement)
        if record is None:  # an INSERT ... RETURNING always yields its row
            raise RuntimeError("INSERT returned no row")
        return record

    def rename(
        self, scope: Scope, document_id: uuid.UUID, *, name: str, expected_version: int
    ) -> DocumentRecord | None:
        statement = (
            update(_TABLE)
            .where(
                self._in_scope(scope, document_id),
                _TABLE.c.trashed_at.is_(None),
                _TABLE.c.version == expected_version,
            )
            .values(name=name, version=_TABLE.c.version + 1, updated_at=func.now())
            .returning(*_COLUMNS)
        )
        record = self._write_one(statement)
        if record is not None:
            return record
        # Nothing matched: either the document is not here, or the version moved.
        if self.get(scope, document_id) is None:
            return None
        raise Conflict(
            "the document was changed by someone else; reload and retry",
            details={"field": "version"},
        )

    def move(
        self, scope: Scope, document_id: uuid.UUID, *, folder_id: uuid.UUID | None
    ) -> DocumentRecord | None:
        """Put an active document into another folder (``None`` = the root)."""
        current = self.get(scope, document_id)
        if current is None or current.folder_id == folder_id:
            return current
        if folder_id is not None:
            self._require_active_folder(scope, folder_id)
        return self._write_one(
            update(_TABLE)
            .where(self._in_scope(scope, document_id), _TABLE.c.trashed_at.is_(None))
            .values(folder_id=folder_id, version=_TABLE.c.version + 1, updated_at=func.now())
            .returning(*_COLUMNS)
        )

    def trash(self, scope: Scope, document_id: uuid.UUID) -> DocumentRecord | None:
        """Move to the trash. Idempotent: trashing a trashed document returns it unchanged."""
        statement = (
            update(_TABLE)
            .where(self._in_scope(scope, document_id), _TABLE.c.trashed_at.is_(None))
            .values(trashed_at=func.now(), version=_TABLE.c.version + 1, updated_at=func.now())
            .returning(*_COLUMNS)
        )
        record = self._write_one(statement)
        if record is not None:
            return record
        return self.get(scope, document_id, include_trashed=True)

    def restore(self, scope: Scope, document_id: uuid.UUID) -> DocumentRecord | None:
        """Take out of the trash. Idempotent. Raises ``Conflict`` if an active
        document with the same name now exists in the same folder, and
        ``Conflict`` (``reason="parent_trashed"``) while its folder is still in
        the trash (F-S4-02): restore the folder first."""
        current = self.get(scope, document_id, include_trashed=True)
        if current is None or current.trashed_at is None:
            return current
        if current.folder_id is not None:
            try:
                self._require_active_folder(scope, current.folder_id)
            except ResourceNotFound:
                raise Conflict(
                    "restore the folder first",
                    details={"field": "folder_id", "reason": "parent_trashed"},
                ) from None
        statement = (
            update(_TABLE)
            .where(self._in_scope(scope, document_id), _TABLE.c.trashed_at.is_not(None))
            .values(trashed_at=None, version=_TABLE.c.version + 1, updated_at=func.now())
            .returning(*_COLUMNS)
        )
        record = self._write_one(statement)
        if record is not None:
            return record
        return self.get(scope, document_id)
