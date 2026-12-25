"""API keys and one row per API request (DEC-33, for Kimheang's review)."""

from __future__ import annotations

import uuid
from datetime import datetime

from sqlalchemy import (
    CheckConstraint, DateTime, ForeignKey, ForeignKeyConstraint, Index, Integer, String, Text, UniqueConstraint, Uuid, func,
)
from sqlalchemy.dialects.postgresql import ARRAY
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base
from app.db.mixins import CreatedAtMixin


class ApiKey(CreatedAtMixin, Base):
    """Only the hash is stored, so the key itself can be shown once and never again."""

    __tablename__ = "api_keys"

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    account_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("accounts.id", ondelete="RESTRICT", name="fk_api_keys_account_id_accounts"), nullable=False
    )
    #: The key acts for this person: their role and their access count.
    created_by: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("users.id", ondelete="RESTRICT", name="fk_api_keys_created_by_users"), nullable=False
    )
    label: Mapped[str] = mapped_column(Text, nullable=False)
    prefix: Mapped[str] = mapped_column(Text, nullable=False)
    secret_sha256: Mapped[str] = mapped_column(String(64), nullable=False)
    scopes: Mapped[list[str]] = mapped_column(ARRAY(Text), nullable=False)
    last_used_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    __table_args__ = (
        UniqueConstraint("secret_sha256", name="uq_api_keys_secret_sha256"),
        UniqueConstraint("id", "account_id", name="uq_api_keys_id_account_id"),
        CheckConstraint("length(btrim(label)) > 0", name="label_not_blank"),
        Index("ix_api_keys_account_id", "account_id"),
        Index("ix_api_keys_created_by", "created_by"),
    )


class UsageEvent(Base):
    """Written when a request is accepted; status and duration follow when it ends."""

    __tablename__ = "usage_events"

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    account_id: Mapped[uuid.UUID] = mapped_column(Uuid, nullable=False)
    api_key_id: Mapped[uuid.UUID] = mapped_column(Uuid, nullable=False)
    at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())
    method: Mapped[str] = mapped_column(Text, nullable=False)
    endpoint: Mapped[str] = mapped_column(Text, nullable=False)
    response_status: Mapped[int | None] = mapped_column(Integer, nullable=True)
    latency_ms: Mapped[int | None] = mapped_column(Integer, nullable=True)

    __table_args__ = (
        ForeignKeyConstraint(
            ["api_key_id", "account_id"],
            ["api_keys.id", "api_keys.account_id"],
            ondelete="RESTRICT",
            name="fk_usage_events_api_key_id_account_id_api_keys",
        ),
        Index("ix_usage_events_account_id_at", "account_id", "at"),
    )
