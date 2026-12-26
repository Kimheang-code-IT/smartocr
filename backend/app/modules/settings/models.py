"""Settings that everybody in a workspace, or on the platform, shares (DEC-35)."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import DateTime, ForeignKey, Integer, Text, UniqueConstraint, Uuid, func
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class SharedSetting(Base):
    """One JSON value. ``account_id`` is empty for a platform setting."""

    __tablename__ = "shared_settings"

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    account_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid, ForeignKey("accounts.id", ondelete="CASCADE", name="fk_shared_settings_account_id_accounts"),
        nullable=True,
    )
    name: Mapped[str] = mapped_column(Text, nullable=False)
    #: JSON ``null`` is a value too ("no spend limit").
    value: Mapped[Any] = mapped_column(JSONB, nullable=False)
    version: Mapped[int] = mapped_column(Integer, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )

    __table_args__ = (
        # NULLS NOT DISTINCT: a platform setting also exists only once.
        UniqueConstraint(
            "account_id", "name", name="uq_shared_settings_account_id_name", postgresql_nulls_not_distinct=True
        ),
    )
