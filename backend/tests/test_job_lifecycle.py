"""Unit tests for the D01 job state machine and D04 helpers (T-D01-01…07, T-D04-01…02).

Pure functions; run WITHOUT a database (unit suite). They encode the
DRAFTED D01-T1…T8 table from C01/D01/E01 §3.2 — provisional, pending
Kimheang's confirmation in the sent review request. A drift canary pins
the state set to the provisional schema's JOB_STATUSES tuple.
"""

from __future__ import annotations

import pytest

from app.modules.ocr.lifecycle import (
    ALLOWED_TRANSITIONS,
    InvalidTransition,
    JOB_STATES,
    LEASE_GUARDED_TRIGGERS,
    TERMINAL_STATES,
    next_states,
    retry_allowed,
    retry_backoff_seconds,
    validate_transition,
)
from app.modules.ocr.models import JOB_STATUSES

_ALLOWED_PAIRS = {
    ("pending", "queued"),
    ("queued", "processing"),
    ("processing", "completed"),
    ("processing", "queued"),
    ("processing", "failed"),
}


def test_drafted_transitions_validate() -> None:
    """T-D01-01: exactly the drafted pairs validate; processing→queued has two triggers."""
    for from_state, to_state in _ALLOWED_PAIRS:
        assert validate_transition(from_state, to_state).to_state == to_state
    assert validate_transition(None, "pending").to_state == "pending"

    requeue_triggers = {
        t.trigger
        for t in ALLOWED_TRANSITIONS
        if t.from_state == "processing" and t.to_state == "queued"
    }
    assert requeue_triggers == {"retryable_failure_requeued", "lease_expired_requeued"}


@pytest.mark.parametrize("to_state", ["queued", "processing", "completed", "failed"])
def test_creation_is_only_pending(to_state: str) -> None:
    """T-D01-02: a job is created only in 'pending' (D01-T1)."""
    with pytest.raises(InvalidTransition):
        validate_transition(None, to_state)


@pytest.mark.parametrize("from_state", ["completed", "failed"])
@pytest.mark.parametrize("to_state", sorted(JOB_STATES))
def test_terminal_states_have_no_outgoing(from_state: str, to_state: str) -> None:
    """T-D01-03: terminal states never transition again; a re-run creates a new job."""
    with pytest.raises(InvalidTransition, match="terminal"):
        validate_transition(from_state, to_state)


def test_full_inverse_matrix_is_rejected() -> None:
    """T-D01-04: every undocumented pair raises (D01-T8), and only those."""
    rejected: set[tuple[str, str]] = set()
    for from_state in sorted(JOB_STATES):
        for to_state in sorted(JOB_STATES):
            try:
                validate_transition(from_state, to_state)
            except InvalidTransition:
                rejected.add((from_state, to_state))
    expected = {
        (f, t) for f in JOB_STATES for t in JOB_STATES if (f, t) not in _ALLOWED_PAIRS
    }
    assert rejected == expected
    assert len(expected) == 20  # 25 pairs total, 5 drafted
    for from_state, to_state in expected:
        with pytest.raises(InvalidTransition):
            validate_transition(from_state, to_state)


def test_unknown_states_are_rejected() -> None:
    """T-D01-05: unknown source/target states and next_states lookups fail."""
    with pytest.raises(InvalidTransition, match="unknown source"):
        validate_transition("flapping", "queued")
    with pytest.raises(InvalidTransition, match="unknown target"):
        validate_transition("queued", "flapping")
    with pytest.raises(ValueError, match="unknown state"):
        next_states("flapping")


def test_next_states_matches_the_drafted_table() -> None:
    """T-D01-05b: the reachability map matches D01-T2…T7."""
    assert next_states("pending") == frozenset({"queued"})
    assert next_states("queued") == frozenset({"processing"})
    assert next_states("processing") == frozenset({"completed", "queued", "failed"})
    assert next_states("completed") == frozenset()
    assert next_states("failed") == frozenset()


