"""Members of one workspace: list, invite, change role, disable, remove (DEC-33).

Everything is limited to the caller's own workspace. The rules are in
``roles.member_change_denial``. Changes that could remove the last owner first
lock the owners' rows, so two owners removing each other at the same moment
cannot leave a workspace without one.

Status: AI-drafted under ``DEC-33``; the owner's review is pending.
"""

from __future__ import annotations

import uuid
from collections.abc import Callable
from dataclasses import dataclass

from sqlalchemy import func, select, update
from sqlalchemy.orm import Session

from app.db.uow import UnitOfWork
from app.modules.audit.models import AuditEvent
from app.modules.audit.recorder import change, list_audit, record_audit
from app.modules.auth.context import SignedIn
from app.modules.developer_api.key_service import revoke_keys_of
from app.modules.users import validation as v
from app.modules.users.models import Membership, Role, RolePermission, User
from app.modules.users.roles import WORKSPACE_ROLES, Person, member_change_denial
from app.shared.errors import Conflict, PermissionDenied, ResourceNotFound
from app.shared.pagination import Page, PageRequest


@dataclass(frozen=True, slots=True)
class MemberView:
    user: User
    role: str
    status: str  # active, invited or disabled

    @property
    def disabled(self) -> bool:
        return self.status == "disabled" or self.user.disabled


@dataclass(frozen=True, slots=True)
class RoleView:
    role: Role
    permissions: dict[str, list[str]]


class MemberService:
    def __init__(self, *, uow_factory: Callable[[], UnitOfWork]) -> None:
        self._uow_factory = uow_factory

    def list_members(self, who: SignedIn, page: PageRequest) -> Page[MemberView]:
        scope = who.actor().scope()
        with self._uow_factory() as uow:
            query = _members(scope.account_id)
            total = uow.session.scalar(select(func.count()).select_from(query.subquery())) or 0
            rows = uow.session.execute(
                query.order_by(Membership.created_at, User.email).limit(page.page_size).offset(page.offset)
            ).all()
            return Page.of((MemberView(*row) for row in rows), request=page, total=total)

    def invite(self, who: SignedIn, *, name: str, email: str, role: str, position: str | None) -> MemberView:
        """Add a person who joins when they sign up with this address."""
        account_id = who.actor().account_id
        name, email = v.clean_name(name), v.clean_email(email)
        position = v.clean_optional("position", position, 80, "job title")
        with self._uow_factory() as uow:
            session = uow.session
            self._check(session, who, None, "invite")
            # One address is one person on the platform. Somebody who already has an
            # account cannot be added yet: they would have to agree first.
            if session.scalar(select(User.id).where(func.lower(User.email) == email)) is not None:
                raise Conflict(
                    f'A user with "{email}" already exists.', details={"reason": "email_taken"}
                )
            user = User(
                oidc_issuer="urn:smartocr:invited", oidc_subject=str(uuid.uuid4()),
                email=email, display_name=name, position=position,
            )
            session.add(user)
            session.flush()
            session.add(
                Membership(
                    user_id=user.id, account_id=account_id, status="invited",
                    role_id=_role_id(session, account_id, role),
                )
            )
            self._audit(
                session, who, user, "Create", f"Invited {name} ({email}) as {role}",
                changes=[change("Role", None, role)],
            )
            session.refresh(user)
            return MemberView(user, role, "invited")

    def change_role(self, who: SignedIn, user_id: uuid.UUID, role: str) -> MemberView:
        account_id = who.actor().account_id
        with self._uow_factory() as uow:
            session = uow.session
            target = self._check(session, who, user_id, "change_role", next_role=role)
            _update(session, account_id, user_id, role_id=_role_id(session, account_id, role))
            self._audit(
                session, who, target.user, "Update",
                f"Changed role of {target.user.display_name} ({target.user.email}) to {role}",
                changes=[change("Role", target.role, role)], severity="warning",
            )
            return MemberView(target.user, role, target.status)

    def set_disabled(self, who: SignedIn, user_id: uuid.UUID, disabled: bool) -> MemberView:
        account_id = who.actor().account_id
        with self._uow_factory() as uow:
            session = uow.session
            target = self._check(session, who, user_id, "disable" if disabled else "enable")
            if not disabled and target.user.disabled:
                raise PermissionDenied("This account is suspended by a platform administrator.")
            status = "disabled" if disabled else "active"
            _update(session, account_id, user_id, status=status)
            verb = "Disabled" if disabled else "Enabled"
            before, after = ("Active", "Disabled") if disabled else ("Disabled", "Active")
            self._audit(
                session, who, target.user, verb[:-1],
                f"{verb} account {target.user.display_name} ({target.user.email})",
                changes=[change("Status", before, after)], severity="warning",
            )
            return MemberView(target.user, target.role, status)

    def remove(self, who: SignedIn, user_id: uuid.UUID) -> None:
        account_id = who.actor().account_id
        with self._uow_factory() as uow:
            session = uow.session
            target = self._check(session, who, user_id, "remove")
            session.delete(session.get_one(Membership, (user_id, account_id)))
            revoke_keys_of(session, user_id, account_id)
            self._audit(
                session, who, target.user, "Delete",
                f"Removed user {target.user.display_name} ({target.user.email})", severity="critical",
            )

    def list_roles(self, who: SignedIn) -> list[RoleView]:
        account_id = who.actor().account_id
        with self._uow_factory() as uow:
            roles = uow.session.scalars(
                select(Role).where(Role.account_id == account_id).order_by(Role.name)
            ).all()
            # Standard roles first, from most to least access.
            rank = {key: number for number, key in enumerate(WORKSPACE_ROLES)}
            roles = sorted(roles, key=lambda role: rank.get(role.key, len(rank)))
            allowed = uow.session.scalars(
                select(RolePermission).where(RolePermission.role_id.in_([role.id for role in roles]))
            ).all()
        views = []
        for role in roles:
            permissions: dict[str, list[str]] = {}
            for item in allowed:
                if item.role_id == role.id:
                    permissions.setdefault(item.resource_type, []).append(item.action)
            views.append(RoleView(role, permissions))
        return views

    def refuse_role_change(self, who: SignedIn, role_id: uuid.UUID) -> None:
        """The standard roles are fixed (approved matrix), and own roles do not exist yet."""
        account_id = who.actor().account_id
        with self._uow_factory() as uow:
            role = uow.session.scalar(select(Role).where(Role.id == role_id, Role.account_id == account_id))
        if role is None:
            raise ResourceNotFound("role")
        raise PermissionDenied("Standard roles can't be changed.")

    def audit_log(self, who: SignedIn, page: PageRequest) -> Page[AuditEvent]:
        account_id = who.actor().account_id
        with self._uow_factory() as uow:
            return list_audit(uow.session, page, scope="workspace", account_id=account_id)

    def _check(
        self, session: Session, who: SignedIn, user_id: uuid.UUID | None, action: str,
        *, next_role: str | None = None,
    ) -> MemberView | None:
        """Apply the shared rules; returns the target member (``None`` for invite)."""
        account_id = who.actor().account_id
        owners = lock_active_owners(session, account_id)
        row = session.execute(_members(account_id).where(User.id == user_id)).one_or_none() if user_id else None
        if user_id is not None and row is None:
            raise ResourceNotFound("user")
        target = MemberView(*row) if row else None
        # The caller's role is read again under the lock: it may have changed since
        # the request started.
        actor_role = session.scalar(
            select(Role.key).join(Membership, Membership.role_id == Role.id).where(
                Membership.user_id == who.user_id, Membership.account_id == account_id,
                Membership.status == "active",
            )
        )
        denial = member_change_denial(
            Person(who.user_id, role=actor_role),
            target and Person(target.user.id, target.role, target.user.platform_role, target.disabled),
            action, active_owners=owners, next_role=next_role,
        )
        if denial:
            raise PermissionDenied(denial)
        return target

    @staticmethod
    def _audit(session: Session, who: SignedIn, target: User, action: str, details: str, **extra) -> None:
        record_audit(
            session, actor_user_id=who.user_id, request_id=who.request.request_id, ip=who.request.ip,
            account_id=who.account_id, action=action, target_type="User", target_id=target.id,
            resource=target.email, details=details, **extra,
        )


