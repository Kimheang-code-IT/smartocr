"""Folder repository (B05 plan §3.3, slice B05-S4, PROVISIONAL).

Persistence for the ``folders`` tree. It keeps the S3 rules (see
``repository.py``): every statement is tenant-scoped through ``Scope``, there
is no commit or rollback here, each write runs in a SAVEPOINT, records are
returned instead of ORM objects, and expected constraint violations become
typed errors while anything else re-raises.

What this slice adds:

1. **No cycles.** The schema only forbids a folder being its own parent
   (``ck_folders_no_self_parent``, finding F-B03-05). ``move`` walks the
   target's ancestors and raises ``Conflict(reason="cycle")`` when the moved
   folder is among them.
2. **One tree writer per account at a time.** Two concurrent moves (A under B
   and B under A) could each pass the cycle check. Every operation that
   changes the tree's shape (``add``, ``move``, ``trash``, ``restore``) first
   takes a transaction-level advisory lock for the account, so they run one
   after another. The lock is released when the caller's unit of work ends.
3. **Trash covers the subtree.** ``trash`` marks the folder, its active
   sub-folders and their active documents with one timestamp (the
   transaction time). ``restore`` brings back exactly the items carrying that
   timestamp, so something trashed separately earlier stays in the trash.
4. **Rename is last-write-wins.** ``folders`` has no ``version`` column in the
   provisional schema; adding one is a schema change (``B-04``).

Depends on the provisional schema (``B-04``); contracts unreviewed (``B-05``).
Status: AI-drafted under ``DEC-20``; student review pending.
"""

from __future__ import annotations

import uuid
from collections.abc import Mapping
from dataclasses import dataclass
from datetime import datetime
from typing import Any, Literal, Protocol

from sqlalchemy import Integer, Text, and_, cast, func, insert, literal, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session
from sqlalchemy.sql.elements import ColumnElement

from app.modules.documents.models import Document, Folder
from app.modules.documents.repository import ALL_FOLDERS, _AllFolders
from app.modules.users.membership import require_active_member
from app.shared.context import Scope
from app.shared.errors import Conflict, ResourceNotFound, ValidationFailed
from app.shared.pagination import Page, PageRequest

_TABLE = Folder.__table__
_DOCUMENTS = Document.__table__
_COLUMNS = tuple(_TABLE.c)

_UNIQUE_VIOLATION = "23505"
_FOREIGN_KEY_VIOLATION = "23503"
_CHECK_VIOLATION = "23514"

_FOLDER_NAME_INDEXES = frozenset({"uq_folders_root_name", "uq_folders_child_name"})
_DOCUMENT_NAME_INDEXES = frozenset({"uq_documents_root_name", "uq_documents_child_name"})
_PARENT_FK = "fk_folders_parent_id_account_id_folders"

# First key of the two-key advisory lock: a fixed namespace so this lock
# cannot collide with any other advisory lock the application may add.
# The second key is a hash of the account id; a hash collision between two
# accounts only makes them wait for each other, it never breaks correctness.
_TREE_LOCK_NAMESPACE = 0x53_4F_46  # "SOF": SmartOCR folders


@dataclass(frozen=True, slots=True)
class FolderRecord:
    """One ``folders`` row, detached from the session."""

    id: uuid.UUID
    account_id: uuid.UUID
    parent_id: uuid.UUID | None
    owner_user_id: uuid.UUID
    name: str
    trashed_at: datetime | None
    created_at: datetime
    updated_at: datetime


@dataclass(frozen=True, slots=True)
class NewFolder:
    """Values for a new folder; the account always comes from the ``Scope``."""

    owner_user_id: uuid.UUID
    parent_id: uuid.UUID | None
    name: str


@dataclass(frozen=True, slots=True)
class FolderFilters:
    """``parent``: ``ALL_FOLDERS`` (default), ``None`` for root folders only,
    or a parent folder id. ``trashed``: ``False`` lists active folders,
    ``True`` lists trashed ones."""

    parent: uuid.UUID | None | Literal[_AllFolders.ALL] = ALL_FOLDERS
    trashed: bool = False


