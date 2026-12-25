"""API keys: create, revoke, check, and count their use (DEC-33, for Kimheang's review).

* A key is 32 random bytes, so one SHA-256 is enough to store it safely; a slow
  password hash is only needed for secrets that people invent.
* **A key acts for the person who created it**, with that person's current role and
  the key's scopes. It stops working when that person loses access. Who should own
  documents sent with a key is Kimheang's decision (``R4``); this is the
  provisional answer.
* The monthly limit is counted under a lock per workspace, so parallel requests
  cannot slip past it.
"""

from __future__ import annotations

import hashlib
import secrets
import uuid
from collections.abc import Callable
from dataclasses import dataclass
from datetime import date, datetime

from sqlalchemy import Date, cast, func, select, text, update
from sqlalchemy.orm import Session
from sqlalchemy.sql.elements import ColumnElement

from app.db.uow import UnitOfWork
from app.modules.audit.recorder import record_workspace_audit
from app.modules.auth.context import RequestInfo, SignedIn
from app.modules.developer_api.models import ApiKey, UsageEvent
from app.modules.users.models import Account, Membership, Role, User
from app.shared.authorization import Authorizer
from app.shared.errors import (
    AuthenticationRequired, Conflict, PermissionDenied, ResourceNotFound, TooManyAttempts, ValidationFailed,
)
from app.shared.pagination import Page, PageRequest

SCOPES = ("ocr:extract", "jobs:read", "usage:read")
SECRET_PREFIX = "smartocr_sk_"
SHOWN_CHARACTERS = len(SECRET_PREFIX) + 4
MAX_LABEL = 64


@dataclass(frozen=True, slots=True)
class CreatedKey:
    key: ApiKey
    secret: str  # shown once


@dataclass(frozen=True, slots=True)
class KeyCall:
    """An accepted API request. ``event_id`` is finished when the answer is known."""

    who: SignedIn
    key_id: uuid.UUID
    event_id: uuid.UUID


@dataclass(frozen=True, slots=True)
class UsageSummary:
    total: int
    errors: int
    quota_limit: int
    quota_used: int
    by_day: list[tuple[date, int, int]]
    by_endpoint: list[tuple[str, int]]


