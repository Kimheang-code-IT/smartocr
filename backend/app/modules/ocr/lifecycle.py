"""Provisional OCR job state machine (D01 pure functions, PROVISIONAL).

Encodes ONLY the drafted five-state proposal from
``C01-D01-E01-schema-inputs-2026-12-07.md`` §3.2 (table D01-T1…T8) and
A02 §7/§9: internal execution states ``pending → queued → processing →
completed | failed``, terminal ``completed``/``failed``, and the drafted
transitions. Pure validation only — **no claiming, no leasing, no
persistence**: those are in ``queue.py`` and ``attempts.py``. The frontend presentation mapping (A02 §9; R-04) is
Kimheang's to confirm and is deliberately absent.

Values that require approval never appear as constants here: the retry
budget and backoff parameters are caller-supplied (the schema draft's
``max_attempts`` default 3 stays illustrative and unused — D04 review
pending). If Kimheang's review changes the drafted table, this module
changes with it — the accepted rework risk of DEC-14 parallel work.

A unit-test drift canary pins ``JOB_STATES`` to the provisional schema's
``JOB_STATUSES`` tuple so the two cannot silently diverge.

Status: provisional mechanism code, AI-assisted under `DEC-14`; unreviewed;
`B-04`/`B-05`/`B-07` (D3/D5) open.
"""

from __future__ import annotations

from dataclasses import dataclass

#: The drafted internal execution states (D01 §3.1). Mirrors the
#: provisional ``ocr_jobs.status`` CHECK; kept literal here so this module
#: stays ORM-free (the canary test compares the two).
JOB_STATES: frozenset[str] = frozenset(
    {"pending", "queued", "processing", "completed", "failed"}
)

#: Terminal states: no outgoing transitions; a re-run creates a NEW job
#: (D01 §3.2), never a new attempt on the old row.
TERMINAL_STATES: frozenset[str] = frozenset({"completed", "failed"})


@dataclass(frozen=True, slots=True)
class JobTransition:
    """One drafted transition (D01-T1…T7b; D01-T8 is the reject rule)."""

    from_state: str | None  # None = job creation
    to_state: str
    trigger: str
    #: True only for worker writes out of ``processing`` that must hold the
    #: CURRENT lease token (the drafted guards of T4/T5/T6). Claim
    #: acquisition (T3) issues the lease; lease-expiry recovery (T7) is the
    #: system acting on expiry, not a lease holder.
    lease_guard: bool


ALLOWED_TRANSITIONS: tuple[JobTransition, ...] = (
    # D01-T1: job created; unique (account_id, idempotency_key).
    JobTransition(None, "pending", "job_created", False),
    # D01-T2: the submission transaction commits.
    JobTransition("pending", "queued", "submission_committed", False),
    # D01-T3: claim — the lease token is acquired BY this transition.
    JobTransition("queued", "processing", "claim_acquired_lease", False),
    # D01-T4: worker finishes; matching lease token required.
    JobTransition("processing", "completed", "worker_completed", True),
    # D01-T5: retryable failure requeues; matching lease token required.
    JobTransition("processing", "queued", "retryable_failure_requeued", True),
    # D01-T6: terminal failure / attempts exhausted; matching lease token required.
    JobTransition("processing", "failed", "terminal_failure", True),
    # D01-T7: lease-expiry recovery; the fencing token rotates (no holder lease).
    JobTransition("processing", "queued", "lease_expired_requeued", False),
    # D01-T7b: the lease expired on the last allowed attempt (ADR-003 §8.1, F-D06-01).
    # Listed after T6, which stays the default match for processing -> failed.
    JobTransition("processing", "failed", "lease_expired_exhausted", False),
)

#: The worker writes that require the current lease token (drafted guards).
LEASE_GUARDED_TRIGGERS: frozenset[str] = frozenset(
    {"worker_completed", "retryable_failure_requeued", "terminal_failure"}
)


class InvalidTransition(ValueError):
    """A transition the drafted state machine rejects (reason in the message)."""

    def __init__(self, from_state: str | None, to_state: str, reason: str) -> None:
        self.from_state = from_state
        self.to_state = to_state
        self.reason = reason
        super().__init__(f"invalid transition {from_state!r} -> {to_state!r}: {reason}")


