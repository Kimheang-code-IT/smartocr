"""What the frontend of main a675d03 added to the contract (DEC-35)."""

from __future__ import annotations

from urllib.parse import urlsplit

import pytest

from tests.api_client import PASSWORD, Api, me, ok, refused
from tests.ocr_helpers import DOCS, JOBS, PDF, PNG, run_worker, start, upload

RESET = "/api/v1/auth/password-reset"


@pytest.fixture()
def owner(api: Api):
    return api.signup("owner@example.test")


# -- forgotten password --------------------------------------------------------------


def confirm(api, code, password="a-new-password", email="owner@example.test"):
    body = {"email": email, "code": code, "new_password": password}
    return api.browser().post(f"{RESET}/confirm", json=body)


def test_a_reset_code_sets_a_new_password_and_ends_every_session(api, owner):
    ok(api.browser().post(RESET, json={"email": "OWNER@example.test"}), 204)
    [(address, _, code)] = api.codes
    assert address == "owner@example.test"
    assert code not in str(api.sql("SELECT * FROM password_resets")) + str(api.sql("SELECT * FROM audit_events"))
    refused(confirm(api, code, password="short"), 422, "validation")
    ok(confirm(api, code), 204)
    refused(owner.get("/api/v1/auth/session"), 401, "unauthorized")
    login = {"email": "owner@example.test", "password": PASSWORD}
    refused(api.browser().post("/api/v1/auth/login", json=login), 401, "invalid_credentials")
    ok(api.browser().post("/api/v1/auth/login", json={**login, "password": "a-new-password"}))
    refused(confirm(api, code), 422, "validation")  # a code works once


def test_a_reset_does_not_tell_who_has_an_account(api, owner):
    for email in ("owner@example.test", "nobody@example.test"):
        ok(api.browser().post(RESET, json={"email": email}), 204)
    assert len(api.codes) == 1
    wrong = "000000" if api.codes[0][2] != "000000" else "111111"
    answers = [
        refused(confirm(api, wrong, email=email), 422, "validation")["message"]
        for email in ("owner@example.test", "nobody@example.test")
    ]
    assert answers[0] == answers[1]


def test_reset_codes_cannot_be_guessed(api, owner):
    ask = lambda: ok(api.browser().post(RESET, json={"email": "owner@example.test"}), 204)  # noqa: E731
    ask()
    ask()
    assert len(api.codes) == 1  # one code a minute
    wrong = "000000" if api.codes[0][2] != "000000" else "111111"
    for _ in range(5):
        refused(confirm(api, wrong), 422, "validation")
    refused(confirm(api, api.codes[0][2]), 422, "validation")
    # New codes do not give endless new guesses.
    api.sql("UPDATE password_resets SET created_at = created_at - interval '2 minutes'")
    ask()
    api.sql(
        "INSERT INTO login_events (id, user_id, device, success, reason) SELECT gen_random_uuid(), id, 'x', false, "
        "'Wrong password reset code' FROM users, generate_series(1, 20)"
    )
    refused(confirm(api, api.codes[1][2]), 429, "too_many_attempts")


def test_an_old_reset_code_is_refused(api, owner):
    ok(api.browser().post(RESET, json={"email": "owner@example.test"}), 204)
    api.sql("UPDATE password_resets SET expires_at = now() - interval '1 second'")
    refused(confirm(api, api.codes[0][2]), 422, "validation")


# -- several workspaces --------------------------------------------------------------------


def test_a_person_works_in_one_workspace_at_a_time(api, owner):
    upload(owner, "first.png")
    first = me(owner)["active_workspace"]
    second = ok(owner.post("/api/v1/workspaces", json={"name": " Second "}), 201)
    assert second["name"] == "Second" and second["role"] == "owner"
    assert me(owner)["active_workspace"] == first  # it is not opened by itself
    other_browser = api.login("owner@example.test")

    choose = lambda client, id: client.put("/api/v1/auth/session/workspace", json={"workspace_id": id})  # noqa: E731
    ok(choose(owner, second["id"]), 204)
    assert me(owner)["active_workspace"]["id"] == second["id"]
    assert ok(owner.get(DOCS))["total"] == 0 and ok(other_browser.get(DOCS))["total"] == 1
    upload(owner, "second.png")
    assert {w["name"] for w in ok(owner.get("/api/v1/workspaces"))["items"]} == {first["name"], "Second"}
    refused(owner.post("/api/v1/workspaces", json={"name": "SECOND"}), 409, "duplicate_name")
    refused(owner.post("/api/v1/workspaces", json={"name": "x" * 61}), 422, "validation")

    stranger = api.signup("stranger@example.test")
    refused(choose(stranger, second["id"]), 404, "not_found")
    assert ok(stranger.get("/api/v1/workspaces"))["total"] == 1
    ok(stranger.post("/api/v1/workspaces", json={"name": "Second"}), 201)  # names are per person


