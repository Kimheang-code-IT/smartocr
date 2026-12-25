"""What the routes need for each request: services, the signed-in person, paging."""

from __future__ import annotations

from typing import Annotated

from fastapi import Cookie, Depends, Header, Query, Request
from pydantic import BaseModel, ConfigDict

from app.modules.auth.context import RequestInfo, SignedIn, device_label
from app.services import Services
from app.shared.context import ActorContext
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


def page_body(page, to_item) -> dict:
    return {
        "items": [to_item(item) for item in page.items],
        "page": page.page,
        "page_size": page.page_size,
        "total": page.total,
    }
