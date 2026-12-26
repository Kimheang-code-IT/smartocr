"""Folders and documents: ``/api/v1/folders`` and ``/api/v1/documents`` (DEC-33, DEC-35)."""

from __future__ import annotations

import io
import uuid
from collections.abc import Callable, Iterator
from datetime import date
from typing import Annotated, BinaryIO, Literal
from urllib.parse import quote

from fastapi import APIRouter, Cookie, Depends, Query, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import StreamingResponse
from pydantic import Field

from app.api.deps import SESSION_COOKIE, ApiModel, Paging, RequestInfoDep, ServicesDep, Who, page_body, present
from app.api.multipart import read_upload
from app.modules.documents.folder_repository import FolderRecord
from app.modules.documents.item_queries import Item, ItemFilters, ItemType, SortBy
from app.shared.errors import ValidationFailed
from app.shared.file_types import INLINE_TYPES

router = APIRouter(prefix="/documents", tags=["documents"])
folders = APIRouter(prefix="/folders", tags=["documents"])

OcrStatus = Literal["not_processed", "queued", "processing", "needs_review", "completed", "failed"]
Name = Annotated[str, Field(max_length=1000)]  # the exact rule is in the service
_CHUNK = 64 * 1024


class FolderBody(ApiModel):
    name: Name
    parent_id: uuid.UUID | None = None


class RenameBody(ApiModel):
    name: Name
    version: int | None = None


class IdsBody(ApiModel):
    ids: Annotated[list[uuid.UUID], Field(min_length=1, max_length=500)]


class MoveBody(IdsBody):
    target_folder_id: uuid.UUID | None = None


class CopyBody(ApiModel):
    target_folder_id: uuid.UUID | None = None


class CorrectionsBody(ApiModel):
    fields: dict[str, str | int | float | None]
    mark_reviewed: bool = False


def folder_body(folder: FolderRecord | Item) -> dict:
    return {
        "kind": "folder",
        "id": folder.id,
        "parent_id": folder.parent_id,
        "name": folder.name,
        "owner_id": folder.owner_user_id,
        "created_at": folder.created_at,
        "updated_at": folder.updated_at,
        "trashed_at": folder.trashed_at,
    }


def get_item_body(request: Request, who: Who, services: ServicesDep) -> Callable[[Item], dict]:
    """Shows an item to this person. A file gets its own short-lived link."""
    base = str(request.base_url).rstrip("/")

    def body(item: Item) -> dict:
        if item.kind == "folder":
            return folder_body(item)
        token = services.items.content_link(who.account_id, item.id)
        return file_body(item, f"{base}/api/v1/documents/{item.id}/content?token={token}")

    return body


ItemBody = Annotated[Callable[[Item], dict], Depends(get_item_body)]


def file_body(item: Item, preview_url: str) -> dict:
    fields = item.extracted_fields
    body = {
        **folder_body(item),
        "kind": "file",
        "mime_type": item.mime_type,
        "size_bytes": item.size_bytes,
        "source": item.source,
        "category": item.category,
        "ocr_status": item.ocr_status,
        "page_count": item.page_count,
        "version": item.version,
        "preview_url": preview_url,
        "extracted_text": item.text,
        "extracted_fields": fields,
        # Complete, so the screen can compare the two field by field.
        "corrected_fields": {**fields, **item.corrections} if fields and item.corrections else None,
    }
    return {**present(body), "parent_id": item.parent_id, "trashed_at": item.trashed_at}


@router.get("")
def list_items(
    who: Who,
    page: Paging,
    services: ServicesDep,
    show: ItemBody,
    parent_id: uuid.UUID | None = None,
    include_trashed: bool = False,
    search: Annotated[str, Query(max_length=200)] = "",
    type: ItemType | None = None,
    ocr_status: OcrStatus | None = None,
    source: Literal["upload", "demo", "api"] | None = None,
    owner_id: uuid.UUID | None = None,
    category: Annotated[str | None, Query(max_length=50)] = None,
    modified_from: date | None = None,
    modified_to: date | None = None,
    sort_by: Literal["name", "updatedAt", "sizeBytes", "category"] = "name",
    sort_direction: Literal["asc", "desc"] = "asc",
) -> dict:
    """One folder, or with ``search`` everything under it. ``include_trashed`` shows the
    trash instead (the name is the frontend's)."""
    columns: dict[str, SortBy] = {"updatedAt": "updated_at", "sizeBytes": "size_bytes"}
    filters = ItemFilters(
        parent_id=parent_id, trashed=include_trashed, search=search, type=type, ocr_status=ocr_status, source=source,
        owner_id=owner_id, category=category, modified_from=modified_from, modified_to=modified_to,
        sort_by=columns.get(sort_by, sort_by), descending=sort_direction == "desc",
    )
    return page_body(services.items.list(who, page, filters), show)


