"""Works out the assistant's answer from the workspace data, without an AI model (DEC-35).

It recognizes set phrases, like the frontend's sample assistant. A request to do
something only becomes a *proposal*: ``service.py`` runs it after the person confirms.
It never proposes to delete anything. A real assistant replaces ``build_reply``.
"""

from __future__ import annotations

import re
import uuid
from dataclasses import dataclass, field
from typing import Any

from sqlalchemy.orm import Session

from app.modules.ai_assistant.phrases import Speaker, khmer_to_request, language_of
from app.modules.documents.item_queries import Item, ItemFilters, ItemQueries
from app.shared.context import Scope
from app.shared.file_types import OCR_TYPES
from app.shared.pagination import PageRequest

#: The most documents in one list or one action.
MAX_LISTED = 50
EXCERPT_LINES = 6
STATUSES = ("completed", "needs_review", "processing", "queued", "failed", "not_processed")
_QUOTES = "\"'“”‘’«»"


@dataclass(slots=True)
class Reply:
    text: str
    action: dict[str, Any] | None = None
    blocks: list[dict[str, Any]] = field(default_factory=list)
    suggestions: list[str] = field(default_factory=list)
    steps: list[str] = field(default_factory=list)


def documents_block(documents: list[Item]) -> dict[str, Any]:
    return {
        "type": "documents",
        "documents": [
            {"id": str(d.id), "name": d.name, "mime_type": d.mime_type, "status": d.ocr_status} for d in documents
        ],
    }


def build_reply(session: Session, scope: Scope, asked: str, document_id: uuid.UUID | None) -> Reply:
    say = Speaker(language_of(asked))
    workspace = _Workspace(session, scope)
    document = None
    if document_id is not None:
        document = ItemQueries(session).get(scope, document_id)
        if document is None or document.kind != "file":
            return Reply(say("document_gone"))
        if document.trashed_at is not None:
            return Reply(say("document_trashed"))
    text = khmer_to_request(asked, has_document=document is not None) if say.language == "km" else asked

    reply = _plan(workspace, text, document, say) or _answer(workspace, text.lower(), document, say)
    reply.suggestions = [item for item in reply.suggestions if item.lower() != asked.lower()]
    reply.steps = [
        say("step_question"),
        say("step_document", name=document.name) if document else say("step_workspace", count=workspace.count()),
        say("step_action") if reply.action else say("step_answer"),
    ]
    return reply


class _Workspace:
    def __init__(self, session: Session, scope: Scope) -> None:
        self._items = ItemQueries(session)
        self._scope = scope

    def find(
        self, status: str | None = None, *, limit: int = MAX_LISTED, ocr_can_read: bool = False
    ) -> tuple[int, list[Item]]:
        """How many documents outside the trash have this status, and the first of them."""
        page = self._items.list(
            self._scope, PageRequest(1, limit, MAX_LISTED),
            ItemFilters(everywhere=True, files_only=True, ocr_status=status, ocr_can_read=ocr_can_read),
        )
        return page.total, list(page.items)

    def count(self, status: str | None = None) -> int:
        return self.find(status, limit=1)[0]

    def folders(self) -> int:
        return self._items.list(self._scope, PageRequest(1, 1, 1), ItemFilters(everywhere=True, type="folder")).total


# -- requests to do something -----------------------------------------------------------


def _has(words: str, text: str) -> bool:
    return re.search(rf"\b(?:{words})\b", text, re.IGNORECASE) is not None


def _name_after(pattern: str, text: str) -> str:
    found = re.search(pattern, text, re.IGNORECASE)
    return found[1].strip().strip(_QUOTES).rstrip(".!?។" + _QUOTES).strip() if found else ""


def _propose(kind: str, text: str, say: Speaker, items: list[str], targets: list[Item], value: str | None = None):
    action = {
        "type": kind,
        "title": say(f"title_{kind}", count=len(items)),
        "items": items,
        "target_ids": [str(target.id) for target in targets],
        "status": "proposed",
    }
    return Reply(text, action=action if value is None else {**action, "value": value})


def _plan(workspace: _Workspace, text: str, document: Item | None, say: Speaker) -> Reply | None:
    """An action request in ``text``; ``None`` when it is a question."""
    if re.match(r"\s*(how|what|why|which|when|who|can i|did|does|is|are)\b", text, re.IGNORECASE):
        return None
    if _has(r"create|make|add|new", text) and _has("folder", text):
        name = _name_after(r"\bfolder\b\s*(?:(?:called|named|for)\b)?\s*:?\s*(.*)$", text)
        if not name:
            return Reply(say("folder_name"))
        return _propose("create_folder", say("confirm_folder"), say, [name], [], name)
    if _has("rename", text):
        if document is None:
            return Reply(say("rename_which"))
        name = _name_after(r"\brename\b.*?\bto\b\s*(.+)$", text)
        if not name:
            return Reply(say("rename_to"))
        extension = re.search(r"\.[^.]+$", document.name)
        if extension and not name.lower().endswith(extension[0].lower()):
            name += extension[0]
        return _propose(
            "rename_document", say("confirm_rename"), say, [f"{document.name} → {name}"], [document], name
        )
    if _has("retry|rerun|re-run", text):
        failed = workspace.find("failed")[1]
        if document is not None:
            if document.ocr_status != "failed":
                status = say(f"status_{document.ocr_status}")
                return Reply(say("did_not_fail", name=document.name, status=status))
            failed = [document]
        return _ocr("retry_ocr", failed, say) if failed else Reply(say("none_failed"))
    if re.search(r"\b(run|start|process)\b.*\b(ocr|documents?|files?|this|it)\b", text, re.IGNORECASE):
        if document is not None:
            if document.ocr_status in ("queued", "processing"):
                return Reply(say("already_running", name=document.name))
            if document.mime_type not in OCR_TYPES:
                return Reply(say("cannot_read", name=document.name))
            return _ocr("run_ocr", [document], say)
        waiting = workspace.find("not_processed", ocr_can_read=True)[1]
        return _ocr("run_ocr", waiting, say) if waiting else Reply(say("all_read"))
    return None


