"""Kimheang review fixes (DEC-29): schema constraints on a disposable PostgreSQL.

Source: docs/09-implementation/backend/KIMHEANG-TECHNICAL-REVIEW-2026-12-23.md
Each test names the review item it proves. Synthetic data only.
"""

from __future__ import annotations

import uuid

import pytest
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.modules.documents.models import DocumentPage, ObjectDeletion
from app.modules.ocr.models import OcrJob, PageResult
from app.modules.users.models import Membership, Role, User
from tests.test_core_schema import (  # noqa: F401  (session is a fixture)
    _make_account,
    _make_attempt,
    _make_document,
    _make_job,
    session,
)

pytestmark = pytest.mark.db


def _user(session: Session, tag: str) -> User:
    user = User(oidc_subject=f"sub-{tag}", oidc_issuer="https://idp.example.test", email=f"{tag}-{uuid.uuid4().hex[:6]}@example.com", display_name=tag)
    session.add(user)
    session.flush()
    return user


def test_review_02_oidc_identity_is_issuer_and_subject(session: Session) -> None:
    subject = "shared-subject"
    session.add(
        User(oidc_subject=subject, oidc_issuer="https://idp-a", email="a@example.com", display_name="A")
    )
    session.add(
        User(oidc_subject=subject, oidc_issuer="https://idp-b", email="b@example.com", display_name="B")
    )
    session.flush()  # same subject, different issuers: allowed

    with pytest.raises(IntegrityError):
        session.add(
            User(oidc_subject=subject, oidc_issuer="https://idp-a", email="c@example.com", display_name="C")
        )
        session.flush()


def test_review_02_a_user_without_an_issuer_is_rejected(session: Session) -> None:
    with pytest.raises(IntegrityError) as raised:
        session.add(User(oidc_subject="no-issuer", email="d@example.com", display_name="D"))
        session.flush()
    assert raised.value.orig.diag.column_name == "oidc_issuer"


def test_review_11_membership_role_must_belong_to_the_same_account(session: Session) -> None:
    account_a, user_a, role_a = _make_account(session, "a")
    account_b, _, role_b = _make_account(session, "b")
    assert role_a.account_id == account_a.id and role_b.account_id == account_b.id

    with pytest.raises(IntegrityError):
        session.add(
            Membership(user_id=user_a.id, account_id=account_b.id, role_id=role_a.id, status="active")
        )
        session.flush()


def test_review_12_role_keys_are_case_insensitive_within_an_account(session: Session) -> None:
    account, _, _ = _make_account(session, "keys")  # creates key "owner"
    with pytest.raises(IntegrityError):
        session.add(Role(account_id=account.id, key="OWNER", name="Duplicate"))
        session.flush()


def test_review_12_same_role_key_is_allowed_in_another_account(session: Session) -> None:
    account_a, _, _ = _make_account(session, "one")
    account_b, _, _ = _make_account(session, "two")  # both define "owner"
    session.add(Role(account_id=account_a.id, key="reviewer", name="Reviewer"))
    session.add(Role(account_id=account_b.id, key="reviewer", name="Reviewer"))
    session.flush()


def test_review_20_max_attempts_must_be_positive(session: Session) -> None:
    account, user, _ = _make_account(session, "retry")
    document = _make_document(session, account, user)
    with pytest.raises(IntegrityError):
        session.add(
            OcrJob(
                account_id=account.id,
                document_id=document.id,
                idempotency_key=uuid.uuid4().hex,
                max_attempts=0,
            )
        )
        session.flush()


def test_review_20_attempt_count_cannot_exceed_the_budget(session: Session) -> None:
    account, user, _ = _make_account(session, "retry2")
    document = _make_document(session, account, user)
    with pytest.raises(IntegrityError):
        session.add(
            OcrJob(
                account_id=account.id,
                document_id=document.id,
                idempotency_key=uuid.uuid4().hex,
                max_attempts=3,
                attempt_count=4,
            )
        )
        session.flush()


