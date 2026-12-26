"""Local functional demonstration of the SmartOCR processing workflow (SYNTHETIC).

Spec: docs/09-implementation/backend/MVP-workflow-demo-2026-12-15.md
AI-written under DEC-25. Real Alembic migrations on a disposable PostgreSQL
(B04-R01 guard), real services and repositories, synthetic data only.

What is REAL here: the schema, upload intake (type sniffing, size limit,
SHA-256), the upload saga with compensation, the document/OCR repositories,
the OCR submission service, the attempt core (validation, normalization,
classification), the attempt recorder (fencing, atomic persistence), the
result reader, the account snapshot and the object audit.

What is SYNTHETIC (not production integration):

* ``InMemoryStorage`` instead of Cloudflare R2 (B-06/B-11);
* ``simulate_claim`` instead of the queue claim (D3, ADR-003 Proposed);
* ``ScriptedEngine`` instead of the dots.mOCR/vLLM adapter (Kimheang);
* ``WholeFilePage`` instead of PDF page rendering (Kimheang): every "page"
  hands the engine the stored original bytes;
* ``AllowAll`` instead of the real ``Authorizer`` (Kimheang, Q14);
* no HTTP route: services are called directly (routes are Kimheang's).
"""

from __future__ import annotations

import hashlib
import io
import uuid
from dataclasses import dataclass
from types import SimpleNamespace

import pytest
from sqlalchemy import text
from sqlalchemy.engine import Engine

from app.db.session import create_session_factory, session_scope
from app.db.uow import UnitOfWork
from app.modules.documents.object_audit import ObjectFinding, audit_document_objects
from app.modules.documents.upload_service import DocumentUploadService, IntakePolicy, UploadRequest
from app.modules.ocr.attempts import ClaimedJob, process_claimed_job
from app.modules.ocr.processing import AttemptPolicy, TransientEngineError
from app.modules.ocr.result_reader import OcrResultService
from app.modules.ocr.service import JobPolicy, OcrSubmissionService
from app.modules.reports.repository import ReportRepository
from app.modules.users.models import Account, User
from app.shared.context import ActorContext
from app.shared.errors import Conflict, PayloadTooLarge, StorageUnavailable, UnsupportedMediaType
from app.shared.storage.integrity import verify_stored_object
from app.shared.storage.memory import InMemoryStorage
from tests.tenancy import make_member
from tests.test_d05_attempt_recording_db import simulate_claim

pytestmark = pytest.mark.db

PDF = b"%PDF-1.4\n%\xe2\xe3\xcf\xd3\n" + b"synthetic invoice, no real data " * 10
POLICY = AttemptPolicy(
    max_attempts=3,
    backoff_base_seconds=1.0,
    backoff_multiplier=2.0,
    backoff_max_seconds=1.0,
    max_pages=10,
    max_raw_bytes_per_page=10_000,
    normal_form="NFC",
    normalization_policy_version="demo-v1",
)


class AllowAll:
    """SYNTHETIC: stands in for Kimheang's Authorizer."""

    def authorize(self, actor, action, *, resource=None):
        return None


@dataclass
class WholeFilePage:
    """SYNTHETIC page source: hands the engine the stored original."""

    page_number: int
    storage: InMemoryStorage
    key: str

    def open(self):
        return self.storage.get(self.key)


class ScriptedEngine:
    """SYNTHETIC engine: returns scripted UTF-8 text per page, or raises."""

    def __init__(self, pages: dict[int, str] | None = None, error: Exception | None = None):
        self.pages = pages or {}
        self.error = error
        self.calls = 0

    def recognize(self, image, *, page_number):
        self.calls += 1
        if self.error is not None:
            raise self.error
        assert image.read(5) == b"%PDF-"  # it received the stored bytes
        return self.pages[page_number].encode("utf-8")


@dataclass
class Demo:
    engine: Engine
    storage: InMemoryStorage
    actor: ActorContext
    other_actor: ActorContext

    def uow(self) -> UnitOfWork:
        return UnitOfWork(create_session_factory(self.engine))

    def uploads(self, *, max_bytes: int = 4096, obligations: list | None = None) -> DocumentUploadService:
        return DocumentUploadService(
            uow_factory=self.uow,
            storage=self.storage,
            authorizer=AllowAll(),
            policy=IntakePolicy(allowed_mime_types=frozenset({"application/pdf"}), max_bytes=max_bytes),
            obligation_sink=(obligations.append if obligations is not None
                             else lambda o: pytest.fail("unexpected obligation")),
        )

    def jobs(self) -> OcrSubmissionService:
        return OcrSubmissionService(uow_factory=self.uow, authorizer=AllowAll(), policy=JobPolicy(max_attempts=3))

    def results(self) -> OcrResultService:
        return OcrResultService(uow_factory=self.uow, authorizer=AllowAll())

    def claim(self, job_id: uuid.UUID) -> ClaimedJob:
        return simulate_claim(SimpleNamespace(engine=self.engine), job_id)  # SYNTHETIC (D3)

    def work(self, claimed: ClaimedJob, key: str, engine: ScriptedEngine, pages=(1,)):
        return process_claimed_job(
            claimed,
            pages_for=lambda c: [WholeFilePage(n, self.storage, key) for n in pages],
            engine=engine,
            policy=POLICY,
            uow_factory=self.uow,
        )

    def snapshot(self):
        with self.uow() as u:
            return ReportRepository(u.session).account_snapshot(self.actor.scope())

    def audit(self, **kw):
        return audit_document_objects(
            self.actor.scope(), storage=self.storage, uow_factory=self.uow, page_size=50, **kw
        )

    def count(self, table: str) -> int:
        with self.engine.connect() as c:
            return c.execute(text(f"SELECT count(*) FROM {table}")).scalar_one()


