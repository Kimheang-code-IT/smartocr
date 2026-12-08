"""OCR jobs and page results: ocr_jobs, ocr_job_attempts, page_results

Revision ID: 0003
Revises: 0002
Create Date: 2026-12-07

PROVISIONAL (B03 draft, schema not yet reviewed). D3 (queue) and D5 (output
shape) are open. `max_attempts` default 3 is illustrative, not approved.
`result_schema_version` (E01-P4) is deliberately not added until its per-job vs
per-page placement is reviewed.
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0003"
down_revision: str | None = "0002"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "ocr_jobs",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("account_id", sa.Uuid(), nullable=False),
        sa.Column("document_id", sa.Uuid(), nullable=False),
        sa.Column("status", sa.Text(), server_default=sa.text("'pending'"), nullable=False),
        sa.Column("idempotency_key", sa.Text(), nullable=False),
        sa.Column("attempt_count", sa.SmallInteger(), server_default=sa.text("0"), nullable=False),
        sa.Column("max_attempts", sa.SmallInteger(), server_default=sa.text("3"), nullable=False),
        sa.Column("lease_owner", sa.Text(), nullable=True),
        sa.Column("lease_token", sa.Uuid(), nullable=True),
        sa.Column("lease_expires_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("next_retry_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("last_error_code", sa.Text(), nullable=True),
        sa.Column("queued_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("started_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("finished_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.PrimaryKeyConstraint("id", name="pk_ocr_jobs"),
        sa.UniqueConstraint("id", "account_id", name="uq_ocr_jobs_id_account_id"),
        sa.UniqueConstraint(
            "account_id", "idempotency_key", name="uq_ocr_jobs_account_id_idempotency_key"
        ),
        sa.ForeignKeyConstraint(
            ["account_id"], ["accounts.id"], name="fk_ocr_jobs_account_id_accounts", ondelete="RESTRICT"
        ),
        sa.ForeignKeyConstraint(
            ["document_id", "account_id"],
            ["documents.id", "documents.account_id"],
            name="fk_ocr_jobs_document_id_account_id_documents",
            ondelete="CASCADE",
        ),
        sa.CheckConstraint(
            "status IN ('pending','queued','processing','completed','failed')",
            name="status",
        ),
        sa.CheckConstraint("attempt_count >= 0", name="attempt_range"),
        sa.CheckConstraint(
            "((lease_owner IS NULL AND lease_token IS NULL AND lease_expires_at IS NULL) "
            "OR (lease_owner IS NOT NULL AND lease_token IS NOT NULL AND lease_expires_at IS NOT NULL))",
            name="lease_all_or_none",
        ),
    )
    op.create_index("ix_ocr_jobs_document_id_created_at", "ocr_jobs", ["document_id", "created_at"])
    op.create_index(
        "ix_ocr_jobs_claim",
        "ocr_jobs",
        ["status", "next_retry_at"],
        postgresql_where=sa.text("status = 'queued'"),
    )
    op.create_index(
        "ix_ocr_jobs_lease_expiry",
        "ocr_jobs",
        ["lease_expires_at"],
        postgresql_where=sa.text("status = 'processing'"),
    )

    op.create_table(
        "ocr_job_attempts",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("job_id", sa.Uuid(), nullable=False),
        sa.Column("account_id", sa.Uuid(), nullable=False),
        sa.Column("attempt_number", sa.SmallInteger(), nullable=False),
        sa.Column("worker_id", sa.Text(), nullable=False),
        sa.Column("lease_token", sa.Uuid(), nullable=False),
        sa.Column("started_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("finished_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("outcome", sa.Text(), nullable=True),
        sa.Column("error_code", sa.Text(), nullable=True),
        sa.PrimaryKeyConstraint("id", name="pk_ocr_job_attempts"),
        sa.UniqueConstraint(
            "job_id", "attempt_number", name="uq_ocr_job_attempts_job_id_attempt_number"
        ),
        sa.ForeignKeyConstraint(
            ["job_id", "account_id"],
            ["ocr_jobs.id", "ocr_jobs.account_id"],
            name="fk_ocr_job_attempts_job_id_account_id_ocr_jobs",
            ondelete="CASCADE",
        ),
        sa.CheckConstraint("attempt_number >= 1", name="number_positive"),
    )

    op.create_table(
        "page_results",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("job_id", sa.Uuid(), nullable=False),
        sa.Column("account_id", sa.Uuid(), nullable=False),
        sa.Column("document_id", sa.Uuid(), nullable=False),
        sa.Column("page_number", sa.Integer(), nullable=False),
        sa.Column("attempt_number", sa.SmallInteger(), nullable=False),
        sa.Column("raw_text", sa.Text(), nullable=False),
        sa.Column("normalized_text", sa.Text(), nullable=True),
        sa.Column("confidence", sa.Numeric(precision=5, scale=4), nullable=True),
        sa.Column("model_revision", sa.Text(), nullable=True),
        sa.Column("unicode_policy", sa.Text(), nullable=True),
        sa.Column("duration_ms", sa.Integer(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.PrimaryKeyConstraint("id", name="pk_page_results"),
        sa.UniqueConstraint(
            "job_id",
            "page_number",
            "attempt_number",
            name="uq_page_results_job_id_page_number_attempt_number",
        ),
        sa.ForeignKeyConstraint(
            ["job_id", "account_id"],
            ["ocr_jobs.id", "ocr_jobs.account_id"],
            name="fk_page_results_job_id_account_id_ocr_jobs",
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["document_id", "account_id"],
            ["documents.id", "documents.account_id"],
            name="fk_page_results_document_id_account_id_documents",
            ondelete="CASCADE",
        ),
        sa.CheckConstraint("page_number >= 1", name="page_positive"),
        sa.CheckConstraint("attempt_number >= 1", name="attempt_positive"),
        sa.CheckConstraint(
            "confidence IS NULL OR (confidence >= 0 AND confidence <= 1)",
            name="confidence_range",
        ),
        sa.CheckConstraint(
            "duration_ms IS NULL OR duration_ms >= 0", name="duration_non_negative"
        ),
    )
    op.create_index("ix_page_results_job_id_page_number", "page_results", ["job_id", "page_number"])


def downgrade() -> None:
    op.drop_table("page_results")
    op.drop_table("ocr_job_attempts")
    op.drop_table("ocr_jobs")