def test_review_23_processing_requires_a_complete_lease(session: Session) -> None:
    account, user, _ = _make_account(session, "lease")
    document = _make_document(session, account, user)
    with pytest.raises(IntegrityError):
        session.add(
            OcrJob(
                account_id=account.id,
                document_id=document.id,
                idempotency_key=uuid.uuid4().hex,
                status="processing",
            )
        )
        session.flush()


def test_review_24_only_one_active_job_per_document(session: Session) -> None:
    account, user, _ = _make_account(session, "active")
    document = _make_document(session, account, user)
    _make_job(session, account, document)
    with pytest.raises(IntegrityError):
        session.add(
            OcrJob(account_id=account.id, document_id=document.id, idempotency_key=uuid.uuid4().hex)
        )
        session.flush()


def test_review_24_a_finished_job_does_not_block_the_next_one(session: Session) -> None:
    account, user, _ = _make_account(session, "active2")
    document = _make_document(session, account, user)
    first = _make_job(session, account, document)
    first.status = "completed"
    session.flush()
    session.add(
        OcrJob(account_id=account.id, document_id=document.id, idempotency_key=uuid.uuid4().hex)
    )
    session.flush()


def test_review_21_page_result_must_reference_an_attempt(session: Session) -> None:
    account, user, _ = _make_account(session, "attempt")
    document = _make_document(session, account, user)
    job = _make_job(session, account, document)
    session.add(DocumentPage(document_id=document.id, account_id=account.id, page_number=1))
    session.flush()
    with pytest.raises(IntegrityError):
        session.add(
            PageResult(
                job_id=job.id,
                account_id=account.id,
                document_id=document.id,
                page_number=1,
                attempt_number=1,
                raw_text="raw",
            )
        )
        session.flush()


def test_review_25_page_result_must_reference_a_document_page(session: Session) -> None:
    account, user, _ = _make_account(session, "docpage")
    document = _make_document(session, account, user)
    job = _make_job(session, account, document)
    _make_attempt(session, account, job)
    with pytest.raises(IntegrityError):
        session.add(
            PageResult(
                job_id=job.id,
                account_id=account.id,
                document_id=document.id,
                page_number=1,
                attempt_number=1,
                raw_text="raw",
            )
        )
        session.flush()


def test_review_21_25_a_page_result_with_attempt_and_page_is_accepted(session: Session) -> None:
    account, user, _ = _make_account(session, "ok")
    document = _make_document(session, account, user)
    job = _make_job(session, account, document)
    _make_attempt(session, account, job)
    session.add(DocumentPage(document_id=document.id, account_id=account.id, page_number=1))
    session.flush()
    session.add(
        PageResult(
            job_id=job.id,
            account_id=account.id,
            document_id=document.id,
            page_number=1,
            attempt_number=1,
            raw_text="raw",
        )
    )
    session.flush()


def test_review_06_object_deletion_rows_are_durable_and_scoped(session: Session) -> None:
    account, _, _ = _make_account(session, "cleanup")
    key = f"{account.id}/objects/{uuid.uuid4().hex}"
    session.add(ObjectDeletion(account_id=account.id, storage_key=key, reason="commit_failed"))
    session.flush()

    with pytest.raises(IntegrityError):
        session.add(ObjectDeletion(account_id=account.id, storage_key=key, reason="duplicate"))
        session.flush()


def test_review_06_object_deletion_key_must_be_account_prefixed(session: Session) -> None:
    account, _, _ = _make_account(session, "cleanup2")
    with pytest.raises(IntegrityError):
        session.add(
            ObjectDeletion(account_id=account.id, storage_key="other/objects/x", reason="bad")
        )
        session.flush()


def test_review_10_result_schema_version_is_stored_per_job(session: Session) -> None:
    account, user, _ = _make_account(session, "schema")
    document = _make_document(session, account, user)
    job = _make_job(session, account, document)
    job.result_schema_version = "2026-12-23.v1"
    session.flush()
    session.expire_all()
    assert session.get(OcrJob, job.id).result_schema_version == "2026-12-23.v1"