def _actor(account_id, user_id) -> ActorContext:
    return ActorContext(
        account_id=account_id, user_id=user_id, role="member", auth_method="oidc_session",
        scopes=frozenset(), request_id="demo", api_key_id=None,
    )


@pytest.fixture()
def demo(migrated_engine: Engine) -> Demo:
    # Step 1: synthetic accounts, users and active memberships.
    with session_scope(create_session_factory(migrated_engine)) as session:
        account, other = Account(name="Demo Co"), Account(name="Other Co")
        user = User(oidc_subject="demo-sub", oidc_issuer="https://idp.example.test", email="demo@example.invalid", display_name="Demo")
        stranger = User(oidc_subject="other-sub", oidc_issuer="https://idp.example.test", email="other@example.invalid", display_name="Other")
        session.add_all([account, other, user, stranger])
        session.flush()
        make_member(session, account.id, user.id)
        make_member(session, other.id, stranger.id)
        actor, other_actor = _actor(account.id, user.id), _actor(other.id, stranger.id)
    return Demo(migrated_engine, InMemoryStorage(), actor, other_actor)


# -- the happy path, steps 1-13 ---------------------------------------------------------


def test_mvp_01_upload_to_text_status_reports_and_audit(demo):
    # Steps 2-5: upload; intake sniffs the type, enforces the size limit,
    # hashes the bytes, stores them, and the saga commits the metadata row.
    document = demo.uploads().upload(demo.actor, io.BytesIO(PDF), UploadRequest(name="invoice-001.pdf"))
    assert document.mime_type == "application/pdf" and document.size_bytes == len(PDF)
    assert document.content_sha256 == hashlib.sha256(PDF).hexdigest()
    assert document.storage_key.startswith(f"{demo.actor.account_id}/")
    verify_stored_object(demo.storage, document.storage_key,
                         expected_size=document.size_bytes, expected_sha256=document.content_sha256)
    assert demo.results().document_view(demo.actor, document.id).status == "not_processed"

    # Step 6: submit an OCR job (created + queued in one transaction).
    submission = demo.jobs().start_job(demo.actor, document.id, "demo-key-1")
    assert submission.created and submission.job.status == "queued"
    assert demo.results().document_view(demo.actor, document.id).status == "queued"

    # Step 7: SYNTHETIC claim (D3 open).
    claimed = demo.claim(submission.job.id)
    assert demo.results().document_view(demo.actor, document.id).status == "processing"

    # Steps 8-10: worker step with the scripted engine; mixed Khmer/English,
    # page 1 has a decomposed "é" so normalization is visible.
    engine = ScriptedEngine({1: "INVOICE Café ១២៣", 2: "សរុប Total: 42.00 USD"})
    job = demo.work(claimed, document.storage_key, engine, pages=(1, 2))
    assert job.status == "completed" and engine.calls == 2

    # Step 11: status and text.
    view = demo.results().document_view(demo.actor, document.id)
    # Kimheang review §3: success sets review_state='pending' in the same
    # transaction, so the derived status is needs_review.
    assert view.status == "needs_review"
    assert [p.page_number for p in view.text.pages] == [1, 2]
    assert view.text.pages[0].raw_text == "INVOICE Café ១២៣"  # raw kept exactly
    assert view.text.pages[0].normalized_text == "INVOICE Café ១២៣"  # NFC
    assert view.text.pages[0].unicode_policy == "NFC;demo-v1"
    assert view.text.joined("normalized") == "INVOICE Café ១២៣\fសរុប Total: 42.00 USD"

    # Step 12: a reviewer accepts the result (the review workflow itself is not
    # built yet; simulated with the state the future endpoint will set).
    with demo.engine.begin() as c:
        c.execute(text("UPDATE documents SET review_state='accepted' WHERE id=:d"), {"d": document.id})
    assert demo.results().document_view(demo.actor, document.id).status == "completed"

    # Step 13: account summary.
    s = demo.snapshot()
    assert (s.documents_active, s.pages_recognized, s.attempts_recorded) == (1, 2, 1)
    assert s.documents_by_ocr_status["completed"] == 1 and s.jobs_by_status["completed"] == 1

    # Step 14: read-only storage reconciliation.
    report = demo.audit(verify_content=True)
    assert (report.documents_checked, report.findings, report.complete) == (1, (), True)


# -- failure scenarios not already covered against the database --------------------------


