"""B05-S5 database tests: OCR job repository on a real, disposable PostgreSQL.

Spec: docs/09-implementation/backend/B05-S5-ocr-job-repository-2026-12-14.md
AI-written under DEC-20. Real migrations under the B04-R01 guard; synthetic data.
"""

from __future__ import annotations

import threading
import time
import uuid
from dataclasses import dataclass

import pytest
from sqlalchemy import text
from sqlalchemy.engine import Engine

from app.db.session import create_session_factory, session_scope
from app.db.uow import UnitOfWork
from app.modules.documents.repository import NewDocument, SqlDocumentRepository
from app.modules.ocr.repository import NewOcrJob, SqlOcrJobRepository
from app.modules.users.models import Account, User
from tests.tenancy import make_member
from app.shared.context import Scope
from app.shared.errors import Conflict, ResourceNotFound, ValidationFailed
from app.shared.pagination import PageRequest

pytestmark = pytest.mark.db


@dataclass
class Tenant:
    scope: Scope
    user_id: uuid.UUID
    doc_id: uuid.UUID


def uow(engine: Engine) -> UnitOfWork:
    return UnitOfWork(create_session_factory(engine))


def add_doc(engine: Engine, scope: Scope, user_id: uuid.UUID, name: str) -> uuid.UUID:
    with uow(engine) as w:
        return SqlDocumentRepository(w.session).add(
            scope,
            NewDocument(
                owner_user_id=user_id,
                folder_id=None,
                name=name,
                mime_type="application/pdf",
                size_bytes=10,
                content_sha256="c" * 64,
                source="upload",
                storage_key=f"{scope.account_id}/objects/{uuid.uuid4().hex}",
            ),
        ).id


@pytest.fixture()
def tenants(migrated_engine: Engine) -> tuple[Tenant, Tenant]:
    made = []
    for tag in ("a", "b"):
        with session_scope(create_session_factory(migrated_engine)) as session:
            account = Account(name=f"Account {tag}")
            user = User(oidc_subject=f"sub-{tag}", oidc_issuer="https://idp.example.test", email=f"{tag}@example.com", display_name=tag)
            session.add_all([account, user])
            session.flush()
            make_member(session, account.id, user.id)
            scope, user_id = Scope(account_id=account.id), user.id
        made.append(Tenant(scope, user_id, add_doc(migrated_engine, scope, user_id, "scan.pdf")))
    return made[0], made[1]


def job(doc_id: uuid.UUID, key: str = "key-1", max_attempts: int = 3) -> NewOcrJob:
    return NewOcrJob(document_id=doc_id, idempotency_key=key, max_attempts=max_attempts)


def job_count(engine: Engine) -> int:
    with engine.connect() as c:
        return c.execute(text("SELECT count(*) FROM ocr_jobs")).scalar_one()


# -- submit -------------------------------------------------------------------


def test_s5_db_01_submit_creates_a_pending_job_in_the_scope_account(migrated_engine, tenants):
    a, _ = tenants
    with uow(migrated_engine) as w:
        result = SqlOcrJobRepository(w.session).submit(a.scope, job(a.doc_id, max_attempts=5))
    assert result.created is True
    assert result.job.account_id == a.scope.account_id
    assert result.job.status == "pending"
    assert result.job.max_attempts == 5
    assert result.job.attempt_count == 0 and result.job.lease_token is None


def test_s5_db_02_replay_returns_the_original_job(migrated_engine, tenants):
    a, _ = tenants
    with uow(migrated_engine) as w:
        first = SqlOcrJobRepository(w.session).submit(a.scope, job(a.doc_id))
    with uow(migrated_engine) as w:
        again = SqlOcrJobRepository(w.session).submit(a.scope, job(a.doc_id))
    assert again.created is False and again.job == first.job
    assert job_count(migrated_engine) == 1


