"""What the routes need for each request: services, the signed-in person, paging."""

from __future__ import annotations

from collections.abc import Callable
from datetime import date
from typing import Annotated

from fastapi import Cookie, Depends, Header, Query, Request
from pydantic import BaseModel, ConfigDict

from app.modules.auth.context import RequestInfo, SignedIn, device_label
from app.services import Services
from app.shared.context import ActorContext
from app.shared.errors import PayloadTooLarge
from app.shared.pagination import PageRequest

SESSION_COOKIE = "smartocr_session"
MAX_PAGE_SIZE = 100


class ApiModel(BaseModel):
    """Request body. A field the API does not know is refused, not ignored."""

    model_config = ConfigDict(extra="forbid")


def get_services(request: Request) -> Services:
    return request.app.state.services


def get_request_info(request: Request, user_agent: Annotated[str | None, Header()] = None) -> RequestInfo:
    return RequestInfo(
        request_id=request.state.request_id,
        ip=request.client.host if request.client else None,
        device=device_label(user_agent),
    )


ServicesDep = Annotated[Services, Depends(get_services)]
RequestInfoDep = Annotated[RequestInfo, Depends(get_request_info)]


def get_signed_in(
    services: ServicesDep,
    info: RequestInfoDep,
    token: Annotated[str | None, Cookie(alias=SESSION_COOKIE)] = None,
) -> SignedIn:
    return services.auth.authenticate(token, info)


Who = Annotated[SignedIn, Depends(get_signed_in)]


def signed_in_or_key(scope: str) -> Callable[..., SignedIn]:
    """For routes that programs may call too, with a key that has ``scope``, sent as
    ``Authorization: Bearer <key>`` or ``X-API-Key: <key>``."""

    def resolve(
        request: Request,
        services: ServicesDep,
        info: RequestInfoDep,
        token: Annotated[str | None, Cookie(alias=SESSION_COOKIE)] = None,
        api_key: Annotated[str | None, Header(alias="X-API-Key", max_length=200)] = None,
        authorization: Annotated[str | None, Header(max_length=300)] = None,
    ) -> SignedIn:
        if api_key is None and authorization is not None:
            kind, _, value = authorization.partition(" ")
            api_key = value.strip() if kind.lower() == "bearer" else ""  # "" is refused as a wrong key
        if api_key is None:
            return services.auth.authenticate(token, info)
        call = services.keys.accept_call(
            api_key, scope, info, method=request.method, endpoint=request.scope["route"].path
        )
        request.state.api_call = call  # the middleware adds the status and the duration
        return call.who

    return resolve


def get_actor(who: Who) -> ActorContext:
    return who.actor()


#: The signed-in person inside their workspace; 403 for somebody without one.
Actor = Annotated[ActorContext, Depends(get_actor)]

Reauth = Annotated[str | None, Header(alias="X-Reauth-Token")]


def get_page(
    page: Annotated[int, Query(ge=1)] = 1,
    page_size: Annotated[int, Query(ge=1, le=MAX_PAGE_SIZE)] = 25,
) -> PageRequest:
    return PageRequest(page=page, page_size=page_size, max_page_size=MAX_PAGE_SIZE)


Paging = Annotated[PageRequest, Depends(get_page)]

#: ``?from=2026-12-01&to=2026-12-31``, both days included.
FromDay = Annotated[date | None, Query(alias="from")]
ToDay = Annotated[date | None, Query(alias="to")]


def present(body: dict) -> dict:
    """Leave out what is not known yet; the frontend's optional fields are never null."""
    return {key: value for key, value in body.items() if value is not None}


def page_body(page, to_item) -> dict:
    return {
        "items": [to_item(item) for item in page.items],
        "page": page.page,
        "page_size": page.page_size,
        "total": page.total,
    }


async def read_body(request: Request, limit: int) -> bytes:
    """Stops as soon as the body is too large, whatever Content-Length says."""
    data = bytearray()
    async for chunk in request.stream():
        data += chunk
        if len(data) > limit:
            raise PayloadTooLarge(f"The file is larger than {limit // (1024 * 1024)} MB.")
    return bytes(data)
