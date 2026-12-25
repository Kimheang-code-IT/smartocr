"""Folders and documents: ``/api/v1/documents`` (DEC-33)."""

from __future__ import annotations

import io
import uuid
from collections.abc import Iterator
from datetime import date
from typing import Annotated, BinaryIO, Literal
from urllib.parse import quote

from fastapi import APIRouter, Query, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import StreamingResponse
from pydantic import Field

from app.api.deps import ApiModel, Paging, ServicesDep, Who, page_body
from app.modules.documents.folder_repository import FolderRecord
from app.modules.documents.item_queries import Item, ItemFilters, ItemType, SortBy
from app.shared.errors import PayloadTooLarge
from app.shared.pagination import PageRequest

router = APIRouter(prefix="/documents", tags=["documents"])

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
    parent_id: uuid.UUID | None = None


class CopyBody(ApiModel):
    parent_id: uuid.UUID | None = None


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


def item_body(item: Item) -> dict:
    if item.kind == "folder":
        return folder_body(item)
    fields = item.extracted_fields
    return {
        **folder_body(item),
        "kind": "file",
        "mime_type": item.mime_type,
        "size_bytes": item.size_bytes,
        "source": item.source,
        "category": item.category,
        "ocr_status": item.ocr_status,
        "page_count": item.page_count,
        "version": item.version,
        "content_path": f"/api/v1/documents/{item.id}/content",
        "extracted_text": item.text,
        "extracted_fields": fields,
        # Complete, so the screen can compare the two field by field.
        "corrected_fields": {**fields, **item.corrections} if fields and item.corrections else None,
    }


@router.get("")
def list_items(
    who: Who,
    page: Paging,
    services: ServicesDep,
    parent_id: uuid.UUID | None = None,
    trashed: bool = False,
    q: Annotated[str, Query(max_length=200)] = "",
    type: ItemType | None = None,
    ocr_status: OcrStatus | None = None,
    source: Literal["upload", "demo", "api"] | None = None,
    owner_id: uuid.UUID | None = None,
    category: Annotated[str | None, Query(max_length=50)] = None,
    modified_from: date | None = None,
    modified_to: date | None = None,
    sort: Literal["name", "updated_at", "size_bytes", "category"] = "name",
    direction: Literal["asc", "desc"] = "asc",
) -> dict:
    sort_by: SortBy = sort
    filters = ItemFilters(
        parent_id=parent_id, trashed=trashed, search=q, type=type, ocr_status=ocr_status, source=source,
        owner_id=owner_id, category=category, modified_from=modified_from, modified_to=modified_to,
        sort_by=sort_by, descending=direction == "desc",
    )
    return page_body(services.items.list(who, page, filters), item_body)


@router.get("/search")
def search_documents(
    who: Who,
    services: ServicesDep,
    q: Annotated[str, Query(max_length=200)] = "",
    limit: Annotated[int, Query(ge=1, le=100)] = 20,
) -> list[dict]:
    """Files in every folder, newest change first. An empty search gives the newest files."""
    found = services.items.list(
        who, PageRequest(page=1, page_size=limit, max_page_size=100),
        ItemFilters(everywhere=True, files_only=True, search=q, sort_by="updated_at", descending=True),
    )
    return [item_body(item) for item in found.items]


@router.get("/folders")
def list_folders(who: Who, page: Paging, services: ServicesDep) -> dict:
    """Every active folder, for folder pickers."""
    return page_body(services.items.list(who, page, ItemFilters(everywhere=True, type="folder")), item_body)


@router.post("/folders", status_code=201)
def create_folder(body: FolderBody, who: Who, services: ServicesDep) -> dict:
    return item_body(services.items.create_folder(who, name=body.name, parent_id=body.parent_id))


@router.get("/folders/{folder_id}/path")
def folder_path(folder_id: uuid.UUID, who: Who, services: ServicesDep) -> list[dict]:
    return [folder_body(folder) for folder in services.items.path(who, folder_id)]


@router.post("", status_code=201)
async def upload_document(
    request: Request,
    who: Who,
    services: ServicesDep,
    name: Annotated[str, Query(max_length=1000)],
    parent_id: uuid.UUID | None = None,
) -> dict:
    """The request body is the file itself. Its real type is detected from its bytes."""
    data = await _read_body(request, request.app.state.settings.upload_max_bytes)
    item = await run_in_threadpool(services.items.upload, who, io.BytesIO(data), name=name, parent_id=parent_id)
    return item_body(item)


async def _read_body(request: Request, limit: int) -> bytes:
    """Stop reading as soon as the file is too large, whatever Content-Length says."""
    data = bytearray()
    async for chunk in request.stream():
        data += chunk
        if len(data) > limit:
            raise PayloadTooLarge(f"The file is larger than {limit // (1024 * 1024)} MB.")
    return bytes(data)


@router.post("/move", status_code=204)
def move_items(body: MoveBody, who: Who, services: ServicesDep) -> None:
    services.items.move(who, body.ids, parent_id=body.parent_id)


@router.post("/trash", status_code=204)
def trash_items(body: IdsBody, who: Who, services: ServicesDep) -> None:
    services.items.trash(who, body.ids)


@router.post("/restore", status_code=204)
def restore_items(body: IdsBody, who: Who, services: ServicesDep) -> None:
    services.items.restore(who, body.ids)


@router.post("/delete-permanently", status_code=204)
def delete_items(body: IdsBody, who: Who, services: ServicesDep) -> None:
    services.items.purge(who, body.ids)


@router.get("/{item_id}")
def get_item(item_id: uuid.UUID, who: Who, services: ServicesDep) -> dict:
    return item_body(services.items.get(who, item_id))


@router.patch("/{item_id}")
def rename_item(item_id: uuid.UUID, body: RenameBody, who: Who, services: ServicesDep) -> dict:
    return item_body(services.items.rename(who, item_id, name=body.name, version=body.version))


@router.post("/{item_id}/copy", status_code=201)
def copy_item(item_id: uuid.UUID, body: CopyBody, who: Who, services: ServicesDep) -> dict:
    return item_body(services.items.copy(who, item_id, parent_id=body.parent_id))


@router.put("/{document_id}/corrections")
def save_corrections(document_id: uuid.UUID, body: CorrectionsBody, who: Who, services: ServicesDep) -> dict:
    return item_body(
        services.items.save_corrections(who, document_id, body.fields, reviewed=body.mark_reviewed)
    )


@router.get("/{document_id}/content")
def document_content(document_id: uuid.UUID, who: Who, services: ServicesDep) -> StreamingResponse:
    """The original file, for the preview and for downloads."""
    document, stream = services.items.open_content(who, document_id)
    return StreamingResponse(
        _chunks(stream),
        media_type=document.mime_type,
        headers={
            "content-length": str(document.size_bytes),
            "content-disposition": f"inline; filename*=UTF-8''{quote(document.name, safe='')}",
            "cache-control": "private, no-store",
        },
    )


def _chunks(stream: BinaryIO) -> Iterator[bytes]:
    with stream:
        while chunk := stream.read(_CHUNK):
            yield chunk