def test_s5_db_03_same_key_for_another_document_is_a_conflict(migrated_engine, tenants):
    a, b = tenants
    other_doc = add_doc(migrated_engine, a.scope, a.user_id, "other.pdf")
    with uow(migrated_engine) as w:
        repo = SqlOcrJobRepository(w.session)
        repo.submit(a.scope, job(a.doc_id))
        with pytest.raises(Conflict) as info:
            repo.submit(a.scope, job(other_doc))
        assert info.value.details == {"field": "idempotency_key"}
        # Keys are per account: account B may use the same key.
        assert repo.submit(b.scope, job(b.doc_id)).created is True
    assert job_count(migrated_engine) == 2


def test_s5_db_04_document_must_be_active_in_the_account(migrated_engine, tenants):
    a, b = tenants
    trashed = add_doc(migrated_engine, a.scope, a.user_id, "old.pdf")
    with uow(migrated_engine) as w:
        SqlDocumentRepository(w.session).trash(a.scope, trashed)
    with uow(migrated_engine) as w:
        repo = SqlOcrJobRepository(w.session)
        for doc_id in (b.doc_id, trashed, uuid.uuid4()):
            with pytest.raises(ResourceNotFound) as info:
                repo.submit(a.scope, job(doc_id, key=str(doc_id)))
            assert info.value.resource == "document"
    assert job_count(migrated_engine) == 0


@pytest.mark.parametrize(
    "key, max_attempts, field",
    [("", 3, "idempotency_key"), ("   ", 3, "idempotency_key"), ("k", 0, "max_attempts")],
)
def test_s5_db_05_invalid_submissions_are_rejected(migrated_engine, tenants, key, max_attempts, field):
    a, _ = tenants
    with uow(migrated_engine) as w:
        with pytest.raises(ValidationFailed) as info:
            SqlOcrJobRepository(w.session).submit(a.scope, job(a.doc_id, key, max_attempts))
    assert info.value.details == {"field": field}


def test_s5_db_06_concurrent_duplicate_submissions_create_one_job(migrated_engine, tenants):
    """Two real connections submit the same key. T2 waits on T1's uncommitted
    insert, then sees the committed row and returns it as a replay."""
    a, _ = tenants
    outcome: dict[str, object] = {}

    def second() -> None:
        with uow(migrated_engine) as w:
            result = SqlOcrJobRepository(w.session).submit(a.scope, job(a.doc_id))
        outcome["second"] = result

    with uow(migrated_engine) as w:
        first = SqlOcrJobRepository(w.session).submit(a.scope, job(a.doc_id))
        thread = threading.Thread(target=second)
        thread.start()
        time.sleep(0.5)
        outcome["blocked_while_t1_open"] = thread.is_alive()
    thread.join(timeout=10)

    assert outcome["blocked_while_t1_open"] is True
    assert outcome["second"].created is False
    assert outcome["second"].job.id == first.job.id
    assert job_count(migrated_engine) == 1


# -- mark_queued ------------------------------------------------------------------


def test_s5_db_10_mark_queued_moves_pending_to_queued_once(migrated_engine, tenants):
    a, b = tenants
    with uow(migrated_engine) as w:
        repo = SqlOcrJobRepository(w.session)
        submitted = repo.submit(a.scope, job(a.doc_id)).job
        assert repo.mark_queued(b.scope, submitted.id) is None  # another account
        queued = repo.mark_queued(a.scope, submitted.id)
        again = repo.mark_queued(a.scope, submitted.id)
    assert queued.status == "queued" and queued.queued_at is not None
    assert again == queued  # idempotent, no second write


