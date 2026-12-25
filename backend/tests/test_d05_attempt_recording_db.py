"""D05/D06/E02 database tests: recording attempt outcomes with fencing.

Spec: docs/09-implementation/backend/D05-worker-integration-2026-12-15.md
AI-written under DEC-23. Real migrations under the B04-R01 guard; synthetic data.

``simulate_claim`` is a TEST-ONLY way to claim one chosen job. The real claim
(``queue.claim_next``) takes the oldest job and has its own tests. It writes the state D01-T3 describes (processing, lease,
attempt_count, open attempt row) so the recording side can be verified now.
"""

from __future__ import annotations

import dataclasses
import io
import uuid
from dataclasses import dataclass

import pytest
from sqlalchemy import text
from sqlalchemy.engine import Engine

from app.db.session import create_session_factory, session_scope
from app.db.uow import UnitOfWork
from app.modules.documents.upload_service import (
    DocumentUploadService,
    IntakePolicy,
    UploadRequest,
)
from app.modules.ocr.attempts import (
    AttemptRecorder,
    ClaimedJob,
    StaleAttempt,
    process_claimed_job,
)
from app.modules.ocr.normalization import NormalizedText
from app.modules.ocr.processing import (
    AttemptOutcome,
    AttemptPolicy,
    ProcessedPage,
    TransientEngineError,
)
from app.modules.ocr.service import JobPolicy, OcrSubmissionService
from app.modules.users.models import Account, User
from app.shared.context import ActorContext
from app.shared.storage.memory import InMemoryStorage
from tests.tenancy import make_member

pytestmark = pytest.mark.db

PDF = b"%PDF-1.4\n%\xe2\xe3\xcf\xd3\n" + b"synthetic pipeline payload " * 20
POLICY = AttemptPolicy(
    max_attempts=3,
    backoff_base_seconds=30.0,
    backoff_multiplier=2.0,
    backoff_max_seconds=600.0,
    max_pages=10,
    max_raw_bytes_per_page=10_000,
    normal_form="NFC",
    normalization_policy_version="test-v1",
)


class AllowAll:
    def authorize(self, actor, action, *, resource=None):
        return None


@dataclass
class World:
    engine: Engine
    storage: InMemoryStorage
    actor: ActorContext
    other_account: uuid.UUID
    document_id: uuid.UUID
    storage_key: str

    def uow(self) -> UnitOfWork:
        return UnitOfWork(create_session_factory(self.engine))

    def start(self, key: str = "k1", max_attempts: int = 3) -> uuid.UUID:
        service = OcrSubmissionService(
            uow_factory=self.uow, authorizer=AllowAll(), policy=JobPolicy(max_attempts=max_attempts)
        )
        return service.start_job(self.actor, self.document_id, key).job.id


@pytest.fixture()
def world(migrated_engine: Engine) -> World:
    with session_scope(create_session_factory(migrated_engine)) as session:
        account, other = Account(name="A"), Account(name="B")
        user = User(oidc_subject="sub-a", oidc_issuer="https://idp.example.test", email="a@example.com", display_name="a")
        session.add_all([account, other, user])
        session.flush()
        make_member(session, account.id, user.id)
        actor = ActorContext(
            account_id=account.id,
            user_id=user.id,
            role="member",
            auth_method="oidc_session",
            scopes=frozenset(),
            request_id="req",
            api_key_id=None,
        )
        other_id = other.id
    storage = InMemoryStorage()
    upload = DocumentUploadService(
        uow_factory=lambda: UnitOfWork(create_session_factory(migrated_engine)),
        storage=storage,
        authorizer=AllowAll(),
        policy=IntakePolicy(allowed_mime_types=frozenset({"application/pdf"}), max_bytes=4096),
        obligation_sink=lambda obligation: pytest.fail("unexpected obligation"),
    )
    document = upload.upload(actor, io.BytesIO(PDF), UploadRequest(name="scan.pdf"))
    return World(migrated_engine, storage, actor, other_id, document.id, document.storage_key)


