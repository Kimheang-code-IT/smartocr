"""Builds every service once, from the settings (DEC-33).

This is the only place that chooses an implementation. To replace a development
part (login, storage) with the real one, change it here.
"""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path

from app.core.config import Settings
from app.db.uow import UnitOfWork
from app.modules.ai_assistant.service import AssistantService
from app.modules.auth.service import AuthService
from app.modules.developer_api.key_service import ApiKeyService
from app.modules.documents.item_service import ItemPolicy, ItemService
from app.modules.documents.object_cleanup import DeletionQueue
from app.modules.documents.upload_service import IntakePolicy
from app.modules.ocr.job_service import OcrJobService
from app.modules.ocr.service import JobPolicy
from app.modules.reports.service import ReportService
from app.modules.users.account_service import AccountSettingsService
from app.modules.users.authorizer import RoleAuthorizer
from app.modules.users.member_service import MemberService
from app.modules.users.platform_service import PlatformUserService
from app.modules.users.platform_stats import PlatformStatsService
from app.modules.users.privacy_service import PrivacyService
from app.shared.storage.local import LocalStorage
from app.shared.storage.port import StoragePort

#: Approved upload types (design decisions of 2026-12-21).
UPLOAD_TYPES = frozenset({"application/pdf", "image/png", "image/jpeg"})


@dataclass(frozen=True, slots=True)
class Services:
    auth: AuthService
    account: AccountSettingsService
    members: MemberService
    platform_users: PlatformUserService
    items: ItemService
    jobs: OcrJobService
    keys: ApiKeyService
    reports: ReportService
    assistant: AssistantService
    privacy: PrivacyService
    platform_stats: PlatformStatsService


def build_storage(settings: Settings) -> StoragePort:
    if not settings.storage_dir:
        raise RuntimeError(
            "No file storage is configured. The R2 adapter does not exist yet (B-11); on a "
            "developer's computer set APP_ENV=development and STORAGE_DIR to a folder."
        )
    return LocalStorage(Path(settings.storage_dir))


def build_services(settings: Settings, uow_factory: Callable[[], UnitOfWork]) -> Services:
    authorizer = RoleAuthorizer()
    return Services(
        auth=AuthService(uow_factory=uow_factory),
        account=AccountSettingsService(uow_factory=uow_factory),
        members=MemberService(uow_factory=uow_factory),
        platform_users=PlatformUserService(uow_factory=uow_factory),
        items=ItemService(
            uow_factory=uow_factory,
            storage=build_storage(settings),
            authorizer=authorizer,
            policy=ItemPolicy(
                intake=IntakePolicy(allowed_mime_types=UPLOAD_TYPES, max_bytes=settings.upload_max_bytes),
                batch_max_items=settings.batch_max_items,
            ),
            obligation_sink=DeletionQueue(uow_factory).record,
        ),
        jobs=OcrJobService(
            uow_factory=uow_factory,
            authorizer=authorizer,
            policy=JobPolicy(max_attempts=settings.ocr_max_attempts),
        ),
        keys=ApiKeyService(
            uow_factory=uow_factory, authorizer=authorizer, monthly_limit=settings.api_monthly_requests
        ),
        reports=ReportService(uow_factory=uow_factory, authorizer=authorizer),
        assistant=AssistantService(uow_factory=uow_factory, authorizer=authorizer),
        privacy=PrivacyService(uow_factory=uow_factory),
        platform_stats=PlatformStatsService(uow_factory=uow_factory),
    )
