"""Reading and saving shared settings (DEC-35).

A save names the version it was made from. When somebody else saved in between, it is
refused, so nobody overwrites a change they have not seen.

The values are stored, not applied: usage rules, sign-up and maintenance switches
have no effect yet. The screens say the same.

Status: AI-drafted under ``DEC-35``; the owner's review is pending.
"""

from __future__ import annotations

import json
import uuid
from collections.abc import Callable
from typing import Any

from pydantic import TypeAdapter, ValidationError
from sqlalchemy import func, select, update
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.orm import Session

from app.db.uow import UnitOfWork
from app.modules.audit.recorder import record_audit, record_workspace_audit
from app.modules.auth.context import SignedIn
from app.modules.settings.models import SharedSetting
from app.modules.settings.values import PLATFORM, WORKSPACE
from app.modules.users.platform_service import require_platform_admin
from app.shared.errors import Conflict, PermissionDenied, ResourceNotFound, ValidationFailed

#: The value and its version; ``None`` for both while nothing is stored.
Stored = tuple[Any, int | None]


class SharedSettingsService:
    def __init__(self, *, uow_factory: Callable[[], UnitOfWork]) -> None:
        self._uow_factory = uow_factory

    def workspace(self, who: SignedIn, name: str) -> Stored:
        account_id = who.actor().account_id
        _known(WORKSPACE, name)
        return self._read(account_id, name)

    def save_workspace(self, who: SignedIn, name: str, value: Any, version: int | None) -> Stored:
        account_id = who.actor().account_id
        rule = _known(WORKSPACE, name)
        if who.role != "owner":
            raise PermissionDenied("Only workspace owners can change this.")
        clean = _checked(rule, value)
        with self._uow_factory() as uow:
            saved = _save(uow.session, account_id, name, clean, version)
            record_workspace_audit(
                uow.session, who, action="Update", target_type="Setting", resource=name,
                details=f"Workspace setting {name} changed",
            )
            return clean, saved

    def platform(self, who: SignedIn, name: str) -> Stored:
        _known(PLATFORM, name)
        if name != "plans":  # everybody may see the plans
            require_platform_admin(who)
        return self._read(None, name)

    def save_platform(self, who: SignedIn, name: str, value: Any, version: int | None) -> Stored:
        rule = _known(PLATFORM, name)
        require_platform_admin(who)
        if name != "support-tickets" and who.platform_role != "super_admin":
            raise PermissionDenied("Only a super admin can change this.")
        clean = _checked(rule, value)
        with self._uow_factory() as uow:
            saved = _save(uow.session, None, name, clean, version)
            record_audit(
                uow.session, actor_user_id=who.user_id, request_id=who.request.request_id, ip=who.request.ip,
                scope="platform", action="Update", target_type="Setting", resource=name,
                details=f"Platform setting {name} changed",
            )
            return clean, saved

    def _read(self, account_id: uuid.UUID | None, name: str) -> Stored:
        with self._uow_factory() as uow:
            return read_setting(uow.session, account_id, name)


def read_setting(session: Session, account_id: uuid.UUID | None, name: str) -> Stored:
    row = session.execute(
        select(SharedSetting.value, SharedSetting.version).where(
            SharedSetting.account_id.is_not_distinct_from(account_id), SharedSetting.name == name
        )
    ).one_or_none()
    return (row.value, row.version) if row else (None, None)


def _save(session: Session, account_id: uuid.UUID | None, name: str, value: Any, version: int | None) -> int:
    if version is None:
        saved = session.scalar(
            pg_insert(SharedSetting)
            .values(id=uuid.uuid4(), account_id=account_id, name=name, value=value, version=1)
            .on_conflict_do_nothing(constraint="uq_shared_settings_account_id_name")
            .returning(SharedSetting.version)
        )
    else:
        saved = session.scalar(
            update(SharedSetting)
            .where(
                SharedSetting.account_id.is_not_distinct_from(account_id),
                SharedSetting.name == name, SharedSetting.version == version,
            )
            .values(value=value, version=version + 1, updated_at=func.now())
            .returning(SharedSetting.version)
        )
    if saved is None:
        raise Conflict("Someone else changed this at the same time.", details={"reason": "stale_version"})
    return saved


def _known(names: dict[str, TypeAdapter[Any]], name: str) -> TypeAdapter[Any]:
    if name not in names:
        raise ResourceNotFound("setting")
    return names[name]


def _checked(rule: TypeAdapter[Any], value: Any) -> Any:
    if "\\u0000" in json.dumps(value):  # PostgreSQL cannot store this character
        raise ValidationFailed("This value can't be saved.", details={"field": "value"})
    try:
        return rule.dump_python(rule.validate_python(value), mode="json", by_alias=True, exclude_unset=True)
    except ValidationError as error:
        place = ".".join(str(part) for part in error.errors()[0]["loc"])
        raise ValidationFailed(
            f"This value can't be saved{f' ({place})' if place else ''}.", details={"field": "value"}
        ) from None