class FolderRepository(Protocol):
    """The contract services depend on (fakes implement it in unit tests)."""

    def add(self, scope: Scope, data: NewFolder) -> FolderRecord: ...

    def get(
        self, scope: Scope, folder_id: uuid.UUID, *, include_trashed: bool = False
    ) -> FolderRecord | None: ...

    def list(
        self, scope: Scope, page: PageRequest, filters: FolderFilters
    ) -> Page[FolderRecord]: ...

    def path(self, scope: Scope, folder_id: uuid.UUID) -> list[FolderRecord] | None: ...

    def rename(self, scope: Scope, folder_id: uuid.UUID, *, name: str) -> FolderRecord | None: ...

    def move(
        self, scope: Scope, folder_id: uuid.UUID, *, target_parent_id: uuid.UUID | None
    ) -> FolderRecord | None: ...

    def trash(self, scope: Scope, folder_id: uuid.UUID) -> FolderRecord | None: ...

    def restore(self, scope: Scope, folder_id: uuid.UUID) -> FolderRecord | None: ...


def _record(mapping: Mapping[str, Any]) -> FolderRecord:
    return FolderRecord(**{column.name: mapping[column.name] for column in _COLUMNS})


def _translate(error: IntegrityError) -> Exception:
    """Map an expected constraint violation to a typed error, else return it."""
    original = error.orig
    code = getattr(original, "pgcode", None)
    constraint = getattr(getattr(original, "diag", None), "constraint_name", None)
    if code == _UNIQUE_VIOLATION and constraint in _FOLDER_NAME_INDEXES:
        return Conflict(
            "a folder with this name already exists here", details={"field": "name"}
        )
    if code == _UNIQUE_VIOLATION and constraint in _DOCUMENT_NAME_INDEXES:
        # Only reachable from restore: a restored document clashes with an
        # active document of the same name in the same folder.
        return Conflict(
            "a document with the same name already exists in a restored folder",
            details={"field": "name"},
        )
    if code == _FOREIGN_KEY_VIOLATION and constraint == _PARENT_FK:
        return ResourceNotFound("folder")
    if code == _CHECK_VIOLATION and constraint is not None and constraint.startswith("ck_folders_"):
        return ValidationFailed("folder values are invalid", details={"constraint": constraint})
    return error


def _cycle() -> Conflict:
    return Conflict(
        "a folder cannot be moved into itself or one of its sub-folders",
        details={"field": "target_parent_id", "reason": "cycle"},
    )


