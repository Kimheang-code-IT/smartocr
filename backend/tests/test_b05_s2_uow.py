"""B05-S2 unit tests: UnitOfWork behaviour with a fake session (no database).

Spec: docs/09-implementation/backend/B05-S2-unit-of-work-2026-12-14.md
AI-written under DEC-20. The PostgreSQL behaviour is in test_b05_s2_uow_db.py.
"""

from __future__ import annotations

import threading

import pytest

from app.db.uow import UnitOfWork, UnitOfWorkError, unit_of_work_factory
from app.shared.errors import DomainError, ValidationFailed


class FakeSession:
    def __init__(self, fail_commit: bool = False) -> None:
        self.calls: list[str] = []
        self.fail_commit = fail_commit

    def commit(self) -> None:
        self.calls.append("commit")
        if self.fail_commit:
            raise RuntimeError("commit failed")

    def rollback(self) -> None:
        self.calls.append("rollback")

    def close(self) -> None:
        self.calls.append("close")


class FakeFactory:
    def __init__(self, fail_commit: bool = False) -> None:
        self.sessions: list[FakeSession] = []
        self.fail_commit = fail_commit

    def __call__(self) -> FakeSession:
        session = FakeSession(self.fail_commit)
        self.sessions.append(session)
        return session


class Boom(RuntimeError):
    pass


def test_s2_01_clean_exit_commits_once_then_closes():
    factory = FakeFactory()
    with UnitOfWork(factory) as uow:
        assert uow.session is factory.sessions[0]
    assert factory.sessions[0].calls == ["commit", "close"]


def test_s2_02_exception_rolls_back_closes_and_propagates_unchanged():
    factory = FakeFactory()
    error = Boom("service failure")
    with pytest.raises(Boom) as info:
        with UnitOfWork(factory):
            raise error
    assert info.value is error
    assert factory.sessions[0].calls == ["rollback", "close"]


def test_s2_03_domain_error_also_rolls_back():
    """A business refusal must not leave half of the operation committed."""
    factory = FakeFactory()
    with pytest.raises(ValidationFailed):
        with UnitOfWork(factory):
            raise ValidationFailed("bad input")
    assert factory.sessions[0].calls == ["rollback", "close"]


def test_s2_04_base_exception_rolls_back():
    factory = FakeFactory()
    with pytest.raises(KeyboardInterrupt):
        with UnitOfWork(factory):
            raise KeyboardInterrupt
    assert factory.sessions[0].calls == ["rollback", "close"]


def test_s2_05_session_unavailable_before_and_after_the_block():
    uow = UnitOfWork(FakeFactory())
    with pytest.raises(UnitOfWorkError):
        uow.session
    with uow:
        pass
    with pytest.raises(UnitOfWorkError):
        uow.session


def test_s2_06_instance_is_single_use():
    factory = FakeFactory()
    uow = UnitOfWork(factory)
    with uow:
        pass
    with pytest.raises(UnitOfWorkError):
        with uow:
            pass
    assert len(factory.sessions) == 1  # no second session was opened


def test_s2_07_nesting_is_refused_and_the_outer_rolls_back():
    outer_factory, inner_factory = FakeFactory(), FakeFactory()
    with pytest.raises(UnitOfWorkError):
        with UnitOfWork(outer_factory):
            with UnitOfWork(inner_factory):
                pass  # pragma: no cover - never reached
    assert inner_factory.sessions == []
    assert outer_factory.sessions[0].calls == ["rollback", "close"]


def test_s2_08_active_flag_is_reset_after_every_exit():
    for outcome in ("ok", "error", "nested"):
        try:
            with UnitOfWork(FakeFactory()):
                if outcome == "error":
                    raise Boom()
                if outcome == "nested":
                    with UnitOfWork(FakeFactory()):
                        pass  # pragma: no cover
        except (Boom, UnitOfWorkError):
            pass
        # A fresh unit of work must open normally afterwards.
        with UnitOfWork(FakeFactory()):
            pass


def test_s2_09_commit_failure_rolls_back_closes_and_propagates():
    factory = FakeFactory(fail_commit=True)
    with pytest.raises(RuntimeError, match="commit failed"):
        with UnitOfWork(factory):
            pass
    assert factory.sessions[0].calls == ["commit", "rollback", "close"]
    with UnitOfWork(FakeFactory()):  # flag was reset despite the failure
        pass


def test_s2_10_units_of_work_in_other_threads_are_independent():
    entered = threading.Event()
    release = threading.Event()
    errors: list[BaseException] = []

    def other_thread() -> None:
        try:
            entered.wait(timeout=5)
            with UnitOfWork(FakeFactory()):
                pass
        except BaseException as exc:  # pragma: no cover - reported below
            errors.append(exc)
        finally:
            release.set()

    worker = threading.Thread(target=other_thread)
    worker.start()
    with UnitOfWork(FakeFactory()):
        entered.set()
        assert release.wait(timeout=5)
    worker.join(timeout=5)
    assert errors == []


def test_s2_11_factory_returns_a_fresh_instance_each_call():
    make = unit_of_work_factory(FakeFactory())
    first, second = make(), make()
    assert isinstance(first, UnitOfWork) and first is not second


def test_s2_12_misuse_error_is_not_a_domain_error():
    assert issubclass(UnitOfWorkError, RuntimeError)
    assert not issubclass(UnitOfWorkError, DomainError)