def validate_transition(
    from_state: str | None,
    to_state: str,
    *,
    trigger: str | None = None,
) -> JobTransition:
    """Return the drafted transition for ``from_state -> to_state`` or raise.

    Two drafted transitions share ``processing -> queued`` (a retryable failure
    and a lease expiry), and two share ``processing -> failed``. In both pairs
    only the worker's own write needs the lease. When ``trigger`` is
    supplied it selects the exact row; without it the first match is returned
    for backward compatibility. Callers handling lease expiry must pass
    ``trigger="lease_expired_requeued"`` (review fix) or
    ``trigger="lease_expired_exhausted"``.

    Raises :class:`InvalidTransition` for unknown states, a creation into
    anything but ``pending`` (D01-T1), any transition out of a terminal
    state (a re-run creates a new job), and every pair not in the drafted
    table (D01-T8 rejects everything else).
    """
    if to_state not in JOB_STATES:
        raise InvalidTransition(
            from_state, to_state, f"unknown target state; known states: {sorted(JOB_STATES)}"
        )
    if from_state is None:
        if to_state != "pending":
            raise InvalidTransition(
                None, to_state, "a job is created only in 'pending' (D01-T1)"
            )
    elif from_state not in JOB_STATES:
        raise InvalidTransition(
            from_state, to_state, f"unknown source state; known states: {sorted(JOB_STATES)}"
        )
    elif from_state in TERMINAL_STATES:
        raise InvalidTransition(
            from_state,
            to_state,
            "terminal states have no outgoing transitions (D01-T8); "
            "a re-run creates a new job, not a new attempt",
        )
    for transition in ALLOWED_TRANSITIONS:
        if transition.from_state == from_state and transition.to_state == to_state:
            if trigger is None or transition.trigger == trigger:
                return transition
    raise InvalidTransition(
        from_state,
        to_state,
        "not in the drafted transition table (D01-T8 rejects it)"
        if trigger is None
        else f"no drafted transition with trigger {trigger!r}",
    )


def next_states(state: str) -> frozenset[str]:
    """The states reachable from ``state`` under the drafted table."""
    if state not in JOB_STATES:
        raise ValueError(f"unknown state: {state!r}; known states: {sorted(JOB_STATES)}")
    return frozenset(
        transition.to_state for transition in ALLOWED_TRANSITIONS if transition.from_state == state
    )


def retry_backoff_seconds(
    attempt: int,
    *,
    base_seconds: float,
    multiplier: float,
    maximum_seconds: float,
) -> float:
    """Bounded exponential backoff for retry scheduling (D04 mechanism).

    Mechanism only: every value is caller-supplied and no default exists —
    the approved retry policy (``max_attempts`` default, base, ceiling) is
    still pending review. ``attempt`` is 1-based: the delay before the
    first retry uses ``attempt=1``.
    """
    if attempt < 1:
        raise ValueError("attempt must be >= 1 (1-based)")
    if base_seconds <= 0:
        raise ValueError("base_seconds must be > 0")
    if multiplier <= 0:
        raise ValueError("multiplier must be > 0")
    if maximum_seconds < base_seconds:
        raise ValueError("maximum_seconds must be >= base_seconds")
    try:
        delay = base_seconds * (multiplier ** (attempt - 1))
    except OverflowError:
        # A caller can supply any positive int; an absurd attempt count would
        # overflow the float exponent. The cap is the correct answer, not a crash.
        return maximum_seconds
    return min(delay, maximum_seconds)


def retry_allowed(attempt_count: int, *, max_attempts: int) -> bool:
    """Whether another attempt may be scheduled (boundary: ``attempt_count == max_attempts`` is False).

    Both values are caller-supplied; no approved default exists (D04).
    """
    if attempt_count < 0:
        raise ValueError("attempt_count must be >= 0")
    if max_attempts <= 0:
        raise ValueError("max_attempts must be > 0")
    return attempt_count < max_attempts
