"""B05-S6 database tests: OCR submission service (D02) on the real migrations.

Spec: docs/09-implementation/backend/B05-S6-services-2026-12-15.md
AI-written under DEC-22. Synthetic data; in-memory storage for the upload.
"""

from __future__ import annotations

import io
import uuid

import pytest
from sqlalchemy import text
from sqlalchemy.engine import Engine

from app.db.session import create_session_factory, session_scope
from app.db.uow import UnitOfWork
from app.modules.documents.repository import SqlDocumentRepository
from app.modules.documents.upload_service import (
    DocumentUploadService,
    IntakePolicy,
    UploadRequest,
)
from app.modules.ocr.service import START_ACTION, JobPolicy, OcrSubmissionService
from app.modules.users.models import Account, User
from tests.tenancy import make_member
from app.shared.context import ActorContext
from app.shared.errors import PermissionDenied, ResourceNotFound
from app.shared.storage.memory import InMemoryStorage

pytestmark = pytest.mark.db

PDF = b"%PDF-1.4\n%\xe2\xe3\xcf\xd3\n" + b"synthetic ocr payload " * 20


class Policy:
    """Test authorizer: allows everything except the listed actions."""

    def __init__(self, denied: frozenset[str] = frozenset()) -> None:
        self.denied = denied
        self.seen: list[str] = []

    def authorize(self, actor, action, *, resource=None):
        self.seen.append(action)
        if action in self.denied:
            raise PermissionDenied("denied by the test policy")


@pytest.fixture()
def setup(migrated_engine: Engine):
    actors = {}
    with session_scope(create_session_factory(migrated_engine)) as session:
        for tag in ("a", "b"):
            account = Account(name=f"Account {tag}")
            user = User(oidc_subject=f"sub-{tag}", oidc_issuer="https://idp.example.test", email=f"{tag}@example.com", display_name=tag)
            session.add_all([account, user])
            session.flush()
            make_member(session, account.id, user.id)
            actors[tag] = ActorContext(
                account_id=account.id,
                user_id=user.id,
                role="member",
                auth_method="oidc_session",
                scopes=frozenset(),
                request_id=f"req-{tag}",
                api_key_id=None,
            )

    def uow() -> UnitOfWork:
        return UnitOfWork(create_session_factory(migrated_engine))

    upload = DocumentUploadService(
        uow_factory=uow,
        storage=InMemoryStorage(),
        authorizer=Policy(),
        policy=IntakePolicy(allowed_mime_types=frozenset({"application/pdf"}), max_bytes=4096),
        obligation_sink=lambda obligation: pytest.fail("unexpected obligation"),
    )
    document = upload.upload(actors["a"], io.BytesIO(PDF), UploadRequest(name="scan.pdf"))
    return actors, document, uow


def service(uow, policy=None) -> OcrSubmissionService:
    return OcrSubmissionService(
        uow_factory=uow, authorizer=policy or Policy(), policy=JobPolicy(max_attempts=4)
    )


def statuses(engine: Engine):
    with engine.connect() as c:
        return c.execute(text("SELECT status, max_attempts FROM ocr_jobs")).all()


def test_s6_ocr_db_01_upload_then_start_job_commits_a_queued_job(migrated_engine, setup):
    """The first two pipeline steps, joined: upload -> start_job -> queued."""
    actors, document, uow = setup
    result = service(uow).start_job(actors["a"], document.id, "req-key-1")
    assert result.created is True
    assert result.job.status == "queued" and result.job.queued_at is not None
    assert result.job.document_id == document.id
    assert statuses(migrated_engine) == [("queued", 4)]


def test_s6_ocr_db_02_replay_returns_the_original_without_requeueing(migrated_engine, setup):
    actors, document, uow = setup
    first = service(uow).start_job(actors["a"], document.id, "k")
    again = service(uow).start_job(actors["a"], document.id, "k")
    assert again.created is False and again.job == first.job
    assert len(statuses(migrated_engine)) == 1


def test_s6_ocr_db_03_documents_outside_the_account_or_trashed_are_not_found(migrated_engine, setup):
    actors, document, uow = setup
    with pytest.raises(ResourceNotFound):
        service(uow).start_job(actors["b"], document.id, "k")  # account B
    with uow() as w:
        SqlDocumentRepository(w.session).trash(actors["a"].scope(), document.id)
    with pytest.raises(ResourceNotFound):
        service(uow).start_job(actors["a"], document.id, "k2")
    assert statuses(migrated_engine) == []


def test_s6_ocr_db_04_denied_actor_creates_nothing(migrated_engine, setup):
    actors, document, uow = setup
    policy = Policy(denied=frozenset({START_ACTION}))
    with pytest.raises(PermissionDenied):
        service(uow, policy).start_job(actors["a"], document.id, "k")
    assert policy.seen == [START_ACTION]
    assert statuses(migrated_engine) == []


def test_s6_ocr_db_05_get_job_is_scoped(migrated_engine, setup):
    actors, document, uow = setup
    job = service(uow).start_job(actors["a"], document.id, "k").job
    assert service(uow).get_job(actors["a"], job.id) == job
    for actor, job_id in ((actors["b"], job.id), (actors["a"], uuid.uuid4())):
        with pytest.raises(ResourceNotFound) as info:
            service(uow).get_job(actor, job_id)
        assert info.value.resource == "job"


def test_s6_ocr_db_06_job_policy_has_no_silent_default():
    with pytest.raises(ValueError):
        JobPolicy(max_attempts=0)