@pytest.mark.parametrize("state", ["processing", "completed", "failed"])
def test_s5_db_11_mark_queued_from_a_later_state_is_a_conflict(migrated_engine, tenants, state):
    a, _ = tenants
    with uow(migrated_engine) as w:
        job_id = SqlOcrJobRepository(w.session).submit(a.scope, job(a.doc_id)).job.id
    lease = (
        ", lease_owner = 'w1', lease_token = gen_random_uuid(), "
        "lease_expires_at = now() + interval '1 minute'"
        if state == "processing"
        else ""
    )
    with migrated_engine.begin() as c:
        c.execute(text(f"UPDATE ocr_jobs SET status = :s{lease} WHERE id = :i"), {"s": state, "i": job_id})
    with uow(migrated_engine) as w:
        with pytest.raises(Conflict) as info:
            SqlOcrJobRepository(w.session).mark_queued(a.scope, job_id)
    assert info.value.details == {"field": "status", "status": state}


# -- reads --------------------------------------------------------------------------


def test_s5_db_20_get_and_list_are_scoped_newest_first_and_paged(migrated_engine, tenants):
    a, b = tenants
    ids = []
    for n in range(5):  # separate transactions, so created_at increases
        with uow(migrated_engine) as w:
            job_id = SqlOcrJobRepository(w.session).submit(a.scope, job(a.doc_id, f"k{n}")).job.id
            ids.append(job_id)
            # Review #24: only one active job per document, so close it before
            # the next submission (history still has five rows).
            w.session.execute(
                text("UPDATE ocr_jobs SET status='completed', finished_at=now() WHERE id=:j"),
                {"j": job_id},
            )
    with uow(migrated_engine) as w:
        repo = SqlOcrJobRepository(w.session)
        assert repo.get(a.scope, ids[0]) is not None
        assert repo.get(b.scope, ids[0]) is None
        pages = [repo.list_for_document(a.scope, a.doc_id, PageRequest(n, 2, 10)) for n in (1, 2, 3)]
        foreign = repo.list_for_document(b.scope, a.doc_id, PageRequest(1, 10, 10))
    listed = [j.id for p in pages for j in p.items]
    assert listed == list(reversed(ids))
    assert pages[0].total == 5
    assert foreign.total == 0 and foreign.items == ()


def test_s5_db_24_a_second_active_job_is_refused_as_a_conflict(migrated_engine, tenants):
    """Kimheang review #24: one pending/queued/processing job per document."""
    a, _ = tenants
    with uow(migrated_engine) as w:
        SqlOcrJobRepository(w.session).submit(a.scope, job(a.doc_id, "first"))
    with pytest.raises(Conflict) as refused:
        with uow(migrated_engine) as w:
            SqlOcrJobRepository(w.session).submit(a.scope, job(a.doc_id, "second"))
    assert refused.value.details["reason"] == "active_job"
    assert job_count(migrated_engine) == 1


def test_s5_db_21_rolled_back_unit_leaves_no_job(migrated_engine, tenants):
    a, _ = tenants
    with pytest.raises(RuntimeError):
        with uow(migrated_engine) as w:
            SqlOcrJobRepository(w.session).submit(a.scope, job(a.doc_id))
            raise RuntimeError("service failed after the submit")
    assert job_count(migrated_engine) == 0


def test_s5_db_07_replay_after_the_document_was_trashed_returns_the_original(
    migrated_engine, tenants
):
    """R3 (2026-12-15 review): A02 §11 rule 6 says a replay returns the
    original result. The active-document check must therefore not run for a
    key that already exists; a NEW key for a trashed document is still refused."""
    a, _ = tenants
    with uow(migrated_engine) as w:
        original = SqlOcrJobRepository(w.session).submit(a.scope, job(a.doc_id)).job
    with uow(migrated_engine) as w:
        SqlDocumentRepository(w.session).trash(a.scope, a.doc_id)
    with uow(migrated_engine) as w:
        repo = SqlOcrJobRepository(w.session)
        replay = repo.submit(a.scope, job(a.doc_id))
        with pytest.raises(ResourceNotFound):
            repo.submit(a.scope, job(a.doc_id, key="fresh-key"))
    assert replay.created is False and replay.job.id == original.id
