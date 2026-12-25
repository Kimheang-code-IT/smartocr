"""D03/D04/D06 database tests: claim, renew and recover on real PostgreSQL.

Spec: docs/09-implementation/backend/D03-D04-D06-queue-worker-2026-12-23.md
AI-written under DEC-32. Synthetic data; the numbers follow ADR-003 §9.4.
"""

from __future__ import annotations

import dataclasses
import io
import threading
import uuid

import pytest
from sqlalchemy import text

from app.db.session import create_db_engine, create_session_factory, session_scope
from app.modules.documents.upload_service import DocumentUploadService, IntakePolicy, UploadRequest
from app.modules.ocr.attempts import AttemptRecorder, ClaimedJob, StaleAttempt
from app.modules.ocr.queue import RecoveryResult, claim_next, recover_expired, renew
from tests.test_d05_attempt_recording_db import (
    PDF,
    POLICY,
    AllowAll,
    World,
    completed,
    page,
    world,  # noqa: F401 - pytest fixture
)

pytestmark = pytest.mark.db


def add_document(world: World) -> uuid.UUID:
    upload = DocumentUploadService(
        uow_factory=world.uow,
        storage=world.storage,
        authorizer=AllowAll(),
        policy=IntakePolicy(allowed_mime_types=frozenset({"application/pdf"}), max_bytes=4096),
        obligation_sink=lambda obligation: pytest.fail("unexpected obligation"),
    )
    name = f"{uuid.uuid4().hex}.pdf"
    return upload.upload(world.actor, io.BytesIO(PDF), UploadRequest(name=name)).id


def add_job(world: World, **kwargs) -> uuid.UUID:
    """A queued job on its own document (only one active job per document)."""
    document_id = add_document(world)
    return dataclasses.replace(world, document_id=document_id).start(uuid.uuid4().hex, **kwargs)


def claim(world: World, worker: str = "w1", lease: float = 60) -> ClaimedJob | None:
    with world.uow() as uow:
        return claim_next(uow.session, worker_id=worker, lease_seconds=lease)


def recover(world: World, limit: int = 10) -> RecoveryResult:
    with world.uow() as uow:
        return recover_expired(uow.session, limit=limit, policy=POLICY)


def sql(world: World, statement: str, **values):
    with world.engine.begin() as c:
        result = c.execute(text(statement), values)
        return result.mappings().all() if result.returns_rows else None


def job_row(world: World, job_id: uuid.UUID):
    return sql(
        world,
        "SELECT *, extract(epoch FROM lease_expires_at - now()) AS lease_left, "
        "extract(epoch FROM next_retry_at - now()) AS retry_in FROM ocr_jobs WHERE id=:j",
        j=job_id,
    )[0]


def attempts(world: World, job_id: uuid.UUID):
    return sql(
        world, "SELECT * FROM ocr_job_attempts WHERE job_id=:j ORDER BY attempt_number", j=job_id
    )


def expire_lease(world: World, job_id: uuid.UUID) -> None:
    sql(world, "UPDATE ocr_jobs SET lease_expires_at=now()-interval '1 second' WHERE id=:j", j=job_id)


# -- claim ---------------------------------------------------------------------


def test_d03_db_01_claim_takes_the_job_and_opens_its_attempt(world):
    job_id = world.start()
    claimed = claim(world, "w1", lease=60)

    assert claimed.job_id == job_id and claimed.attempt_number == 1
    assert claimed.account_id == world.actor.account_id
    # Q-02: the worker gets the file location with the claim.
    assert claimed.storage_key == world.storage_key and claimed.mime_type == "application/pdf"
    row = job_row(world, job_id)
    assert (row["status"], row["attempt_count"], row["lease_owner"]) == ("processing", 1, "w1")
    assert row["lease_token"] == claimed.lease_token and row["started_at"] is not None
    assert 50 < row["lease_left"] <= 60
    (attempt,) = attempts(world, job_id)
    assert (attempt["attempt_number"], attempt["worker_id"]) == (1, "w1")
    assert attempt["lease_token"] == claimed.lease_token and attempt["finished_at"] is None

    assert claim(world, "w2") is None  # nothing left