def test_losing_access_closes_the_chosen_workspace(api, owner):
    member = api.member(owner, "member@example.test", "member")
    ok(member.post("/api/v1/workspaces", json={"name": "Own"}), 201)
    shared = me(owner)["active_workspace"]["id"]
    ok(member.put("/api/v1/auth/session/workspace", json={"workspace_id": shared}), 204)
    ok(owner.delete(f"/api/v1/members/{me(member)['id']}"), 204)
    assert me(member)["active_workspace"]["name"] == "Own"


# -- files and results ------------------------------------------------------------------------


def test_a_file_link_works_without_a_cookie_but_only_for_its_file(api, owner):
    document, other = upload(owner), upload(owner, "b.pdf", PDF)
    link = document["preview_url"]
    assert link.startswith("http://testserver/api/v1/")
    visitor = api.browser()
    assert visitor.get(link).content == PNG
    path, query = urlsplit(link).path, urlsplit(link).query
    refused(visitor.get(path), 401, "unauthorized")
    refused(visitor.get(f"{path.replace(document['id'], other['id'])}?{query}"), 403, "link_expired")
    account, expires, signature = query.removeprefix("token=").split(".")
    for token in ("x", f"{account}.{int(expires) + 9}.{signature}", f"{account}.{expires}.é"):
        refused(visitor.get(path, params={"token": token}), 403, "link_expired")
    assert owner.get(path).content == PNG


def test_a_file_link_expires(api, owner, monkeypatch):
    link = upload(owner)["preview_url"]
    monkeypatch.setattr("app.shared.signed_links.time.time", lambda: 9_999_999_999)
    refused(api.browser().get(link), 403, "link_expired")


def test_a_search_covers_the_folders_inside(api, owner):
    outer = ok(owner.post("/api/v1/folders", json={"name": "Outer"}), 201)
    inner = ok(owner.post("/api/v1/folders", json={"name": "Inner", "parent_id": outer["id"]}), 201)
    upload(owner, "scan-1.png", parent=inner["id"])
    upload(owner, "scan-2.png")
    find = lambda **q: [i["name"] for i in ok(owner.get(DOCS, params={"search": "scan", **q}))["items"]]  # noqa: E731
    assert find() == ["scan-1.png", "scan-2.png"] and find(parent_id=outer["id"]) == ["scan-1.png"]


def test_the_result_of_a_job(api, owner):
    document = upload(owner, "letter.pdf", PDF)
    job = start(owner, document, output_format="markdown", model_id="dots-mocr")
    refused(owner.get(f"{JOBS}/{job['id']}/result"), 409, "no_result")
    run_worker(api)
    result = ok(owner.get(f"{JOBS}/{job['id']}/result"))
    assert result["page_count"] == 2 and result["markdown"] == result["text"] and result["tables"] == ""
    assert '"page_2"' in result["json"] and result["raw"] and result["duration_ms"] >= 0
    saved = ok(owner.put(f"{DOCS}/{document['id']}/extraction", json={"fields": {"text": "ទាំងអស់"}}))
    assert saved["corrected_fields"]["text"] == "ទាំងអស់"
    assert ok(owner.get(f"{JOBS}/{job['id']}/result"))["text"] == result["text"]


def test_a_model_that_is_not_connected_is_refused(api, owner):
    document = upload(owner)
    answer = owner.post(f"{DOCS}/{document['id']}/ocr-jobs", json={"model_id": "surya"})
    assert "not connected" in refused(answer, 422, "validation")["message"]


# -- shared settings -------------------------------------------------------------------------------


