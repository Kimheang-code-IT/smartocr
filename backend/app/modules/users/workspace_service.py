"""The workspaces of one person: list, create, and choose the open one (DEC-35)."""

from __future__ import annotations

import uuid
from collections.abc import Callable
from dataclasses import dataclass

from sqlalchemy import func, select

from app.db.uow import UnitOfWork
from app.modules.audit.recorder import record_audit
from app.modules.auth.context import SignedIn
from app.modules.auth.models import UserSession
from app.modules.users import validation as v
from app.modules.users.models import Account, Membership, Role, User
from app.modules.users.roles import add_workspace
from app.shared.errors import Conflict, ResourceNotFound
from app.shared.pagination import Page, PageRequest

MAX_NAME = 60


@dataclass(frozen=True, slots=True)
class WorkspaceView:
    id: uuid.UUID
    name: str
    role: str


class WorkspaceService:
    def __init__(self, *, uow_factory: Callable[[], UnitOfWork]) -> None:
        self._uow_factory = uow_factory

    def list(self, who: SignedIn, page: PageRequest) -> Page[WorkspaceView]:
        with self._uow_factory() as uow:
            query = _own_workspaces(who.user_id)
            total = uow.session.scalar(select(func.count()).select_from(query.subquery())) or 0
            rows = uow.session.execute(
                query.order_by(Membership.created_at, Account.id).limit(page.page_size).offset(page.offset)
            )
            return Page.of((WorkspaceView(*row) for row in rows), request=page, total=total)

    def create(self, who: SignedIn, name: str) -> WorkspaceView:
        """The person becomes its owner. It is not opened."""
        name = name.strip()
        if not name:
            raise v.invalid("name", "Enter a workspace name.")
        if len(name) > MAX_NAME or any(ord(char) < 32 for char in name):
            raise v.invalid("name", f"Use {MAX_NAME} characters or fewer.")
        with self._uow_factory() as uow:
            session = uow.session
            # Locked, so that a double click cannot create the same workspace twice.
            session.execute(select(User.id).where(User.id == who.user_id).with_for_update())
            if session.scalar(_own_workspaces(who.user_id).where(func.lower(Account.name) == name.lower()).limit(1)):
                raise Conflict(
                    "You already have a workspace with this name.", details={"reason": "duplicate_name"}
                )
            account_id = add_workspace(session, who.user_id, name)
            record_audit(
                session, actor_user_id=who.user_id, account_id=account_id, action="Create",
                target_type="Workspace", target_id=account_id, resource=name, details=f'Workspace "{name}" created',
                request_id=who.request.request_id, ip=who.request.ip,
            )
            return WorkspaceView(account_id, name, "owner")

    def open(self, who: SignedIn, workspace_id: uuid.UUID) -> None:
        """This browser session works in that workspace from now on."""
        with self._uow_factory() as uow:
            session = uow.session
            if session.execute(_own_workspaces(who.user_id).where(Account.id == workspace_id)).first() is None:
                raise ResourceNotFound("workspace")
            session.get_one(UserSession, who.session_id).active_account_id = workspace_id


def _own_workspaces(user_id: uuid.UUID):
    return (
        select(Account.id, Account.name, Role.key)
        .join(Membership, Membership.account_id == Account.id)
        .join(Role, Role.id == Membership.role_id)
        .where(Membership.user_id == user_id, Membership.status == "active")
    )
