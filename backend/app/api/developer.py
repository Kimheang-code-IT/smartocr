"""API keys and API usage (DEC-33)."""

from __future__ import annotations

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends

from app.api.auth import Short
from app.api.deps import ApiModel, FromDay, Paging, ServicesDep, ToDay, Who, page_body, signed_in_or_key
from app.modules.auth.context import SignedIn
from app.modules.developer_api.key_service import CreatedKey
from app.modules.developer_api.models import ApiKey, UsageEvent

router = APIRouter(tags=["developer"])
UsageReader = Annotated[SignedIn, Depends(signed_in_or_key("usage:read"))]


class KeyBody(ApiModel):
    label: Short


def key_body(key: ApiKey) -> dict:
    return {
        "id": key.id,
        "label": key.label,
        "prefix": key.prefix,
        "scopes": key.scopes,
        "status": "revoked" if key.revoked_at else "active",
        "created_at": key.created_at,
        "last_used_at": key.last_used_at,
    }


def created_body(created: CreatedKey) -> dict:
    """``one_time_secret`` is in this answer only. It cannot be read again."""
    return {"summary": key_body(created.key), "one_time_secret": created.secret}


def event_body(event: UsageEvent) -> dict:
    return {
        "id": event.id,
        "at": event.at,
        "api_key_id": event.api_key_id,
        "method": event.method,
        "endpoint": event.endpoint,
        "response_status": event.response_status,
        "latency_ms": event.latency_ms,
    }


@router.get("/keys")
def list_keys(who: Who, page: Paging, services: ServicesDep) -> dict:
    return page_body(services.keys.list(who, page), key_body)


@router.post("/keys", status_code=201)
def create_key(body: KeyBody, who: Who, services: ServicesDep) -> dict:
    return created_body(services.keys.create(who, body.label))


@router.post("/keys/{key_id}/rotate", status_code=201)
def rotate_key(key_id: uuid.UUID, who: Who, services: ServicesDep) -> dict:
    return created_body(services.keys.rotate(who, key_id))


@router.delete("/keys/{key_id}", status_code=204)
def revoke_key(key_id: uuid.UUID, who: Who, services: ServicesDep) -> None:
    services.keys.revoke(who, key_id)


@router.get("/usage")
def usage(
    who: UsageReader, services: ServicesDep, first: FromDay = None, last: ToDay = None
) -> dict:
    summary = services.keys.usage(who, first=first, last=last)
    return {
        "total_requests": summary.total,
        "ok_requests": summary.total - summary.errors,
        "error_requests": summary.errors,
        "quota_limit": summary.quota_limit,
        "quota_used": summary.quota_used,
        "by_day": [{"date": day, "requests": n, "errors": errors} for day, n, errors in summary.by_day],
        "by_endpoint": [{"endpoint": endpoint, "requests": n} for endpoint, n in summary.by_endpoint],
        "caption": "Requests made with an API key. Days are UTC.",
    }


@router.get("/usage/events")
def usage_events(who: Who, page: Paging, services: ServicesDep) -> dict:
    return page_body(services.keys.events(who, page), event_body)