def test_workspace_settings_are_shared_and_versioned(api, owner):
    url = "/api/v1/workspace-settings/billing-company"
    company = {"name": "ACME", "address": "Phnom Penh", "taxId": "K1"}
    member = api.member(owner, "member@example.test", "member")
    stranger = api.signup("stranger@example.test")
    assert ok(owner.get(url)) == {"value": None, "version": None}
    assert ok(owner.put(url, json={"value": company, "version": None})) == {"value": company, "version": 1}
    refused(owner.put(url, json={"value": company, "version": None}), 409, "stale_version")
    assert ok(owner.put(url, json={"value": {**company, "name": "B"}, "version": 1}))["version"] == 2
    refused(owner.put(url, json={"value": company, "version": 1}), 409, "stale_version")
    assert ok(member.get(url))["value"]["name"] == "B" and ok(stranger.get(url))["value"] is None
    refused(member.put(url, json={"value": company, "version": 2}), 403, "forbidden")
    for wrong in ({"name": 1}, {**company, "name": "\x00"}, {**company, "extra": "x"}):
        refused(owner.put(url, json={"value": wrong, "version": 2}), 422, "validation")
    refused(owner.get("/api/v1/workspace-settings/other"), 404, "not_found")


def test_no_spend_limit_is_a_value_too(api, owner):
    url = "/api/v1/workspace-settings/billing-spend-limit"
    ok(owner.put(url, json={"value": {"cents": 500}, "version": None}))
    assert ok(owner.put(url, json={"value": None, "version": 1})) == {"value": None, "version": 2}
    assert ok(owner.get(url)) == {"value": None, "version": 2}


def test_rules_keep_their_shape(api, owner):
    rule = {
        "id": "r1", "kind": "pages", "target": {"kind": "role", "id": "member", "label": "Member"}, "limit": 5,
        "createdAt": "2026-12-25T00:00:00.000Z",
    }
    saved = ok(owner.put("/api/v1/workspace-settings/rules", json={"value": [rule], "version": None}))
    assert saved["value"] == [rule]  # what was left out stays out


def test_platform_settings_need_the_right_platform_role(api, owner):
    admin = api.signup("admin@example.test")
    url = "/api/v1/platform-settings"
    plan = {
        "id": "plan-demo", "name": "Starter", "description": "", "priceMonthly": 0, "pagesPerMonth": 50,
        "maxFileMb": 20, "status": "active",
    }
    refused(owner.get(f"{url}/settings"), 403, "forbidden")
    refused(owner.put(f"{url}/plans", json={"value": [plan], "version": None}), 403, "forbidden")
    api.sql("UPDATE users SET platform_role = 'admin' WHERE email = 'admin@example.test'")
    ok(admin.put(f"{url}/support-tickets", json={"value": [], "version": None}))
    refused(admin.put(f"{url}/plans", json={"value": [plan], "version": None}), 403, "forbidden")
    api.sql("UPDATE users SET platform_role = 'super_admin' WHERE email = 'admin@example.test'")
    ok(admin.put(f"{url}/plans", json={"value": [plan], "version": None}))
    refused(admin.put(f"{url}/plans", json={"value": [plan], "version": None}), 409, "stale_version")
    assert ok(owner.get(f"{url}/plans"))["value"][0]["name"] == "Starter"
    assert ok(owner.get("/api/v1/subscription"))["pages_per_month"] == 50


# -- billing -----------------------------------------------------------------------------------------


def test_everybody_is_on_the_free_plan_and_nothing_can_be_paid(api, owner):
    plan = ok(owner.get("/api/v1/subscription"))
    assert (plan["plan_name"], plan["amount_minor"], plan["api_requests_per_month"]) == ("Free", 0, 500)
    assert plan["owner_email"] == "owner@example.test"
    order = {"plan_id": "plan-pro", "interval": "monthly", "payment_method_id": None, "payment_method_type": "card"}
    refused(owner.post("/api/v1/subscription/checkout", json=order), 409, "payments_unavailable")
    refused(owner.post("/api/v1/payment-methods", json={"type": "khqr"}), 409, "payments_unavailable")
    assert ok(owner.get("/api/v1/invoices"))["items"] == ok(owner.get("/api/v1/payment-methods"))["items"] == []
    member = api.member(owner, "member@example.test", "member")
    ok(member.get("/api/v1/subscription"))
    for url in ("/api/v1/invoices", "/api/v1/payment-methods"):
        refused(member.get(url), 403, "forbidden")
    refused(member.post("/api/v1/subscription/checkout", json=order), 403, "forbidden")


def test_platform_billing_is_for_platform_admins(api, owner):
    for name in ("subscriptions", "payments", "invoices"):
        refused(owner.get(f"/api/v1/admin/{name}"), 403, "forbidden")
    api.sql("UPDATE users SET platform_role = 'admin'")
    assert ok(owner.get("/api/v1/admin/subscriptions"))["items"][0]["workspace_name"] == "Test Person's workspace"
    assert ok(owner.get("/api/v1/admin/payments"))["total"] == ok(owner.get("/api/v1/admin/invoices"))["total"] == 0
