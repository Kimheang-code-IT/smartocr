"""Plans without payments (DEC-35, for Kimheang's and Sokry's review).

No payment provider is chosen, so every workspace is on the free plan and there are no
invoices, payments or saved payment methods. Anything that would need the provider is
refused with a clear message; nothing here pretends that money moved.
"""

from __future__ import annotations

import uuid
from collections.abc import Callable
from dataclasses import dataclass
from datetime import datetime

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.db.uow import UnitOfWork
from app.modules.auth.context import SignedIn
from app.modules.settings.service import read_setting
from app.modules.users.models import Account, Membership, Role, User
from app.modules.users.platform_service import require_platform_admin
from app.shared.errors import Conflict, PermissionDenied
from app.shared.pagination import Page, PageRequest

#: The free plan of the frontend's ``lib/plans.ts``.
FREE_PLAN = {"id": "plan-demo", "name": "Free", "pagesPerMonth": 1000}


@dataclass(frozen=True, slots=True)
class Subscription:
    account_id: uuid.UUID
    workspace: str
    owner_email: str | None
    created_at: datetime
    period_start: datetime
    period_end: datetime
    plan_id: str
    plan_name: str
    pages_per_month: int | None
    api_requests_per_month: int


class BillingService:
    def __init__(self, *, uow_factory: Callable[[], UnitOfWork], monthly_requests: int) -> None:
        self._uow_factory = uow_factory
        self._monthly_requests = monthly_requests

    def subscription(self, who: SignedIn) -> Subscription:
        account_id = who.actor().account_id
        with self._uow_factory() as uow:
            return self._subscriptions(uow.session, Account.id == account_id)[0]

    def subscriptions(self, who: SignedIn, page: PageRequest) -> Page[Subscription]:
        """Every workspace, for the platform administrators."""
        require_platform_admin(who)
        with self._uow_factory() as uow:
            total = uow.session.scalar(select(func.count()).select_from(Account)) or 0
            rows = self._subscriptions(uow.session, limit=page.page_size, offset=page.offset)
            return Page.of(rows, request=page, total=total)

    def check_owner(self, who: SignedIn) -> None:
        if who.actor().role != "owner":
            raise PermissionDenied("Only workspace owners can manage billing.")

    def refuse_payment(self, who: SignedIn) -> None:
        self.check_owner(who)
        raise Conflict(
            "Payments are not available yet: no payment provider is connected.",
            details={"reason": "payments_unavailable"},
        )

    def _subscriptions(self, session: Session, *where, limit: int | None = None, offset: int = 0):
        plans = read_setting(session, None, "plans")[0] or []
        plan = next((item for item in plans if item["id"] == FREE_PLAN["id"]), FREE_PLAN)
        owner = (
            select(User.email)
            .join(Membership, Membership.user_id == User.id)
            .join(Role, Role.id == Membership.role_id)
            .where(Membership.account_id == Account.id, Membership.status == "active", Role.key == "owner")
            .order_by(Membership.created_at, User.email)
            .limit(1)
            .scalar_subquery()
        )
        start = func.date_trunc("month", func.now(), "UTC")
        rows = session.execute(
            select(
                Account.id, Account.name, owner, Account.created_at, start,
                func.date_trunc("month", start + func.make_interval(0, 0, 0, 32), "UTC"),
            )
            .where(*where)
            .order_by(Account.created_at, Account.id)
            .limit(limit)
            .offset(offset)
        )
        return [
            Subscription(
                *row, plan_id=plan["id"], plan_name=plan["name"], pages_per_month=plan["pagesPerMonth"],
                api_requests_per_month=self._monthly_requests,  # the limit that is really applied
            )
            for row in rows
        ]
