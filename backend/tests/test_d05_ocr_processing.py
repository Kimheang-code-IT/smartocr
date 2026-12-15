"""D05 unit tests: worker attempt core (no queue, no database).

Spec: docs/09-implementation/backend/B05-S6-services-2026-12-15.md §4
AI-written under DEC-22. All page images and model outputs are synthetic.
"""

from __future__ import annotations

import io
from dataclasses import dataclass, field, replace

import pytest

from app.modules.ocr.processing import (
    ERROR_ENGINE_PERMANENT,
    ERROR_ENGINE_TRANSIENT,
    ERROR_ENGINE_UNEXPECTED,
    ERROR_INVALID_OUTPUT,
    ERROR_NO_PAGES,
    AttemptPolicy,
    PermanentEngineError,
    TransientEngineError,
    run_attempt,
)

POLICY = AttemptPolicy(
    max_attempts=3,
    backoff_base_seconds=2.0,
    backoff_multiplier=3.0,
    backoff_max_seconds=60.0,
    max_pages=5,
    max_raw_bytes_per_page=200,
    normal_form="NFC",
    normalization_policy_version="test-v1",
)


class TrackedStream(io.BytesIO):
    pass


@dataclass
class Page:
    page_number: int
    opened: list = field(default_factory=list)
    open_error: Exception | None = None

    def open(self):
        if self.open_error is not None:
            raise self.open_error
        stream = TrackedStream(f"image-{self.page_number}".encode())
        self.opened.append(stream)
        return stream


class Engine:
    """Returns canned bytes per page, or raises what the test asks for."""

    def __init__(self, outputs=None, errors=None):
        self.outputs = outputs or {}
        self.errors = errors or {}
        self.calls: list[int] = []

    def recognize(self, image, *, page_number):
        assert not image.closed
        self.calls.append(page_number)
        if page_number in self.errors:
            raise self.errors[page_number]
        return self.outputs.get(page_number, f"text of page {page_number}".encode())


def pages(*numbers):
    return [Page(n) for n in numbers]


def all_closed(page_list):
    return all(stream.closed for page in page_list for stream in page.opened)


def test_d05_01_completed_attempt_keeps_raw_text_and_adds_normalized_text():
    decomposed = "Café ខ្មែរ".encode()  # e + combining accent, plus Khmer
    the_pages = pages(2, 1, 3)
    outcome = run_attempt(Engine({1: decomposed}), the_pages, attempt_number=1, policy=POLICY)
    assert outcome.kind == "completed" and outcome.error_code is None
    assert [p.page_number for p in outcome.pages] == [1, 2, 3]  # sorted
    first = outcome.pages[0]
    assert first.raw_text == "Café ខ្មែរ"  # unchanged (E01-P2)
    assert first.normalized.value == "Café ខ្មែរ"
    assert first.normalized.policy_version == "test-v1"
    assert all_closed(the_pages)


def test_d05_02_transient_error_is_retried_with_backoff_and_streams_closed():
    the_pages = pages(1, 2, 3)
    engine = Engine(errors={2: TransientEngineError("gpu busy")})
    outcome = run_attempt(engine, the_pages, attempt_number=2, policy=POLICY)
    assert outcome.kind == "retry" and outcome.error_code == ERROR_ENGINE_TRANSIENT
    assert outcome.retry_after_seconds == 6.0  # 2 * 3 ** (2 - 1)
    assert outcome.pages == ()  # all or nothing
    assert engine.calls == [1, 2]
    assert all_closed(the_pages)


def test_d05_03_transient_error_on_the_last_attempt_fails_the_job():
    outcome = run_attempt(
        Engine(errors={1: TransientEngineError()}), pages(1), attempt_number=3, policy=POLICY
    )
    assert outcome.kind == "failed" and outcome.error_code == ERROR_ENGINE_TRANSIENT
    assert outcome.retry_after_seconds is None


def test_d05_04_permanent_error_fails_without_retry():
    outcome = run_attempt(
        Engine(errors={1: PermanentEngineError()}), pages(1), attempt_number=1, policy=POLICY
    )
    assert outcome.kind == "failed" and outcome.error_code == ERROR_ENGINE_PERMANENT


