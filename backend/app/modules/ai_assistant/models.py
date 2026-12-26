"""Assistant conversations (DEC-33). A conversation belongs to one person."""

from __future__ import annotations

import uuid
from datetime import datetime

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, ForeignKeyConstraint, Index, Text, Uuid, func
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base
from app.db.mixins import TimestampMixin


class AssistantThread(TimestampMixin, Base):
    __tablename__ = "assistant_threads"

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    account_id: Mapped[uuid.UUID] = mapped_column(
        Uuid,
        ForeignKey("accounts.id", ondelete="RESTRICT", name="fk_assistant_threads_account_id_accounts"),
        nullable=False,
    )
    user_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("users.id", ondelete="CASCADE", name="fk_assistant_threads_user_id_users"), nullable=False
    )
    title: Mapped[str] = mapped_column(Text, nullable=False)
    #: No foreign key: the conversation stays readable after the document is deleted.
    document_id: Mapped[uuid.UUID | None] = mapped_column(Uuid, nullable=True)

    __table_args__ = (Index("ix_assistant_threads_user_id_updated_at", "user_id", "updated_at"),)


class AssistantMessage(Base):
    __tablename__ = "assistant_messages"

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    thread_id: Mapped[uuid.UUID] = mapped_column(Uuid, nullable=False)
    role: Mapped[str] = mapped_column(Text, nullable=False)
    text: Mapped[str] = mapped_column(Text, nullable=False)
    document_id: Mapped[uuid.UUID | None] = mapped_column(Uuid, nullable=True)
    #: Something the assistant offers to do; it runs only after the person confirms.
    action: Mapped[dict | None] = mapped_column(JSONB(none_as_null=True), nullable=True)
    #: Cards, checked steps and next questions, exactly as the screen shows them.
    extras: Mapped[dict | None] = mapped_column(JSONB(none_as_null=True), nullable=True)
    rating: Mapped[str | None] = mapped_column(Text, nullable=True)
    # clock_timestamp(): question and answer are saved together but keep their order.
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.clock_timestamp()
    )

    __table_args__ = (
        ForeignKeyConstraint(
            ["thread_id"],
            ["assistant_threads.id"],
            ondelete="CASCADE",
            name="fk_assistant_messages_thread_id_assistant_threads",
        ),
        CheckConstraint("role IN ('user','assistant')", name="role"),
        CheckConstraint("rating IN ('up','down')", name="rating"),
        Index("ix_assistant_messages_thread_id_created_at", "thread_id", "created_at"),
    )
