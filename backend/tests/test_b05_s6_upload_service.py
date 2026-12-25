"""B05-S6 unit tests: document upload service (C04 saga) with fakes, no database.

Spec: docs/09-implementation/backend/B05-S6-services-2026-12-15.md
AI-written under DEC-22. All payloads are synthetic.
"""

from __future__ import annotations

import hashlib
import io
import uuid
from contextlib import contextmanager
from types import SimpleNamespace

import pytest

from app.modules.documents import upload_service
from app.modules.documents.repository import NewDocument
from app.modules.documents.upload_service import (
    UPLOAD_ACTION,
    DocumentUploadService,
    IntakePolicy,
    UploadRequest,
)
from app.shared.context import ActorContext
from app.shared.errors import (
    Conflict,
    PayloadTooLarge,
    PermissionDenied,
    StorageUnavailable,
    UnsupportedMediaType,
    ValidationFailed,
)
from app.shared.storage.memory import InMemoryStorage

PDF = b"%PDF-1.4\n%\xe2\xe3\xcf\xd3\n" + b"synthetic upload payload " * 20
PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 64
POLICY = IntakePolicy(allowed_mime_types=frozenset({"application/pdf"}), max_bytes=4096)
ACCOUNT = uuid.uuid4()
USER = uuid.uuid4()


def actor(**overrides) -> ActorContext:
    values = dict(
        account_id=ACCOUNT,
        user_id=USER,
        role="member",
        auth_method="oidc_session",
        scopes=frozenset(),
        request_id="req-1",
        api_key_id=None,
    )
    values.update(overrides)
    return ActorContext(**values)


class FakeRepository:
    def __init__(self, error: Exception | None = None) -> None:
        self.added: list[tuple[object, NewDocument]] = []
        self.error = error

    def add(self, scope, data):
        if self.error is not None:
            raise self.error
        self.added.append((scope, data))
        return SimpleNamespace(id=data.id, storage_key=data.storage_key)


class Recorder:
    def __init__(self, deny: bool = False) -> None:
        self.calls: list[tuple[str, object]] = []
        self.deny = deny

    def authorize(self, actor, action, *, resource=None):
        self.calls.append((action, resource))
        if self.deny:
            raise PermissionDenied("denied by the test policy")


def build(repo=None, storage=None, authorizer=None, sink=None):
    repo = repo or FakeRepository()
    storage = storage or InMemoryStorage()
    authorizer = authorizer or Recorder()
    obligations: list = []

    @contextmanager
    def uow_factory():
        yield SimpleNamespace(session="session")

    service = DocumentUploadService(
        uow_factory=uow_factory,
        storage=storage,
        authorizer=authorizer,
        policy=POLICY,
        obligation_sink=sink or obligations.append,
        repository_factory=lambda session: repo,
    )
    return service, repo, storage, authorizer, obligations


def test_s6_u01_success_commits_a_row_that_matches_the_stored_object():
    service, repo, storage, authorizer, _ = build()
    record = service.upload(actor(), io.BytesIO(PDF), UploadRequest(name="  invoice.pdf "))
    (scope, data), = repo.added
    assert scope.account_id == ACCOUNT
    assert authorizer.calls == [(UPLOAD_ACTION, None)]
    assert data.owner_user_id == USER and data.source == "upload"
    assert data.name == "invoice.pdf"
    assert data.mime_type == "application/pdf"  # sniffed, not client-claimed
    assert data.size_bytes == len(PDF)
    assert data.content_sha256 == hashlib.sha256(PDF).hexdigest()
    assert str(data.id) in data.storage_key and data.storage_key.startswith(f"{ACCOUNT}/")
    assert storage.snapshot() == {data.storage_key: PDF}
    assert record.id == data.id


def test_s6_u02_authorization_runs_before_anything_is_stored():
    service, repo, storage, _, _ = build(authorizer=Recorder(deny=True))
    with pytest.raises(PermissionDenied):
        service.upload(actor(), io.BytesIO(PDF), UploadRequest(name="a.pdf"))
    assert storage.snapshot() == {} and repo.added == []


