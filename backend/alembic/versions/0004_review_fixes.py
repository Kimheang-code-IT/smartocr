"""Review fixes from Kimheang's 2026-12-23 technical review (DEC-29)

Revision ID: 0004
Revises: 0003
Create Date: 2026-12-23

PROVISIONAL. Applies the schema items of `KIMHEANG-TECHNICAL-REVIEW-2026-12-23.md`
§1.1 that the code did not yet satisfy:

* users: OIDC identity is (issuer, subject) — #2;
* roles/memberships: account-scoped role keys and a composite membership FK — #11/#12;
* ocr_jobs: per-job result schema version — #10; retry bounds — #20; lease required
  while processing — #23; one active job per document — #24;
* page_results: FKs to the owning attempt and to `document_pages` — #21/#25;
* object_deletions: durable storage-cleanup queue — #6.

The cursor-pagination and `StoragePort.delete` contract changes (Q6/#27) are not
schema and are not here. The reviewer's sign-off on this DDL is still pending.
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0004"
down_revision: str | None = "0003"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # -- identity: (issuer, subject) ------------------------------------------
    # The issuer is required: UNIQUE treats NULLs as different, so an empty issuer
    # would let two users share one subject. Rows older than this revision get a
    # placeholder that matches no real provider; the default is then removed, so
    # every new row must name its issuer.
    op.add_column(
        "users",
        sa.Column(
            "oidc_issuer",
            sa.Text(),
            server_default=sa.text("'urn:smartocr:issuer-not-recorded'"),
            nullable=False,
        ),
    )
    op.alter_column("users", "oidc_issuer", server_default=None)
    op.drop_constraint("uq_users_oidc_subject", "users", type_="unique")
    op.create_unique_constraint(
        "uq_users_oidc_issuer_oidc_subject", "users", ["oidc_issuer", "oidc_subject"]
    )

    # -- workspace roles -----------------------------------------------------
    op.create_unique_constraint("uq_roles_id_account_id", "roles", ["id", "account_id"])
    op.drop_constraint("uq_roles_account_id_key", "roles", type_="unique")
    op.create_index(
        "uq_roles_account_id_lower_key",
        "roles",
        ["account_id", sa.text("lower(key)")],
        unique=True,
        postgresql_where=sa.text("account_id IS NOT NULL"),
    )

    op.drop_constraint("fk_memberships_role_id_roles", "memberships", type_="foreignkey")
    op.create_foreign_key(
        "fk_memberships_role_id_account_id_roles",
        "memberships",
        "roles",
        ["role_id", "account_id"],
        ["id", "account_id"],
        ondelete="RESTRICT",
    )

    # -- OCR jobs ------------------------------------------------------------
    op.add_column("ocr_jobs", sa.Column("result_schema_version", sa.Text(), nullable=True))

    op.drop_constraint("attempt_range", "ocr_jobs", type_="check")
    op.create_check_constraint(
        "attempt_range",
        "ocr_jobs",
        "max_attempts > 0 AND attempt_count >= 0 AND attempt_count <= max_attempts",
    )
    op.create_check_constraint(
        "lease_required_processing",
        "ocr_jobs",
        "(status <> 'processing') OR (lease_owner IS NOT NULL "
        "AND lease_token IS NOT NULL AND lease_expires_at IS NOT NULL)",
    )
    op.create_index(
        "uq_ocr_jobs_active_document",
        "ocr_jobs",
        ["document_id"],
        unique=True,
        postgresql_where=sa.text("status IN ('pending','queued','processing')"),
    )

    # -- page results --------------------------------------------------------
    op.create_foreign_key(
        "fk_page_results_job_id_attempt_number_ocr_job_attempts",
        "page_results",
        "ocr_job_attempts",
        ["job_id", "attempt_number"],
        ["job_id", "attempt_number"],
        ondelete="CASCADE",
    )
    op.create_foreign_key(
        "fk_page_results_document_id_page_number_document_pages",
        "page_results",
        "document_pages",
        ["document_id", "page_number"],
        ["document_id", "page_number"],
        ondelete="CASCADE",
    )

    # -- durable object-deletion queue ---------------------------------------
    op.create_table(
        "object_deletions",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("account_id", sa.Uuid(), nullable=False),
        sa.Column("storage_key", sa.Text(), nullable=False),
        sa.Column("reason", sa.Text(), nullable=False),
        sa.Column("attempts", sa.Integer(), server_default=sa.text("0"), nullable=False),
        sa.Column("last_error", sa.Text(), nullable=True),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.PrimaryKeyConstraint("id", name="pk_object_deletions"),
        sa.UniqueConstraint("storage_key", name="uq_object_deletions_storage_key"),
        sa.ForeignKeyConstraint(
            ["account_id"],
            ["accounts.id"],
            name="fk_object_deletions_account_id_accounts",
            ondelete="RESTRICT",
        ),
        sa.CheckConstraint("attempts >= 0", name="attempts_non_negative"),
        sa.CheckConstraint(
            "storage_key LIKE account_id::text || '/%'", name="storage_key_prefix"
        ),
    )
    op.create_index(
        "ix_object_deletions_pending",
        "object_deletions",
        ["created_at"],
        postgresql_where=sa.text("deleted_at IS NULL"),
    )


def downgrade() -> None:
    op.drop_index("ix_object_deletions_pending", table_name="object_deletions")
    op.drop_table("object_deletions")

    op.drop_constraint(
        "fk_page_results_document_id_page_number_document_pages",
        "page_results",
        type_="foreignkey",
    )
    op.drop_constraint(
        "fk_page_results_job_id_attempt_number_ocr_job_attempts",
        "page_results",
        type_="foreignkey",
    )

    op.drop_index("uq_ocr_jobs_active_document", table_name="ocr_jobs")
    op.drop_constraint("lease_required_processing", "ocr_jobs", type_="check")
    op.drop_constraint("attempt_range", "ocr_jobs", type_="check")
    op.create_check_constraint(
        "attempt_range", "ocr_jobs", "attempt_count >= 0"
    )
    op.drop_column("ocr_jobs", "result_schema_version")

    op.drop_constraint(
        "fk_memberships_role_id_account_id_roles", "memberships", type_="foreignkey"
    )
    op.create_foreign_key(
        "fk_memberships_role_id_roles",
        "memberships",
        "roles",
        ["role_id"],
        ["id"],
        ondelete="RESTRICT",
    )
    op.drop_index("uq_roles_account_id_lower_key", table_name="roles")
    op.create_unique_constraint("uq_roles_account_id_key", "roles", ["account_id", "key"])
    op.drop_constraint("uq_roles_id_account_id", "roles", type_="unique")

    op.drop_constraint("uq_users_oidc_issuer_oidc_subject", "users", type_="unique")
    op.create_unique_constraint("uq_users_oidc_subject", "users", ["oidc_subject"])
    op.drop_column("users", "oidc_issuer")
