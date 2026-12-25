"""The assistant over HTTP: answers, proposals and ratings (DEC-33, DEC-35)."""

from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor

import pytest

from tests.api_client import Api, ok, refused
from tests.ocr_helpers import BROKEN_PNG, DOCS, JOBS, run_worker, start, upload

THREADS = "/api/v1/assistant/threads"
MESSAGES = "/api/v1/assistant/messages"


@pytest.fixture()
def owner(api: Api):
    return api.signup("owner@example.test")


def send(client, text, document=None, thread_id=None):
    body = {"text": text, "document_id": document and document["id"], "thread_id": thread_id}
    return ok(client.post(MESSAGES, json=body), 201)


def ask(client, text, document=None):
    return send(client, text, document)["assistant_message"]


def run(client, message) -> dict:
    """Confirm a proposal; returns the message with the result."""
    ok(client.post(f"{MESSAGES}/{message['id']}/run"), 204)
    return ok(client.get(f"{THREADS}/{message['thread_id']}"))["messages"][-1]


def test_answers_come_from_the_workspace(api, owner):
    good, bad, new = upload(owner, "good.png"), upload(owner, "bad.png", BROKEN_PNG), upload(owner, "new.png")
    start(owner, good)
    start(owner, bad)
    run_worker(api)
    first = send(owner, "How many documents are there?")
    answer = first["assistant_message"]
    assert "Documents: **3**, folders: **0**" in answer["text"] and answer["mock"] is True
    assert len(answer["thinking"]["steps"]) == 3 and "3 documents" in answer["thinking"]["steps"][1]
    failed = send(owner, "Which documents failed OCR?", thread_id=first["thread_id"])["assistant_message"]
    [block] = failed["blocks"]
    assert [d["name"] for d in block["documents"]] == ["bad.png"] and "**1 document** failed" in failed["text"]
    summary = ask(owner, "Summarize this workspace")["blocks"][0]["statuses"]
    assert {s["status"]: s["count"] for s in summary} == {"needs_review": 1, "failed": 1, "not_processed": 1}
    fields = ask(owner, "Show the extracted fields", good)
    assert "No fields" in fields["text"] and "NOT REAL OCR" in fields["blocks"][1]["text"]
    assert "not processed" in ask(owner, "status?", new)["text"]
    assert "couldn't find a total" in ask(owner, "What is the total?", good)["text"]
    assert "I can't answer that yet" in ask(owner, "Write a poem")["text"]
    thread = ok(owner.get(f"{THREADS}/{first['thread_id']}"))
    assert [message["role"] for message in thread["messages"]] == ["user", "assistant"] * 2
    assert ok(owner.get(THREADS))["items"][-1]["title"] == "How many documents are there?"
    refused(owner.post(MESSAGES, json={"text": "  "}), 422, "validation")


def test_khmer_questions_get_khmer_answers(api, owner):
    document = upload(owner, "scan.png")
    assert "ឯកសារចំនួន **1**" in ask(owner, "តើមានឯកសារប៉ុន្មាន?")["text"]
    assert ask(owner, "បង្កើតថតឈ្មោះ វិក្កយបត្រ")["action"]["value"] == "វិក្កយបត្រ"
    renamed = run(owner, ask(owner, "ប្តូរឈ្មោះឯកសារនេះទៅ តុលា", document))
    assert renamed["text"] == "ឯកសារនេះមានឈ្មោះថ្មីហើយ។"
    assert ok(owner.get(f"{DOCS}/{document['id']}"))["name"] == "តុលា.png"


def test_nothing_happens_before_the_person_confirms(api, owner):
    offer = ask(owner, 'Create a folder called "Invoices".')
    assert offer["action"] == {
        "type": "create_folder", "title": "Create a folder", "items": ["Invoices"], "target_ids": [],
        "value": "Invoices", "status": "proposed",
    }
    assert ok(owner.get("/api/v1/folders"))["total"] == 0
    result = run(owner, offer)
    assert result["blocks"][0]["name"] == "Invoices" and ok(owner.get("/api/v1/folders"))["total"] == 1
    refused(owner.post(f"{MESSAGES}/{offer['id']}/run"), 409, "conflict")

    second = ask(owner, "Create a folder called Other")
    ok(owner.post(f"{MESSAGES}/{second['id']}/cancel"), 204)
    refused(owner.post(f"{MESSAGES}/{second['id']}/run"), 409, "conflict")
    refused(owner.post(f"{MESSAGES}/{result['id']}/run"), 404, "not_found")  # an answer without a proposal
    assert ok(owner.get("/api/v1/folders"))["total"] == 1


