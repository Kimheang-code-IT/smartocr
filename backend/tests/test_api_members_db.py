"""Workspace members and platform administration over HTTP (DEC-33). AI-written, synthetic data."""

from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor

import pytest

from tests.api_client import me, ok, reauth, refused

pytestmark = pytest.mark.db

MEMBERS = "/api/v1/members"
USERS = "/api/v1/admin/users"


def emails(client) -> set[str]:
    return {item["email"] for item in ok(client.get(MEMBERS))["items"]}


def make_admin(api, email: str, role: str = "super_admin") -> None:
    api.sql("UPDATE users SET platform_role = :role WHERE email = :email", role=role, email=email)


def test_an_invited_person_joins_the_workspace(api):
    ann = api.signup("ann@example.test")
    invited = ok(ann.post(MEMBERS, json={"name": "Bob", "email": "bob@example.test", "role": "viewer"}), 201)
    assert (invited["status"], invited["role"]) == ("invited", "viewer")
    refused(ann.post(MEMBERS, json={"name": "Bob", "email": "BOB@example.test", "role": "viewer"}), 409, "email_taken")
    # Nobody can sign in before the person has chosen a password.
    login = {"email": "bob@example.test", "password": "whatever-123"}
    refused(api.browser().post("/api/v1/auth/login", json=login), 401, "invalid_credentials")
    workspace = me(api.signup("bob@example.test"))["active_workspace"]
    assert workspace == {**me(ann)["active_workspace"], "role": "viewer"}


def test_workspaces_do_not_see_each_other(api):
    ann, eve = api.signup("ann@example.test"), api.signup("eve@example.test")
    api.member(ann, "bob@example.test", "member")
    assert emails(ann) == {"ann@example.test", "bob@example.test"} and emails(eve) == {"eve@example.test"}
    ann_id = me(ann)["id"]
    refused(eve.patch(f"{MEMBERS}/{ann_id}", json={"role": "viewer"}), 404, "not_found")
    refused(eve.delete(f"{MEMBERS}/{ann_id}"), 404, "not_found")
    entries = ok(eve.get("/api/v1/audit-logs"))
    assert entries["total"] == 0


def test_only_owners_manage_members(api):
    ann = api.signup("ann@example.test")
    bob, cat = api.member(ann, "bob@example.test", "member"), api.member(ann, "cat@example.test", "viewer")
    for client in (bob, cat):
        refused(client.post(MEMBERS, json={"name": "X", "email": "x@example.test", "role": "owner"}), 403, "forbidden")
        refused(client.patch(f"{MEMBERS}/{me(client)['id']}", json={"role": "owner"}), 403, "forbidden")
    refused(ann.patch(f"{MEMBERS}/{me(ann)['id']}", json={"role": "member"}), 403, "forbidden")


def test_role_and_status_changes_work_at_once(api):
    ann = api.signup("ann@example.test")
    bob = api.member(ann, "bob@example.test", "member")
    bob_id = me(bob)["id"]
    assert ok(ann.patch(f"{MEMBERS}/{bob_id}", json={"role": "viewer"}))["role"] == "viewer"
    assert me(bob)["active_workspace"]["role"] == "viewer"
    assert ok(ann.patch(f"{MEMBERS}/{bob_id}", json={"disabled": True}))["disabled"]
    assert me(bob)["active_workspace"] is None
    refused(bob.get(MEMBERS), 403, "no_workspace")
    ok(ann.patch(f"{MEMBERS}/{bob_id}", json={"disabled": False}))
    assert emails(bob)
    ok(ann.delete(f"{MEMBERS}/{bob_id}"), 204)
    assert emails(ann) == {"ann@example.test"}
    log = ok(ann.get("/api/v1/audit-logs"))["items"]
    assert [e["action"] for e in log] == ["Delete", "Enable", "Disable", "Update", "Create"]
    assert log[3]["changes"] == [{"field": "Role", "from": "member", "to": "viewer"}]


def test_two_owners_cannot_demote_each_other_at_the_same_moment(api):
    ann = api.signup("ann@example.test")
    bob = api.member(ann, "bob@example.test", "owner")
    jobs = [(ann, me(bob)["id"]), (bob, me(ann)["id"])]
    with ThreadPoolExecutor(2) as pool:
        codes = list(pool.map(lambda j: j[0].patch(f"{MEMBERS}/{j[1]}", json={"role": "member"}).status_code, jobs))
    assert sorted(codes) == [200, 403]


