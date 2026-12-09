"""Unit tests for the C03 object-key format (T-C03-01…07).

Run WITHOUT a database (unit suite). They assert the mechanism against the
implemented provisional schema rule (B03 ``0003`` CHECK
``storage_key_prefix``) and the traversal defence; the A02 §8 wording
mismatch is recorded as ``F-C02-01``, not decided here.
"""

from __future__ import annotations

import uuid

import pytest

from app.shared.storage.keys import (
    DOCUMENTS_SEGMENT,
    InvalidObjectKey,
    ObjectKeyScopeError,
    build_document_key,
    parse_object_key,
    require_object_key_scope,
)

_ACCOUNT = uuid.UUID("11111111-1111-1111-1111-111111111111")
_OTHER_ACCOUNT = uuid.UUID("22222222-2222-2222-2222-222222222222")
_LETTERED_ACCOUNT = uuid.UUID("3a1e6d2f-5b74-4c9a-9d80-1f2e3b4a5c6d")
_DOCUMENT = uuid.UUID("aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee")
_OBJECT = uuid.UUID("99999999-8888-7777-6666-555555555555")


def test_key_shape_matches_schema_prefix_rule() -> None:
    """T-C03-01: the key satisfies ``storage_key LIKE '{account_id}/%'``."""
    key = build_document_key(_ACCOUNT, _DOCUMENT, object_uuid=_OBJECT)
    assert key == f"{_ACCOUNT}/{DOCUMENTS_SEGMENT}/{_DOCUMENT}/{_OBJECT}"
    assert key.startswith(f"{_ACCOUNT}/")
    segments = key.split("/")
    assert len(segments) == 4
    assert segments[1] == DOCUMENTS_SEGMENT


def test_keys_are_filename_free_and_account_scoped() -> None:
    """T-C03-02: no filename anywhere; different accounts never share a prefix."""
    key_a = build_document_key(_ACCOUNT, _DOCUMENT, object_uuid=_OBJECT)
    key_b = build_document_key(_OTHER_ACCOUNT, _DOCUMENT, object_uuid=_OBJECT)
    assert "invoice" not in key_a  # no user text can appear by construction
    assert key_a != key_b
    assert key_a.startswith(f"{_ACCOUNT}/")
    assert key_b.startswith(f"{_OTHER_ACCOUNT}/")
    assert not key_a.startswith(f"{_OTHER_ACCOUNT}/")


def test_retry_yields_a_new_key_and_injected_uuid_is_deterministic() -> None:
    """T-C03-03: rebuilding collides with nothing; the injectable UUID is stable."""
    first = build_document_key(_ACCOUNT, _DOCUMENT)
    second = build_document_key(_ACCOUNT, _DOCUMENT)
    assert first != second
    assert first.rsplit("/", 1)[0] == second.rsplit("/", 1)[0]
    again = build_document_key(_ACCOUNT, _DOCUMENT, object_uuid=_OBJECT)
    assert again == build_document_key(_ACCOUNT, _DOCUMENT, object_uuid=_OBJECT)


def test_parse_roundtrip_returns_the_original_parts() -> None:
    """T-C03-04: parse(build(...)) recovers account, document and object ids."""
    parsed = parse_object_key(
        build_document_key(_ACCOUNT, _DOCUMENT, object_uuid=_OBJECT)
    )
    assert parsed == parse_object_key(f"{_ACCOUNT}/{DOCUMENTS_SEGMENT}/{_DOCUMENT}/{_OBJECT}")
    assert parsed.account_id == _ACCOUNT
    assert parsed.document_id == _DOCUMENT
    assert parsed.object_uuid == _OBJECT


