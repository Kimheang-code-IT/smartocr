"""The person's workspaces, and members, roles, settings and audit log of the open one."""

from __future__ import annotations

import uuid
from typing import Any, Literal

from fastapi import APIRouter

from app.api.auth import Short
from app.api.deps import ApiModel, Paging, ServicesDep, Who, page_body
from app.modules.audit.models import AuditEvent
from app.modules.settings.service import Stored
from app.modules.users.member_service import MemberView, RoleView
from app.modules.users.workspace_service import WorkspaceView
from app.shared.errors import ValidationFailed
from app.shared.pagination import Page

router = APIRouter(tags=["workspace"])

RoleKey = Literal["owner", "member", "viewer"]


class InviteBody(ApiModel):
    name: Short
    email: Short
    role: RoleKey
    position: Short | None = None


class MemberPatch(ApiModel):
    """One change at a time: the role, or whether the person is disabled."""

    role: RoleKey | None = None
    disabled: bool | None = None


class RolePermissionsBody(ApiModel):
    permissions: list[Any]


class WorkspaceBody(ApiModel):
    name: Short


class SettingBody(ApiModel):
    value: Any
    #: The version that was read before the change; null when nothing was stored.
    version: int | None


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


def workspace_body(view: WorkspaceView) -> dict:
    return {"id": view.id, "name": view.name, "role": view.role}


def setting_body(stored: Stored) -> dict:
    value, version = stored
    return {"value": value, "version": version}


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


@router.patch("/members/{user_id}")
def change_member(user_id: uuid.UUID, body: MemberPatch, who: Who, services: ServicesDep) -> dict:
    if (body.role is None) == (body.disabled is None):
        raise ValidationFailed("Change the role or the status, one at a time.", details={"field": "role"})
    if body.role is not None:
        return member_body(services.members.change_role(who, user_id, body.role))
    return member_body(services.members.set_disabled(who, user_id, body.disabled))


@router.delete("/members/{user_id}", status_code=204)
def remove_member(user_id: uuid.UUID, who: Who, services: ServicesDep) -> None:
    services.members.remove(who, user_id)


@router.get("/roles")
def list_roles(who: Who, page: Paging, services: ServicesDep) -> dict:
    roles = services.members.list_roles(who)
    shown = roles[page.offset : page.offset + page.page_size]
    return page_body(Page.of(shown, request=page, total=len(roles)), role_body)


@router.put("/roles/{role_id}")
def update_role(role_id: uuid.UUID, body: RolePermissionsBody, who: Who, services: ServicesDep) -> dict:
    """Refused for the standard roles, and there are no other roles yet."""
    services.members.refuse_role_change(who, role_id)


@router.get("/audit-logs")
def list_audit_logs(who: Who, page: Paging, services: ServicesDep) -> dict:
    return page_body(services.members.audit_log(who, page), audit_body)


@router.get("/workspaces")
def list_workspaces(who: Who, page: Paging, services: ServicesDep) -> dict:
    return page_body(services.workspaces.list(who, page), workspace_body)


@router.post("/workspaces", status_code=201)
def create_workspace(body: WorkspaceBody, who: Who, services: ServicesDep) -> dict:
    return workspace_body(services.workspaces.create(who, body.name))


@router.get("/workspace-settings/{name}")
def get_workspace_setting(name: str, who: Who, services: ServicesDep) -> dict:
    return setting_body(services.settings.workspace(who, name))


@router.put("/workspace-settings/{name}")
def save_workspace_setting(name: str, body: SettingBody, who: Who, services: ServicesDep) -> dict:
    return setting_body(services.settings.save_workspace(who, name, body.value, body.version))


@router.get("/platform-settings/{name}")
def get_platform_setting(name: str, who: Who, services: ServicesDep) -> dict:
    return setting_body(services.settings.platform(who, name))


@router.put("/platform-settings/{name}")
def save_platform_setting(name: str, body: SettingBody, who: Who, services: ServicesDep) -> dict:
    return setting_body(services.settings.save_platform(who, name, body.value, body.version))
