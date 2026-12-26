"""Platform administration: every user of the system (DEC-33).

Only for people with a platform role. Workspace owners do not have one. The rules
are in ``roles.platform_change_denial``.

Status: AI-drafted under ``DEC-33``; the owner's review is pending.
"""

from __future__ import annotations

import uuid
from collections.abc import Callable
from dataclasses import dataclass

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.db.uow import UnitOfWork
from app.modules.audit.models import AuditEvent
from app.modules.audit.recorder import change, list_audit, record_audit
from app.modules.auth.context import SignedIn
from app.modules.auth.models import UserSession
from app.modules.auth.service import revoke_sessions
from app.modules.developer_api.key_service import revoke_keys_of
from app.modules.users import validation as v
from app.modules.users.models import PLATFORM_ROLES, Account, Membership, Role, User
from app.modules.users.roles import Person, platform_change_denial
from app.shared.errors import PermissionDenied, ResourceNotFound
from app.shared.pagination import Page, PageRequest

_LABEL = {"super_admin": "Super admin", "admin": "Admin", None: "Regular user"}


@dataclass(frozen=True, slots=True)
class MembershipView:
    account_id: uuid.UUID
    account_name: str
    role: str
    status: str


@dataclass(frozen=True, slots=True)
class PlatformUserView:
    user: User
    memberships: list[MembershipView]

    @property
    def status(self) -> str:
        if self.user.disabled:
            return "suspended"
        invited = self.memberships and all(m.status == "invited" for m in self.memberships)
        return "invited" if invited else "active"


def require_platform_admin(who: SignedIn) -> None:
    if who.platform_role not in PLATFORM_ROLES:
        raise PermissionDenied("You don't have access to platform administration.")


class PlatformUserService:
    def __init__(self, *, uow_factory: Callable[[], UnitOfWork]) -> None:
        self._uow_factory = uow_factory

    def list_users(self, who: SignedIn, page: PageRequest, *, q: str | None = None) -> Page[PlatformUserView]:
        require_platform_admin(who)
        conditions = [User.deleted_at.is_(None)]
        if q and q.strip():
            text = q.strip()
            conditions.append(
                or_(User.display_name.icontains(text, autoescape=True), User.email.icontains(text, autoescape=True))
            )
        with self._uow_factory() as uow:
            session = uow.session
            total = session.scalar(select(func.count()).select_from(User).where(*conditions)) or 0
            users = session.scalars(
                select(User).where(*conditions).order_by(User.created_at, User.email)
                .limit(page.page_size).offset(page.offset)
            ).all()
            return Page.of(_with_memberships(session, users), request=page, total=total)

    def get_user(self, who: SignedIn, user_id: uuid.UUID) -> PlatformUserView:
        require_platform_admin(who)
        with self._uow_factory() as uow:
            return _with_memberships(uow.session, [_user(uow.session, user_id)])[0]

    def update_user(
        self, who: SignedIn, user_id: uuid.UUID, *, name: str, position: str | None
    ) -> PlatformUserView:
        require_platform_admin(who)
        name = v.clean_name(name)
        position = v.clean_optional("position", position, 80, "job title")
        with self._uow_factory() as uow:
            session = uow.session
            target = self._check(session, who, user_id, "edit")
            changes = []
            if target.display_name != name:
                changes.append(change("Name", target.display_name, name))
            if target.position != position:
                changes.append(change("Position", target.position or "—", position or "—"))
            if changes:
                target.display_name, target.position = name, position
                self._audit(session, who, target, "Update", f"Updated profile of {target.email}", changes=changes)
            return _with_memberships(session, [target])[0]

    def set_suspended(self, who: SignedIn, user_id: uuid.UUID, suspended: bool) -> PlatformUserView:
        require_platform_admin(who)
        with self._uow_factory() as uow:
            session = uow.session
            target = self._check(session, who, user_id, "suspend" if suspended else "reactivate")
            target.disabled = suspended
            if suspended:
                revoke_sessions(session, UserSession.user_id == user_id)
                revoke_keys_of(session, user_id)
            before, after = ("Active", "Suspended") if suspended else ("Suspended", "Active")
            self._audit(
                session, who, target, "Disable" if suspended else "Enable",
                f"{'Suspended' if suspended else 'Reactivated'} {target.email}",
                changes=[change("Status", before, after)], severity="warning" if suspended else "info",
            )
            return _with_memberships(session, [target])[0]

    def set_platform_role(self, who: SignedIn, user_id: uuid.UUID, role: str | None) -> PlatformUserView:
        require_platform_admin(who)
        if role not in _LABEL:
            raise v.invalid("platform_role", "Choose super_admin, admin or null.")
        with self._uow_factory() as uow:
            session = uow.session
            target = self._check(session, who, user_id, "set_role", next_role=role)
            before, target.platform_role = target.platform_role, role
            self._audit(
                session, who, target, "Update",
                f"Platform role of {target.email}: {_LABEL[before]} → {_LABEL[role]}",
                target_type="Platform role",
                changes=[change("Platform role", _LABEL[before], _LABEL[role])], severity="warning",
            )
            return _with_memberships(session, [target])[0]

    def audit_log(
        self, who: SignedIn, page: PageRequest, *, scope: str | None, account_id: uuid.UUID | None,
        action: str | None,
    ) -> Page[AuditEvent]:
        require_platform_admin(who)
        with self._uow_factory() as uow:
            return list_audit(uow.session, page, scope=scope, account_id=account_id, action=action)

    @staticmethod
    def _check(
        session: Session, who: SignedIn, user_id: uuid.UUID, action: str, *, next_role: str | None = None
    ) -> User:
        supers = lock_super_admins(session)
        target = _user(session, user_id)
        actor = session.get_one(User, who.user_id, populate_existing=True)
        denial = platform_change_denial(
            Person(actor.id, platform_role=actor.platform_role, disabled=actor.disabled),
            Person(target.id, platform_role=target.platform_role, disabled=target.disabled),
            action, active_super_admins=supers, next_role=next_role,
        )
        if denial:
            raise PermissionDenied(denial)
        return target

    @staticmethod
    def _audit(
        session: Session, who: SignedIn, target: User, action: str, details: str,
        *, target_type: str = "User", **extra,
    ) -> None:
        record_audit(
            session, actor_user_id=who.user_id, request_id=who.request.request_id, ip=who.request.ip,
            scope="platform", action=action, target_type=target_type, target_id=target.id,
            resource=target.email, details=details, **extra,
        )


def lock_super_admins(session: Session) -> int:
    """Lock all active super admins until the transaction ends; returns how many."""
    rows = session.scalars(
        select(User.id)
        .where(User.platform_role == "super_admin", User.disabled.is_(False))
        .order_by(User.id)
        .with_for_update()
    ).all()
    return len(rows)


def _user(session: Session, user_id: uuid.UUID) -> User:
    user = session.scalar(
        select(User).where(User.id == user_id, User.deleted_at.is_(None)).with_for_update()
        .execution_options(populate_existing=True)
    )
    if user is None:
        raise ResourceNotFound("user")
    return user


def _with_memberships(session: Session, users) -> list[PlatformUserView]:
    session.flush()
    rows = session.execute(
        select(Membership.user_id, Account.id, Account.name, Role.key, Membership.status)
        .join(Account, Account.id == Membership.account_id)
        .join(Role, Role.id == Membership.role_id)
        .where(Membership.user_id.in_([user.id for user in users]))
        .order_by(Membership.created_at)
    ).all()
    return [
        PlatformUserView(user, [MembershipView(*row[1:]) for row in rows if row[0] == user.id])
        for user in users
    ]