def _ocr(kind: str, documents: list[Item], say: Speaker) -> Reply:
    return _propose(kind, say("confirm_ocr", count=len(documents)), say, [d.name for d in documents], documents)


# -- questions ----------------------------------------------------------------------------


def _answer(workspace: _Workspace, prompt: str, document: Item | None, say: Speaker) -> Reply:
    questions = [say(f"ask_{name}") for name in (
        ("fields", "total", "supplier") if document else ("summary", "review", "failed")
    )]
    if _has(r"help|what can you|capabilit\w*|how do", prompt):
        return Reply(say("help"), suggestions=questions)
    if document is not None:
        reply = _about(prompt, document, say)
        reply.suggestions = questions
        return reply
    if _has("failed", prompt):
        return _by_status(workspace, "failed", say)
    if _has("review", prompt):
        return _by_status(workspace, "needs_review", say)
    if _has(r"summar\w*|overview", prompt):
        return _summary(workspace, say)
    if _has("how many|count|total documents|files", prompt):
        return Reply(say("counts", count=workspace.count(), folders=workspace.folders()), suggestions=questions)
    return Reply(f"{say('unknown')}\n\n{say('help')}", suggestions=questions)


def _by_status(workspace: _Workspace, status: str, say: Speaker) -> Reply:
    failed = status == "failed"
    number, documents = workspace.find(status)
    if not number:
        return Reply(
            say("none_failed" if failed else "none_to_review"),
            suggestions=[say("ask_summary"), say("ask_review"), say("ask_failed")],
        )
    return Reply(
        say("failed_list" if failed else "review_list", count=number),
        blocks=[documents_block(documents)],
        suggestions=[say("ask_retry"), say("ask_review")] if failed else [say("ask_failed"), say("ask_summary")],
    )


def _summary(workspace: _Workspace, say: Speaker) -> Reply:
    counts = {status: workspace.count(status) for status in STATUSES}
    total = sum(counts.values())
    if not total:
        return Reply(say("empty"))
    next_questions = {"needs_review": "ask_review", "failed": "ask_failed", "not_processed": "ask_run"}
    return Reply(
        say("summary", count=total),
        blocks=[{"type": "statuses", "statuses": [{"status": s, "count": n} for s, n in counts.items() if n]}],
        suggestions=[say(question) for status, question in next_questions.items() if counts[status]],
    )


def _about(prompt: str, document: Item, say: Speaker) -> Reply:
    # "text" and "page_1" hold whole pages, not single facts.
    fields = {
        key: value
        for key, value in {**(document.extracted_fields or {}), **(document.corrections or {})}.items()
        if value is not None and key != "text" and not re.fullmatch(r"page_\d+", key)
    }

    def about(text: str) -> Reply:
        return Reply(text, blocks=[documents_block([document])])

    def fact(kind: str, missing: str, *patterns: str) -> Reply:
        for pattern in patterns:
            for key, value in fields.items():
                if re.search(pattern, key):
                    if kind == "total":
                        value = f"{value} {fields.get('currency', '')}".strip()
                    return about(say(kind, name=document.name, value=value))
        return about(say(missing, name=document.name))

    if _has("total|amount|sum|how much", prompt):
        return fact("total", "no_total", r"^(grand_)?total", "total", "amount")
    if _has("number|invoice no|reference", prompt):
        return fact("number", "no_number", r"number|_no\b")
    if _has("supplier|merchant|vendor|from whom|who", prompt):
        return fact("supplier", "no_supplier", "supplier|merchant", "applicant")
    if _has("status|state|progress", prompt):
        return about(say("status_of", name=document.name, status=say(f"status_{document.ocr_status}")))
    if _has(r"summar\w*|what|show|list|fields?|extract\w*|content", prompt):
        reply = about(say("fields_found", count=len(fields)) if fields else say("no_fields"))
        if fields:
            shown = [{"label": say.field(key), "value": str(value)} for key, value in fields.items()]
            reply.blocks.append({"type": "fields", "fields": shown})
        if document.text:
            reply.blocks.append({"type": "excerpt", "text": "\n".join(document.text.splitlines()[:EXCERPT_LINES])})
        return reply
    return about(say("about_document", name=document.name))