def simulate_claim(world: World, job_id: uuid.UUID, worker: str = "w1") -> ClaimedJob:
    """TEST-ONLY stand-in for D01-T3, for one chosen job."""
    token = uuid.uuid4()
    with world.engine.begin() as c:
        row = c.execute(
            text(
                "UPDATE ocr_jobs SET status='processing', attempt_count=attempt_count+1, "
                "lease_owner=:w, lease_token=:t, lease_expires_at=now()+interval '5 minutes', "
                "started_at=coalesce(started_at, now()), next_retry_at=NULL "
                "WHERE id=:j AND status='queued' "
                "RETURNING account_id, document_id, attempt_count, max_attempts, "
                "(SELECT storage_key FROM documents d WHERE d.id=document_id) AS storage_key, "
                "(SELECT mime_type FROM documents d WHERE d.id=document_id) AS mime_type"
            ),
            {"w": worker, "t": token, "j": job_id},
        ).one()
        c.execute(
            text(
                "INSERT INTO ocr_job_attempts (id, job_id, account_id, attempt_number, worker_id, lease_token) "
                "VALUES (:i, :j, :a, :n, :w, :t)"
            ),
            {"i": uuid.uuid4(), "j": job_id, "a": row.account_id, "n": row.attempt_count, "w": worker, "t": token},
        )
    return ClaimedJob(job_id, row.account_id, row.document_id, row.attempt_count, row.max_attempts, token,
                      row.storage_key, row.mime_type)


def page(n: int, raw: str) -> ProcessedPage:
    import unicodedata

    return ProcessedPage(n, raw, NormalizedText(unicodedata.normalize("NFC", raw), "NFC", "test-v1"))


def completed(attempt: int, *pages: ProcessedPage) -> AttemptOutcome:
    return AttemptOutcome(kind="completed", attempt_number=attempt, pages=pages)


def record(world: World, claimed: ClaimedJob, outcome: AttemptOutcome):
    with world.uow() as w:
        return AttemptRecorder(w.session).record(claimed, outcome)


def job_row(world: World, job_id):
    with world.engine.connect() as c:
        return c.execute(text("SELECT * FROM ocr_jobs WHERE id=:j"), {"j": job_id}).mappings().one()


def attempts(world: World, job_id):
    with world.engine.connect() as c:
        return c.execute(
            text("SELECT attempt_number, outcome, error_code, finished_at FROM ocr_job_attempts "
                 "WHERE job_id=:j ORDER BY attempt_number"),
            {"j": job_id},
        ).all()


def pages_of(world: World, job_id):
    with world.engine.connect() as c:
        return c.execute(
            text("SELECT page_number, attempt_number, raw_text, normalized_text, unicode_policy "
                 "FROM page_results WHERE job_id=:j ORDER BY attempt_number, page_number"),
            {"j": job_id},
        ).all()


# -- outcomes -------------------------------------------------------------------


def test_d05_db_01_completed_persists_raw_and_normalized_pages_atomically(world):
    job_id = world.start()
    claimed = simulate_claim(world, job_id)
    raw = "Café ខ្មែរ"
    result = record(world, claimed, completed(1, page(2, "two"), page(1, raw)))
    assert result.status == "completed" and result.lease_token is None
    assert result.finished_at is not None and result.last_error_code is None
    rows = pages_of(world, job_id)
    assert [(r.page_number, r.attempt_number) for r in rows] == [(1, 1), (2, 1)]
    assert rows[0].raw_text == raw and rows[0].normalized_text == "Café ខ្មែរ"
    assert rows[0].unicode_policy == "NFC;test-v1"
    ((number, outcome, code, finished),) = attempts(world, job_id)
    assert (number, outcome, code) == (1, "completed", None) and finished is not None


