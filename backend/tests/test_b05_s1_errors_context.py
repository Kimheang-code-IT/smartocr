"""B05-S1 acceptance tests: typed domain errors and tenant context (PROVISIONAL).

Spec: docs/09-implementation/backend/B05-S1-errors-context-spec-2026-12-14.md

Authorship (DEC-19): these tests were written by the AI assistant as the
acceptance contract. The implementation they exercise (app/shared/errors.py,
app/shared/context.py) is written by the student. Unit tests only; no
database. `B-05` (Kimheang's contract review) is open: the class names and
`code` strings are internal identifiers, not the API's wire codes.
"""

from __future__ import annotations

import dataclasses
import uuid

import pytest

from app.shared.context import ActorContext, ContextError, Scope
from app.shared.errors import (
    Conflict,
    DomainError,
    PermissionDenied,
    ResourceNotFound,
    ValidationFailed,
)

ACCOUNT = uuid.UUID("11111111-1111-4111-8111-111111111111")
USER = uuid.UUID("22222222-2222-4222-8222-222222222222")
API_KEY = uuid.UUID("33333333-3333-4333-8333-333333333333")


def oidc_actor(**overrides):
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


def api_key_actor(**overrides):
    values = dict(
        account_id=ACCOUNT,
        user_id=None,
        role="api_client",
        auth_method="api_key",
        scopes=frozenset({"documents:read"}),
        request_id="req-2",
        api_key_id=API_KEY,
    )
    values.update(overrides)
    return ActorContext(**values)


# --------------------------------------------------------------------------
# Errors (spec §3)
# --------------------------------------------------------------------------

ALL_ERRORS = [PermissionDenied, ResourceNotFound, ValidationFailed, Conflict]


@pytest.mark.parametrize("cls", ALL_ERRORS)
def test_s1_01_every_error_is_a_domain_error(cls):
    assert issubclass(cls, DomainError)
    assert issubclass(DomainError, Exception)


def test_s1_02_codes_are_distinct_non_empty_strings():
    codes = [cls.code for cls in ALL_ERRORS]
    assert all(isinstance(c, str) and c for c in codes)
    assert len(set(codes)) == len(codes)


def test_s1_03_base_class_cannot_be_raised_directly():
    with pytest.raises(TypeError):
        DomainError("generic failure")


def test_s1_04_message_and_details_are_kept():
    err = ValidationFailed("invalid input", details={"field": "title"})
    assert err.message == "invalid input"
    assert dict(err.details) == {"field": "title"}
    assert str(err) == "invalid input"


def test_s1_05_details_default_to_empty_and_are_read_only():
    err = Conflict("stale version")
    assert dict(err.details) == {}
    with pytest.raises(TypeError):
        err.details["x"] = 1  # a caller must not mutate a raised error's details


def test_s1_06_details_are_copied_from_the_caller():
    source = {"field": "title"}
    err = ValidationFailed("invalid input", details=source)
    source["field"] = "changed"
    assert err.details["field"] == "title"


def test_s1_07_not_found_names_the_resource_but_no_identifier():
    """Existence must not leak: the message is the same for 'absent' and
    'belongs to another account', so it never contains the id."""
    secret_id = uuid.uuid4()
    err = ResourceNotFound("document")
    assert err.resource == "document"
    assert "document" in err.message
    assert str(secret_id) not in err.message


def test_s1_08_errors_can_be_caught_as_domain_error():
    with pytest.raises(DomainError) as info:
        raise PermissionDenied("not allowed")
    assert info.value.code == PermissionDenied.code


# --------------------------------------------------------------------------
# Scope (spec §4.2)
# --------------------------------------------------------------------------


def test_s1_10_scope_holds_an_account_uuid_and_is_immutable():
    scope = Scope(account_id=ACCOUNT)
    assert scope.account_id == ACCOUNT
    with pytest.raises(dataclasses.FrozenInstanceError):
        scope.account_id = uuid.uuid4()


@pytest.mark.parametrize("bad", [str(ACCOUNT), None, 1, True, ACCOUNT.bytes])
def test_s1_11_scope_rejects_non_uuid_account_ids(bad):
    with pytest.raises(ContextError):
        Scope(account_id=bad)


def test_s1_12_scopes_compare_by_value():
    assert Scope(account_id=ACCOUNT) == Scope(account_id=uuid.UUID(str(ACCOUNT)))


# --------------------------------------------------------------------------
# ActorContext (spec §4.1)
# --------------------------------------------------------------------------


def test_s1_20_valid_oidc_and_api_key_actors_construct():
    assert oidc_actor().user_id == USER
    assert api_key_actor().api_key_id == API_KEY


def test_s1_21_actor_is_immutable():
    actor = oidc_actor()
    with pytest.raises(dataclasses.FrozenInstanceError):
        actor.account_id = uuid.uuid4()


def test_s1_22_actor_scope_is_derived_from_its_own_account():
    assert oidc_actor().scope() == Scope(account_id=ACCOUNT)


@pytest.mark.parametrize("bad", [str(ACCOUNT), None, 7])
def test_s1_23_actor_rejects_non_uuid_account_id(bad):
    with pytest.raises(ContextError):
        oidc_actor(account_id=bad)


def test_s1_24_unknown_auth_method_is_rejected():
    with pytest.raises(ContextError):
        oidc_actor(auth_method="password")


def test_s1_25_oidc_session_requires_a_user_and_no_api_key():
    with pytest.raises(ContextError):
        oidc_actor(user_id=None)
    with pytest.raises(ContextError):
        oidc_actor(api_key_id=API_KEY)


def test_s1_26_api_key_requires_a_key_id_and_no_user():
    with pytest.raises(ContextError):
        api_key_actor(api_key_id=None)
    with pytest.raises(ContextError):
        api_key_actor(user_id=USER)


@pytest.mark.parametrize("bad", ["", "   ", None, 3])
def test_s1_27_role_must_be_a_non_blank_string(bad):
    with pytest.raises(ContextError):
        oidc_actor(role=bad)


def test_s1_28_role_vocabulary_is_not_fixed_here():
    """Q14/D1 are open, so any non-blank role string is accepted."""
    assert oidc_actor(role="reviewer").role == "reviewer"


@pytest.mark.parametrize("bad", [{"documents:read"}, ["documents:read"], frozenset({1})])
def test_s1_29_scopes_must_be_a_frozenset_of_strings(bad):
    with pytest.raises(ContextError):
        api_key_actor(scopes=bad)


@pytest.mark.parametrize("bad", ["", None])
def test_s1_30_request_id_is_required(bad):
    with pytest.raises(ContextError):
        oidc_actor(request_id=bad)


def test_s1_31_context_error_is_a_value_error_not_a_domain_error():
    """A malformed context is a programming error in the caller (the route
    layer), not a business outcome, so it must not be mapped to a 4xx."""
    assert issubclass(ContextError, ValueError)
    assert not issubclass(ContextError, DomainError)
