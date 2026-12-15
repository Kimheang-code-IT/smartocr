"""E02/E05 unit tests: derived OCR status and text joining (no database).

Spec: docs/09-implementation/backend/E02-results-reports-lifecycle-2026-12-15.md
AI-written under DEC-24.
"""

from __future__ import annotations

import uuid
from dataclasses import replace
from datetime import datetime, timezone

import pytest

from app.modules.ocr.repository import OcrJobRecord
from app.modules.ocr.result_reader import DocumentText, PageText, derive_status

NOW = datetime(2026, 12, 15, tzinfo=timezone.utc)
JOB = OcrJobRecord(
    id=uuid.uuid4(), account_id=uuid.uuid4(), document_id=uuid.uuid4(), status="queued",
    idempotency_key="k", attempt_count=0, max_attempts=3, lease_owner=None, lease_token=None,
    lease_expires_at=None, next_retry_at=None, last_error_code=None, queued_at=NOW,
    started_at=None, finished_at=None, created_at=NOW, updated_at=NOW,
)


@pytest.mark.parametrize(
    ("job_status", "review_state", "expected"),
    [
        ("pending", "not_required", "queued"),
        ("queued", "pending", "queued"),
        ("processing", "accepted", "processing"),
        ("failed", "pending", "failed"),
        ("completed", "pending", "needs_review"),
        ("completed", "not_required", "completed"),
        ("completed", "accepted", "completed"),
    ],
)
def test_e02_u01_status_mapping_follows_a02_section_9(job_status, review_state, expected):
    assert derive_status(replace(JOB, status=job_status), review_state) == expected


def test_e02_u02_no_job_is_not_processed_whatever_the_review_state():
    assert derive_status(None, "pending") == "not_processed"


def test_e02_u03_unknown_values_are_refused_not_guessed():
    with pytest.raises(ValueError):
        derive_status(replace(JOB, status="cancelled"), "not_required")
    with pytest.raises(ValueError):
        derive_status(replace(JOB, status="completed"), "rejected")


def test_e02_u04_joined_text_keeps_page_order_and_never_mixes_raw_into_normalized():
    text = DocumentText(
        job_id=uuid.uuid4(),
        attempt_number=1,
        pages=(PageText(1, "a", "A", "NFC;v1"), PageText(2, "b", None, None)),
    )
    assert text.joined() == "a\fb"
    assert text.joined("normalized") == "A\f"
    assert text.joined("raw", separator="\n") == "a\nb"
    with pytest.raises(ValueError):
        text.joined("corrected")  # type: ignore[arg-type]