def test_d05_db_02_retry_requeues_with_a_delay_then_a_later_attempt_completes(world):
    job_id = world.start()
    first = simulate_claim(world, job_id)
    retry = AttemptOutcome(kind="retry", attempt_number=1, error_code="engine_transient", retry_after_seconds=30.0)
    result = record(world, first, retry)
    row = job_row(world, job_id)
    assert result.status == "queued" and row["lease_token"] is None
    assert row["last_error_code"] == "engine_transient" and row["finished_at"] is None
    with world.engine.connect() as c:
        delay = c.execute(text("SELECT extract(epoch FROM next_retry_at - now()) FROM ocr_jobs WHERE id=:j"),
                          {"j": job_id}).scalar_one()
    assert 25 < float(delay) <= 30
    second = simulate_claim(world, job_id)
    assert second.attempt_number == 2
    record(world, second, completed(2, page(1, "ok")))
    assert [(r.page_number, r.attempt_number) for r in pages_of(world, job_id)] == [(1, 2)]
    assert [(a.attempt_number, a.outcome) for a in attempts(world, job_id)] == [(1, "retry"), (2, "completed")]


def test_d05_db_03_terminal_failure_finishes_the_job(world):
    job_id = world.start()
    claimed = simulate_claim(world, job_id)
    result = record(world, claimed, AttemptOutcome(kind="failed", attempt_number=1, error_code="invalid_output"))
    assert result.status == "failed" and result.finished_at is not None
    assert result.last_error_code == "invalid_output" and pages_of(world, job_id) == []


# -- fencing and duplicates -------------------------------------------------------


def test_d05_db_10_a_wrong_token_writes_nothing(world):
    job_id = world.start()
    claimed = simulate_claim(world, job_id)
    forged = dataclasses.replace(claimed, lease_token=uuid.uuid4())
    with pytest.raises(StaleAttempt):
        record(world, forged, completed(1, page(1, "x")))
    assert job_row(world, job_id)["status"] == "processing"
    assert pages_of(world, job_id) == [] and attempts(world, job_id)[0].outcome is None


def test_d05_db_11_a_late_worker_cannot_overwrite_a_newer_attempt(world):
    job_id = world.start()
    old = simulate_claim(world, job_id, worker="slow")
    # The old worker's lease is taken away (what D3 recovery will do) and a new attempt starts.
    with world.engine.begin() as c:
        c.execute(text("UPDATE ocr_jobs SET status='queued', lease_owner=NULL, lease_token=NULL, "
                       "lease_expires_at=NULL WHERE id=:j"), {"j": job_id})
    new = simulate_claim(world, job_id, worker="fast")
    record(world, new, completed(2, page(1, "new")))
    with pytest.raises(StaleAttempt):
        record(world, old, completed(1, page(1, "old")))
    assert [(r.attempt_number, r.raw_text) for r in pages_of(world, job_id)] == [(2, "new")]


def test_d05_db_12_resending_the_same_outcome_is_idempotent(world):
    job_id = world.start()
    claimed = simulate_claim(world, job_id)
    outcome = completed(1, page(1, "once"))
    first = record(world, claimed, outcome)
    again = record(world, claimed, outcome)
    assert again == first
    assert len(pages_of(world, job_id)) == 1


def test_d05_db_13_a_different_outcome_after_finishing_is_stale(world):
    job_id = world.start()
    claimed = simulate_claim(world, job_id)
    record(world, claimed, completed(1, page(1, "done")))
    with pytest.raises(StaleAttempt):
        record(world, claimed, AttemptOutcome(kind="failed", attempt_number=1, error_code="x"))
    assert job_row(world, job_id)["status"] == "completed"


def test_d05_db_14_another_account_cannot_record_on_the_job(world):
    job_id = world.start()
    claimed = simulate_claim(world, job_id)
    foreign = dataclasses.replace(claimed, account_id=world.other_account)
    with pytest.raises(StaleAttempt):
        record(world, foreign, completed(1, page(1, "x")))
    assert job_row(world, job_id)["status"] == "processing"


