"""C06 database tests: saving and retrying failed file deletions.

Record: docs/09-implementation/backend/C02-C06-delete-cleanup-2026-12-25.md
AI-written under DEC-29 (review items #6 and #27). In-memory storage only.
"""

from __future__ import annotations

import io
import uuid

import pytest
from sqlalchemy import text
from sqlalchemy.exc import OperationalError

from app.db.session import create_session_factory, session_scope
from app.db.uow import UnitOfWork
from app.modules.documents.object_cleanup import CleanupReport, DeletionQueue
from app.modules.documents.upload_service import DocumentUploadService, IntakePolicy, UploadRequest
from app.modules.users.models import Account, User
from app.shared.context import ActorContext
from app.shared.errors import Conflict
from app.shared.storage.keys import InvalidObjectKey, build_document_key
from app.shared.storage.memory import InMemoryStorage
from app.shared.storage.upload import ObjectDeletionObligation
from tests.tenancy import make_member

pytestmark = pytest.mark.db

PDF = b"%PDF-1.4\n" + b"synthetic payload " * 20


class AllowAll:
    def authorize(self, actor, action, *, resource=None):
        return None


class World:
    def __init__(self, engine) -> None:
        self.engine = engine
        self.delete_works = True
        self.storage = InMemoryStorage(
            failure_hook=lambda op: ConnectionError("down")
            if op == "delete" and not self.delete_works else None
        )
        self.queue = DeletionQueue(self.uow)
        with session_scope(create_session_factory(engine)) as session:
            account = Account(name="A")
            user = User(oidc_subject="sub-a", oidc_issuer="https://idp.example.test",
                        email="a@example.com", display_name="a")
            session.add_all([account, user])
            session.flush()
            make_member(session, account.id, user.id)
            self.account_id, self.user_id = account.id, user.id

    def uow(self) -> UnitOfWork:
        return UnitOfWork(create_session_factory(self.engine))

    def upload(self, name: str, sink=None, uow_factory=None):
        actor = ActorContext(
            account_id=self.account_id, user_id=self.user_id, role="member",
            auth_method="oidc_session", scopes=frozenset(), request_id="r", api_key_id=None,
        )
        return DocumentUploadService(
            uow_factory=uow_factory or self.uow, storage=self.storage, authorizer=AllowAll(),
            policy=IntakePolicy(allowed_mime_types=frozenset({"application/pdf"}), max_bytes=4096),
            obligation_sink=sink or self.queue.record,
        ).upload(actor, io.BytesIO(PDF), UploadRequest(name=name))

    def orphan(self) -> str:
        """A stored file with a recorded deletion and no document."""
        key = build_document_key(self.account_id, uuid.uuid4())
        self.storage.put(key, io.BytesIO(PDF), content_type="application/pdf")
        self.queue.record(ObjectDeletionObligation(key=key, reason="test"))
        return key

    def rows(self):
        with self.engine.connect() as c:
            return c.execute(text(
                "SELECT account_id, storage_key, reason, attempts, last_error, "
                "deleted_at IS NOT NULL AS done FROM object_deletions ORDER BY created_at, id"
            )).all()

    def run(self, **overrides) -> CleanupReport:
        return self.queue.run_once(self.storage, **{"limit": 10, "max_attempts": 3, "min_age_seconds": 0, **overrides})


@pytest.fixture()
def world(migrated_engine) -> World:
    return World(migrated_engine)


def test_c06_cl_01_a_failed_upload_is_recorded_and_cleaned_up_later(world):
    document = world.upload("same.pdf")
    world.delete_works = False
    with pytest.raises(Conflict):  # the user still sees the real reason
        world.upload("same.pdf")
    ((account_id, key, reason, attempts, _, done),) = world.rows()
    assert (account_id, reason, attempts, done) == (
        world.account_id, "commit_failed_delete_failed", 0, False)
    assert set(world.storage.snapshot()) == {document.storage_key, key}

    world.delete_works = True
    assert world.run() == CleanupReport(deleted=1, failed=0, still_referenced=0)
    assert set(world.storage.snapshot()) == {document.storage_key}  # the real document is untouched
    assert world.rows()[0].done
    assert world.run() == CleanupReport(0, 0, 0)


class LostConnection(UnitOfWork):
    """The connection breaks during COMMIT; the client cannot know the result."""

    commit_arrived = True

    def __exit__(self, exc_type, exc, tb):
        lost = OperationalError("COMMIT", None, Exception("server closed the connection"))
        if exc_type is None and not self.commit_arrived:
            super().__exit__(type(lost), lost, None)  # rolled back
        else:
            super().__exit__(exc_type, exc, tb)
        raise lost