class ApiKeyService:
    def __init__(
        self, *, uow_factory: Callable[[], UnitOfWork], authorizer: Authorizer, monthly_limit: int
    ) -> None:
        self._uow_factory = uow_factory
        self._authorizer = authorizer
        self._monthly_limit = monthly_limit

    # -- managing keys (signed-in people only) ----------------------------------------

    def list(self, who: SignedIn, page: PageRequest) -> Page[ApiKey]:
        """Newest first."""
        account_id = self._allow(who, "keys.view")
        where = ApiKey.account_id == account_id
        with self._uow_factory() as uow:
            total = uow.session.scalar(select(func.count()).select_from(ApiKey).where(where)) or 0
            rows = uow.session.scalars(
                select(ApiKey)
                .where(where)
                .order_by(ApiKey.created_at.desc(), ApiKey.id)
                .limit(page.page_size)
                .offset(page.offset)
            ).all()
            return Page.of(rows, request=page, total=total)

    def create(self, who: SignedIn, label: str) -> CreatedKey:
        self._allow(who, "keys.manage")
        label = label.strip()
        if not label or len(label) > MAX_LABEL:
            raise ValidationFailed(
                f"Use a label of 1 to {MAX_LABEL} characters.", details={"field": "label"}
            )
        with self._uow_factory() as uow:
            return self._add(uow.session, who, label, list(SCOPES), "created")

    def rotate(self, who: SignedIn, key_id: uuid.UUID) -> CreatedKey:
        """A new key with the same label; the old one stops working at once."""
        self._allow(who, "keys.manage")
        with self._uow_factory() as uow:
            old = self._active(uow.session, who, key_id)
            old.revoked_at = func.now()
            return self._add(uow.session, who, old.label, old.scopes, "rotated")

    def revoke(self, who: SignedIn, key_id: uuid.UUID) -> None:
        self._allow(who, "keys.manage")
        with self._uow_factory() as uow:
            key = self._active(uow.session, who, key_id)
            key.revoked_at = func.now()
            self._audit(uow.session, who, "Revoke", key, "revoked", "key_revoked", severity="warning")

    def _add(self, session: Session, who: SignedIn, label: str, scopes: list[str], verb: str) -> CreatedKey:
        secret = SECRET_PREFIX + secrets.token_urlsafe(32)
        key = ApiKey(
            account_id=who.account_id, created_by=who.user_id, label=label, prefix=secret[:SHOWN_CHARACTERS],
            secret_sha256=_digest(secret), scopes=scopes,
        )
        session.add(key)
        session.flush()
        self._audit(session, who, "Create", key, verb, "key_created")
        return CreatedKey(key, secret)

    @staticmethod
    def _active(session: Session, who: SignedIn, key_id: uuid.UUID) -> ApiKey:
        key = session.scalar(
            select(ApiKey).where(ApiKey.id == key_id, ApiKey.account_id == who.account_id).with_for_update()
        )
        if key is None:
            raise ResourceNotFound("API key")
        if key.revoked_at is not None:
            raise Conflict("This API key is already revoked.", details={"reason": "key_revoked"})
        return key

    @staticmethod
    def _audit(
        session: Session, who: SignedIn, action: str, key: ApiKey, verb: str, activity: str, severity: str = "info"
    ) -> None:
        record_workspace_audit(
            session, who, action=action, target_type="API Key", target_id=key.id, resource=key.label,
            details=f'API key "{key.label}" {verb}', activity_type=activity, severity=severity,
        )

    # -- requests made with a key --------------------------------------------------------

    def accept_call(
        self, secret: str, scope: str, request: RequestInfo, *, method: str, endpoint: str
    ) -> KeyCall:
        """Check the key, its scope and the monthly limit, and count the request."""
        with self._uow_factory() as uow:
            session = uow.session
            found = session.execute(
                select(ApiKey, User, Account.name, Role.key)
                .join(User, User.id == ApiKey.created_by)
                .join(Account, Account.id == ApiKey.account_id)
                .join(Membership, (Membership.user_id == User.id) & (Membership.account_id == ApiKey.account_id))
                .join(Role, Role.id == Membership.role_id)
                .where(
                    ApiKey.secret_sha256 == _digest(secret),
                    ApiKey.revoked_at.is_(None),
                    User.disabled.is_(False),
                    Membership.status == "active",
                )
            ).one_or_none()
            if found is None:
                raise AuthenticationRequired(
                    "The API key is not valid or was revoked.", details={"reason": "invalid_api_key"}
                )
            key, user, account_name, role = found
            if scope not in key.scopes:
                raise PermissionDenied(f"This API key does not have the {scope} scope.")
            session.execute(
                text("SELECT pg_advisory_xact_lock(hashtextextended('api-usage:' || :account, 0))"),
                {"account": str(key.account_id)},
            )
            if _used_this_month(session, key.account_id) >= self._monthly_limit:
                raise TooManyAttempts(
                    "The monthly API request limit is reached.", details={"reason": "quota_exceeded"}
                )
            event = UsageEvent(account_id=key.account_id, api_key_id=key.id, method=method, endpoint=endpoint)
            session.add(event)
            key.last_used_at = func.now()
            session.flush()
            who = SignedIn(
                session_id=key.id, signed_in_at=key.created_at, user_id=user.id, name=user.display_name,
                email=user.email, position=user.position, platform_role=None, account_id=key.account_id,
                account_name=account_name, role=role, request=request,
            )
            return KeyCall(who, key.id, event.id)

    def finish_call(self, event_id: uuid.UUID, *, status: int, latency_ms: int) -> None:
        with self._uow_factory() as uow:
            uow.session.execute(
                update(UsageEvent)
                .where(UsageEvent.id == event_id)
                .values(response_status=status, latency_ms=latency_ms)
            )

    # -- usage ------------------------------------------------------------------------------

    def usage(self, who: SignedIn, *, first: date | None = None, last: date | None = None) -> UsageSummary:
        account_id = self._allow(who, "keys.view")
        day = cast(func.timezone("UTC", UsageEvent.at), Date)
        where = [UsageEvent.account_id == account_id]
        if first:
            where.append(day >= first)
        if last:
            where.append(day <= last)
        failed = func.count().filter(UsageEvent.response_status >= 400)
        with self._uow_factory() as uow:
            session = uow.session
            by_day = session.execute(
                select(day, func.count(), failed).where(*where).group_by(day).order_by(day)
            ).all()
            by_endpoint = session.execute(
                select(UsageEvent.endpoint, func.count())
                .where(*where)
                .group_by(UsageEvent.endpoint)
                .order_by(func.count().desc(), UsageEvent.endpoint)
            ).all()
            return UsageSummary(
                total=sum(row[1] for row in by_day),
                errors=sum(row[2] for row in by_day),
                quota_limit=self._monthly_limit,
                quota_used=_used_this_month(session, account_id),
                by_day=[tuple(row) for row in by_day],
                by_endpoint=[tuple(row) for row in by_endpoint],
            )

    def events(self, who: SignedIn, page: PageRequest) -> Page[UsageEvent]:
        """Newest first."""
        account_id = self._allow(who, "keys.view")
        where = UsageEvent.account_id == account_id
        with self._uow_factory() as uow:
            total = uow.session.scalar(select(func.count()).select_from(UsageEvent).where(where)) or 0
            rows = uow.session.scalars(
                select(UsageEvent)
                .where(where)
                .order_by(UsageEvent.at.desc(), UsageEvent.id)
                .limit(page.page_size)
                .offset(page.offset)
            ).all()
            return Page.of(rows, request=page, total=total)

    def _allow(self, who: SignedIn, action: str) -> uuid.UUID:
        actor = who.actor()
        self._authorizer.authorize(actor, action)
        return actor.account_id


def revoke_keys_of(session: Session, user_id: uuid.UUID, account_id: uuid.UUID | None = None) -> None:
    """Called when a person is suspended, removed from a workspace, or deleted."""
    where = [ApiKey.created_by == user_id, ApiKey.revoked_at.is_(None)]
    if account_id is not None:
        where.append(ApiKey.account_id == account_id)
    session.execute(update(ApiKey).where(*where).values(revoked_at=func.now()))


def month_start() -> ColumnElement[datetime]:
    """Midnight UTC on the first day of this month, as a SQL expression."""
    return func.date_trunc("month", func.now(), "UTC")


def _used_this_month(session: Session, account_id: uuid.UUID) -> int:
    return session.scalar(
        select(func.count())
        .select_from(UsageEvent)
        .where(UsageEvent.account_id == account_id, UsageEvent.at >= month_start())
    ) or 0


def _digest(secret: str) -> str:
    return hashlib.sha256(secret.encode()).hexdigest()