def test_d05_db_15_a_failing_page_insert_rolls_back_everything(world):
    """All or nothing: a duplicate page row aborts the whole record call."""
    job_id = world.start()
    claimed = simulate_claim(world, job_id)
    with pytest.raises(Exception):
        record(world, claimed, completed(1, page(1, "a"), page(1, "a-again")))
    row = job_row(world, job_id)
    assert row["status"] == "processing" and row["lease_token"] == claimed.lease_token
    assert pages_of(world, job_id) == [] and attempts(world, job_id)[0].outcome is None


# -- the worker step end to end ------------------------------------------------------


@dataclass
class StoredPage:
    """Page source reading the stored object (a stand-in for Kimheang's page rendering)."""

    page_number: int
    storage: InMemoryStorage
    key: str

    def open(self):
        return self.storage.get(self.key)


class FakeEngine:
    def __init__(self, error: Exception | None = None):
        self.error = error

    def recognize(self, image, *, page_number):
        if self.error is not None:
            raise self.error
        assert image.read(8) == b"%PDF-1.4"  # it really received the stored bytes
        return f"page {page_number} text".encode()


def test_d05_db_20_upload_to_persisted_results(world):
    """upload → start_job → (simulated claim) → process_claimed_job → results."""
    job_id = world.start()
    claimed = simulate_claim(world, job_id)
    result = process_claimed_job(
        claimed,
        pages_for=lambda c: [StoredPage(n, world.storage, world.storage_key) for n in (1, 2)],
        engine=FakeEngine(),
        policy=POLICY,
        uow_factory=world.uow,
    )
    assert result.status == "completed"
    assert [(r.page_number, r.raw_text) for r in pages_of(world, job_id)] == [(1, "page 1 text"), (2, "page 2 text")]


def test_d05_db_21_the_jobs_own_retry_budget_wins_over_the_worker_config(world):
    job_id = world.start(max_attempts=1)  # submitted with a budget of one attempt
    claimed = simulate_claim(world, job_id)
    result = process_claimed_job(
        claimed,
        pages_for=lambda c: [StoredPage(1, world.storage, world.storage_key)],
        engine=FakeEngine(error=TransientEngineError("gpu busy")),
        policy=POLICY,  # the worker would allow 3
        uow_factory=world.uow,
    )
    assert result.status == "failed" and result.last_error_code == "engine_transient"


def test_d05_db_22_a_storage_failure_while_opening_pages_is_retried(world):
    job_id = world.start()
    claimed = simulate_claim(world, job_id)

    def broken_pages(c):
        raise OSError("object store unreachable")

    result = process_claimed_job(
        claimed, pages_for=broken_pages, engine=FakeEngine(), policy=POLICY, uow_factory=world.uow
    )
    assert result.status == "queued" and result.last_error_code == "engine_unexpected"


def test_d05_db_16_concurrent_duplicate_recording_waits_then_is_idempotent(world):
    """Two real connections record the same attempt (a duplicate delivery).
    T2 must wait on T1's row lock, then see the finished attempt and return
    the stored job: no error, no second set of page rows."""
    import threading
    import time

    job_id = world.start()
    claimed = simulate_claim(world, job_id)
    outcome = completed(1, page(1, "once"))
    seen: dict[str, object] = {}

    def second() -> None:
        try:
            seen["result"] = record(world, claimed, outcome)
        except Exception as error:  # noqa: BLE001 - reported by the assertion below
            seen["error"] = error

    with world.uow() as w:
        first = AttemptRecorder(w.session).record(claimed, outcome)
        thread = threading.Thread(target=second)
        thread.start()
        time.sleep(0.5)
        seen["blocked"] = thread.is_alive()
    thread.join(timeout=10)

    assert seen["blocked"] is True
    assert "error" not in seen, seen.get("error")
    assert seen["result"].id == first.id and seen["result"].status == "completed"
    assert len(pages_of(world, job_id)) == 1


# -- replay must match content, not only the outcome kind (F-D05-01) ----------------


