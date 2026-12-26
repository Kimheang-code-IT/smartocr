"""Workspace roles and the rules for changing people's access (DEC-33).

The rules and messages are the ones of the frontend's ``lib/permissions.ts``: the
browser uses them to grey out buttons, this file enforces them. Every function
returns ``None`` when the action is allowed, or the reason it is not.

Note for Kimheang: the approved design decisions name the workspace roles Owner,
Developer and Member; the frontend uses owner, member and viewer. This follows
the frontend until the names are reconciled (DEC-33).
"""

from __future__ import annotations

import uuid
from dataclasses import dataclass

from sqlalchemy.orm import Session

from app.modules.users.models import Account, Membership, Role, RolePermission

WORKSPACE_ROLES = ("owner", "member", "viewer")

#: key -> (name, description, {resource: actions}); the frontend's role matrix.
ROLE_TEMPLATES: dict[str, tuple[str, str, dict[str, tuple[str, ...]]]] = {
    "owner": (
        "Owner",
        "Full administrative control over the workspace.",
        {
            "Document": ("view", "create", "edit", "delete", "archive"),
            "Folder": ("view", "create", "edit", "delete", "archive"),
            "OCR Job": ("view", "create", "edit", "delete"),
            "API Key": ("view", "create", "edit", "delete"),
            "User": ("view", "create", "edit", "delete"),
            "Role": ("view", "create", "edit", "delete"),
            "Audit Log": ("view",),
        },
    ),
    "member": (
        "Member",
        "Works with documents and OCR jobs; no workspace administration.",
        {
            "Document": ("view", "create", "edit"),
            "Folder": ("view", "create", "edit"),
            "OCR Job": ("view", "create", "edit"),
            "API Key": ("view",),
            "User": ("view",),
        },
    ),
    "viewer": (
        "Viewer",
        "Read-only access for reviewers and auditors.",
        {"Document": ("view",), "Folder": ("view",), "OCR Job": ("view",)},
    ),
}


def create_workspace_roles(session: Session, account_id: uuid.UUID) -> dict[str, uuid.UUID]:
    """Add the three standard roles to a new workspace. Returns key -> role id."""
    ids: dict[str, uuid.UUID] = {}
    for key, (name, description, permissions) in ROLE_TEMPLATES.items():
        role = Role(account_id=account_id, key=key, name=name, description=description, is_system=True)
        session.add(role)
        session.flush()
        ids[key] = role.id
        session.add_all(
            RolePermission(role_id=role.id, resource_type=resource, action=action)
            for resource, actions in permissions.items()
            for action in actions
        )
    session.flush()
    return ids


def add_workspace(session: Session, owner_id: uuid.UUID, name: str) -> uuid.UUID:
    """A new workspace with the standard roles and its first owner."""
    account = Account(name=name)
    session.add(account)
    session.flush()
    roles = create_workspace_roles(session, account.id)
    session.add(Membership(user_id=owner_id, account_id=account.id, role_id=roles["owner"]))
    session.flush()
    return account.id


@dataclass(frozen=True, slots=True)
class Person:
    """What the rules need to know about somebody."""

    id: uuid.UUID
    role: str | None = None
    platform_role: str | None = None
    disabled: bool = False


def member_change_denial(
    actor: Person, target: Person | None, action: str, *, active_owners: int, next_role: str | None = None
) -> str | None:
    """``action``: invite, change_role, disable, enable or remove."""
    if actor.disabled or actor.role != "owner":
        return "Only workspace owners can manage members."
    if action == "invite":
        return None
    if target is None:
        return "User was not found."
    if actor.id == target.id:
        return "You can't change your own access."
    if target.platform_role:
        return "Platform administrator accounts are managed from the admin portal."
    last_owner = target.role == "owner" and not target.disabled and active_owners <= 1
    if action == "change_role" and last_owner and next_role != "owner":
        return "The workspace needs at least one owner."
    if action == "disable":
        if target.disabled:
            return "This member is already disabled."
        if last_owner:
            return "The last active owner can't be disabled."
    if action == "enable" and not target.disabled:
        return "This member already has access."
    if action == "remove" and target.role == "owner":
        return "Change an owner's role before removing them."
    return None


def platform_change_denial(
    actor: Person, target: Person, action: str, *, active_super_admins: int, next_role: str | None = None
) -> str | None:
    """``action``: edit, suspend, reactivate or set_role."""
    if actor.disabled or actor.platform_role not in ("super_admin", "admin"):
        return "You don't have access to platform administration."
    is_self = actor.id == target.id
    is_super = actor.platform_role == "super_admin"
    last_super = target.platform_role == "super_admin" and not target.disabled and active_super_admins <= 1
    if action == "edit":
        if not is_self and target.platform_role and not is_super:
            return "Only a super admin can edit another administrator."
    elif action == "suspend":
        if is_self:
            return "You can't suspend your own account."
        if target.disabled:
            return "This account is already suspended."
        if target.platform_role and not is_super:
            return "Only a super admin can suspend another administrator."
        if last_super:
            return "The last active super admin can't be suspended."
    elif action == "reactivate":
        if is_self:
            return "You can't change the status of your own account."
        if not target.disabled:
            return "This account is already active."
        if target.platform_role and not is_super:
            return "Only a super admin can reactivate another administrator."
    elif action == "set_role":
        if not is_super:
            return "Only a super admin can change platform roles."
        if is_self:
            return "You can't change your own platform role."
        if target.disabled and next_role:
            return "Reactivate the account before granting platform access."
        if last_super and next_role != "super_admin":
            return "The last super admin can't be demoted."
    else:
        raise ValueError(f"unknown action: {action!r}")
    return None