@router.get("/search")
def search_documents(
    who: Who, page: Paging, services: ServicesDep, show: ItemBody, q: Annotated[str, Query(max_length=200)] = ""
) -> dict:
    """Files in every folder, newest change first. An empty search gives the newest files."""
    found = services.items.list(
        who, page, ItemFilters(everywhere=True, files_only=True, search=q, sort_by="updated_at", descending=True),
    )
    return page_body(found, show)


@folders.get("")
def list_folders(who: Who, page: Paging, services: ServicesDep) -> dict:
    """Every active folder, for folder pickers."""
    return page_body(services.items.list(who, page, ItemFilters(everywhere=True, type="folder")), folder_body)


@folders.post("", status_code=201)
def create_folder(body: FolderBody, who: Who, services: ServicesDep) -> dict:
    return folder_body(services.items.create_folder(who, name=body.name, parent_id=body.parent_id))


@folders.get("/{folder_id}/path")
def folder_path(folder_id: uuid.UUID, who: Who, services: ServicesDep) -> list[dict]:
    return [folder_body(folder) for folder in services.items.path(who, folder_id)]


@router.post("", status_code=201)
async def upload_document(
    request: Request,
    who: Who,
    services: ServicesDep,
    show: ItemBody,
) -> dict:
    """Multipart: ``file`` and ``parent_id``. The file's real type is detected from its bytes."""
    upload = await read_upload(request)
    try:
        parent_id = uuid.UUID(upload.fields["parent_id"]) if upload.fields.get("parent_id") else None
    except ValueError:
        raise ValidationFailed("Choose a folder.", details={"field": "parent_id"}) from None
    item = await run_in_threadpool(
        services.items.upload, who, io.BytesIO(upload.data), name=upload.name, parent_id=parent_id
    )
    return show(item)


@router.post("/move", status_code=204)
def move_items(body: MoveBody, who: Who, services: ServicesDep) -> None:
    services.items.move(who, body.ids, parent_id=body.target_folder_id)


@router.post("/trash", status_code=204)
def trash_items(body: IdsBody, who: Who, services: ServicesDep) -> None:
    services.items.trash(who, body.ids)


@router.post("/restore", status_code=204)
def restore_items(body: IdsBody, who: Who, services: ServicesDep) -> None:
    services.items.restore(who, body.ids)


@router.post("/delete-forever", status_code=204)
def delete_items(body: IdsBody, who: Who, services: ServicesDep) -> None:
    services.items.purge(who, body.ids)


@router.post("/empty-trash", status_code=204)
def empty_trash(who: Who, services: ServicesDep) -> None:
    services.items.empty_trash(who)


@router.get("/{item_id}")
def get_item(item_id: uuid.UUID, who: Who, services: ServicesDep, show: ItemBody) -> dict:
    return show(services.items.get(who, item_id))


@router.patch("/{item_id}")
def rename_item(item_id: uuid.UUID, body: RenameBody, who: Who, services: ServicesDep, show: ItemBody) -> dict:
    return show(services.items.rename(who, item_id, name=body.name, version=body.version))


@router.post("/{item_id}/copy", status_code=201)
def copy_item(item_id: uuid.UUID, body: CopyBody, who: Who, services: ServicesDep, show: ItemBody) -> dict:
    return show(services.items.copy(who, item_id, parent_id=body.target_folder_id))


@router.put("/{document_id}/extraction")
def save_corrections(
    document_id: uuid.UUID, body: CorrectionsBody, who: Who, services: ServicesDep, show: ItemBody
) -> dict:
    """Corrections by field, or ``text`` for the whole document. The OCR result never changes."""
    return show(
        services.items.save_corrections(who, document_id, body.fields, reviewed=body.mark_reviewed)
    )


@router.get("/{document_id}/content")
def document_content(
    document_id: uuid.UUID,
    services: ServicesDep,
    info: RequestInfoDep,
    session: Annotated[str | None, Cookie(alias=SESSION_COOKIE)] = None,
    token: Annotated[str | None, Query(max_length=200)] = None,
) -> StreamingResponse:
    """The original file, for the preview and for downloads. ``token`` comes from the
    ``preview_url`` of the document; without it, the person must be signed in."""
    if token is not None:
        document, stream = services.items.open_link(token, document_id)
    else:
        document, stream = services.items.open_content(services.auth.authenticate(session, info), document_id)
    shown = "inline" if document.mime_type in INLINE_TYPES else "attachment"
    return StreamingResponse(
        _chunks(stream),
        media_type=document.mime_type,
        headers={
            "content-length": str(document.size_bytes),
            "content-disposition": f"{shown}; filename*=UTF-8''{quote(document.name, safe='')}",
            "cache-control": "private, no-store",
            # Nothing in a stored file may run at this address. The PDF viewer needs its own scripts.
            **({} if document.mime_type == "application/pdf" else {"content-security-policy": "sandbox; default-src 'none'"}),
        },
    )


def _chunks(stream: BinaryIO) -> Iterator[bytes]:
    with stream:
        while chunk := stream.read(_CHUNK):
            yield chunk
