"""D04 unit tests of the worker's settings, loop and heartbeat (no database).

AI-written under DEC-32. The queue functions are replaced by small fakes here;
``test_d03_queue_db.py`` and ``test_d06_worker_db.py`` use the real ones.
"""

from __future__ import annotations

import logging
import threading
import time
import uuid
from contextlib import nullcontext
from types import SimpleNamespace

import pytest
from pydantic import ValidationError

from app.modules.ocr.attempts import ClaimedJob
from app.modules.ocr.processing import AttemptAbandoned, AttemptDeadlineExceeded
from app.modules.ocr.queue import RecoveryResult
from tests.worker_process import POLICY
from worker import loop, main
from worker.settings import WorkerSettings

FAST = WorkerSettings(
    lease_seconds=0.3, heartbeat_seconds=0.05, poll_seconds=0.01, recovery_seconds=60
)
CLAIMED = ClaimedJob(
    uuid.uuid4(), uuid.uuid4(), uuid.uuid4(), 1, 3, uuid.uuid4(), "key", "application/pdf"
)


def fake_uow():
    return nullcontext(SimpleNamespace(session=None))


def worker() -> loop.Worker:
    return loop.Worker(
        worker_id="w", uow_factory=fake_uow, engine=None, pages_for=lambda c: [],
        policy=POLICY, settings=FAST,
    )


def heartbeat(settings=FAST) -> loop.Heartbeat:
    return loop.Heartbeat(
        CLAIMED, claimed_at=time.monotonic(), uow_factory=fake_uow, settings=settings
    )


def test_d04_unit_01_agreed_defaults_and_lease_rule(monkeypatch):
    settings = WorkerSettings()
    assert (settings.lease_seconds, settings.heartbeat_seconds) == (180, 30)  # DEC-29
    with pytest.raises(ValidationError, match="3 x heartbeat"):
        WorkerSettings(lease_seconds=60, heartbeat_seconds=30)
    monkeypatch.setenv("OCR_WORKER_POLL_SECONDS", "7")
    assert WorkerSettings().poll_seconds == 7


def test_d04_unit_02_the_loop_survives_a_database_outage(monkeypatch, caplog):
    stop, calls = threading.Event(), []

    def claim(session, **_):
        calls.append(1)
        if len(calls) == 3:
            stop.set()
            return None
        raise ConnectionError("secret-value")

    monkeypatch.setattr(loop, "recover_expired", lambda *a, **k: RecoveryResult(0, 0))
    monkeypatch.setattr(loop, "claim_next", claim)
    # Alembic's logging setup in earlier database tests switches off existing loggers.
    monkeypatch.setattr(loop.logger, "disabled", False)
    with caplog.at_level(logging.INFO):
        worker().run(stop)
    assert len(calls) == 3
    assert "ConnectionError" in caplog.text and "secret-value" not in caplog.text


def test_d04_unit_03_recovery_runs_once_per_interval(monkeypatch):
    calls = []
    monkeypatch.setattr(
        loop, "recover_expired", lambda *a, **k: calls.append(1) or RecoveryResult(0, 0)
    )
    w = worker()
    w.recover_if_due()
    w.recover_if_due()
    assert len(calls) == 1


def test_d04_unit_04_no_claim_after_stop(monkeypatch):
    monkeypatch.setattr(loop, "claim_next", lambda *a, **k: pytest.fail("claimed after stop"))
    stop = threading.Event()
    stop.set()
    worker().run(stop)


def test_d04_unit_05_one_failed_renewal_is_forgiven(monkeypatch):
    answers = iter([ConnectionError(), True, True, True])

    def renew(*_, **__):
        answer = next(answers, True)
        if isinstance(answer, Exception):
            raise answer
        return answer

    monkeypatch.setattr(loop, "renew", renew)
    with heartbeat() as h:
        time.sleep(0.5)  # longer than the lease
        h.check()


@pytest.mark.parametrize("outage", [True, False])
def test_d04_unit_06_lost_lease_is_reported(monkeypatch, outage):
    def renew(*_, **__):
        if outage:
            raise ConnectionError  # for longer than the whole lease
        return False

    monkeypatch.setattr(loop, "renew", renew)
    with heartbeat() as h:
        h.check()
        time.sleep(0.6)
        with pytest.raises(AttemptAbandoned):
            h.check()


def test_d04_unit_07_no_renewal_after_the_deadline(monkeypatch):
    calls = []
    monkeypatch.setattr(loop, "renew", lambda *a, **k: calls.append(1) or True)
    with heartbeat(FAST.model_copy(update={"attempt_deadline_seconds": 0.12})) as h:
        time.sleep(0.4)
        assert 1 <= len(calls) <= 2
        with pytest.raises(AttemptDeadlineExceeded):
            h.check()


def test_d04_unit_08_the_entry_point_refuses_to_pretend(capsys):
    assert main.main() == 2
    assert "cannot start yet" in capsys.readouterr().err
