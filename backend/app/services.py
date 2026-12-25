"""Builds every service once, from the settings (DEC-33).

This is the only place that chooses an implementation. To replace a development
part (login, storage) with the real one, change it here.
"""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass

from app.core.config import Settings
from app.db.uow import UnitOfWork
from app.modules.auth.service import AuthService
from app.modules.users.account_service import AccountSettingsService
from app.modules.users.member_service import MemberService
from app.modules.users.platform_service import PlatformUserService


@dataclass(frozen=True, slots=True)
class Services:
    auth: AuthService
    account: AccountSettingsService
    members: MemberService
    platform_users: PlatformUserService


def build_services(settings: Settings, uow_factory: Callable[[], UnitOfWork]) -> Services:
    return Services(
        auth=AuthService(uow_factory=uow_factory),
        account=AccountSettingsService(uow_factory=uow_factory),
        members=MemberService(uow_factory=uow_factory),
        platform_users=PlatformUserService(uow_factory=uow_factory),
    )