def test_s6_u03_api_key_uploads_are_refused_until_the_owner_rule_is_decided():
    service, repo, storage, _, _ = build()
    key_actor = actor(user_id=None, auth_method="api_key", api_key_id=uuid.uuid4())
    with pytest.raises(PermissionDenied) as info:
        service.upload(key_actor, io.BytesIO(PDF), UploadRequest(name="a.pdf"))
    assert info.value.details == {"reason": "api_key_owner_undecided"}
    assert storage.snapshot() == {} and repo.added == []


def test_s6_u04_blank_name_is_rejected_before_storage():
    service, repo, storage, _, _ = build()
    with pytest.raises(ValidationFailed) as info:
        service.upload(actor(), io.BytesIO(PDF), UploadRequest(name="   "))
    assert info.value.details == {"field": "name"}
    assert storage.snapshot() == {}


@pytest.mark.parametrize(
    "payload, error",
    [
        (PDF + b"x" * 5000, PayloadTooLarge),
        (PNG, UnsupportedMediaType),
        (b"", ValidationFailed),
    ],
)
def test_s6_u05_intake_policy_failures_become_domain_errors(payload, error):
    service, repo, storage, _, _ = build()
    with pytest.raises(error):
        service.upload(actor(), io.BytesIO(payload), UploadRequest(name="a.pdf"))
    assert storage.snapshot() == {} and repo.added == []


def test_s6_u06_storage_failure_is_storage_unavailable_without_the_key():
    storage = InMemoryStorage(failure_hook=lambda op: RuntimeError("r2 down") if op == "put" else None)
    service, repo, _, _, _ = build(storage=storage)
    with pytest.raises(StorageUnavailable) as info:
        service.upload(actor(), io.BytesIO(PDF), UploadRequest(name="a.pdf"))
    assert str(ACCOUNT) not in str(info.value)
    assert repo.added == []


def test_s6_u07_commit_failure_deletes_the_staged_object_and_keeps_the_error():
    service, _, storage, _, obligations = build(repo=FakeRepository(error=Conflict("duplicate name")))
    with pytest.raises(Conflict):
        service.upload(actor(), io.BytesIO(PDF), UploadRequest(name="a.pdf"))
    assert storage.snapshot() == {}
    assert obligations == []


def test_s6_u08_failed_compensation_hands_over_an_obligation_and_keeps_the_error():
    storage = InMemoryStorage(failure_hook=lambda op: RuntimeError("r2 down") if op == "delete" else None)
    service, _, _, _, obligations = build(
        repo=FakeRepository(error=Conflict("duplicate name")), storage=storage
    )
    with pytest.raises(Conflict):
        service.upload(actor(), io.BytesIO(PDF), UploadRequest(name="a.pdf"))
    (obligation,) = obligations
    assert obligation.key in storage.snapshot()  # still there: someone must delete it later
    assert obligation.reason == "commit_failed_delete_failed"


def test_s6_u08b_a_failing_sink_keeps_the_original_error_and_logs_the_key(monkeypatch):
    lines = []
    monkeypatch.setattr(upload_service.logger, "error", lambda msg, *args: lines.append(msg % args))
    storage = InMemoryStorage(failure_hook=lambda op: RuntimeError("r2 down") if op == "delete" else None)

    def broken_sink(obligation):
        raise ConnectionError("password=secret")

    service, *_ = build(
        repo=FakeRepository(error=Conflict("duplicate name")), storage=storage, sink=broken_sink
    )
    with pytest.raises(Conflict):
        service.upload(actor(), io.BytesIO(PDF), UploadRequest(name="a.pdf"))
    (key,) = storage.snapshot()
    assert lines == [f"object_deletion_not_recorded key={key} error=ConnectionError"]


@pytest.mark.parametrize(
    "kwargs",
    [
        dict(allowed_mime_types=frozenset(), max_bytes=10),
        dict(allowed_mime_types={"application/pdf"}, max_bytes=10),
        dict(allowed_mime_types=frozenset({"application/pdf"}), max_bytes=0),
    ],
)
def test_s6_u09_intake_policy_has_no_silent_defaults(kwargs):
    with pytest.raises(ValueError):
        IntakePolicy(**kwargs)
