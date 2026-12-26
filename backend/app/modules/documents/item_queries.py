"""Folders and documents as one list, the way the file browser shows them (DEC-33).

Read-only. The OCR status and the text are worked out from the jobs, with the same
rules as ``ocr/result_reader.py``: the status comes from the newest job, the text
from the newest completed job.
"""

from __future__ import annotations

import uuid
from collections.abc import Sequence
from dataclasses import dataclass, field, replace
from datetime import date, datetime, time, timedelta, timezone
from typing import Any, Literal

from sqlalchemy import Select, and_, case, exists, func, literal, null, or_, select, true, union_all
from sqlalchemy.orm import Session, aliased

from app.modules.documents.models import Document, Folder
from app.modules.ocr.models import ExtractionCorrection, OcrJob, PageResult
from app.shared.context import Scope
from app.shared.file_types import OCR_TYPES, SHEET_TYPES
from app.shared.pagination import Page, PageRequest

DEFAULT_CATEGORY = "other"
PAGE_JOINER = "\n\n"

ItemType = Literal["folder", "pdf", "image", "text", "spreadsheet"]
SortBy = Literal["name", "updated_at", "size_bytes", "category"]


@dataclass(frozen=True, slots=True)
class ItemFilters:
    parent_id: uuid.UUID | None = None
    trashed: bool = False
    #: ``True`` looks in every folder and ignores ``parent_id``.
    everywhere: bool = False
    files_only: bool = False
    ocr_can_read: bool = False
    search: str = ""
    type: ItemType | None = None
    ocr_status: str | None = None
    source: str | None = None
    owner_id: uuid.UUID | None = None
    category: str | None = None
    modified_from: date | None = None
    modified_to: date | None = None
    sort_by: SortBy = "name"
    descending: bool = False


@dataclass(frozen=True, slots=True)
class Item:
    kind: Literal["folder", "file"]
    id: uuid.UUID
    parent_id: uuid.UUID | None
    name: str
    owner_user_id: uuid.UUID
    created_at: datetime
    updated_at: datetime
    trashed_at: datetime | None
    # Only for files:
    mime_type: str | None = None
    size_bytes: int | None = None
    source: str | None = None
    category: str | None = None
    page_count: int | None = None
    version: int | None = None
    ocr_status: str | None = None
    text_job_id: uuid.UUID | None = None
    text_attempt: int | None = None
    pages: dict[int, str] = field(default_factory=dict)
    corrections: dict[str, Any] | None = None

    @property
    def text(self) -> str | None:
        return PAGE_JOINER.join(self.pages.values()) if self.pages else None

    @property
    def extracted_fields(self) -> dict[str, str] | None:
        """One field per page. The model's structured fields are not defined yet (D5)."""
        return {f"page_{number}": text for number, text in self.pages.items()} or None


def _job_of(document: type[Document], *extra):
    """The newest job of a document that also matches ``extra``."""
    return (
        select(OcrJob.id, OcrJob.status, OcrJob.attempt_count)
        .where(OcrJob.document_id == document.id, OcrJob.account_id == document.account_id, *extra)
        .order_by(OcrJob.created_at.desc(), OcrJob.id.desc())
        .limit(1)
        .lateral()
    )


def _all_items(scope: Scope):
    folders = select(
        literal("folder").label("kind"), Folder.id, Folder.parent_id, Folder.name, Folder.owner_user_id,
        Folder.created_at, Folder.updated_at, Folder.trashed_at,
        null().label("mime_type"), null().label("size_bytes"), null().label("source"),
        null().label("category"), null().label("page_count"), null().label("version"),
        null().label("ocr_status"), null().label("text_job_id"), null().label("text_attempt"),
    ).where(Folder.account_id == scope.account_id)

    newest = _job_of(Document)
    completed = _job_of(Document, OcrJob.status == "completed")
    # The same mapping as derive_status_from() in ocr/result_reader.py.
    status = case(
        (newest.c.status.is_(None), "not_processed"),
        (newest.c.status == "pending", "queued"),
        (and_(newest.c.status == "completed", Document.review_state == "pending"), "needs_review"),
        else_=newest.c.status,
    )
    files = (
        select(
            literal("file"), Document.id, Document.folder_id, Document.name, Document.owner_user_id,
            Document.created_at, Document.updated_at, Document.trashed_at,
            Document.mime_type, Document.size_bytes, Document.source,
            func.coalesce(Document.category, DEFAULT_CATEGORY), Document.page_count, Document.version,
            status, completed.c.id, completed.c.attempt_count,
        )
        .select_from(Document)
        .outerjoin(newest, true())
        .outerjoin(completed, true())
        .where(Document.account_id == scope.account_id)
    )
    return union_all(folders, files).subquery("items")


