"""Worker attempt core: one OCR attempt, no queue and no database (V2.0 D05, PROVISIONAL).

``run_attempt`` is what a worker does **after** it holds a job and **before**
it writes anything:

1. For each page, open its image through the injected ``PageSource``, send it
   to the injected ``OcrEngine`` (Kimheang's inference adapter, D05), and
   **always close the stream**, even when the engine fails.
2. Treat the output as untrusted: decode strictly, then validate page
   numbers, duplicates, per-page size and page count with ``results.py``.
3. Normalize each page with ``normalization.py``, keeping the raw text
   unchanged next to it (E01-P2).
4. Return an ``AttemptOutcome`` value: ``completed`` with the pages,
   ``retry`` with a backoff delay, or ``failed``. Nothing is persisted here.

What this module deliberately does **not** do, because it depends on open
decisions:

- **claim, lease, heartbeat, fencing, persistence** of the outcome: these are
  the queue mechanism (D3) and the lease-guarded transitions D01-T4…T7;
- **PDF rendering / page images**: preprocessing is coordinated with Kimheang;
  pages arrive through ``PageSource``;
- **the model output contract** (D5): only raw text per page is used, the same
  assumption ``results.py`` makes;
- **policy values**: retry budget, backoff, page and size limits and the
  normalization form are all required inputs, with no defaults (D04, E01-P7).

Provisional behaviour choices, recorded in ``DEC-22`` for review:

- **All or nothing per attempt.** If any page fails, the attempt yields no
  pages. Partial results are the open E02 partial-failure policy.
- **Classification.** ``PermanentEngineError`` and invalid output are
  terminal (retrying the same input is not expected to help); a
  ``TransientEngineError`` *or any unexpected exception* is retryable while
  the budget lasts, so an unknown error is retried a bounded number of times
  rather than failing a job on the first glitch.
- **Storage while opening pages** (``F-MVP-01``): a missing original
  (``ObjectMissingError``) fails at once with ``source_missing``; a storage
  outage (``StorageUnavailableError``) is retryable as ``storage_unavailable``.
- **Error codes** are fixed strings, never exception text, so no model output
  or path can leak into ``last_error_code``.

Status: AI-drafted under ``DEC-22``; student review pending; D3/D5/E02 open.
"""

from __future__ import annotations

from collections.abc import Iterable
from dataclasses import dataclass
from typing import BinaryIO, Literal, Protocol

from app.modules.ocr.lifecycle import retry_allowed, retry_backoff_seconds
from app.modules.ocr.normalization import NormalizedText, normalize_text
from app.modules.ocr.results import (
    PageResultInput,
    ResultValidationError,
    UndecodableResult,
    decode_raw_bytes,
    validate_page_results,
)
from app.shared.storage.port import ObjectMissingError, StorageUnavailableError

# -- ports (implemented by Kimheang's adapter and the preprocessing step) ------


class TransientEngineError(Exception):
    """The engine could not answer now (timeout, 5xx, GPU unavailable). Retry later."""


class PermanentEngineError(Exception):
    """The engine refuses this input for good (for example an unreadable image)."""


class AttemptAbandoned(Exception):
    """The worker lost its lease between two pages. Another worker may already
    have the job, so ``run_attempt`` stops without producing any outcome."""


class AttemptDeadlineExceeded(Exception):
    """The attempt ran longer than the worker allows (D04.03). Retry later."""


class OcrEngine(Protocol):
    """Recognize one page image; return the model's raw output bytes."""

    def recognize(self, image: BinaryIO, *, page_number: int) -> bytes: ...


class PageSource(Protocol):
    """One page of the document, opened lazily so only one image is in memory."""

    page_number: int

    def open(self) -> BinaryIO: ...


# -- policy and outcome ----------------------------------------------------------


@dataclass(frozen=True, slots=True)
class AttemptPolicy:
    """Every value is required: none of them is approved yet (D04, E01-P7)."""

    max_attempts: int
    backoff_base_seconds: float
    backoff_multiplier: float
    backoff_max_seconds: float
    max_pages: int
    max_raw_bytes_per_page: int
    normal_form: str
    normalization_policy_version: str

    def __post_init__(self) -> None:
        # Fail at configuration time, not after the engine has been paid for
        # every page of a document.
        if self.max_attempts < 1 or self.max_pages < 1 or self.max_raw_bytes_per_page < 1:
            raise ValueError("max_attempts, max_pages and max_raw_bytes_per_page must be >= 1")
        retry_backoff_seconds(  # validates the backoff parameters
            1,
            base_seconds=self.backoff_base_seconds,
            multiplier=self.backoff_multiplier,
            maximum_seconds=self.backoff_max_seconds,
        )
        normalize_text("", form=self.normal_form, policy_version=self.normalization_policy_version)


