"""What each shared setting may contain (DEC-35).

The shapes are the frontend's own types (``lib/rules.ts``, ``lib/plans.ts``,
``lib/tickets.ts`` and others). The JSON keys stay in camelCase, because the browser
stores the value as one block. An unknown field is refused.
"""

from __future__ import annotations

from typing import Annotated, Any, Literal

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, TypeAdapter
from pydantic.alias_generators import to_camel

Id = Annotated[str, StringConstraints(min_length=1, max_length=100)]
Label = Annotated[str, StringConstraints(max_length=200)]
LongText = Annotated[str, StringConstraints(max_length=5000)]
Count = Annotated[int, Field(ge=0, le=1_000_000_000)]


class _Value(BaseModel):
    model_config = ConfigDict(extra="forbid", alias_generator=to_camel)


class RuleTarget(_Value):
    kind: Literal["user", "role", "apiKey"]
    id: Id
    label: Label


class Rule(_Value):
    id: Id
    kind: Literal["models", "pages", "jobs", "export"]
    target: RuleTarget
    mode: Literal["block", "only"] | None = None
    model_id: Id | None = None
    limit: Count | None = None
    created_at: Label


class ModelSettings(_Value):
    demo_models: bool
    auto_new: bool
    external: Literal["allowed", "blocked"]


class Company(_Value):
    name: Label
    address: LongText
    tax_id: Label


class SpendLimit(_Value):
    cents: Count


class Plan(_Value):
    id: Id
    name: Annotated[str, StringConstraints(min_length=1, max_length=200)]
    description: LongText
    price_monthly: Annotated[float, Field(ge=0, le=1_000_000, allow_inf_nan=False)] | None
    pages_per_month: Count | None
    requests_per_month: Count | None = None
    max_file_mb: Annotated[float, Field(gt=0, le=10_000, allow_inf_nan=False)]
    status: Literal["active", "draft"]
    features: Annotated[list[Label], Field(max_length=50)] | None = None


class PlatformSettings(_Value):
    platform_name: Label
    support_email: Label
    allow_signup: bool
    default_invite_role: Literal["owner", "member", "viewer"]
    maintenance_mode: bool
    maintenance_message: LongText


class Ticket(_Value):
    id: Id
    subject: Label
    requester_email: Annotated[str, StringConstraints(max_length=320)]
    priority: Literal["low", "normal", "high"]
    status: Literal["open", "pending", "resolved"]
    notes: LongText
    created_at: Label
    updated_at: Label


WORKSPACE: dict[str, TypeAdapter[Any]] = {
    "rules": TypeAdapter(Annotated[list[Rule], Field(max_length=500)]),
    "models-settings": TypeAdapter(ModelSettings),
    "models-enabled": TypeAdapter(Annotated[dict[Id, bool], Field(max_length=200)]),
    "billing-company": TypeAdapter(Company),
    "billing-spend-limit": TypeAdapter(SpendLimit | None),
}
PLATFORM: dict[str, TypeAdapter[Any]] = {
    "plans": TypeAdapter(Annotated[list[Plan], Field(max_length=50)]),
    "settings": TypeAdapter(PlatformSettings),
    "support-tickets": TypeAdapter(Annotated[list[Ticket], Field(max_length=2000)]),
}
