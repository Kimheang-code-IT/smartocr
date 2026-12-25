"""API keys, developer requests and usage through the HTTP API (DEC-33)."""

from __future__ import annotations

import threading

import pytest

from app.modules.developer_api.key_service import SECRET_PREFIX
from tests.api_client import Api, me, ok, refused
from tests.ocr_helpers import DOCS, JOBS, PDF, PNG, run_worker, start, upload

KEYS = "/api/v1/keys"
EXTRACT = "/api/v1/ocr/extract"


@pytest.fixture()
def owner(api: Api):
    return api.signup("owner@example.test")


def new_key(client, label="Server"):
    return ok(client.post(KEYS, json={"label": label}), 201)


def program(api: Api, secret: str):
    """A client without a browser session."""
    client = api.browser()
    client.headers.pop("origin")
    client.headers["x-api-key"] = secret
    return client


def extract(client, key="request-0001", name="scan.pdf", data=PDF, **options):
    headers = {"Idempotency-Key": key} if key else {}
    return client.post(EXTRACT, files={"file": (name, data)}, data=options, headers=headers)


def test_a_key_is_shown_once_and_stored_as_a_hash(api, owner):
    created = new_key(owner, "  Server  ")
    secret = created["one_time_secret"]
    assert secret.startswith(SECRET_PREFIX) and secret.startswith(created["summary"]["prefix"])
    assert len(created["summary"]["prefix"]) < 20
    listed = ok(owner.get(KEYS))["items"]
    assert listed == [created["summary"]] and listed[0]["label"] == "Server"
    everything = str(api.sql("SELECT * FROM api_keys")) + str(api.sql("SELECT * FROM audit_events"))
    assert secret not in everything and secret[len(SECRET_PREFIX):] not in everything
    refused(owner.post(KEYS, json={"label": " "}), 422, "validation")
    refused(owner.post(KEYS, json={"label": "x" * 65}), 422, "validation")


def test_a_program_uploads_and_reads_the_result(api, owner):
    client = program(api, new_key(owner)["one_time_secret"])
    job = ok(extract(client), 202)
    assert job["status"] == "queued"
    assert ok(extract(client), 202)["job_id"] == job["job_id"]  # same key: same job, no second file
    assert api.sql("SELECT source, count(*) FROM documents GROUP BY 1") == [("api", 1)]
    refused(client.get(f"{JOBS}/{job['job_id']}/result"), 409, "no_result")
    run_worker(api)
    assert ok(client.get(f"{JOBS}/{job['job_id']}"))["status"] == "needs_review"
    result = ok(client.get(f"{JOBS}/{job['job_id']}/result"))
    assert [page["page"] for page in result["pages"]] == [1, 2] and result["pages"][0]["text"]
    ok(extract(client, "request-0002"), 202)  # another file with the same name
    assert [i["name"] for i in ok(owner.get(DOCS))["items"]] == ["scan (2).pdf", "scan.pdf"]
    ok(extract(client, key=None), 202)  # without a request key every call is a new job
    job = ok(extract(client, key=None, language="km", preserve_layout="false"), 202)
    options = ok(client.get(f"{JOBS}/{job['job_id']}"))["options"]
    assert options["language"] == "km" and options["preserve_layout"] is False
    for wrong in ({"language": "fr"}, {"model_id": "tesseract-5"}, {"colour": "red"}):
        refused(extract(client, key=None, **wrong), 422, "validation")
    refused(client.post(EXTRACT, content=PDF), 422, "validation")


def test_every_request_is_counted_with_its_result(api, owner):
    created = new_key(owner)
    client = program(api, created["one_time_secret"])
    ok(extract(client), 202)
    refused(extract(client, "request-0002", data=b"text"), 415, "unsupported_type")
    ok(client.get("/api/v1/usage"))
    usage = ok(owner.get("/api/v1/usage"))
    assert (usage["total_requests"], usage["ok_requests"], usage["error_requests"]) == (3, 2, 1)
    assert usage["quota_used"] == 3 and usage["quota_limit"] == 500
    assert usage["by_endpoint"][0] == {"endpoint": EXTRACT, "requests": 2}
    assert len(usage["by_day"]) == 1 and usage["by_day"][0]["errors"] == 1
    assert ok(owner.get("/api/v1/usage", params={"to": "2020-01-01"}))["total_requests"] == 0
    events = ok(owner.get("/api/v1/usage/events"))["items"]
    assert [event["response_status"] for event in events] == [200, 415, 202]
    assert all(event["latency_ms"] >= 0 and event["api_key_id"] == created["summary"]["id"] for event in events)
    assert ok(owner.get(KEYS))["items"][0]["last_used_at"]


