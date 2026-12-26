"""OCR job, attempt and page-result ORM models (B03, PROVISIONAL).

Schema source: A03 §6.3/§6.4/§7 and A04 §3.3. The queue mechanism (D3), retry
values and OCR output shape (D5) are NOT decided here; the columns only carry
what the state machine in C01-D01-E01 needs.
"""

from __future__ import annotations

import uuid
from datetime import datetime

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    ForeignKeyConstraint,
    Index,
    Integer,
    Numeric,
    SmallInteger,
    Text,
    UniqueConstraint,
    Uuid,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base
from app.db.mixins import CreatedAtMixin, TimestampMixin

JOB_STATUSES = ("pending", "queued", "processing", "completed", "failed")


class OcrJob(TimestampMixin, Base):
    __tablename__ = "ocr_jobs"

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    account_id: Mapped[uuid.UUID] = mapped_column(Uuid, nullable=False)
    document_id: Mapped[uuid.UUID] = mapped_column(Uuid, nullable=False)
    status: Mapped[str] = mapped_column(Text, nullable=False, server_default=text("'pending'"))
    idempotency_key: Mapped[str] = mapped_column(Text, nullable=False)
    attempt_count: Mapped[int] = mapped_column(SmallInteger, nullable=False, server_default=text("0"))
    # Illustrative default only; the retry policy needs approval (D04).
    max_attempts: Mapped[int] = mapped_column(SmallInteger, nullable=False, server_default=text("3"))
    lease_owner: Mapped[str | None] = mapped_column(Text, nullable=True)
    lease_token: Mapped[uuid.UUID | None] = mapped_column(Uuid, nullable=True)
    lease_expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    # Review #10 (DEC-29): the result shape this job's output conforms to.
    # Value supplied once D5's real response is available; NULL until then.
    result_schema_version: Mapped[str | None] = mapped_column(Text, nullable=True)
    next_retry_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    last_error_code: Mapped[str | None] = mapped_column(Text, nullable=True)
    queued_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    # DEC-33. A retry by the user is a new job; run_number counts them and
    # previous_job_id points to the failed one. attempt_count above counts the
    # worker's automatic attempts inside one job.
    run_number: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("1"))
    previous_job_id: Mapped[uuid.UUID | None] = mapped_column(Uuid, nullable=True)
    #: The OCR options this job was started with (language, output format, ...).
    options: Mapped[dict | None] = mapped_column(JSONB, nullable=True)

    __table_args__ = (
        UniqueConstraint("id", "account_id", name="uq_ocr_jobs_id_account_id"),
        UniqueConstraint("account_id", "idempotency_key", name="uq_ocr_jobs_account_id_idempotency_key"),
        ForeignKeyConstraint(
            ["account_id"],
            ["accounts.id"],
            ondelete="RESTRICT",
            name="fk_ocr_jobs_account_id_accounts",
        ),
        ForeignKeyConstraint(
            ["document_id", "account_id"],
            ["documents.id", "documents.account_id"],
            ondelete="CASCADE",
            name="fk_ocr_jobs_document_id_account_id_documents",
        ),
        ForeignKeyConstraint(
            ["previous_job_id"],
            ["ocr_jobs.id"],
            ondelete="SET NULL",
            name="fk_ocr_jobs_previous_job_id_ocr_jobs",
        ),
        CheckConstraint("run_number >= 1", name="run_number_positive"),
        Index("ix_ocr_jobs_previous_job_id", "previous_job_id"),
        CheckConstraint(
            "status IN ('pending','queued','processing','completed','failed')",
            name="status",
        ),
        # Reviews #8 and #20: a positive budget and a count inside it.
        CheckConstraint(
            "max_attempts > 0 AND attempt_count >= 0 AND attempt_count <= max_attempts",
            name="attempt_range",
        ),
        CheckConstraint(
            "((lease_owner IS NULL AND lease_token IS NULL AND lease_expires_at IS NULL) "
            "OR (lease_owner IS NOT NULL AND lease_token IS NOT NULL AND lease_expires_at IS NOT NULL))",
            name="lease_all_or_none",
        ),
        # Review #23: a processing job always carries its complete lease.
        CheckConstraint(
            "(status <> 'processing') OR (lease_owner IS NOT NULL "
            "AND lease_token IS NOT NULL AND lease_expires_at IS NOT NULL)",
            name="lease_required_processing",
        ),
        Index("ix_ocr_jobs_document_id_created_at", "document_id", "created_at"),
        Index(
            "ix_ocr_jobs_claim",
            "status",
            "next_retry_at",
            postgresql_where=text("status = 'queued'"),
        ),
        # Review #24: one active job per document for the MVP.
        Index(
            "uq_ocr_jobs_active_document",
            "document_id",
            unique=True,
            postgresql_where=text("status IN ('pending','queued','processing')"),
        ),
        Index(
            "ix_ocr_jobs_lease_expiry",
            "lease_expires_at",
            postgresql_where=text("status = 'processing'"),
        ),
    )