@pytest.mark.parametrize(
    "bad_key",
    [
        "",
        f"/{DOCUMENTS_SEGMENT}/{_DOCUMENT}/{_OBJECT}",
        f"{_ACCOUNT}/{DOCUMENTS_SEGMENT}/{_DOCUMENT}/",
        f"{_ACCOUNT}\\documents\\{_DOCUMENT}\\{_OBJECT}",
        f"{_ACCOUNT}/{DOCUMENTS_SEGMENT}/{_DOCUMENT}/{_OBJECT} ",
        f"{_ACCOUNT}/{DOCUMENTS_SEGMENT}/{_DOCUMENT}/{_OBJECT}\x00",
        f"{_ACCOUNT}/documents/../{_OBJECT}",  # '..' in the document slot
        f"{_ACCOUNT}/documents/./{_OBJECT}",
        f"{_ACCOUNT}/documents//{_OBJECT}",
        f"{_ACCOUNT}/{DOCUMENTS_SEGMENT}/{_DOCUMENT}",  # 3 segments
        f"{_ACCOUNT}/{DOCUMENTS_SEGMENT}/{_DOCUMENT}/{_OBJECT}/extra",  # 5
        f"{_ACCOUNT}/files/{_DOCUMENT}/{_OBJECT}",  # wrong fixed segment
        f"{_ACCOUNT}/{DOCUMENTS_SEGMENT}/not-a-uuid/{_OBJECT}",
        f"not-a-uuid/{DOCUMENTS_SEGMENT}/{_DOCUMENT}/{_OBJECT}",
    ],
)
def test_parse_rejects_malformed_keys(bad_key: str) -> None:
    """T-C03-05: traversal-shaped, wrong-shaped and malformed keys are rejected."""
    with pytest.raises(InvalidObjectKey):
        parse_object_key(bad_key)


@pytest.mark.parametrize(
    "non_canonical",
    [
        # A lettered UUID is required here: an all-digit UUID has no case.
        lambda: (
            f"{str(_LETTERED_ACCOUNT).upper()}/{DOCUMENTS_SEGMENT}/{_DOCUMENT}/{_OBJECT}"
        ),
        lambda: f"{{{_LETTERED_ACCOUNT}}}/{DOCUMENTS_SEGMENT}/{_DOCUMENT}/{_OBJECT}",
        lambda: f"urn:uuid:{_LETTERED_ACCOUNT}/{DOCUMENTS_SEGMENT}/{_DOCUMENT}/{_OBJECT}",
        lambda: f"{_LETTERED_ACCOUNT.hex}/{DOCUMENTS_SEGMENT}/{_DOCUMENT}/{_OBJECT}",
    ],
)
def test_parse_rejects_non_canonical_identifiers(non_canonical) -> None:
    """T-C03-06: uuid.UUID's tolerant inputs are NOT valid key segments."""

    with pytest.raises(InvalidObjectKey):
        parse_object_key(non_canonical())


@pytest.mark.parametrize(
    "build",
    [
        lambda: build_document_key("not-a-uuid", _DOCUMENT),  # type: ignore[arg-type]
        lambda: build_document_key(_ACCOUNT, "not-a-uuid"),  # type: ignore[arg-type]
        lambda: build_document_key(_ACCOUNT, _DOCUMENT, object_uuid="not-a-uuid"),  # type: ignore[arg-type]
    ],
)
def test_builder_rejects_non_uuid_inputs(build) -> None:
    """T-C03-07: the builder only accepts real UUIDs (no string coercion)."""
    with pytest.raises(TypeError):
        build()


def test_scope_check_accepts_the_matching_account() -> None:
    """F-INT-02 mechanism: a key for the calling account passes."""
    key = build_document_key(_ACCOUNT, _DOCUMENT, object_uuid=_OBJECT)
    parsed = require_object_key_scope(key, _ACCOUNT)
    assert parsed.account_id == _ACCOUNT
    assert parsed.document_id == _DOCUMENT


def test_scope_check_rejects_another_account_without_leaking_it() -> None:
    """F-INT-02 mechanism: a well-formed key for another tenant is refused."""
    key = build_document_key(_OTHER_ACCOUNT, _DOCUMENT, object_uuid=_OBJECT)

    with pytest.raises(ObjectKeyScopeError) as excinfo:
        require_object_key_scope(key, _ACCOUNT)

    # The refusal must not echo the other tenant's identifier.
    assert str(_OTHER_ACCOUNT) not in str(excinfo.value)


def test_scope_check_still_rejects_malformed_keys() -> None:
    with pytest.raises(InvalidObjectKey):
        require_object_key_scope("not-a-key", _ACCOUNT)