def _conditions(items, filters: ItemFilters) -> list:
    where = [items.c.trashed_at.is_not(None) if filters.trashed else items.c.trashed_at.is_(None)]
    searching = bool(filters.search.strip())
    if filters.everywhere or (searching and filters.parent_id is None):
        pass
    elif searching:  # a search also looks into the folders inside this one
        inside = select(Folder.id).where(Folder.id == filters.parent_id).cte("inside", recursive=True)
        inside = inside.union(select(Folder.id).where(Folder.parent_id == inside.c.id))
        where.append(items.c.parent_id.in_(select(inside.c.id)))
    elif filters.parent_id is not None:
        where.append(items.c.parent_id == filters.parent_id)
    elif filters.trashed:
        # The top level of the trash: everything that was trashed on its own, not
        # as part of its folder (those have the folder's trash time).
        parent = aliased(Folder)
        where.append(
            ~exists().where(parent.id == items.c.parent_id, parent.trashed_at == items.c.trashed_at)
        )
    else:
        where.append(items.c.parent_id.is_(None))

    if filters.files_only:
        where.append(items.c.kind == "file")
    if filters.ocr_can_read:
        where.append(items.c.mime_type.in_(OCR_TYPES))
    if filters.type == "folder":
        where.append(items.c.kind == "folder")
    elif filters.type == "pdf":
        where.append(items.c.mime_type == "application/pdf")
    elif filters.type == "image":
        where.append(items.c.mime_type.like("image/%"))
    elif filters.type == "spreadsheet":
        where.append(items.c.mime_type.in_(SHEET_TYPES))
    elif filters.type == "text":
        # Everything that has no filter of its own, as on the screen.
        where.append(and_(
            items.c.kind == "file", items.c.mime_type != "application/pdf",
            items.c.mime_type.not_like("image/%"), items.c.mime_type.not_in(SHEET_TYPES),
        ))
    for column, value in (
        (items.c.ocr_status, filters.ocr_status), (items.c.source, filters.source),
        (items.c.owner_user_id, filters.owner_id), (items.c.category, filters.category),
    ):
        if value is not None:
            where.append(column == value)
    if filters.modified_from:
        where.append(items.c.updated_at >= _midnight(filters.modified_from))
    if filters.modified_to:
        where.append(items.c.updated_at < _midnight(filters.modified_to + timedelta(days=1)))
    if needle := filters.search.strip().lower():
        # strpos, not LIKE: "%" and "_" in the search box are ordinary characters.
        in_text = exists().where(
            PageResult.job_id == items.c.text_job_id,
            PageResult.attempt_number == items.c.text_attempt,
            func.strpos(func.lower(_page_text()), needle) > 0,
        )
        where.append(
            or_(
                func.strpos(func.lower(items.c.name), needle) > 0,
                func.strpos(func.coalesce(items.c.category, ""), needle) > 0,
                in_text,
            )
        )
    return where


def _midnight(day: date) -> datetime:
    return datetime.combine(day, time.min, tzinfo=timezone.utc)


def _page_text():
    return func.coalesce(PageResult.normalized_text, PageResult.raw_text)


def _ordered(query: Select, items, filters: ItemFilters) -> Select:
    column = {
        "name": func.lower(items.c.name),
        "updated_at": items.c.updated_at,
        "size_bytes": func.coalesce(items.c.size_bytes, -1),
        "category": func.coalesce(items.c.category, ""),
    }[filters.sort_by]
    order = [column.desc() if filters.descending else column.asc()]
    if filters.sort_by == "name":
        order.insert(0, items.c.kind.desc())  # "folder" before "file"
    return query.order_by(*order, items.c.id)  # the id keeps pages stable


class ItemQueries:
    """Runs on the session of the caller's unit of work."""

    def __init__(self, session: Session) -> None:
        self._session = session

    def list(self, scope: Scope, page: PageRequest, filters: ItemFilters) -> Page[Item]:
        """A page after the last one gives the last page: rows may just have been deleted."""
        items = _all_items(scope)
        where = _conditions(items, filters)
        total = self._session.scalar(select(func.count()).select_from(items).where(*where)) or 0
        last_page = max(1, -(-total // page.page_size))
        if page.page > last_page:
            page = replace(page, page=last_page)
        rows = self._session.execute(
            _ordered(select(items).where(*where), items, filters).limit(page.page_size).offset(page.offset)
        ).mappings()
        return Page.of(self._with_text(scope, [Item(**row) for row in rows]), request=page, total=total)

    def get(self, scope: Scope, item_id: uuid.UUID) -> Item | None:
        """An item in or outside the trash."""
        items = _all_items(scope)
        row = self._session.execute(select(items).where(items.c.id == item_id)).mappings().one_or_none()
        return self._with_text(scope, [Item(**row)])[0] if row is not None else None

    def _with_text(self, scope: Scope, found: Sequence[Item]) -> list[Item]:
        jobs = [item.text_job_id for item in found if item.text_job_id is not None]
        if not jobs:
            return list(found)
        pages: dict[uuid.UUID, dict[int, str]] = {}
        for job_id, number, text in self._session.execute(
            select(PageResult.job_id, PageResult.page_number, _page_text())
            .join(OcrJob, and_(OcrJob.id == PageResult.job_id, OcrJob.attempt_count == PageResult.attempt_number))
            .where(PageResult.account_id == scope.account_id, PageResult.job_id.in_(jobs))
            .order_by(PageResult.page_number)
        ):
            pages.setdefault(job_id, {})[number] = text
        corrections = dict(
            self._session.execute(
                select(ExtractionCorrection.job_id, ExtractionCorrection.fields).where(
                    ExtractionCorrection.account_id == scope.account_id, ExtractionCorrection.job_id.in_(jobs)
                )
            ).all()
        )
        return [
            replace(item, pages=pages.get(item.text_job_id, {}), corrections=corrections.get(item.text_job_id))
            for item in found
        ]
