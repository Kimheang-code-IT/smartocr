"""E02/E05 database tests: reading a document's OCR status and text.

Spec: docs/09-implementation/backend/E02-results-reports-lifecycle-2026-12-15.md
AI-written under DEC-24. Real migrations under the B04-R01 guard; synthetic
data. Reuses the D05 fixtures; ``simulate_claim`` stands in for D3.
"""

from __future__ import annotations

import pytest
from sqlalchemy import text

from app.modules.ocr.result_reader import OcrResultReader, OcrResultService
from app.modules.documents.repository import SqlDocumentRepository
from app.shared.context import Scope
from app.shared.errors import ResourceNotFound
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


def view(world, *, scope=None, include_trashed=False):
    with world.uow() as w:
        return OcrResultReader(w.session).view(
            scope or world.actor.scope(), world.document_id, include_trashed=include_trashed
        )


def set_review_state(world, state):
    with world.engine.begin() as c:
        c.execute(text("UPDATE documents SET review_state=:s WHERE id=:d"), {"s": state, "d": world.document_id})


def test_e02_db_01_no_job_yet(world):
    result = view(world)
    assert (result.status, result.latest_job, result.text) == ("not_processed", None, None)


def test_e02_db_02_queued_then_processing(world):
    job_id = world.start()
    assert view(world).status == "queued"
    simulate_claim(world, job_id)
    result = view(world)
    assert result.status == "processing" and result.latest_job.id == job_id and result.text is None


def test_e02_db_03_completed_text_is_page_ordered_with_provenance(world):
    job_id = world.start()
    claimed = simulate_claim(world, job_id)
    record(world, claimed, completed(1, page(3, "three"), page(1, "Café"), page(2, "ខ្មែរ")))
    result = view(world)
    # Kimheang review §3: a successful attempt sets review_state='pending' in the
    # same transaction, so the derived status is needs_review until accepted.
    assert result.status == "needs_review" and result.text.job_id == job_id
    assert [p.page_number for p in result.text.pages] == [1, 2, 3]
    first = result.text.pages[0]
    assert first.raw_text == "Café" and first.normalized_text == "Café" and first.unicode_policy == "NFC;test-v1"
    assert result.text.joined() == "Café\fខ្មែរ\fthree"
    set_review_state(world, "accepted")
    assert view(world).status == "completed"


def test_e02_db_04_pending_review_shows_needs_review(world):
    record(world, simulate_claim(world, world.start()), completed(1, page(1, "x")))
    set_review_state(world, "pending")
    assert view(world).status == "needs_review"
    set_review_state(world, "accepted")
    assert view(world).status == "completed"


def test_e02_db_05_failed_job_has_no_text(world):
    claimed = simulate_claim(world, world.start())
    record(world, claimed, AttemptOutcome(kind="failed", attempt_number=1, error_code="invalid_output"))
    result = view(world)
    assert result.status == "failed" and result.latest_job.last_error_code == "invalid_output"
    assert result.text is None


def test_e02_db_06_a_rerun_keeps_the_previous_text_readable(world):
    first = world.start("first")
    record(world, simulate_claim(world, first), completed(1, page(1, "old text")))
    second = world.start("second")
    claimed = simulate_claim(world, second)
    during = view(world)
    assert during.status == "processing" and during.latest_job.id == second
    assert during.text.job_id == first and during.text.joined() == "old text"
    record(world, claimed, AttemptOutcome(kind="failed", attempt_number=1, error_code="engine_permanent"))
    after = view(world)
    assert after.status == "failed" and after.text.job_id == first


def test_e02_db_07_only_the_completing_attempts_pages_are_read(world):
    job_id = world.start()
    first = simulate_claim(world, job_id)
    record(world, first, AttemptOutcome(kind="retry", attempt_number=1, error_code="t", retry_after_seconds=0.0))
    # A stray attempt-1 row (not written by the recorder) must not leak into the result.
    with world.engine.begin() as c:
        # Review #25: page_results now needs the document_pages row too.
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
    record(world, simulate_claim(world, job_id), completed(2, page(1, "fresh")))
    result = view(world)
    assert result.text.attempt_number == 2 and result.text.joined() == "fresh"


def test_e02_db_08_another_account_sees_nothing(world):
    record(world, simulate_claim(world, world.start()), completed(1, page(1, "secret")))
    assert view(world, scope=Scope(world.other_account)) is None
    other_actor = world.actor.__class__(**{**{f: getattr(world.actor, f) for f in world.actor.__slots__},
                                         "account_id": world.other_account})
    service = OcrResultService(uow_factory=world.uow, authorizer=AllowAll())
    with pytest.raises(ResourceNotFound):
        service.document_view(other_actor, world.document_id)
    assert service.document_view(world.actor, world.document_id).text.joined() == "secret"


def test_e02_db_09_a_trashed_document_is_hidden_unless_asked_for(world):
    record(world, simulate_claim(world, world.start()), completed(1, page(1, "kept")))
    with world.uow() as w:
        SqlDocumentRepository(w.session).trash(world.actor.scope(), world.document_id)
    assert view(world) is None
    assert view(world, include_trashed=True).text.joined() == "kept"