def _members(account_id: uuid.UUID):
    return (
        select(User, Role.key, Membership.status)
        .join(Membership, Membership.user_id == User.id)
        .join(Role, Role.id == Membership.role_id)
        .where(Membership.account_id == account_id, User.deleted_at.is_(None))
    )


def _update(session: Session, account_id: uuid.UUID, user_id: uuid.UUID, **values) -> None:
    session.execute(
        update(Membership)
        .where(Membership.user_id == user_id, Membership.account_id == account_id)
        .values(updated_at=func.now(), **values)
    )


def _role_id(session: Session, account_id: uuid.UUID, key: str) -> uuid.UUID:
    if key not in WORKSPACE_ROLES:
        raise v.invalid("role", "Choose owner, member or viewer.")
    return session.scalars(select(Role.id).where(Role.account_id == account_id, Role.key == key)).one()


def lock_active_owners(session: Session, account_id: uuid.UUID) -> int:
    """Lock this workspace's active owners until the transaction ends; returns how many."""
    # Sorted, so that two transactions lock in the same order and cannot deadlock.
    rows = session.scalars(
        select(Membership.user_id)
        .join(Role, Role.id == Membership.role_id)
        .join(User, User.id == Membership.user_id)
        .where(
            Membership.account_id == account_id, Membership.status == "active",
            Role.key == "owner", User.disabled.is_(False),
        )
        .order_by(Membership.user_id)
        .with_for_update(of=Membership)
    ).all()
    return len(rows)
