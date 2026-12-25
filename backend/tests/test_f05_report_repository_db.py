"""F05 database tests: account snapshot counts.

Spec: docs/09-implementation/backend/E02-results-reports-lifecycle-2026-12-15.md
AI-written under DEC-24. Real migrations under the B04-R01 guard; synthetic
data. Reuses the D05 fixtures; ``simulate_claim`` stands in for D3.
"""

from __future__ import annotations

import hashlib
import uuid

import pytest
from sqlalchemy import text

from app.modules.documents.repository import NewDocument, SqlDocumentRepository
from app.modules.ocr.service import JobPolicy, OcrSubmissionService
from app.modules.reports.repository import AccountSnapshot, ReportRepository
from app.shared.context import Scope
from tests.test_d05_attempt_recording_db import (  # noqa: F401  (world is a fixture)
    AllowAll,
    AttemptOutcome,
    completed,
    page,
    record,
    simulate_claim,
    world,
)

pytestmark = pytest.mark.db


def snapshot(world, scope=None) -> AccountSnapshot:
    with world.uow() as w:
        return ReportRepository(w.session).account_snapshot(scope or world.actor.scope())


def add_document(world, name: str) -> uuid.UUID:
    doc_id = uuid.uuid4()
    with world.uow() as w:
        SqlDocumentRepository(w.session).add(
            world.actor.scope(),
            NewDocument(
                id=doc_id, owner_user_id=world.actor.user_id, folder_id=None, name=name,
                mime_type="application/pdf", size_bytes=10,
                content_sha256=hashlib.sha256(name.encode()).hexdigest(), source="upload",
                storage_key=f"{world.actor.account_id}/{doc_id}/original",
            ),
        )
    return doc_id


def start(world, document_id, key) -> uuid.UUID:
    service = OcrSubmissionService(uow_factory=world.uow, authorizer=AllowAll(), policy=JobPolicy(3))
    return service.start_job(world.actor, document_id, key).job.id


def test_f05_db_01_an_empty_account_has_every_key_at_zero(world):
    empty = snapshot(world, Scope(world.other_account))
    assert (empty.documents_active, empty.documents_trashed) == (0, 0)
    assert set(empty.documents_by_ocr_status.values()) == {0} and len(empty.documents_by_ocr_status) == 6
    assert empty.jobs_by_status == dict.fromkeys(("pending", "queued", "processing", "completed", "failed"), 0)
    assert (empty.failed_jobs_by_error, empty.pages_recognized, empty.attempts_recorded) == ({}, 0, 0)


def test_f05_db_02_counts_reconcile_with_the_fixture_rows(world):
    # world.document_id: completed twice (re-run), 2 pages each run -> 4 pages recognized
    record(world, simulate_claim(world, world.start("a")), completed(1, page(1, "x"), page(2, "y")))
    record(world, simulate_claim(world, world.start("b")), completed(1, page(1, "x"), page(2, "y")))
    failed = add_document(world, "failed.pdf")
    record(world, simulate_claim(world, start(world, failed, "f")),
           AttemptOutcome(kind="failed", attempt_number=1, error_code="invalid_output"))
    review = add_document(world, "review.pdf")
    record(world, simulate_claim(world, start(world, review, "r")), completed(1, page(1, "z")))
    with world.engine.begin() as c:
        # Recording a successful attempt now sets 'pending' (review §3). Accept
        # the re-run document so the counts keep their intended six statuses,
        # and keep review.pdf pending for needs_review.
        c.execute(text("UPDATE documents SET review_state='accepted' WHERE id=:d"),
                  {"d": world.document_id})
        c.execute(text("UPDATE documents SET review_state='pending' WHERE id=:d"), {"d": review})
    running = add_document(world, "running.pdf")
    simulate_claim(world, start(world, running, "p"))
    queued = add_document(world, "queued.pdf")
    start(world, queued, "q")
    add_document(world, "untouched.pdf")
    trashed = add_document(world, "trashed.pdf")
    start(world, trashed, "t")
    with world.uow() as w:
        SqlDocumentRepository(w.session).trash(world.actor.scope(), trashed)

    s = snapshot(world)
    assert (s.documents_active, s.documents_trashed) == (6, 1)
    assert s.documents_by_ocr_status == {
        "not_processed": 1, "queued": 1, "processing": 1, "needs_review": 1, "completed": 1, "failed": 1,
    }
    assert sum(s.documents_by_ocr_status.values()) == s.documents_active
    # the trashed document's queued job still counts as a job
    assert s.jobs_by_status == {"pending": 0, "queued": 2, "processing": 1, "completed": 3, "failed": 1}
    assert s.failed_jobs_by_error == {"invalid_output": 1}
    assert s.pages_recognized == 5 and s.attempts_recorded == 5


def test_f05_db_03_only_completing_attempt_pages_of_completed_jobs_count(world):
    job_id = world.start()
    first = simulate_claim(world, job_id)
    record(world, first, AttemptOutcome(kind="retry", attempt_number=1, error_code="t", retry_after_seconds=0.0))
    with world.engine.begin() as c:  # a stray attempt-1 row must not be counted
        c.execute(
            text("INSERT INTO document_pages (document_id, account_id, page_number) "
                 "VALUES (:d, :a, 1)"),
            {"a": first.account_id, "d": first.document_id},
        )
        c.execute(
            text("INSERT INTO page_results (id, job_id, account_id, document_id, page_number, attempt_number, raw_text) "
                 "VALUES (gen_random_uuid(), :j, :a, :d, 1, 1, 'stale')"),
            {"j": job_id, "a": first.account_id, "d": first.document_id},
        )
    assert snapshot(world).pages_recognized == 0  # job not completed yet
    record(world, simulate_claim(world, job_id), completed(2, page(1, "a"), page(2, "b")))
    s = snapshot(world)
    assert s.pages_recognized == 2 and s.attempts_recorded == 2


def test_f05_db_04_another_accounts_data_never_leaks_into_counts(world):
    record(world, simulate_claim(world, world.start()), completed(1, page(1, "x")))
    other = snapshot(world, Scope(world.other_account))
    assert other == snapshot(world, Scope(world.other_account))
    assert other.documents_active == 0 and other.pages_recognized == 0
    assert sum(other.jobs_by_status.values()) == 0 and other.attempts_recorded == 0
    assert snapshot(world).pages_recognized == 1