def test_lease_guards_match_the_drafted_guards() -> None:
    """T-D01-06: only the worker writes out of 'processing' require the lease token."""
    for transition in ALLOWED_TRANSITIONS:
        assert transition.lease_guard == (transition.trigger in LEASE_GUARDED_TRIGGERS)
    assert LEASE_GUARDED_TRIGGERS == {
        "worker_completed",
        "retryable_failure_requeued",
        "terminal_failure",
    }


def test_drift_canary_against_provisional_schema() -> None:
    """T-D01-07: JOB_STATES must equal the provisional schema's JOB_STATUSES tuple."""
    assert JOB_STATES == set(JOB_STATUSES)
    assert TERMINAL_STATES <= JOB_STATES


def test_trigger_disambiguates_the_two_requeue_paths() -> None:
    """Review fix: processing→queued has two drafted rows with different lease guards."""
    retry = validate_transition(
        "processing", "queued", trigger="retryable_failure_requeued"
    )
    expired = validate_transition("processing", "queued", trigger="lease_expired_requeued")
    assert retry.lease_guard is True
    assert expired.lease_guard is False

    with pytest.raises(InvalidTransition, match="no drafted transition with trigger"):
        validate_transition("processing", "queued", trigger="not_a_trigger")


def test_trigger_disambiguates_the_two_failed_paths() -> None:
    """D01-T7b (F-D06-01): a lease that expires on the last attempt fails the job."""
    by_worker = validate_transition("processing", "failed")
    expired = validate_transition("processing", "failed", trigger="lease_expired_exhausted")
    assert by_worker.trigger == "terminal_failure" and by_worker.lease_guard is True
    assert expired.lease_guard is False


def test_bounded_exponential_backoff() -> None:
    """T-D04-01: base, growth, cap — deterministic; no defaults; bad inputs rejected."""
    assert retry_backoff_seconds(1, base_seconds=2.0, multiplier=2.0, maximum_seconds=50.0) == 2.0
    assert retry_backoff_seconds(3, base_seconds=2.0, multiplier=2.0, maximum_seconds=50.0) == 8.0
    assert retry_backoff_seconds(10, base_seconds=2.0, multiplier=2.0, maximum_seconds=50.0) == 50.0
    first = retry_backoff_seconds(2, base_seconds=1.5, multiplier=3.0, maximum_seconds=100.0)
    second = retry_backoff_seconds(2, base_seconds=1.5, multiplier=3.0, maximum_seconds=100.0)
    assert first == second == 4.5

    # Review fix: a huge attempt must return the cap, not overflow the float exponent.
    assert (
        retry_backoff_seconds(10_000, base_seconds=1.0, multiplier=2.0, maximum_seconds=60.0)
        == 60.0
    )

    with pytest.raises(ValueError):
        retry_backoff_seconds(0, base_seconds=2.0, multiplier=2.0, maximum_seconds=50.0)
    with pytest.raises(ValueError):
        retry_backoff_seconds(1, base_seconds=0.0, multiplier=2.0, maximum_seconds=50.0)
    with pytest.raises(ValueError):
        retry_backoff_seconds(1, base_seconds=2.0, multiplier=0.0, maximum_seconds=50.0)
    with pytest.raises(ValueError):
        retry_backoff_seconds(1, base_seconds=5.0, multiplier=2.0, maximum_seconds=1.0)
    with pytest.raises(TypeError):
        retry_backoff_seconds(1)  # type: ignore[misc]


def test_retry_allowed_boundary() -> None:
    """T-D04-02: attempt_count == max_attempts is the exact cutoff; bad inputs rejected."""
    assert retry_allowed(0, max_attempts=3) is True
    assert retry_allowed(2, max_attempts=3) is True
    assert retry_allowed(3, max_attempts=3) is False
    assert retry_allowed(5, max_attempts=3) is False

    with pytest.raises(ValueError):
        retry_allowed(-1, max_attempts=3)
    with pytest.raises(ValueError):
        retry_allowed(1, max_attempts=0)
