"""The assistant's conversations, with fixed answers instead of an AI model (DEC-33).

There is no language model behind this. ``build_reply`` recognizes a few English
questions and answers them from the database; everything else gets an honest "not
available". The API marks every message with ``mock: true`` so the screen can say so.
A real assistant replaces ``build_reply`` only.
"""

from __future__ import annotations

import re
import uuid
from collections.abc import Callable
from dataclasses import dataclass

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.db.uow import UnitOfWork
from app.modules.ai_assistant.models import AssistantMessage, AssistantThread
from app.modules.auth.context import SignedIn
from app.modules.documents.item_queries import Item, ItemFilters, ItemQueries
from app.shared.authorization import Authorizer
from app.shared.context import Scope
from app.shared.errors import ResourceNotFound, ValidationFailed
from app.shared.pagination import PageRequest

MAX_MESSAGE = 4000
TITLE_LENGTH = 42
EXCERPT_LINES = 6
SHOWN_FAILURES = 10
NOTE = "_Automatic answer from your workspace data. No AI model is connected._"


@dataclass(frozen=True, slots=True)
class Exchange:
    thread_id: uuid.UUID
    question: AssistantMessage
    answer: AssistantMessage


class AssistantService:
    def __init__(self, *, uow_factory: Callable[[], UnitOfWork], authorizer: Authorizer) -> None:
        self._uow_factory = uow_factory
        self._authorizer = authorizer

    def threads(self, who: SignedIn) -> list[AssistantThread]:
        self._allow(who)
        with self._uow_factory() as uow:
            return list(
                uow.session.scalars(
                    select(AssistantThread)
                    .where(AssistantThread.user_id == who.user_id, AssistantThread.account_id == who.account_id)
                    .order_by(AssistantThread.updated_at.desc(), AssistantThread.id)
                    .limit(100)
                )
            )

    def thread(self, who: SignedIn, thread_id: uuid.UUID) -> tuple[AssistantThread, list[AssistantMessage]]:
        self._allow(who)
        with self._uow_factory() as uow:
            thread = _thread(uow.session, who, thread_id)
            messages = uow.session.scalars(
                select(AssistantMessage)
                .where(AssistantMessage.thread_id == thread_id)
                .order_by(AssistantMessage.created_at, AssistantMessage.id)
            ).all()
            return thread, list(messages)

    def send(
        self, who: SignedIn, text: str, *, thread_id: uuid.UUID | None, document_id: uuid.UUID | None
    ) -> Exchange:
        scope = self._allow(who)
        text = text.strip()
        if not text or len(text) > MAX_MESSAGE or "\x00" in text:
            raise ValidationFailed(
                f"Write a message of 1 to {MAX_MESSAGE} characters.", details={"field": "text"}
            )
        with self._uow_factory() as uow:
            session = uow.session
            if thread_id is None:
                title = text if len(text) <= TITLE_LENGTH else text[:TITLE_LENGTH] + "…"
                thread = AssistantThread(
                    account_id=who.account_id, user_id=who.user_id, title=title, document_id=document_id
                )
                session.add(thread)
            else:
                thread = _thread(session, who, thread_id)
                thread.document_id = thread.document_id or document_id
                thread.updated_at = func.now()
            session.flush()
            reply = build_reply(session, scope, text, document_id)
            messages = []
            for role, content in (("user", text), ("assistant", reply)):
                message = AssistantMessage(
                    thread_id=thread.id, role=role, text=content, document_id=document_id
                )
                session.add(message)
                session.flush()
                messages.append(message)
            return Exchange(thread.id, *messages)

    def _allow(self, who: SignedIn) -> Scope:
        actor = who.actor()
        self._authorizer.authorize(actor, "documents.get")
        return actor.scope()


def _thread(session: Session, who: SignedIn, thread_id: uuid.UUID) -> AssistantThread:
    thread = session.scalar(
        select(AssistantThread).where(
            AssistantThread.id == thread_id,
            AssistantThread.user_id == who.user_id,
            AssistantThread.account_id == who.account_id,
        )
    )
    if thread is None:
        raise ResourceNotFound("conversation")
    return thread


def build_reply(session: Session, scope: Scope, question: str, document_id: uuid.UUID | None) -> str:
    asks = lambda words: re.search(rf"\b({words})", question, re.IGNORECASE) is not None  # noqa: E731
    items = ItemQueries(session)
    if document_id is not None:
        document = items.get(scope, document_id)
        if document is None or document.kind != "file":
            return "The selected document was not found. It may have been deleted."
        if document.trashed_at is not None:
            return "This document is in the trash. Restore it first, or ask about another document."
        return _about(document, status_only=asks("status|state|progress"))

    def count(filters: ItemFilters) -> tuple[int, tuple[Item, ...]]:
        page = items.list(scope, PageRequest(1, SHOWN_FAILURES, SHOWN_FAILURES), filters)
        return page.total, page.items

    if asks("failed|failure"):
        number, failed = count(ItemFilters(everywhere=True, ocr_status="failed"))
        if not number:
            return f"No document has a failed OCR run.\n\n{NOTE}"
        names = "\n".join(f"- {item.name}" for item in failed)
        more = f"\n- and {number - len(failed)} more" if number > len(failed) else ""
        return f"OCR failed for {number} document(s):\n{names}{more}\n\nRetry them in the Extraction queue.\n\n{NOTE}"
    if asks("how many|count|number of|files|documents"):
        files, _ = count(ItemFilters(everywhere=True, files_only=True))
        folders, _ = count(ItemFilters(everywhere=True, type="folder"))
        return f"This workspace has **{files} documents** in **{folders} folders**, without the trash.\n\n{NOTE}"
    return (
        "No AI model is connected, so I can only answer a few questions:\n"
        "- How many documents are there?\n"
        "- Which documents failed?\n"
        "- With a document selected: its OCR status and the beginning of its text."
    )


def _about(document: Item, *, status_only: bool) -> str:
    status = (document.ocr_status or "").replace("_", " ")
    answer = f"**{document.name}**: OCR status **{status}**."
    if not status_only:
        if document.text:
            lines = document.text.splitlines()
            excerpt = "\n> ".join(lines[:EXCERPT_LINES])
            answer += f"\n\nBeginning of the text:\n> {excerpt}"
        else:
            answer += " There is no text yet. Run OCR first."
    return f"{answer}\n\n{NOTE}"
