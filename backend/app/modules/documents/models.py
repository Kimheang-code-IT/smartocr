"""Document, folder and page ORM models (B03, PROVISIONAL).

Schema source: A03 §6.1/§6.2/§7 and A04 §3.2. D5/D7-dependent columns stay
nullable and unchecked; no unapproved limit is hard-coded.
"""

from __future__ import annotations

import uuid
from datetime import datetime

from sqlalchemy import (
    BigInteger,
    CheckConstraint,
    DateTime,
    ForeignKeyConstraint,
    Index,
    Integer,
    PrimaryKeyConstraint,
    String,
    Text,
    UniqueConstraint,
    Uuid,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base
from app.db.mixins import CreatedAtMixin, TimestampMixin

DOCUMENT_SOURCES = ("upload", "demo", "api")
REVIEW_STATES = ("not_required", "pending", "accepted")


class Folder(TimestampMixin, Base):
    __tablename__ = "folders"

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    account_id: Mapped[uuid.UUID] = mapped_column(Uuid, nullable=False)
    parent_id: Mapped[uuid.UUID | None] = mapped_column(Uuid, nullable=True)
    owner_user_id: Mapped[uuid.UUID] = mapped_column(Uuid, nullable=False)
    name: Mapped[str] = mapped_column(Text, nullable=False)
    trashed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    __table_args__ = (
        UniqueConstraint("id", "account_id", name="uq_folders_id_account_id"),
        ForeignKeyConstraint(
            ["account_id"],
            ["accounts.id"],
            ondelete="RESTRICT",
            name="fk_folders_account_id_accounts",
        ),
        ForeignKeyConstraint(
            ["owner_user_id"],
            ["users.id"],
            ondelete="RESTRICT",
            name="fk_folders_owner_user_id_users",
        ),
        ForeignKeyConstraint(
            ["parent_id", "account_id"],
            ["folders.id", "folders.account_id"],
            ondelete="RESTRICT",
            name="fk_folders_parent_id_account_id_folders",
        ),
        CheckConstraint("parent_id IS NULL OR parent_id <> id", name="no_self_parent"),
        CheckConstraint("length(btrim(name)) > 0", name="name_not_blank"),
        Index("ix_folders_account_id_parent_id", "account_id", "parent_id"),
        Index("ix_folders_account_id_trashed_at", "account_id", "trashed_at"),
        # Root/child name uniqueness must be two partial indexes because
        # PostgreSQL treats NULL parents as distinct (F-A04-01).
        Index(
            "uq_folders_root_name",
            "account_id",
            text("lower(name)"),
            unique=True,
            postgresql_where=text("parent_id IS NULL AND trashed_at IS NULL"),
        ),
        Index(
            "uq_folders_child_name",
            "account_id",
            "parent_id",
            text("lower(name)"),
            unique=True,
            postgresql_where=text("parent_id IS NOT NULL AND trashed_at IS NULL"),
        ),
    )


class Document(TimestampMixin, Base):
    __tablename__ = "documents"

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    account_id: Mapped[uuid.UUID] = mapped_column(Uuid, nullable=False)
    owner_user_id: Mapped[uuid.UUID] = mapped_column(Uuid, nullable=False)
    folder_id: Mapped[uuid.UUID | None] = mapped_column(Uuid, nullable=True)
    name: Mapped[str] = mapped_column(Text, nullable=False)
    mime_type: Mapped[str] = mapped_column(Text, nullable=False)
    size_bytes: Mapped[int] = mapped_column(BigInteger, nullable=False)
    content_sha256: Mapped[str] = mapped_column(String(64), nullable=False)
    source: Mapped[str] = mapped_column(Text, nullable=False)
    category: Mapped[str | None] = mapped_column(Text, nullable=True)  # D7: no CHECK yet
    review_state: Mapped[str] = mapped_column(Text, nullable=False, server_default=text("'not_required'"))
    page_count: Mapped[int | None] = mapped_column(Integer, nullable=True)
    version: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("1"))
    storage_key: Mapped[str] = mapped_column(Text, nullable=False)
    trashed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    __table_args__ = (
        UniqueConstraint("id", "account_id", name="uq_documents_id_account_id"),
        UniqueConstraint("storage_key", name="uq_documents_storage_key"),
        ForeignKeyConstraint(
            ["account_id"],
            ["accounts.id"],
            ondelete="RESTRICT",
            name="fk_documents_account_id_accounts",
        ),
        ForeignKeyConstraint(
            ["owner_user_id"],
            ["users.id"],
            ondelete="RESTRICT",
            name="fk_documents_owner_user_id_users",
        ),
        ForeignKeyConstraint(
            ["folder_id", "account_id"],
            ["folders.id", "folders.account_id"],
            ondelete="RESTRICT",
            name="fk_documents_folder_id_account_id_folders",
        ),
        CheckConstraint("length(btrim(name)) > 0", name="name_not_blank"),
        CheckConstraint("size_bytes > 0", name="size_positive"),
        CheckConstraint("version > 0", name="version_positive"),
        CheckConstraint("review_state IN ('not_required','pending','accepted')", name="review_state"),
        CheckConstraint("source IN ('upload','demo','api')", name="source"),
        CheckConstraint(
            "storage_key LIKE account_id::text || '/%'",
            name="storage_key_prefix",
        ),
        Index("ix_documents_account_id_updated_at", "account_id", "updated_at"),
        Index("ix_documents_account_id_content_sha256", "account_id", "content_sha256"),
        Index(
            "uq_documents_root_name",
            "account_id",
            text("lower(name)"),
            unique=True,
            postgresql_where=text("folder_id IS NULL AND trashed_at IS NULL"),
        ),
        Index(
            "uq_documents_child_name",
            "account_id",
            "folder_id",
            text("lower(name)"),
            unique=True,
            postgresql_where=text("folder_id IS NOT NULL AND trashed_at IS NULL"),
        ),
    )