def test_d03_db_02_a_second_worker_skips_a_locked_job_without_waiting(world):
    first, second = world.start(), add_job(world)
    factory = create_session_factory(world.engine)
    with session_scope(factory) as a, session_scope(factory) as b:
        b.execute(text("SET LOCAL lock_timeout = '2s'"))  # waiting would fail the test
        one = claim_next(a, worker_id="a", lease_seconds=60)  # not committed yet
        two = claim_next(b, worker_id="b", lease_seconds=60)
        three = claim_next(b, worker_id="b", lease_seconds=60)
    assert {one.job_id, two.job_id} == {first, second}
    assert three is None


def test_d03_db_03_oldest_ready_job_first_and_retry_delay_is_respected(world):
    first, second, third = world.start(), add_job(world), add_job(world)
    sql(world, "UPDATE ocr_jobs SET next_retry_at=now()+interval '1 hour' WHERE id=:j", j=first)
    assert [claim(world).job_id, claim(world).job_id] == [second, third]
    assert claim(world) is None
    sql(world, "UPDATE ocr_jobs SET next_retry_at=now()-interval '1 second' WHERE id=:j", j=first)
    assert claim(world).job_id == first


def test_d03_db_04_a_job_without_attempts_left_is_not_claimed(world):
    job_id = world.start(max_attempts=1)
    sql(world, "UPDATE ocr_jobs SET attempt_count=1 WHERE id=:j", j=job_id)
    assert claim(world) is None


def test_d03_db_05_a_rolled_back_claim_leaves_the_job_queued(world):
    job_id = world.start()
    with pytest.raises(RuntimeError, match="crash"):
        with world.uow() as uow:
            assert claim_next(uow.session, worker_id="w", lease_seconds=60) is not None
            raise RuntimeError("crash before commit")
    row = job_row(world, job_id)
    assert (row["status"], row["attempt_count"], row["lease_token"]) == ("queued", 0, None)
    assert attempts(world, job_id) == []


def test_d03_db_06_a_trashed_document_is_still_processed(world):
    """ADR-003 Q-03, option a: trash can be undone."""
    job_id = world.start()
    sql(world, "UPDATE documents SET trashed_at=now() WHERE id=:d", d=world.document_id)
    assert claim(world).job_id == job_id


# -- renew -----------------------------------------------------------------------


def test_d04_db_01_renew_extends_only_the_current_lease(world):
    job_id = world.start()
    claimed = claim(world, lease=10)

    def try_renew(who: ClaimedJob) -> bool:
        with world.uow() as uow:
            return renew(uow.session, who, lease_seconds=500)

    for wrong in (
        dataclasses.replace(claimed, lease_token=uuid.uuid4()),
        dataclasses.replace(claimed, attempt_number=2),
        dataclasses.replace(claimed, account_id=world.other_account),
    ):
        assert try_renew(wrong) is False
    assert job_row(world, job_id)["lease_left"] <= 10  # nothing changed

    assert try_renew(claimed) is True
    assert 490 < job_row(world, job_id)["lease_left"] <= 500

    with world.uow() as uow:
        AttemptRecorder(uow.session).record(claimed, completed(1, page(1, "x")))
    assert try_renew(claimed) is False  # a finished job has no lease


# -- recover ---------------------------------------------------------------------


def test_d06_db_01_expired_lease_goes_back_to_the_queue_with_a_delay(world):
    job_id = world.start()
    claimed = claim(world)
    assert recover(world) == RecoveryResult(0, 0)  # a live lease is never touched

    expire_lease(world, job_id)
    assert recover(world) == RecoveryResult(requeued=1, failed=0)
    row = job_row(world, job_id)
    assert (row["status"], row["last_error_code"]) == ("queued", "lease_expired")
    assert row["lease_token"] is row["lease_owner"] is row["lease_expires_at"] is None
    assert 20 < row["retry_in"] <= 30  # POLICY: 30 s after the first attempt
    (attempt,) = attempts(world, job_id)
    assert (attempt["outcome"], attempt["error_code"]) == ("lease_expired", "lease_expired")
    assert attempt["finished_at"] is not None and attempt["lease_token"] == claimed.lease_token
    assert claim(world) is None  # the delay counts
    assert recover(world) == RecoveryResult(0, 0)  # and nothing is recovered twice