class OcrJobAttempt(Base):
    __tablename__ = "ocr_job_attempts"

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    job_id: Mapped[uuid.UUID] = mapped_column(Uuid, nullable=False)
    account_id: Mapped[uuid.UUID] = mapped_column(Uuid, nullable=False)
    attempt_number: Mapped[int] = mapped_column(SmallInteger, nullable=False)
    worker_id: Mapped[str] = mapped_column(Text, nullable=False)
    lease_token: Mapped[uuid.UUID] = mapped_column(Uuid, nullable=False)
    started_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    outcome: Mapped[str | None] = mapped_column(Text, nullable=True)  # values pending review
    error_code: Mapped[str | None] = mapped_column(Text, nullable=True)

    __table_args__ = (
        UniqueConstraint("job_id", "attempt_number", name="uq_ocr_job_attempts_job_id_attempt_number"),
        ForeignKeyConstraint(
            ["job_id", "account_id"],
            ["ocr_jobs.id", "ocr_jobs.account_id"],
            ondelete="CASCADE",
            name="fk_ocr_job_attempts_job_id_account_id_ocr_jobs",
        ),
        CheckConstraint("attempt_number >= 1", name="number_positive"),
    )


class PageResult(CreatedAtMixin, Base):
    __tablename__ = "page_results"

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    job_id: Mapped[uuid.UUID] = mapped_column(Uuid, nullable=False)
    account_id: Mapped[uuid.UUID] = mapped_column(Uuid, nullable=False)
    document_id: Mapped[uuid.UUID] = mapped_column(Uuid, nullable=False)
    page_number: Mapped[int] = mapped_column(Integer, nullable=False)
    attempt_number: Mapped[int] = mapped_column(SmallInteger, nullable=False)
    raw_text: Mapped[str] = mapped_column(Text, nullable=False)  # immutable model output
    normalized_text: Mapped[str | None] = mapped_column(Text, nullable=True)
    confidence: Mapped[float | None] = mapped_column(Numeric(5, 4), nullable=True)
    model_revision: Mapped[str | None] = mapped_column(Text, nullable=True)
    unicode_policy: Mapped[str | None] = mapped_column(Text, nullable=True)
    duration_ms: Mapped[int | None] = mapped_column(Integer, nullable=True)

    __table_args__ = (
        UniqueConstraint(
            "job_id",
            "page_number",
            "attempt_number",
            name="uq_page_results_job_id_page_number_attempt_number",
        ),
        ForeignKeyConstraint(
            ["job_id", "account_id"],
            ["ocr_jobs.id", "ocr_jobs.account_id"],
            ondelete="CASCADE",
            name="fk_page_results_job_id_account_id_ocr_jobs",
        ),
        ForeignKeyConstraint(
            ["document_id", "account_id"],
            ["documents.id", "documents.account_id"],
            ondelete="CASCADE",
            name="fk_page_results_document_id_account_id_documents",
        ),
        # Review #21: a page result must belong to an existing attempt.
        ForeignKeyConstraint(
            ["job_id", "attempt_number"],
            ["ocr_job_attempts.job_id", "ocr_job_attempts.attempt_number"],
            ondelete="CASCADE",
            name="fk_page_results_job_id_attempt_number_ocr_job_attempts",
        ),
        # Review #25: and to an existing document page.
        ForeignKeyConstraint(
            ["document_id", "page_number"],
            ["document_pages.document_id", "document_pages.page_number"],
            ondelete="CASCADE",
            name="fk_page_results_document_id_page_number_document_pages",
        ),
        CheckConstraint("page_number >= 1", name="page_positive"),
        CheckConstraint("attempt_number >= 1", name="attempt_positive"),
        CheckConstraint("confidence IS NULL OR (confidence >= 0 AND confidence <= 1)", name="confidence_range"),
        CheckConstraint("duration_ms IS NULL OR duration_ms >= 0", name="duration_non_negative"),
        Index("ix_page_results_job_id_page_number", "job_id", "page_number"),
    )


class ExtractionCorrection(TimestampMixin, Base):
    """What a person typed over one OCR result (DEC-33). ``page_results`` is never changed.

    There is one row per job, so a correction always belongs to the exact result
    it was made for: a new OCR run starts without corrections.
    """

    __tablename__ = "extraction_corrections"

    job_id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True)
    account_id: Mapped[uuid.UUID] = mapped_column(Uuid, nullable=False)
    fields: Mapped[dict] = mapped_column(JSONB, nullable=False)
    updated_by: Mapped[uuid.UUID | None] = mapped_column(Uuid, nullable=True)

    __table_args__ = (
        ForeignKeyConstraint(
            ["job_id", "account_id"],
            ["ocr_jobs.id", "ocr_jobs.account_id"],
            ondelete="CASCADE",
            name="fk_extraction_corrections_job_id_account_id_ocr_jobs",
        ),
        CheckConstraint("jsonb_typeof(fields) = 'object'", name="fields_is_object"),
    )