class DocumentPage(CreatedAtMixin, Base):
    __tablename__ = "document_pages"

    document_id: Mapped[uuid.UUID] = mapped_column(Uuid, nullable=False)
    account_id: Mapped[uuid.UUID] = mapped_column(Uuid, nullable=False)
    page_number: Mapped[int] = mapped_column(Integer, nullable=False)
    width_px: Mapped[int | None] = mapped_column(Integer, nullable=True)
    height_px: Mapped[int | None] = mapped_column(Integer, nullable=True)
    dpi: Mapped[int | None] = mapped_column(Integer, nullable=True)

    __table_args__ = (
        PrimaryKeyConstraint("document_id", "page_number", name="pk_document_pages"),
        ForeignKeyConstraint(
            ["document_id", "account_id"],
            ["documents.id", "documents.account_id"],
            ondelete="CASCADE",
            name="fk_document_pages_document_id_account_id_documents",
        ),
        CheckConstraint("page_number >= 1", name="number_positive"),
    )


class ObjectDeletion(CreatedAtMixin, Base):
    """Durable queue of storage objects that must be deleted later (review #6).

    A failed upload can leave a staged object behind when both the commit and
    the compensating delete fail. The promise is written here in its own
    transaction instead of being held only in memory, so a crash does not
    forget it. ``deleted_at`` is set by the clean-up run; rows stay for
    audit. The key is account-prefixed and checked like ``documents.storage_key``.

    Status: added under `DEC-29` (Kimheang review #6). Written and processed by
    ``object_cleanup.py``.
    """

    __tablename__ = "object_deletions"

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    account_id: Mapped[uuid.UUID] = mapped_column(Uuid, nullable=False)
    storage_key: Mapped[str] = mapped_column(Text, nullable=False)
    reason: Mapped[str] = mapped_column(Text, nullable=False)
    attempts: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))
    last_error: Mapped[str | None] = mapped_column(Text, nullable=True)
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    __table_args__ = (
        UniqueConstraint("storage_key", name="uq_object_deletions_storage_key"),
        ForeignKeyConstraint(
            ["account_id"],
            ["accounts.id"],
            ondelete="RESTRICT",
            name="fk_object_deletions_account_id_accounts",
        ),
        CheckConstraint("attempts >= 0", name="attempts_non_negative"),
        CheckConstraint(
            "storage_key LIKE account_id::text || '/%'",
            name="storage_key_prefix",
        ),
        Index(
            "ix_object_deletions_pending",
            "created_at",
            postgresql_where=text("deleted_at IS NULL"),
        ),
    )
