"""Plan, payment methods and invoices (DEC-35). No payment provider is connected yet."""

from __future__ import annotations

import uuid
from typing import Literal

from fastapi import APIRouter

from app.api.auth import Short
from app.api.deps import ApiModel, Paging, ServicesDep, Who, page_body
from app.modules.billing.service import Subscription
from app.modules.users.platform_service import require_platform_admin
from app.shared.errors import ResourceNotFound
from app.shared.pagination import Page

router = APIRouter(tags=["billing"])

PaymentType = Literal["card", "khqr", "bank_transfer", "paypal"]


class CheckoutBody(ApiModel):
    plan_id: Short
    interval: Literal["monthly", "annual"]
    payment_method_id: Short | None = None
    payment_method_type: PaymentType | None = None


class PaymentMethodBody(ApiModel):
    type: PaymentType


class DefaultBody(ApiModel):
    is_default: Literal[True]


def subscription_body(view: Subscription) -> dict:
    return {
        "id": view.account_id,  # a workspace has exactly one
        "workspace_id": view.account_id,
        "workspace_name": view.workspace,
        "owner_email": view.owner_email,
        "plan_id": view.plan_id,
        "plan_name": view.plan_name,
        "interval": "monthly",
        "status": "active",
        "current_period_start": view.period_start,
        "current_period_end": view.period_end,
        "cancel_at_period_end": False,
        "pending_plan_id": None,
        "created_at": view.created_at,
        "amount_minor": 0,
        "pages_per_month": view.pages_per_month,
        "api_requests_per_month": view.api_requests_per_month,
    }


def _nothing(page: Paging) -> dict:
    return page_body(Page.of((), request=page, total=0), dict)


@router.get("/subscription")
def get_subscription(who: Who, services: ServicesDep) -> dict:
    return subscription_body(services.billing.subscription(who))


@router.post("/subscription/checkout")
def checkout(body: CheckoutBody, who: Who, services: ServicesDep) -> None:
    services.billing.refuse_payment(who)


@router.get("/payment-methods")
def list_payment_methods(who: Who, page: Paging, services: ServicesDep) -> dict:
    services.billing.check_owner(who)
    return _nothing(page)


@router.post("/payment-methods")
def add_payment_method(body: PaymentMethodBody, who: Who, services: ServicesDep) -> None:
    services.billing.refuse_payment(who)


@router.patch("/payment-methods/{method_id}")
def set_default_payment_method(method_id: uuid.UUID, body: DefaultBody, who: Who, services: ServicesDep) -> None:
    services.billing.check_owner(who)
    raise ResourceNotFound("payment method")


@router.delete("/payment-methods/{method_id}")
def remove_payment_method(method_id: uuid.UUID, who: Who, services: ServicesDep) -> None:
    services.billing.check_owner(who)
    raise ResourceNotFound("payment method")


@router.get("/invoices")
def list_invoices(who: Who, page: Paging, services: ServicesDep) -> dict:
    services.billing.check_owner(who)
    return _nothing(page)


@router.get("/admin/subscriptions")
def list_subscriptions(who: Who, page: Paging, services: ServicesDep) -> dict:
    return page_body(services.billing.subscriptions(who, page), subscription_body)


@router.get("/admin/payments")
def list_payments(who: Who, page: Paging) -> dict:
    require_platform_admin(who)
    return _nothing(page)


@router.get("/admin/invoices")
def list_all_invoices(who: Who, page: Paging) -> dict:
    require_platform_admin(who)
    return _nothing(page)