@pytest.mark.parametrize(
    ("payload", "max_bytes", "error"),
    [(b"plain text, not a PDF", 4096, UnsupportedMediaType), (PDF, 64, PayloadTooLarge)],
    ids=["invalid-document", "oversized"],
)
def test_mvp_02_rejected_uploads_leave_no_row_and_no_object(demo, payload, max_bytes, error):
    with pytest.raises(error):
        demo.uploads(max_bytes=max_bytes).upload(demo.actor, io.BytesIO(payload), UploadRequest(name="x.pdf"))
    assert demo.count("documents") == 0 and demo.storage.snapshot() == {}


def test_mvp_03_storage_unavailable_on_upload_leaves_no_row(demo):
    demo.storage = InMemoryStorage(failure_hook=lambda op: ConnectionError("down") if op == "put" else None)
    with pytest.raises(StorageUnavailable):
        demo.uploads().upload(demo.actor, io.BytesIO(PDF), UploadRequest(name="x.pdf"))
    assert demo.count("documents") == 0


def test_mvp_04_db_failure_with_failed_compensation_hands_over_an_obligation(demo):
    demo.uploads().upload(demo.actor, io.BytesIO(PDF), UploadRequest(name="same.pdf"))
    healthy = demo.storage
    demo.storage = InMemoryStorage(failure_hook=lambda op: ConnectionError("down") if op == "delete" else None)
    demo.storage._objects = healthy._objects  # same bucket, deletes now fail
    obligations: list = []
    with pytest.raises(Conflict):  # the real unique index rejects the duplicate name
        demo.uploads(obligations=obligations).upload(demo.actor, io.BytesIO(PDF), UploadRequest(name="same.pdf"))
    assert demo.count("documents") == 1
    assert len(obligations) == 1 and obligations[0].key in demo.storage.snapshot()
    assert len(demo.storage.snapshot()) == 2  # the orphan the obligation will remove


def test_mvp_05_retry_exhaustion_over_three_real_attempts(demo):
    document = demo.uploads().upload(demo.actor, io.BytesIO(PDF), UploadRequest(name="flaky.pdf"))
    job_id = demo.jobs().start_job(demo.actor, document.id, "k").job.id
    busy = ScriptedEngine(error=TransientEngineError("gpu busy"))
    statuses = [demo.work(demo.claim(job_id), document.storage_key, busy).status for _ in range(3)]
    assert statuses == ["queued", "queued", "failed"]
    view = demo.results().document_view(demo.actor, document.id)
    assert view.status == "failed" and view.text is None
    s = demo.snapshot()
    assert s.failed_jobs_by_error == {"engine_transient": 1} and s.attempts_recorded == 3


def test_mvp_06_a_missing_original_fails_at_once_with_an_honest_code(demo):
    document = demo.uploads().upload(demo.actor, io.BytesIO(PDF), UploadRequest(name="gone.pdf"))
    job_id = demo.jobs().start_job(demo.actor, document.id, "k").job.id
    demo.storage.delete(document.storage_key)
    engine = ScriptedEngine({1: "never"})
    job = demo.work(demo.claim(job_id), document.storage_key, engine)
    assert (job.status, job.last_error_code, engine.calls) == ("failed", "source_missing", 0)
    report = demo.audit()
    assert report.findings == (ObjectFinding(document.id, "missing", False),)


def test_mvp_07_storage_outage_during_processing_is_retried_as_a_storage_problem(demo):
    document = demo.uploads().upload(demo.actor, io.BytesIO(PDF), UploadRequest(name="outage.pdf"))
    job_id = demo.jobs().start_job(demo.actor, document.id, "k").job.id
    demo.storage._failure_hook = lambda op: ConnectionError("down") if op == "get" else None
    job = demo.work(demo.claim(job_id), document.storage_key, ScriptedEngine({1: "x"}))
    assert (job.status, job.last_error_code) == ("queued", "storage_unavailable")
    demo.storage._failure_hook = None
    job = demo.work(demo.claim(job_id), document.storage_key, ScriptedEngine({1: "recovered"}))
    assert job.status == "completed"
    assert demo.results().document_view(demo.actor, document.id).text.joined() == "recovered"


def test_mvp_08_another_account_cannot_read_or_count_the_workflow(demo):
    document = demo.uploads().upload(demo.actor, io.BytesIO(PDF), UploadRequest(name="private.pdf"))
    job_id = demo.jobs().start_job(demo.actor, document.id, "k").job.id
    demo.work(demo.claim(job_id), document.storage_key, ScriptedEngine({1: "confidential"}))
    from app.shared.errors import ResourceNotFound

    with pytest.raises(ResourceNotFound):
        demo.results().document_view(demo.other_actor, document.id)
    with pytest.raises(ResourceNotFound):
        demo.jobs().get_job(demo.other_actor, job_id)
    with demo.uow() as u:
        other = ReportRepository(u.session).account_snapshot(demo.other_actor.scope())
    assert other.documents_active == 0 and other.pages_recognized == 0
    assert audit_document_objects(demo.other_actor.scope(), storage=demo.storage,
                                  uow_factory=demo.uow, page_size=10).documents_checked == 0
