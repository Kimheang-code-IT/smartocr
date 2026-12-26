"""B05-S6 database tests: upload saga with the real repository and migrations.

Spec: docs/09-implementation/backend/B05-S6-services-2026-12-15.md
AI-written under DEC-22. Storage is the in-memory fake (no R2 exists, B-11).
"""

from __future__ import annotations

import io
import uuid

import pytest
from sqlalchemy import text
from sqlalchemy.engine import Engine

from app.db.session import create_session_factory, session_scope
from app.db.uow import UnitOfWork
from app.modules.documents.models import Folder
from app.modules.documents.upload_service import (
    DocumentUploadService,
    IntakePolicy,
    UploadRequest,
)
from app.modules.users.models import Account, User
from tests.tenancy import make_member
from app.shared.context import ActorContext
from app.shared.errors import Conflict, ResourceNotFound
from app.shared.storage.memory import InMemoryStorage

pytestmark = pytest.mark.db

PDF = b"%PDF-1.4\n%\xe2\xe3\xcf\xd3\n" + b"synthetic upload payload " * 20


class AllowAll:
    def authorize(self, actor, action, *, resource=None):
        return None


@pytest.fixture()
def world(migrated_engine: Engine):
    made = {}
    with session_scope(create_session_factory(migrated_engine)) as session:
        for tag in ("a", "b"):
            account = Account(name=f"Account {tag}")
            user = User(oidc_subject=f"sub-{tag}", oidc_issuer="https://idp.example.test", email=f"{tag}@example.com", display_name=tag)
            session.add_all([account, user])
            session.flush()
            make_member(session, account.id, user.id)
            folder = Folder(account_id=account.id, owner_user_id=user.id, name="Inbox")
            session.add(folder)
            session.flush()
            made[tag] = (
                ActorContext(
                    account_id=account.id,
                    user_id=user.id,
                    role="member",
                    auth_method="oidc_session",
                    scopes=frozenset(),
                    request_id=f"req-{tag}",
                    api_key_id=None,
                ),
                folder.id,
            )
    storage = InMemoryStorage()
    service = DocumentUploadService(
        uow_factory=lambda: UnitOfWork(create_session_factory(migrated_engine)),
        storage=storage,
        authorizer=AllowAll(),
        policy=IntakePolicy(allowed_mime_types=frozenset({"application/pdf"}), max_bytes=4096),
        obligation_sink=lambda obligation: pytest.fail(f"unexpected obligation {obligation}"),
    )
    return made, storage, service


def rows(engine: Engine):
    with engine.connect() as c:
        return c.execute(text("SELECT id, account_id, storage_key, content_sha256 FROM documents")).all()


def test_s6_db_01_upload_commits_a_row_and_its_object(migrated_engine, world):
    made, storage, service = world
    actor, folder_id = made["a"]
    record = service.upload(actor, io.BytesIO(PDF), UploadRequest(name="scan.pdf", folder_id=folder_id))
    ((row_id, account_id, key, sha),) = rows(migrated_engine)
    assert row_id == record.id and account_id == actor.account_id
    assert key == record.storage_key and str(record.id) in key
    assert storage.snapshot() == {key: PDF}
    assert record.folder_id == folder_id and record.version == 1


def test_s6_db_02_duplicate_name_leaves_no_orphan_object(migrated_engine, world):
    made, storage, service = world
    actor, _ = made["a"]
    service.upload(actor, io.BytesIO(PDF), UploadRequest(name="scan.pdf"))
    with pytest.raises(Conflict):
        service.upload(actor, io.BytesIO(PDF), UploadRequest(name="SCAN.pdf"))
    assert len(rows(migrated_engine)) == 1
    assert len(storage.snapshot()) == 1  # only the first upload's object


@pytest.mark.parametrize("which", ["other_account", "trashed", "missing"])
def test_s6_db_03_bad_folder_is_not_found_and_leaves_nothing(migrated_engine, world, which):
    made, storage, service = world
    actor, own_folder = made["a"]
    if which == "other_account":
        folder_id = made["b"][1]
    elif which == "trashed":
        folder_id = own_folder
        with migrated_engine.begin() as c:
            c.execute(text("UPDATE folders SET trashed_at = now() WHERE id = :i"), {"i": own_folder})
    else:
        folder_id = uuid.uuid4()
    with pytest.raises(ResourceNotFound):
        service.upload(actor, io.BytesIO(PDF), UploadRequest(name="x.pdf", folder_id=folder_id))
    assert rows(migrated_engine) == []
    assert storage.snapshot() == {}