def test_the_monthly_limit_holds_for_parallel_requests(api, owner):
    client_key = new_key(owner)["one_time_secret"]
    api.sql(
        "INSERT INTO usage_events (id, account_id, api_key_id, method, endpoint) "
        "SELECT gen_random_uuid(), account_id, id, 'GET', '/x' FROM api_keys, generate_series(1, 497)"
    )
    statuses = []
    clients = [program(api, client_key) for _ in range(6)]
    threads = [
        threading.Thread(target=lambda c=c: statuses.append(c.get("/api/v1/usage").status_code)) for c in clients
    ]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join()
    assert sorted(statuses) == [200, 200, 200, 429, 429, 429]
    refused(clients[0].get("/api/v1/usage"), 429, "quota_exceeded")
    # Last month's requests do not count.
    api.sql("UPDATE usage_events SET at = at - interval '32 days'")
    ok(clients[0].get("/api/v1/usage"))


def test_revoked_rotated_and_wrong_keys_are_refused(api, owner):
    first = new_key(owner)
    second = ok(owner.post(f"{KEYS}/{first['summary']['id']}/rotate"), 201)
    assert second["summary"]["label"] == "Server" and second["one_time_secret"] != first["one_time_secret"]
    refused(program(api, first["one_time_secret"]).get("/api/v1/usage"), 401, "invalid_api_key")
    ok(program(api, second["one_time_secret"]).get("/api/v1/usage"))
    bearer = {"Authorization": f"Bearer {second['one_time_secret']}"}
    ok(api.browser().get("/api/v1/usage", headers=bearer))
    refused(owner.get("/api/v1/usage", headers={"Authorization": "Basic x"}), 401, "invalid_api_key")
    ok(owner.delete(f"{KEYS}/{second['summary']['id']}"), 204)
    refused(program(api, second["one_time_secret"]).get("/api/v1/usage"), 401, "invalid_api_key")
    refused(owner.delete(f"{KEYS}/{second['summary']['id']}"), 409, "key_revoked")
    refused(program(api, "wrong").get("/api/v1/usage"), 401, "invalid_api_key")
    # A wrong key is not replaced by a valid browser session.
    refused(owner.get("/api/v1/usage", headers={"X-API-Key": "wrong"}), 401, "invalid_api_key")


def test_a_key_opens_only_its_scopes_and_the_developer_routes(api, owner):
    created = new_key(owner)
    client = program(api, created["one_time_secret"])
    for url in (DOCS, KEYS, "/api/v1/auth/session", "/api/v1/members"):
        refused(client.get(url), 401, "unauthorized")
    refused(client.post(KEYS, json={"label": "more"}), 401, "unauthorized")
    api.sql("UPDATE api_keys SET scopes = ARRAY['usage:read']")
    ok(client.get("/api/v1/usage"))
    refused(extract(client), 403, "forbidden")


def test_a_key_reads_only_its_own_workspace(api, owner):
    stranger = api.signup("stranger@example.test")
    job = start(stranger, upload(stranger))
    key = new_key(owner)
    client = program(api, key["one_time_secret"])
    refused(client.get(f"{JOBS}/{job['id']}"), 404, "not_found")
    refused(client.get(f"{JOBS}/{job['id']}/result"), 404, "not_found")
    assert ok(stranger.get(KEYS))["total"] == 0
    refused(stranger.delete(f"{KEYS}/{key['summary']['id']}"), 404, "not_found")
    refused(stranger.post(f"{KEYS}/{key['summary']['id']}/rotate"), 404, "not_found")


def test_only_owners_manage_keys(api, owner):
    member = api.member(owner, "member@example.test", "member")
    viewer = api.member(owner, "viewer@example.test", "viewer")
    key = new_key(owner)["summary"]
    assert ok(member.get(KEYS))["items"] == [key]
    for client in (member, viewer):
        refused(client.post(KEYS, json={"label": "x"}), 403, "forbidden")
        refused(client.delete(f"{KEYS}/{key['id']}"), 403, "forbidden")
    refused(viewer.get(KEYS), 403, "forbidden")
    refused(viewer.get("/api/v1/usage"), 403, "forbidden")


def test_a_key_dies_with_its_creators_access(api, owner):
    second_owner = api.member(owner, "second@example.test", "owner")
    secret = new_key(second_owner)["one_time_secret"]
    second_id = me(second_owner)["id"]
    ok(owner.patch(f"/api/v1/members/{second_id}", json={"role": "viewer"}))
    refused(extract(program(api, secret)), 403, "forbidden")  # the person's current role counts
    ok(owner.delete(f"/api/v1/members/{second_id}"), 204)
    refused(program(api, secret).get("/api/v1/usage"), 401, "invalid_api_key")
    assert api.sql("SELECT count(*) FROM api_keys WHERE revoked_at IS NULL")[0][0] == 0


def test_an_image_can_be_sent_without_a_name(api, owner):
    client = program(api, new_key(owner)["one_time_secret"])
    body = b'--B\r\nContent-Disposition: form-data; name="file"; filename=""\r\n\r\n' + PNG + b"\r\n--B--\r\n"
    ok(client.post(EXTRACT, content=body, headers={"Content-Type": "multipart/form-data; boundary=B"}), 202)
    assert ok(owner.get(DOCS))["items"][0]["name"] == "document"
