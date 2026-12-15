"""Dry-run audit of document objects against their metadata (V2.0 C06.01/C06.05; PROVISIONAL).

Finds documents whose stored object is **missing** or does **not match** the
recorded metadata. It is read-only: nothing is deleted, repaired or written,
in the database or in storage. What to do about a finding (re-upload, mark
the document broken, purge) is a policy that is not decided (C06.02, Q17).

What it checks, for every document of one account (trashed included, because
its object must exist until purge):

=====================  =====================================================
``foreign_key``        ``storage_key`` is not a well-formed key of this
                       account (would also be blocked by the DB CHECK)
``missing``            ``head`` finds no object
``size_mismatch``      object size differs from ``documents.size_bytes``
``type_mismatch``      stored content type differs from ``mime_type``
``checksum_mismatch``  only with ``verify_content=True``: bytes do not hash
                       to ``content_sha256`` (reads every object: costly)
=====================  =====================================================

**Not detectable here:** orphan objects (an object with no document row).
That needs a *list* operation the ``StoragePort`` does not have, plus the
grace period that protects uploads in progress (C06.02/C06.04).

**Transactions.** Documents are read in short units of work, one keyset page
at a time; storage is called only *between* them, never inside a database
transaction (AGENTS C2).

**Outages.** A ``StorageUnavailableError`` stops the audit and the report says
``complete=False``: an outage must never be reported as "missing objects".
There are no automatic retries; re-run the audit.

Status: AI-drafted under ``DEC-24``; student review pending; finding
handling and scheduling are open.
"""

from __future__ import annotations

import uuid
from collections.abc import Callable
from dataclasses import dataclass
from typing import Literal

from sqlalchemy.orm import Session

from app.db.uow import UnitOfWork
from app.modules.documents.repository import (
    DocumentRecord,
    DocumentRepository,
    SqlDocumentRepository,
)
from app.shared.context import Scope
from app.shared.storage.integrity import (
    REASON_CHECKSUM_MISMATCH,
    REASON_MISSING,
    ObjectIntegrityError,
    verify_stored_object,
)
from app.shared.storage.keys import InvalidObjectKey, ObjectKeyScopeError, require_object_key_scope
from app.shared.storage.port import StoragePort, StorageUnavailableError

FindingKind = Literal["foreign_key", "missing", "size_mismatch", "type_mismatch", "checksum_mismatch"]


@dataclass(frozen=True, slots=True)
class ObjectFinding:
    document_id: uuid.UUID
    kind: FindingKind
    trashed: bool


@dataclass(frozen=True, slots=True)
class ObjectAuditReport:
    documents_checked: int
    findings: tuple[ObjectFinding, ...]
    complete: bool
    """``False`` when storage became unavailable; the findings so far are
    real, but documents after the outage were not checked."""


def audit_document_objects(
    scope: Scope,
    *,
    storage: StoragePort,
    uow_factory: Callable[[], UnitOfWork],
    page_size: int,
    verify_content: bool = False,
    repository_factory: Callable[[Session], DocumentRepository] = SqlDocumentRepository,
) -> ObjectAuditReport:
    if page_size < 1:
        raise ValueError("page_size must be >= 1")
    checked = 0
    findings: list[ObjectFinding] = []
    after: uuid.UUID | None = None
    while True:
        with uow_factory() as uow:
            batch = repository_factory(uow.session).storage_refs(scope, after=after, limit=page_size)
        if not batch:
            return ObjectAuditReport(checked, tuple(findings), complete=True)
        for document in batch:
            try:
                kind = _check(scope, storage, document, verify_content=verify_content)
            except StorageUnavailableError:
                return ObjectAuditReport(checked, tuple(findings), complete=False)
            checked += 1
            if kind is not None:
                findings.append(ObjectFinding(document.id, kind, document.trashed_at is not None))
        after = batch[-1].id


def _check(
    scope: Scope, storage: StoragePort, document: DocumentRecord, *, verify_content: bool
) -> FindingKind | None:
    try:
        require_object_key_scope(document.storage_key, scope.account_id)
    except (ObjectKeyScopeError, InvalidObjectKey):
        return "foreign_key"
    meta = storage.head(document.storage_key)
    if meta is None:
        return "missing"
    if meta.size_bytes != document.size_bytes:
        return "size_mismatch"
    if meta.content_type != document.mime_type:
        return "type_mismatch"
    if verify_content:
        try:
            verify_stored_object(
                storage,
                document.storage_key,
                expected_size=document.size_bytes,
                expected_sha256=document.content_sha256,
            )
        except ObjectIntegrityError as error:
            # The object vanished between head and get, or changed size: report
            # what verification saw rather than a checksum problem.
            if error.reason == REASON_MISSING:
                return "missing"
            if error.reason == REASON_CHECKSUM_MISMATCH:
                return "checksum_mismatch"
            return "size_mismatch"
    return None