def test_d06_db_02_expired_last_attempt_fails_the_job(world):
    """F-D06-01 / T7b: otherwise the job would wait in the queue forever."""
    job_id = world.start(max_attempts=1)
    claim(world)
    expire_lease(world, job_id)
    assert recover(world) == RecoveryResult(requeued=0, failed=1)
    row = job_row(world, job_id)
    assert (row["status"], row["last_error_code"]) == ("failed", "lease_expired")
    assert row["finished_at"] is not None and row["next_retry_at"] is None


def test_d06_db_03_a_late_worker_cannot_overwrite_the_new_attempt(world):
    job_id = world.start()
    late = claim(world, "late")
    expire_lease(world, job_id)
    recover(world)

    def record(who, outcome):
        with world.uow() as uow:
            return AttemptRecorder(uow.session).record(who, outcome)

    with pytest.raises(StaleAttempt):  # already refused while the job waits
        record(late, completed(1, page(1, "late text")))
    sql(world, "UPDATE ocr_jobs SET next_retry_at=NULL WHERE id=:j", j=job_id)
    new = claim(world, "new")
    assert new.attempt_number == 2 and new.lease_token != late.lease_token
    with pytest.raises(StaleAttempt):  # and while the new worker has it
        record(late, completed(1, page(1, "late text")))
    assert record(new, completed(2, page(1, "new text"))).status == "completed"
    with pytest.raises(StaleAttempt):  # and after the new worker finished
        record(late, completed(1, page(1, "late text")))
    assert [r["raw_text"] for r in sql(world, "SELECT raw_text FROM page_results")] == ["new text"]


def test_d06_db_04_two_sweeps_share_the_work_and_respect_the_limit(world):
    jobs = [world.start(), add_job(world), add_job(world)]
    for job_id in jobs:
        claim(world)
    for job_id in jobs:
        expire_lease(world, job_id)
    factory = create_session_factory(world.engine)
    with session_scope(factory) as a, session_scope(factory) as b:
        b.execute(text("SET LOCAL lock_timeout = '2s'"))
        assert recover_expired(a, limit=2, policy=POLICY).requeued == 2  # not committed yet
        assert recover_expired(b, limit=10, policy=POLICY).requeued == 1  # only the rest
    assert {job_row(world, j)["status"] for j in jobs} == {"queued"}


# -- running jobs per account (AD-17) ---------------------------------------------------


def limited(session, worker: str) -> ClaimedJob | None:
    return claim_next(session, worker_id=worker, lease_seconds=60, max_per_account=2)


def test_an_account_runs_only_two_jobs_at_once(world):
    jobs = [world.start(), add_job(world), add_job(world)]
    with world.uow() as uow:
        claimed = [limited(uow.session, "w") for _ in range(3)]
    assert [job and job.job_id for job in claimed] == [jobs[0], jobs[1], None]
    sql(world, "UPDATE ocr_jobs SET status='failed', finished_at=now(), lease_owner=NULL, lease_token=NULL, "
               "lease_expires_at=NULL WHERE id=:j", j=jobs[0])
    with world.uow() as uow:
        assert limited(uow.session, "w").job_id == jobs[2]


def test_workers_that_claim_at_the_same_moment_keep_the_limit(world):
    for _ in range(5):
        add_job(world)
    ready = threading.Barrier(5)
    claimed: list[ClaimedJob | None] = []
    engine = create_db_engine(world.engine.url.render_as_string(hide_password=False), pool_size=5)

    def work(number: int) -> None:
        with session_scope(create_session_factory(engine)) as session:
            session.execute(text("SELECT 1"))
            ready.wait(timeout=10)
            claimed.append(limited(session, f"w{number}"))

    threads = [threading.Thread(target=work, args=(number,)) for number in range(5)]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join(timeout=20)
    engine.dispose()
    assert len(claimed) == 5 and sum(job is not None for job in claimed) == 2
