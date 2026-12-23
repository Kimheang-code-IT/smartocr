"""documents and pages: folders, documents, document_pages

Revision ID: 0002
Revises: 0001
Create Date: 2026-12-07

PROVISIONAL (B03 draft, schema not yet reviewed). D5/D7-dependent columns remain
nullable/unchecked. No upload limit is hard-coded.
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0002"
down_revision: str | None = "0001"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "folders",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("account_id", sa.Uuid(), nullable=False),
        sa.Column("parent_id", sa.Uuid(), nullable=True),
        sa.Column("owner_user_id", sa.Uuid(), nullable=False),
        sa.Column("name", sa.Text(), nullable=False),
        sa.Column("trashed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.PrimaryKeyConstraint("id", name="pk_folders"),
        sa.UniqueConstraint("id", "account_id", name="uq_folders_id_account_id"),
        sa.ForeignKeyConstraint(
            ["account_id"], ["accounts.id"], name="fk_folders_account_id_accounts", ondelete="RESTRICT"
        ),
        sa.ForeignKeyConstraint(
            ["owner_user_id"], ["users.id"], name="fk_folders_owner_user_id_users", ondelete="RESTRICT"
        ),
        sa.ForeignKeyConstraint(
            ["parent_id", "account_id"],
            ["folders.id", "folders.account_id"],
            name="fk_folders_parent_id_account_id_folders",
            ondelete="RESTRICT",
        ),
        sa.CheckConstraint("parent_id IS NULL OR parent_id <> id", name="no_self_parent"),
        sa.CheckConstraint("length(btrim(name)) > 0", name="name_not_blank"),
    )
    op.create_index("ix_folders_account_id_parent_id", "folders", ["account_id", "parent_id"])
    op.create_index("ix_folders_account_id_trashed_at", "folders", ["account_id", "trashed_at"])
    op.create_index(
        "uq_folders_root_name",
        "folders",
        ["account_id", sa.text("lower(name)")],
        unique=True,
        postgresql_where=sa.text("parent_id IS NULL AND trashed_at IS NULL"),
    )
    op.create_index(
        "uq_folders_child_name",
        "folders",
        ["account_id", "parent_id", sa.text("lower(name)")],
        unique=True,
        postgresql_where=sa.text("parent_id IS NOT NULL AND trashed_at IS NULL"),
    )

    op.create_table(
        "documents",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("account_id", sa.Uuid(), nullable=False),
        sa.Column("owner_user_id", sa.Uuid(), nullable=False),
        sa.Column("folder_id", sa.Uuid(), nullable=True),
        sa.Column("name", sa.Text(), nullable=False),
        sa.Column("mime_type", sa.Text(), nullable=False),
        sa.Column("size_bytes", sa.BigInteger(), nullable=False),
        sa.Column("content_sha256", sa.String(length=64), nullable=False),
        sa.Column("source", sa.Text(), nullable=False),
        sa.Column("category", sa.Text(), nullable=True),
        sa.Column("review_state", sa.Text(), server_default=sa.text("'not_required'"), nullable=False),
        sa.Column("page_count", sa.Integer(), nullable=True),
        sa.Column("version", sa.Integer(), server_default=sa.text("1"), nullable=False),
        sa.Column("storage_key", sa.Text(), nullable=False),
        sa.Column("trashed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.PrimaryKeyConstraint("id", name="pk_documents"),
        sa.UniqueConstraint("id", "account_id", name="uq_documents_id_account_id"),
        sa.UniqueConstraint("storage_key", name="uq_documents_storage_key"),
        sa.ForeignKeyConstraint(
            ["account_id"], ["accounts.id"], name="fk_documents_account_id_accounts", ondelete="RESTRICT"
        ),
        sa.ForeignKeyConstraint(
            ["owner_user_id"], ["users.id"], name="fk_documents_owner_user_id_users", ondelete="RESTRICT"
        ),
        sa.ForeignKeyConstraint(
            ["folder_id", "account_id"],
            ["folders.id", "folders.account_id"],
            name="fk_documents_folder_id_account_id_folders",
            ondelete="RESTRICT",
        ),
        sa.CheckConstraint("length(btrim(name)) > 0", name="name_not_blank"),
        sa.CheckConstraint("size_bytes > 0", name="size_positive"),
        sa.CheckConstraint("version > 0", name="version_positive"),
        sa.CheckConstraint(
            "review_state IN ('not_required','pending','accepted')", name="review_state"
        ),
        sa.CheckConstraint("source IN ('upload','demo','api')", name="source"),
        sa.CheckConstraint(
            "storage_key LIKE account_id::text || '/%'", name="storage_key_prefix"
        ),
    )
    op.create_index("ix_documents_account_id_updated_at", "documents", ["account_id", "updated_at"])
    op.create_index("ix_documents_account_id_content_sha256", "documents", ["account_id", "content_sha256"])
    op.create_index(
        "uq_documents_root_name",
        "documents",
        ["account_id", sa.text("lower(name)")],
        unique=True,
        postgresql_where=sa.text("folder_id IS NULL AND trashed_at IS NULL"),
    )
    op.create_index(
        "uq_documents_child_name",
        "documents",
        ["account_id", "folder_id", sa.text("lower(name)")],
        unique=True,
        postgresql_where=sa.text("folder_id IS NOT NULL AND trashed_at IS NULL"),
    )

    op.create_table(
        "document_pages",
        sa.Column("document_id", sa.Uuid(), nullable=False),
        sa.Column("account_id", sa.Uuid(), nullable=False),
        sa.Column("page_number", sa.Integer(), nullable=False),
        sa.Column("width_px", sa.Integer(), nullable=True),
        sa.Column("height_px", sa.Integer(), nullable=True),
        sa.Column("dpi", sa.Integer(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.PrimaryKeyConstraint("document_id", "page_number", name="pk_document_pages"),
        sa.ForeignKeyConstraint(
            ["document_id", "account_id"],
            ["documents.id", "documents.account_id"],
            name="fk_document_pages_document_id_account_id_documents",
            ondelete="CASCADE",
        ),
        sa.CheckConstraint("page_number >= 1", name="number_positive"),
    )


def downgrade() -> None:
    op.drop_table("document_pages")
    op.drop_table("documents")
    op.drop_table("folders")