def test_a_double_click_runs_an_action_once(api, owner):
    offer = ask(owner, "Create a folder called Once")
    with ThreadPoolExecutor(2) as pool:
        codes = list(pool.map(lambda _: owner.post(f"{MESSAGES}/{offer['id']}/run").status_code, range(2)))
    assert sorted(codes) == [204, 409] and ok(owner.get("/api/v1/folders"))["total"] == 1


def test_ocr_can_be_started_and_retried(api, owner):
    upload(owner, "good.png")
    bad = upload(owner, "bad.png", BROKEN_PNG)
    offer = ask(owner, "Run OCR on unprocessed documents")
    assert offer["action"]["title"] == "Run OCR on 2 documents"
    assert "OCR started for 2 documents" in run(owner, offer)["text"]
    run_worker(api)
    again = ask(owner, "Retry failed OCR")
    assert again["action"]["items"] == ["bad.png"]
    result = run(owner, again)
    assert result["blocks"][0]["documents"][0]["status"] == "queued"
    jobs = ok(owner.get(f"{DOCS}/{bad['id']}/ocr-jobs"))["items"]
    assert [job["attempt"] for job in jobs] == [2, 1]


def test_an_action_uses_the_persons_own_role(api, owner):
    document = upload(owner)
    viewer = api.member(owner, "viewer@example.test", "viewer")
    offers = [ask(viewer, "Create a folder called Mine"), ask(viewer, "Run OCR", document)]
    for offer in offers:
        assert "role does not allow this" in run(viewer, offer)["text"]
        messages = ok(viewer.get(f"{THREADS}/{offer['thread_id']}"))["messages"]
        assert messages[1]["action"]["status"] == "failed"
    assert ok(owner.get("/api/v1/folders"))["total"] == 0 and ok(owner.get(JOBS))["total"] == 0


def test_it_never_offers_to_delete(api, owner):
    document = upload(owner)
    for text in ("Delete this document", "Empty the trash", "Remove everything"):
        assert "action" not in ask(owner, text, document) and "action" not in ask(owner, text)


def test_a_conversation_is_private(api, owner):
    document = upload(owner)
    message = ask(owner, "Create a folder called Private")
    colleague = api.member(owner, "colleague@example.test", "owner")
    stranger = api.signup("stranger@example.test")
    for client in (colleague, stranger):
        refused(client.get(f"{THREADS}/{message['thread_id']}"), 404, "not_found")
        refused(client.post(MESSAGES, json={"text": "x", "thread_id": message["thread_id"]}), 404, "not_found")
        for action in ("run", "cancel"):
            refused(client.post(f"{MESSAGES}/{message['id']}/{action}"), 404, "not_found")
        refused(client.put(f"{MESSAGES}/{message['id']}/rating", json={"rating": "up"}), 404, "not_found")
        assert ok(client.get(THREADS))["total"] == 0
    answer = ask(stranger, "What does it say?", document)["text"]
    assert "can't find that document" in answer and "scan.png" not in answer


def test_an_answer_can_be_rated(api, owner):
    sent = send(owner, "help")
    rate = lambda message, rating: owner.put(f"{MESSAGES}/{message['id']}/rating", json={"rating": rating})  # noqa: E731
    last = lambda: ok(owner.get(f"{THREADS}/{sent['thread_id']}"))["messages"][1]["rating"]  # noqa: E731
    ok(rate(sent["assistant_message"], "up"), 204)
    assert last() == "up"
    ok(rate(sent["assistant_message"], None), 204)
    assert last() is None
    refused(rate(sent["user_message"], "up"), 404, "not_found")
    refused(rate(sent["assistant_message"], "best"), 422, "validation")
