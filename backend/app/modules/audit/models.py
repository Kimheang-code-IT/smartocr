"""Audit table (DEC-33). Rows are only ever added, never changed.

``actor_user_id`` has no foreign key on purpose: the trail must survive the
deletion of the account it describes, so the email is copied too.
"""

from __future__ import annotations

import uuid
from datetime import datetime

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Index, Text, Uuid, func
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class AuditEvent(Base):
    __tablename__ = "audit_events"

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    # clock_timestamp(), not now(): two entries of one transaction keep their order.
    at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.clock_timestamp()
    )
    scope: Mapped[str] = mapped_column(Text, nullable=False)
    account_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid, ForeignKey("accounts.id", ondelete="RESTRICT", name="fk_audit_events_account_id_accounts"), nullable=True
    )
    actor_user_id: Mapped[uuid.UUID | None] = mapped_column(Uuid, nullable=True)
    actor_email: Mapped[str | None] = mapped_column(Text, nullable=True)
    actor_name: Mapped[str | None] = mapped_column(Text, nullable=True)
    action: Mapped[str] = mapped_column(Text, nullable=False)
    target_type: Mapped[str] = mapped_column(Text, nullable=False)
    target_id: Mapped[uuid.UUID | None] = mapped_column(Uuid, nullable=True)
    resource: Mapped[str | None] = mapped_column(Text, nullable=True)
    details: Mapped[str] = mapped_column(Text, nullable=False)
    severity: Mapped[str] = mapped_column(Text, nullable=False)
    changes: Mapped[list | None] = mapped_column(JSONB, nullable=True)
    #: Set when the entry should also appear in the dashboard's activity feed.
    activity_type: Mapped[str | None] = mapped_column(Text, nullable=True)
    ip: Mapped[str | None] = mapped_column(Text, nullable=True)
    request_id: Mapped[str] = mapped_column(Text, nullable=False)

    __table_args__ = (
        CheckConstraint("scope IN ('platform','workspace')", name="scope"),
        CheckConstraint("severity IN ('info','warning','critical')", name="severity"),
        CheckConstraint("scope = 'platform' OR account_id IS NOT NULL", name="workspace_has_account"),
        Index("ix_audit_events_account_id_at", "account_id", "at"),
        Index("ix_audit_events_at", "at"),
    )