def test_d05_05_unexpected_error_is_retried_and_its_text_never_leaks():
    secret = "s3cr3t-path/model-dump"
    outcome = run_attempt(
        Engine(errors={1: RuntimeError(secret)}), pages(1), attempt_number=1, policy=POLICY
    )
    assert outcome.kind == "retry" and outcome.error_code == ERROR_ENGINE_UNEXPECTED
    assert secret not in repr(outcome)


def test_d05_06_a_failing_page_open_still_closes_earlier_streams():
    the_pages = [Page(1), Page(2, open_error=OSError("storage read failed"))]
    outcome = run_attempt(Engine(), the_pages, attempt_number=1, policy=POLICY)
    assert outcome.kind == "retry" and outcome.error_code == ERROR_ENGINE_UNEXPECTED
    assert all_closed(the_pages)


@pytest.mark.parametrize(
    "engine, the_pages",
    [
        (Engine({1: b"\xff\xfe not utf-8"}), pages(1)),  # undecodable
        (Engine({1: b"x" * 201}), pages(1)),  # page too large
        (Engine(), pages(1, 1)),  # duplicate page number
        (Engine(), pages(0)),  # page numbers are 1-based
    ],
    ids=["undecodable", "too_large", "duplicate", "zero_page"],
)
def test_d05_07_invalid_output_is_a_terminal_failure(engine, the_pages):
    outcome = run_attempt(engine, the_pages, attempt_number=1, policy=POLICY)
    assert outcome.kind == "failed" and outcome.error_code == ERROR_INVALID_OUTPUT
    assert outcome.pages == ()


def test_d05_08_page_limit_stops_before_spending_more_engine_calls():
    engine = Engine()
    outcome = run_attempt(engine, pages(1, 2, 3, 4, 5, 6, 7), attempt_number=1, policy=POLICY)
    assert outcome.kind == "failed" and outcome.error_code == ERROR_INVALID_OUTPUT
    assert engine.calls == [1, 2, 3, 4, 5]


def test_d05_09_a_document_without_pages_fails():
    outcome = run_attempt(Engine(), [], attempt_number=1, policy=POLICY)
    assert outcome.kind == "failed" and outcome.error_code == ERROR_NO_PAGES


@pytest.mark.parametrize("attempt", [0, 4])
def test_d05_10_attempt_number_must_be_within_the_budget(attempt):
    with pytest.raises(ValueError):
        run_attempt(Engine(), pages(1), attempt_number=attempt, policy=POLICY)


@pytest.mark.parametrize(
    "change",
    [
        dict(max_attempts=0),
        dict(max_pages=0),
        dict(max_raw_bytes_per_page=0),
        dict(backoff_base_seconds=0),
        dict(backoff_max_seconds=1.0),  # below the base
        dict(normal_form="NFX"),
        dict(normalization_policy_version=" "),
    ],
)
def test_d05_11_misconfigured_policy_fails_before_any_engine_call(change):
    with pytest.raises(ValueError):
        replace(POLICY, **change)


def test_d05_12_a_missing_original_fails_at_once_and_closes_streams():
    """F-MVP-01: retrying cannot bring a deleted original back."""
    from app.modules.ocr.processing import ERROR_SOURCE_MISSING
    from app.shared.storage.port import ObjectMissingError

    engine = Engine()
    the_pages = [Page(1), Page(2, open_error=ObjectMissingError("gone"))]
    outcome = run_attempt(engine, the_pages, attempt_number=1, policy=POLICY)
    assert (outcome.kind, outcome.error_code) == ("failed", ERROR_SOURCE_MISSING)
    assert all_closed(the_pages)


@pytest.mark.parametrize(("attempt", "kind"), [(1, "retry"), (3, "failed")])
def test_d05_13_a_storage_outage_is_retried_as_storage_until_the_budget_ends(attempt, kind):
    from app.modules.ocr.processing import ERROR_STORAGE_UNAVAILABLE
    from app.shared.storage.port import StorageUnavailableError

    the_pages = [Page(1, open_error=StorageUnavailableError("down"))]
    outcome = run_attempt(Engine(), the_pages, attempt_number=attempt, policy=POLICY)
    assert (outcome.kind, outcome.error_code) == (kind, ERROR_STORAGE_UNAVAILABLE)