@pytest.mark.parametrize("commit_arrived", [True, False])
def test_c06_cl_11_a_connection_lost_during_commit_never_loses_a_file(world, commit_arrived):
    """F-C04-01: the document may exist, so its file must not be deleted at once."""

    def losing():
        uow = LostConnection(create_session_factory(world.engine))
        uow.commit_arrived = commit_arrived
        return uow

    with pytest.raises(OperationalError):
        world.upload("a.pdf", uow_factory=losing)
    ((_, key, reason, _, _, _),) = world.rows()
    assert reason == "commit_outcome_unknown"
    assert key in world.storage.snapshot()

    report = world.run()
    if commit_arrived:  # the document is real and keeps its file
        assert report == CleanupReport(deleted=0, failed=0, still_referenced=1)
        assert key in world.storage.snapshot()
    else:
        assert report == CleanupReport(deleted=1, failed=0, still_referenced=0)
        assert world.storage.snapshot() == {}


def test_c06_cl_12_an_error_before_commit_still_deletes_at_once(world):
    world.upload("same.pdf")
    with pytest.raises(Conflict):
        world.upload("same.pdf")
    assert world.rows() == [] and len(world.storage.snapshot()) == 1


def test_c06_cl_13_a_new_row_waits_for_the_minimum_age(world):
    world.orphan()
    assert world.run(min_age_seconds=3600) == CleanupReport(0, 0, 0)
    assert world.rows()[0].attempts == 0
    assert world.run().deleted == 1


def test_c06_cl_02_failures_are_counted_and_stop_at_the_limit(world):
    key = world.orphan()
    world.delete_works = False
    assert [world.run().failed for _ in range(4)] == [1, 1, 1, 0]
    (row,) = world.rows()
    assert (row.attempts, row.last_error, row.done) == (3, "storage_error", False)
    assert key in world.storage.snapshot()


def test_c06_cl_03_a_later_success_clears_the_error(world):
    world.orphan()
    world.delete_works = False
    world.run()
    world.delete_works = True
    assert world.run().deleted == 1
    (row,) = world.rows()
    assert (row.attempts, row.last_error, row.done) == (2, None, True)


def test_c06_cl_04_a_file_that_a_document_uses_is_never_deleted(world):
    document = world.upload("kept.pdf")
    world.queue.record(ObjectDeletionObligation(key=document.storage_key, reason="test"))
    assert world.run() == CleanupReport(deleted=0, failed=0, still_referenced=1)
    assert document.storage_key in world.storage.snapshot()
    (row,) = world.rows()
    assert (row.last_error, row.done) == ("still_referenced", False)


def test_c06_cl_05_a_file_that_is_already_gone_counts_as_deleted(world):
    world.storage.delete(world.orphan())
    assert world.run().deleted == 1


def test_c06_cl_06_recording_twice_keeps_one_row_and_a_bad_key_is_refused(world):
    key = world.orphan()
    world.queue.record(ObjectDeletionObligation(key=key, reason="again"))
    assert [r.reason for r in world.rows()] == ["test"]
    with pytest.raises(InvalidObjectKey):
        world.queue.record(ObjectDeletionObligation(key="not/a/key", reason="test"))


def test_c06_cl_07_a_failing_row_does_not_block_newer_ones(world):
    world.orphan()
    world.delete_works = False
    world.run(limit=1)
    world.delete_works = True
    newer = world.orphan()
    assert world.run(limit=1).deleted == 1
    assert newer not in world.storage.snapshot()


@pytest.mark.parametrize("other_run_succeeds", [True, False])
def test_c06_cl_08_two_runs_do_not_process_the_same_row_twice(world, other_run_succeeds):
    world.orphan()

    # Both runs list the row; the inner one starts first and takes it.
    original = world.queue._start

    def start_late(*args):
        world.queue._start = original
        world.delete_works = other_run_succeeds
        report = world.run()
        world.delete_works = True
        assert (report.deleted, report.failed) == ((1, 0) if other_run_succeeds else (0, 1))
        return original(*args)

    world.queue._start = start_late
    assert world.run() == CleanupReport(0, 0, 0)
    assert world.rows()[0].attempts == 1


def test_c06_cl_09_no_transaction_is_open_while_storage_is_called(world):
    world.orphan()
    seen = []
    delete = world.storage.delete

    def spy(key):
        with world.uow():  # refuses to open inside another unit of work
            seen.append(key)
        delete(key)

    world.storage.delete = spy
    assert world.run().deleted == 1 and len(seen) == 1


@pytest.mark.parametrize("bad", [{"limit": 0}, {"max_attempts": 0}, {"min_age_seconds": -1}])
def test_c06_cl_10_limits_must_be_positive(world, bad):
    with pytest.raises(ValueError):
        world.run(**bad)