class SqlFolderRepository:
    """``FolderRepository`` on the session of the caller's ``UnitOfWork``."""

    def __init__(self, session: Session) -> None:
        self._session = session

    # -- helpers --------------------------------------------------------

    @staticmethod
    def _in_scope(scope: Scope, folder_id: uuid.UUID) -> ColumnElement[bool]:
        return and_(_TABLE.c.id == folder_id, _TABLE.c.account_id == scope.account_id)

    def _lock_tree(self, scope: Scope) -> None:
        """Serialize tree-shape changes for this account until the transaction ends."""
        self._session.execute(
            select(
                func.pg_advisory_xact_lock(
                    literal(_TREE_LOCK_NAMESPACE, Integer),
                    func.hashtext(cast(literal(str(scope.account_id)), Text)),
                )
            )
        )

    def _require_active(self, scope: Scope, folder_id: uuid.UUID) -> None:
        found = self._session.execute(
            select(_TABLE.c.id)
            .where(self._in_scope(scope, folder_id), _TABLE.c.trashed_at.is_(None))
            .with_for_update(read=True)
        ).one_or_none()
        if found is None:
            raise ResourceNotFound("folder")

    def _ancestor_ids(self, scope: Scope, folder_id: uuid.UUID) -> set[uuid.UUID]:
        """The folder and all its ancestors. ``UNION`` drops repeated rows, so
        the walk ends even if the stored data ever contained a cycle."""
        base = select(_TABLE.c.id, _TABLE.c.parent_id).where(self._in_scope(scope, folder_id))
        walk = base.cte("ancestors", recursive=True)
        walk = walk.union(
            select(_TABLE.c.id, _TABLE.c.parent_id).where(
                _TABLE.c.id == walk.c.parent_id, _TABLE.c.account_id == scope.account_id
            )
        )
        return set(self._session.execute(select(walk.c.id)).scalars())

    def _subtree_ids(self, scope: Scope, folder_id: uuid.UUID) -> list[uuid.UUID]:
        """The folder and all its descendants (trashed or not)."""
        base = select(_TABLE.c.id).where(self._in_scope(scope, folder_id))
        walk = base.cte("subtree", recursive=True)
        walk = walk.union(
            select(_TABLE.c.id).where(
                _TABLE.c.parent_id == walk.c.id, _TABLE.c.account_id == scope.account_id
            )
        )
        return list(self._session.execute(select(walk.c.id)).scalars())

    def _guarded(self, work: Any) -> Any:
        """Run ``work()`` inside a SAVEPOINT, translating expected violations."""
        try:
            with self._session.begin_nested():
                return work()
        except IntegrityError as error:
            translated = _translate(error)
            if translated is error:
                raise
            raise translated from error

    def _write_one(self, statement: Any) -> FolderRecord | None:
        row = self._guarded(lambda: self._session.execute(statement).mappings().one_or_none())
        return _record(row) if row is not None else None

    # -- queries --------------------------------------------------------

    def get(
        self, scope: Scope, folder_id: uuid.UUID, *, include_trashed: bool = False
    ) -> FolderRecord | None:
        condition = self._in_scope(scope, folder_id)
        if not include_trashed:
            condition = and_(condition, _TABLE.c.trashed_at.is_(None))
        row = self._session.execute(select(*_COLUMNS).where(condition)).mappings().one_or_none()
        return _record(row) if row is not None else None

    def list(
        self, scope: Scope, page: PageRequest, filters: FolderFilters
    ) -> Page[FolderRecord]:
        conditions: list[ColumnElement[bool]] = [_TABLE.c.account_id == scope.account_id]
        conditions.append(
            _TABLE.c.trashed_at.is_not(None) if filters.trashed else _TABLE.c.trashed_at.is_(None)
        )
        if filters.parent is None:
            conditions.append(_TABLE.c.parent_id.is_(None))
        elif filters.parent is not ALL_FOLDERS:
            conditions.append(_TABLE.c.parent_id == filters.parent)
        where = and_(*conditions)

        total = self._session.execute(
            select(func.count()).select_from(_TABLE).where(where)
        ).scalar_one()
        rows = self._session.execute(
            select(*_COLUMNS)
            .where(where)
            # Alphabetical like a file browser; id breaks ties between names
            # that differ only in case, so pages never overlap.
            .order_by(func.lower(_TABLE.c.name), _TABLE.c.id)
            .limit(page.page_size)
            .offset(page.offset)
        ).mappings()
        return Page.of((_record(row) for row in rows), request=page, total=total)

    def path(self, scope: Scope, folder_id: uuid.UUID) -> list[FolderRecord] | None:
        """Breadcrumb from the root down to the folder, or ``None`` when the
        folder is not active in this account."""
        target = self.get(scope, folder_id)
        if target is None:
            return None
        ids = self._ancestor_ids(scope, folder_id)
        rows = self._session.execute(
            select(*_COLUMNS).where(_TABLE.c.account_id == scope.account_id, _TABLE.c.id.in_(ids))
        ).mappings()  # account filter: defence in depth (F-ISO-02)
        by_id = {row["id"]: _record(row) for row in rows}
        chain: list[FolderRecord] = []
        current: FolderRecord | None = target
        while current is not None:
            if len(chain) > len(by_id):  # only possible with corrupt data
                raise RuntimeError(f"folder cycle detected above {folder_id}")
            chain.append(current)
            current = by_id.get(current.parent_id) if current.parent_id else None
        chain.reverse()
        return chain

    # -- writes ---------------------------------------------------------

    def add(self, scope: Scope, data: NewFolder) -> FolderRecord:
        self._lock_tree(scope)
        require_active_member(self._session, scope, data.owner_user_id)  # R2
        if data.parent_id is not None:
            self._require_active(scope, data.parent_id)
        record = self._write_one(
            insert(_TABLE)
            .values(
                id=uuid.uuid4(),
                account_id=scope.account_id,
                owner_user_id=data.owner_user_id,
                parent_id=data.parent_id,
                name=data.name,
            )
            .returning(*_COLUMNS)
        )
        if record is None:  # an INSERT ... RETURNING always yields its row
            raise RuntimeError("INSERT returned no row")
        return record

    def rename(self, scope: Scope, folder_id: uuid.UUID, *, name: str) -> FolderRecord | None:
        """Last write wins: the provisional schema has no folder ``version``."""
        return self._write_one(
            update(_TABLE)
            .where(self._in_scope(scope, folder_id), _TABLE.c.trashed_at.is_(None))
            .values(name=name, updated_at=func.now())
            .returning(*_COLUMNS)
        )

    def move(
        self, scope: Scope, folder_id: uuid.UUID, *, target_parent_id: uuid.UUID | None
    ) -> FolderRecord | None:
        """Re-parent an active folder (``None`` target = the root).

        Returns ``None`` when the folder is not active in this account. Raises
        ``ResourceNotFound("folder")`` for a missing, foreign or trashed target
        and ``Conflict(reason="cycle")`` for the folder itself or a descendant.
        """
        self._lock_tree(scope)
        current = self.get(scope, folder_id)
        if current is None:
            return None
        if target_parent_id is not None:
            self._require_active(scope, target_parent_id)
            if folder_id in self._ancestor_ids(scope, target_parent_id):
                raise _cycle()
        if current.parent_id == target_parent_id:
            return current  # already there: no write, no timestamp change
        return self._write_one(
            update(_TABLE)
            .where(self._in_scope(scope, folder_id), _TABLE.c.trashed_at.is_(None))
            .values(parent_id=target_parent_id, updated_at=func.now())
            .returning(*_COLUMNS)
        )

    def trash(self, scope: Scope, folder_id: uuid.UUID) -> FolderRecord | None:
        """Trash the folder with its active sub-folders and documents.
        Idempotent: an already trashed folder is returned unchanged."""
        self._lock_tree(scope)
        current = self.get(scope, folder_id, include_trashed=True)
        if current is None or current.trashed_at is not None:
            return current
        subtree = self._subtree_ids(scope, folder_id)

        def work() -> None:
            # Folders first: their row locks wait for any document insert that
            # holds FOR SHARE on one of them, so the next statement's fresh
            # snapshot also sees those documents.
            self._session.execute(
                update(_TABLE)
                .where(
                    _TABLE.c.account_id == scope.account_id,
                    _TABLE.c.id.in_(subtree),
                    _TABLE.c.trashed_at.is_(None),
                )
                .values(trashed_at=func.now(), updated_at=func.now())
            )
            self._session.execute(
                update(_DOCUMENTS)
                .where(
                    _DOCUMENTS.c.account_id == scope.account_id,
                    _DOCUMENTS.c.folder_id.in_(subtree),
                    _DOCUMENTS.c.trashed_at.is_(None),
                )
                .values(
                    trashed_at=func.now(),
                    version=_DOCUMENTS.c.version + 1,
                    updated_at=func.now(),
                )
            )

        self._guarded(work)
        return self.get(scope, folder_id, include_trashed=True)

    def restore(self, scope: Scope, folder_id: uuid.UUID) -> FolderRecord | None:
        """Restore the items trashed together with this folder. Idempotent.

        Raises ``Conflict`` (``reason="parent_trashed"``) while the parent is
        still in the trash, and ``Conflict`` (``field="name"``) if a restored
        folder or document clashes with an active one; then nothing is restored.
        """
        self._lock_tree(scope)
        current = self.get(scope, folder_id, include_trashed=True)
        if current is None or current.trashed_at is None:
            return current
        if current.parent_id is not None and self.get(scope, current.parent_id) is None:
            raise Conflict(
                "restore the parent folder first",
                details={"field": "parent_id", "reason": "parent_trashed"},
            )
        stamp = current.trashed_at
        subtree = self._subtree_ids(scope, folder_id)

        def work() -> None:
            self._session.execute(
                update(_TABLE)
                .where(
                    _TABLE.c.account_id == scope.account_id,
                    _TABLE.c.id.in_(subtree),
                    _TABLE.c.trashed_at == stamp,
                )
                .values(trashed_at=None, updated_at=func.now())
            )
            self._session.execute(
                update(_DOCUMENTS)
                .where(
                    _DOCUMENTS.c.account_id == scope.account_id,
                    _DOCUMENTS.c.folder_id.in_(subtree),
                    _DOCUMENTS.c.trashed_at == stamp,
                )
                .values(trashed_at=None, version=_DOCUMENTS.c.version + 1, updated_at=func.now())
            )

        self._guarded(work)
        return self.get(scope, folder_id)