@dataclass(frozen=True, slots=True)
class ProcessedPage:
    page_number: int
    raw_text: str  # exactly what the model returned (decoded), never modified
    normalized: NormalizedText


OutcomeKind = Literal["completed", "retry", "failed"]

#: Fixed, payload-free error codes for ``ocr_jobs.last_error_code``.
ERROR_ENGINE_TRANSIENT = "engine_transient"
ERROR_ENGINE_PERMANENT = "engine_permanent"
ERROR_ENGINE_UNEXPECTED = "engine_unexpected"
ERROR_INVALID_OUTPUT = "invalid_output"
ERROR_NO_PAGES = "no_pages"
ERROR_SOURCE_MISSING = "source_missing"
ERROR_STORAGE_UNAVAILABLE = "storage_unavailable"
ERROR_ATTEMPT_DEADLINE = "attempt_deadline"


@dataclass(frozen=True, slots=True)
class AttemptOutcome:
    kind: OutcomeKind
    attempt_number: int
    pages: tuple[ProcessedPage, ...] = ()
    error_code: str | None = None
    retry_after_seconds: float | None = None


# -- the attempt -------------------------------------------------------------------


def run_attempt(
    engine: OcrEngine,
    pages: Iterable[PageSource],
    *,
    attempt_number: int,
    policy: AttemptPolicy,
) -> AttemptOutcome:
    """Run attempt ``attempt_number`` (1-based) of a job and classify the result."""
    if attempt_number < 1:
        raise ValueError("attempt_number must be >= 1")
    if attempt_number > policy.max_attempts:
        raise ValueError("attempt_number exceeds max_attempts; the job should already be failed")

    raw: list[PageResultInput] = []
    try:
        for page in pages:
            if len(raw) >= policy.max_pages:
                # Stop before calling the engine again: a document with too
                # many pages must not cost more GPU time than the limit allows.
                return _failed(attempt_number, ERROR_INVALID_OUTPUT)
            stream = page.open()
            try:
                output = engine.recognize(stream, page_number=page.page_number)
            finally:
                stream.close()
            raw.append(PageResultInput(page_number=page.page_number, raw_text=decode_raw_bytes(output)))
    except AttemptAbandoned:
        raise  # nothing to record: this worker no longer owns the job
    except AttemptDeadlineExceeded:
        return _retry_or_fail(attempt_number, policy, ERROR_ATTEMPT_DEADLINE)
    except ObjectMissingError:
        # The original is gone: retrying cannot help (F-MVP-01).
        return _failed(attempt_number, ERROR_SOURCE_MISSING)
    except StorageUnavailableError:
        # An outage, not an engine problem: retried while the budget lasts.
        return _retry_or_fail(attempt_number, policy, ERROR_STORAGE_UNAVAILABLE)
    except PermanentEngineError:
        return _failed(attempt_number, ERROR_ENGINE_PERMANENT)
    except UndecodableResult:
        return _failed(attempt_number, ERROR_INVALID_OUTPUT)
    except TransientEngineError:
        return _retry_or_fail(attempt_number, policy, ERROR_ENGINE_TRANSIENT)
    except Exception:  # noqa: BLE001 - classified, never swallowed silently
        return _retry_or_fail(attempt_number, policy, ERROR_ENGINE_UNEXPECTED)

    if not raw:
        return _failed(attempt_number, ERROR_NO_PAGES)
    try:
        validated = validate_page_results(
            raw,
            max_pages=policy.max_pages,
            max_raw_bytes_per_page=policy.max_raw_bytes_per_page,
        )
    except ResultValidationError:
        return _failed(attempt_number, ERROR_INVALID_OUTPUT)

    processed = tuple(
        ProcessedPage(
            page_number=item.page_number,
            raw_text=item.raw_text,
            normalized=normalize_text(
                item.raw_text,
                form=policy.normal_form,
                policy_version=policy.normalization_policy_version,
            ),
        )
        for item in validated
    )
    return AttemptOutcome(kind="completed", attempt_number=attempt_number, pages=processed)


def _failed(attempt_number: int, code: str) -> AttemptOutcome:
    return AttemptOutcome(kind="failed", attempt_number=attempt_number, error_code=code)


def _retry_or_fail(attempt_number: int, policy: AttemptPolicy, code: str) -> AttemptOutcome:
    if not retry_allowed(attempt_number, max_attempts=policy.max_attempts):
        return _failed(attempt_number, code)
    delay = retry_backoff_seconds(
        attempt_number,
        base_seconds=policy.backoff_base_seconds,
        multiplier=policy.backoff_multiplier,
        maximum_seconds=policy.backoff_max_seconds,
    )
    return AttemptOutcome(
        kind="retry", attempt_number=attempt_number, error_code=code, retry_after_seconds=delay
    )