def test_d05_db_17_a_resend_with_different_page_text_is_refused(world):
    from app.modules.ocr.attempts import ConflictingReplay

    job_id = world.start()
    claimed = simulate_claim(world, job_id)
    first = record(world, claimed, completed(1, page(1, "original")))
    with pytest.raises(ConflictingReplay):
        record(world, claimed, completed(1, page(1, "tampered")))
    with pytest.raises(ConflictingReplay):  # an extra page is different content too
        record(world, claimed, completed(1, page(1, "original"), page(2, "extra")))
    assert [r.raw_text for r in pages_of(world, job_id)] == ["original"]
    assert job_row(world, job_id)["updated_at"] == first.updated_at


def test_d05_db_18_a_resend_with_a_different_error_code_is_refused(world):
    from app.modules.ocr.attempts import ConflictingReplay

    job_id = world.start()
    claimed = simulate_claim(world, job_id)
    record(world, claimed, AttemptOutcome(kind="failed", attempt_number=1, error_code="invalid_output"))
    again = record(world, claimed, AttemptOutcome(kind="failed", attempt_number=1, error_code="invalid_output"))
    assert again.status == "failed"
    with pytest.raises(ConflictingReplay):
        record(world, claimed, AttemptOutcome(kind="failed", attempt_number=1, error_code="engine_permanent"))
    assert job_row(world, job_id)["last_error_code"] == "invalid_output"


def test_d05_db_19_a_resend_with_a_different_normalization_policy_is_refused(world):
    from app.modules.ocr.attempts import ConflictingReplay

    job_id = world.start()
    claimed = simulate_claim(world, job_id)
    record(world, claimed, completed(1, page(1, "same")))
    other_policy = ProcessedPage(1, "same", NormalizedText("same", "NFC", "test-v2"))
    with pytest.raises(ConflictingReplay):
        record(world, claimed, completed(1, other_policy))


def test_d05_db_23_an_outcome_for_another_attempt_number_is_refused(world):
    job_id = world.start()
    claimed = simulate_claim(world, job_id)
    with pytest.raises(ValueError, match="different attempt"):
        record(world, claimed, completed(2, page(1, "x")))
    assert job_row(world, job_id)["status"] == "processing" and pages_of(world, job_id) == []


def test_d05_db_24_a_retry_on_the_final_attempt_is_refused(world):
    """D01 guard for processing -> queued: attempt < max (F-D05-02)."""
    job_id = world.start(max_attempts=1)
    claimed = simulate_claim(world, job_id)
    retry = AttemptOutcome(kind="retry", attempt_number=1, error_code="engine_transient", retry_after_seconds=5.0)
    with pytest.raises(ValueError, match="retry budget"):
        record(world, claimed, retry)
    row = job_row(world, job_id)
    assert row["status"] == "processing" and row["lease_token"] == claimed.lease_token
    assert attempts(world, job_id)[0].outcome is None


def test_d05_db_25_a_claim_naming_another_document_writes_nothing(world):
    """F-ISO-01: page rows must belong to the JOB's document. The composite
    FKs only prove "same account", so the recorder must check it."""
    import hashlib

    from app.modules.documents.repository import NewDocument, SqlDocumentRepository

    other_doc = uuid.uuid4()
    with world.uow() as w:
        SqlDocumentRepository(w.session).add(
            world.actor.scope(),
            NewDocument(
                id=other_doc, owner_user_id=world.actor.user_id, folder_id=None, name="other.pdf",
                mime_type="application/pdf", size_bytes=10, content_sha256=hashlib.sha256(b"o").hexdigest(),
                source="upload", storage_key=f"{world.actor.account_id}/{other_doc}/original",
            ),
        )
    job_id = world.start()
    claimed = simulate_claim(world, job_id)
    wrong = dataclasses.replace(claimed, document_id=other_doc)
    with pytest.raises(StaleAttempt):
        record(world, wrong, completed(1, page(1, "misfiled")))
    assert pages_of(world, job_id) == [] and job_row(world, job_id)["status"] == "processing"
