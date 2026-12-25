"""/admin: the platform administration portal. Every route needs a platform role."""

from __future__ import annotations

import uuid
from typing import Literal

from fastapi import APIRouter

from app.api.auth import Short
from app.api.deps import ApiModel, Paging, ServicesDep, Who, page_body
from app.api.workspace import audit_body
from app.modules.users.platform_service import PlatformUserView

router = APIRouter(prefix="/admin", tags=["platform administration"])


class UserBody(ApiModel):
    name: Short
    position: Short | None = None


class UserStatusBody(ApiModel):
    status: Literal["active", "suspended"]
    reason: Short | None = None


class PlatformRoleBody(ApiModel):
    platform_role: Literal["super_admin", "admin"] | None


def user_body(view: PlatformUserView) -> dict:
    user = view.user
    return {
        "id": user.id,
        "name": user.display_name,
        "email": user.email,
        "position": user.position,
        "platform_role": user.platform_role,
        "status": view.status,
        "created_at": user.created_at,
        "last_login_at": user.last_login_at,
        "memberships": [
            {
                "workspace_id": item.account_id,
                "workspace_name": item.account_name,
                "role": item.role,
                "disabled": item.status == "disabled",
            }
            for item in view.memberships
        ],
    }


@router.get("/users")
def list_users(who: Who, page: Paging, services: ServicesDep, q: str | None = None) -> dict:
    return page_body(services.platform_users.list_users(who, page, q=q), user_body)


@router.get("/users/{user_id}")
def get_user(user_id: uuid.UUID, who: Who, services: ServicesDep) -> dict:
    return user_body(services.platform_users.get_user(who, user_id))


@router.patch("/users/{user_id}")
def update_user(user_id: uuid.UUID, body: UserBody, who: Who, services: ServicesDep) -> dict:
    return user_body(services.platform_users.update_user(who, user_id, name=body.name, position=body.position))


@router.put("/users/{user_id}/status")
def set_user_status(user_id: uuid.UUID, body: UserStatusBody, who: Who, services: ServicesDep) -> dict:
    return user_body(services.platform_users.set_suspended(who, user_id, body.status == "suspended"))


@router.put("/users/{user_id}/platform-role")
def set_platform_role(user_id: uuid.UUID, body: PlatformRoleBody, who: Who, services: ServicesDep) -> dict:
    return user_body(services.platform_users.set_platform_role(who, user_id, body.platform_role))


@router.get("/audit-logs")
def list_audit_logs(
    who: Who, page: Paging, services: ServicesDep,
    scope: Literal["platform", "workspace"] | None = None,
    workspace_id: uuid.UUID | None = None, action: str | None = None,
) -> dict:
    return page_body(
        services.platform_users.audit_log(who, page, scope=scope, account_id=workspace_id, action=action),
        audit_body,
    )