def test_the_only_owner_of_a_shared_workspace_cannot_delete_the_account(api):
    ann = api.signup("ann@example.test")
    bob = api.member(ann, "bob@example.test", "member")
    body = {"confirm_email": "ann@example.test"}
    refused(ann.request("DELETE", "/api/v1/me", json=body, headers=reauth(ann)), 409, "last_owner")
    ok(ann.patch(f"{MEMBERS}/{me(bob)['id']}", json={"role": "owner"}))
    ok(ann.request("DELETE", "/api/v1/me", json=body, headers=reauth(ann)), 204)
    assert emails(bob) == {"bob@example.test"}


def test_the_standard_roles_are_listed(api):
    ann = api.signup("ann@example.test")
    roles = ok(ann.get("/api/v1/roles"))["items"]
    assert [role["key"] for role in roles] == ["owner", "member", "viewer"]
    refused(ann.put(f"/api/v1/roles/{roles[1]['id']}", json={"permissions": []}), 403, "forbidden")
    assert {"role": "Owner", "doctype": "Audit Log", "actions": ["view"]} in roles[0]["permissions"]


# -- platform administration -------------------------------------------------------------


def test_a_workspace_owner_is_not_a_platform_admin(api):
    ann = api.signup("ann@example.test")
    ann_id = me(ann)["id"]
    refused(ann.get(USERS), 403, "forbidden")
    refused(ann.get(f"{USERS}/{ann_id}"), 403, "forbidden")
    refused(ann.get("/api/v1/admin/audit-logs"), 403, "forbidden")
    refused(ann.put(f"{USERS}/{ann_id}/platform-role", json={"platform_role": "super_admin"}), 403, "forbidden")
    refused(api.browser().get(USERS), 401, "unauthorized")


def test_admin_manages_users(api):
    admin, ann = api.signup("admin@example.test"), api.signup("ann@example.test", "Ann")
    make_admin(api, "admin@example.test")
    ann_id = me(ann)["id"]
    listing = ok(admin.get(USERS, params={"page_size": 1, "page": 2}))
    assert (listing["total"], [u["email"] for u in listing["items"]]) == (2, ["ann@example.test"])
    assert listing["items"][0]["memberships"][0]["role"] == "owner"
    assert ok(admin.get(USERS, params={"q": "%"}))["total"] == 0  # % is text here, not a wildcard

    renamed = ok(admin.patch(f"{USERS}/{ann_id}", json={"name": "Ann Lee", "position": None}))
    assert renamed["name"] == "Ann Lee"
    assert ok(admin.put(f"{USERS}/{ann_id}/status", json={"status": "suspended"}))["status"] == "suspended"
    refused(ann.get("/api/v1/auth/session"), 401, "unauthorized")
    login = {"email": "ann@example.test", "password": "synthetic-pass-1"}
    refused(api.browser().post("/api/v1/auth/login", json=login), 403, "account_suspended")
    ok(admin.put(f"{USERS}/{ann_id}/status", json={"status": "active"}))
    refused(ann.get("/api/v1/auth/session"), 401, "unauthorized")  # the old session stays ended
    ok(admin.put(f"{USERS}/{ann_id}/platform-role", json={"platform_role": "admin"}))
    assert me(api.login("ann@example.test"))["platform_role"] == "admin"


def test_platform_actions_are_audited_but_hidden_from_the_workspace(api):
    admin, ann = api.signup("admin@example.test"), api.signup("ann@example.test")
    make_admin(api, "admin@example.test")
    ok(admin.patch(f"{USERS}/{me(ann)['id']}", json={"name": "New name"}))
    entry = ok(admin.get("/api/v1/admin/audit-logs", params={"scope": "platform", "action": "Update"}))["items"][0]
    assert (entry["actor_email"], entry["resource"]) == ("admin@example.test", "ann@example.test")
    assert ok(ann.get("/api/v1/audit-logs"))["total"] == 0


def test_the_last_super_admin_stays(api):
    admin, second = api.signup("admin@example.test"), api.signup("second@example.test")
    make_admin(api, "admin@example.test")
    make_admin(api, "second@example.test", "admin")
    admin_id = me(admin)["id"]
    refused(second.put(f"{USERS}/{admin_id}/status", json={"status": "suspended"}), 403, "forbidden")
    refused(admin.put(f"{USERS}/{admin_id}/platform-role", json={"platform_role": None}), 403, "forbidden")
    body = {"confirm_email": "admin@example.test"}
    refused(admin.request("DELETE", "/api/v1/me", json=body, headers=reauth(admin)), 409, "last_super_admin")


def test_page_size_has_a_limit(api):
    ann = api.signup("ann@example.test")
    assert "page_size" in refused(ann.get(MEMBERS, params={"page_size": 101}), 422, "validation")["fields"]
