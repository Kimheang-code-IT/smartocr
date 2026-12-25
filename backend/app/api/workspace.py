"""Members, roles and audit log of the signed-in person's own workspace."""

from __future__ import annotations

import uuid
from typing import Literal

from fastapi import APIRouter

from app.api.auth import Short
from app.api.deps import ApiModel, Paging, ServicesDep, Who, page_body
from app.modules.audit.models import AuditEvent
from app.modules.users.member_service import MemberView, RoleView

router = APIRouter(prefix="/workspace", tags=["workspace"])

RoleKey = Literal["owner", "member", "viewer"]


class InviteBody(ApiModel):
    name: Short
    email: Short
    role: RoleKey
    position: Short | None = None


class RoleBody(ApiModel):
    role: RoleKey


class MemberStatusBody(ApiModel):
    disabled: bool


def member_body(view: MemberView) -> dict:
    user = view.user
    return {
        "id": user.id,
        "name": user.display_name,
        "email": user.email,
        "position": user.position,
        "role": view.role,
        "platform_role": user.platform_role,
        "status": view.status,
        "disabled": view.disabled,
        "created_at": user.created_at,
        "last_login_at": user.last_login_at,
    }


def role_body(view: RoleView) -> dict:
    role = view.role
    return {
        "id": role.id,
        "key": role.key,
        "name": role.name,
        "description": role.description or "",
        "system": role.is_system,
        "permissions": [
            {"role": role.name, "doctype": resource, "actions": actions}
            for resource, actions in view.permissions.items()
        ],
    }


def audit_body(event: AuditEvent) -> dict:
    """The contract's ``AuditLogDto`` plus the fields that the audit screen shows."""
    return {
        "id": event.id,
        "at": event.at,
        "actor_id": event.actor_user_id,
        "actor_email": event.actor_email,
        "actor_name": event.actor_name,
        "action": event.action,
        "target_type": event.target_type,
        "target_id": event.target_id,
        "workspace_id": event.account_id,
        "scope": event.scope,
        "ip": event.ip,
        "request_id": event.request_id,
        "metadata": {"details": event.details},
        "details": event.details,
        "resource": event.resource,
        "severity": event.severity,
        "changes": event.changes or [],
    }


@router.get("/members")
def list_members(who: Who, page: Paging, services: ServicesDep) -> dict:
    return page_body(services.members.list_members(who, page), member_body)


@router.post("/members", status_code=201)
def invite_member(body: InviteBody, who: Who, services: ServicesDep) -> dict:
    return member_body(
        services.members.invite(who, name=body.name, email=body.email, role=body.role, position=body.position)
    )


@router.put("/members/{user_id}/role")
def change_member_role(user_id: uuid.UUID, body: RoleBody, who: Who, services: ServicesDep) -> dict:
    return member_body(services.members.change_role(who, user_id, body.role))


@router.put("/members/{user_id}/status")
def set_member_status(user_id: uuid.UUID, body: MemberStatusBody, who: Who, services: ServicesDep) -> dict:
    return member_body(services.members.set_disabled(who, user_id, body.disabled))


@router.delete("/members/{user_id}", status_code=204)
def remove_member(user_id: uuid.UUID, who: Who, services: ServicesDep) -> None:
    services.members.remove(who, user_id)


@router.get("/roles")
def list_roles(who: Who, services: ServicesDep) -> list[dict]:
    return [role_body(view) for view in services.members.list_roles(who)]


@router.get("/audit-logs")
def list_audit_logs(who: Who, page: Paging, services: ServicesDep) -> dict:
    return page_body(services.members.audit_log(who, page), audit_body)
