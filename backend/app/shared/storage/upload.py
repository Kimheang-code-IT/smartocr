"""Staged-upload commit/compensation mechanism (C04 storage half, PROVISIONAL).

Implements the storage-side mechanics of the upload saga drafted in A02 §6
(`finalize_upload`) and C04.04: the bytes are inspected and validated first,
staged in private storage under an opaque key, and the database commit runs
afterwards through an INJECTED callable (no repository or service exists
yet — B05 is blocked; the callable *is* the commit boundary). If the commit
fails, the staged object is deleted so no orphan remains. If the
compensation itself fails, the error carries a durable-deletion obligation
VALUE — the `object_deletions` row is a schema element and is NOT created
here.

Deliberately NOT decided by this module:

- validation policy (A02 Q3): ``allowed_mime_types`` and ``max_bytes`` are
  required arguments — no unapproved value exists in code (C01 §2.3);
- the staging-key prefix (A02 Q4): the caller supplies/derives the key;
  this module never invents a prefix shape;
- idempotency transport and duplicate-intent handling (A02 Q7 / C04.06):
  the injected commit callable owns them when B05 exists.

Crash window, stated honestly (C04.05): if the process dies between a
successful ``put`` and the commit, an orphan object exists that only the
C06 reconciliation (blocked on the retention-policy review) can discover.
The obligation value below covers only the "commit failed AND the
compensating delete failed" case. Also note: this mechanism buffers the
payload in memory, but the buffer is bounded **while reading** by the
caller's ``max_bytes`` (F-INT-01: at most ``max_bytes + 1`` bytes are
consumed), so the hash and the stored bytes are provably the same bytes; a
streaming variant is an upload-path decision (A02 Q4) and is not invented
here.

Status: provisional mechanism code, AI-assisted under `DEC-14`; unreviewed;
`B-04`/`B-05`/`B-11` open.
"""

from __future__ import annotations

import io
import uuid
from collections.abc import Callable, Collection
from dataclasses import dataclass, replace
from typing import BinaryIO, TypeVar

from app.shared.intake import InspectedContent, inspect_stream, read_bounded, validate_intake
from app.shared.storage.keys import build_document_key
from app.shared.storage.port import StorageError, StoragePort

T = TypeVar("T")

#: Reason code recorded on the deletion obligation when both the commit and
#: the compensating delete fail. Machine-readable; never contains payload.
REASON_COMMIT_FAILED_DELETE_FAILED = "commit_failed_delete_failed"

#: Reason code when nobody can tell whether the commit happened (F-C04-01).
REASON_COMMIT_OUTCOME_UNKNOWN = "commit_outcome_unknown"


@dataclass(frozen=True, slots=True)
class ObjectDeletionObligation:
    """A durable cleanup promise for an object that must be removed later.

    A value, not a table: the future service persists it through B05's
    reviewed persistence (the drafted `object_deletions` design).
    """

    key: str
    reason: str


@dataclass(frozen=True, slots=True)
class StagedDocument:
    """A validated object already in private storage, not yet committed."""

    key: str
    content: InspectedContent


class CompensationFailedError(StorageError):
    """The commit failed AND the compensating delete failed too.

    Carries the deletion obligation the caller must record, plus both
    underlying errors. The original commit error is never masked.
    """

    def __init__(
        self,
        *,
        key: str,
        reason: str,
        commit_error: BaseException,
        delete_error: BaseException,
    ) -> None:
        self.obligation = ObjectDeletionObligation(key=key, reason=reason)
        self.commit_error = commit_error
        self.delete_error = delete_error
        super().__init__(
            f"commit failed ({commit_error!r}) and the compensating delete of "
            f"{key!r} failed ({delete_error!r}); a deletion obligation must be "
            "recorded for reconciliation"
        )


class CommitOutcomeUnknownError(StorageError):
    """The commit raised, but it may have succeeded (F-C04-01).

    For example, the connection broke while COMMIT was being confirmed. The
    object was NOT deleted, because a saved document may need it. The caller
    must record the obligation; the clean-up checks for a document first.
    """

    def __init__(self, *, key: str, commit_error: BaseException) -> None:
        self.obligation = ObjectDeletionObligation(key=key, reason=REASON_COMMIT_OUTCOME_UNKNOWN)
        self.commit_error = commit_error
        super().__init__(f"the commit outcome is unknown ({commit_error!r}); {key!r} was kept")


def stage_document(
    storage: StoragePort,
    account_id: uuid.UUID,
    document_id: uuid.UUID,
    stream: BinaryIO,
    *,
    allowed_mime_types: Collection[str],
    max_bytes: int,
    recognize: Callable[[bytes], str | None] | None = None,
) -> StagedDocument:
    """Validate the bytes, then stage them; nothing is stored if validation fails.

    The content type stored is the SERVER-SNIFFED value (C01-I2), the hash
    and size cover exactly the bytes staged (C01-I3), and the key is the
    opaque account-prefixed document key (C03) — no staging prefix is
    invented (A02 Q4 is open).

    The size limit is enforced while reading (F-INT-01): at most
    ``max_bytes + 1`` bytes are consumed, so an oversized stream is rejected
    before it can be fully buffered, hashed, stored or committed.
    """
    payload = read_bounded(stream, max_bytes=max_bytes)
    content = inspect_stream(io.BytesIO(payload))
    if recognize is not None and payload:  # knows more types than the sniffer
        content = replace(content, detected_mime_type=recognize(payload))
    # C04: reject BEFORE any storage write; policy comes from the caller.
    validate_intake(content, allowed_mime_types=allowed_mime_types, max_bytes=max_bytes)
    key = build_document_key(account_id, document_id)
    storage.put(
        key,
        io.BytesIO(payload),
        content_type=content.detected_mime_type or "",
        content_length=content.size_bytes,
    )
    return StagedDocument(key=key, content=content)


def commit_staged_object(
    storage: StoragePort,
    key: str,
    commit: Callable[[], T],
    *,
    outcome_unknown: Callable[[Exception], bool] = lambda error: False,
) -> T:
    """Run ``commit()``; on failure delete the staged object and re-raise.

    The original commit error is re-raised unmasked (never swallowed into a
    storage error). If the compensating delete also fails,
    :class:`CompensationFailedError` is raised with the deletion obligation
    (C04.04); a `put`-then-interrupt crash between the two calls is the
    documented C04.05 window owned by C06 reconciliation. If
    ``outcome_unknown(error)`` is true, nothing is deleted and
    :class:`CommitOutcomeUnknownError` is raised instead. Process-level
    interrupts (``SystemExit``/``KeyboardInterrupt``) are not compensated
    here — that is the same crash window.
    """
    try:
        return commit()
    except Exception as commit_error:
        if outcome_unknown(commit_error):
            raise CommitOutcomeUnknownError(key=key, commit_error=commit_error) from commit_error
        try:
            storage.delete(key)
        except Exception as delete_error:
            raise CompensationFailedError(
                key=key,
                reason=REASON_COMMIT_FAILED_DELETE_FAILED,
                commit_error=commit_error,
                delete_error=delete_error,
            ) from delete_error
        raise commit_error
