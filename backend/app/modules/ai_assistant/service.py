"""The assistant's conversations (DEC-33, DEC-35).

There is no language model behind this; ``replies.py`` answers set phrases from the
database, and every message says ``mock: true``.

An action is stored with the answer as a proposal and runs once, after the person
confirms it. It runs through the same services as the screens, so the person's own
role decides what is allowed. If the server stops in the middle, the action stays
"running" and is not repeated.
"""

from __future__ import annotations

import time
import uuid
from collections.abc import Callable
from dataclasses import dataclass
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.db.uow import UnitOfWork
from app.modules.ai_assistant.models import AssistantMessage, AssistantThread
from app.modules.ai_assistant.phrases import Speaker, language_of
from app.modules.ai_assistant.replies import Reply, build_reply, documents_block
from app.modules.auth.context import SignedIn
from app.modules.documents.item_service import ItemService
from app.modules.ocr.job_service import OcrJobService
from app.shared.authorization import Authorizer
from app.shared.context import Scope
from app.shared.errors import Conflict, DomainError, ResourceNotFound, ValidationFailed
from app.shared.pagination import Page, PageRequest

MAX_MESSAGE = 4000
TITLE_LENGTH = 42


@dataclass(frozen=True, slots=True)
class Exchange:
    thread_id: uuid.UUID
    question: AssistantMessage
    answer: AssistantMessage


class AssistantService:
    def __init__(
        self, *, uow_factory: Callable[[], UnitOfWork], authorizer: Authorizer, items: ItemService,
        jobs: OcrJobService,
    ) -> None:
        self._uow_factory = uow_factory
        self._authorizer = authorizer
        self._items = items
        self._jobs = jobs

    def threads(self, who: SignedIn, page: PageRequest) -> Page[AssistantThread]:
        self._allow(who)
        own = (AssistantThread.user_id == who.user_id, AssistantThread.account_id == who.account_id)
        with self._uow_factory() as uow:
            total = uow.session.scalar(select(func.count()).select_from(AssistantThread).where(*own)) or 0
            rows = uow.session.scalars(
                select(AssistantThread)
                .where(*own)
                .order_by(AssistantThread.updated_at.desc(), AssistantThread.id)
                .limit(page.page_size)
                .offset(page.offset)
            ).all()
            return Page.of(rows, request=page, total=total)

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
        started = time.monotonic()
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
            question = AssistantMessage(thread_id=thread.id, role="user", text=text, document_id=document_id)
            session.add(question)
            session.flush()
            answer = _add_answer(session, thread.id, document_id, reply, started)
            return Exchange(thread.id, question, answer)

    # -- answering a proposal ---------------------------------------------------------

    def run_action(self, who: SignedIn, message_id: uuid.UUID) -> None:
        self._allow(who)
        with self._uow_factory() as uow:
            message = _proposal(uow.session, who, message_id)
            action = message.action
            thread_id, document_id, say = message.thread_id, message.document_id, Speaker(language_of(message.text))
            # Saved before the work starts: a second click finds "running" and is refused.
            message.action = {**action, "status": "running"}
        try:
            reply, status = self._perform(who, action, say), "done"
        except DomainError as error:
            reply, status = Reply(error.message), "failed"
        except Exception:
            self._finish(message_id, thread_id, document_id, Reply(say("went_wrong")), "failed")
            raise
        self._finish(message_id, thread_id, document_id, reply, status)

    def cancel_action(self, who: SignedIn, message_id: uuid.UUID) -> None:
        self._allow(who)
        with self._uow_factory() as uow:
            message = _proposal(uow.session, who, message_id)
            message.action = {**message.action, "status": "cancelled"}

    def rate(self, who: SignedIn, message_id: uuid.UUID, rating: str | None) -> None:
        self._allow(who)
        with self._uow_factory() as uow:
            message = _own_message(uow.session, who, message_id)
            if message.role != "assistant":
                raise ResourceNotFound("answer")
            message.rating = rating

    def _perform(self, who: SignedIn, action: dict[str, Any], say: Speaker) -> Reply:
        targets = [uuid.UUID(target) for target in action["target_ids"]]
        if action["type"] == "create_folder":
            folder = self._items.create_folder(who, name=action["value"], parent_id=None)
            return Reply(say("folder_done"), blocks=[{"type": "folder", "id": str(folder.id), "name": folder.name}])
        if action["type"] == "rename_document":
            document = self._items.rename(who, targets[0], name=action["value"], version=None)
            return Reply(say("rename_done"), blocks=[documents_block([document])])

        started, refused = [], []
        for name, document_id in zip(action["items"], targets, strict=True):
            try:
                self._start_ocr(who, document_id, retry=action["type"] == "retry_ocr")
                started.append(self._items.get(who, document_id))
            except DomainError as error:
                refused.append(f"- {name}: {error.message}")
        if not started:
            raise Conflict("\n".join([say("all_failed"), *refused]))
        lines = [say("ocr_started", count=len(started))]
        if refused:
            lines += ["", say("some_failed"), *refused]
        return Reply("\n".join(lines), blocks=[documents_block(started)])

    def _start_ocr(self, who: SignedIn, document_id: uuid.UUID, *, retry: bool) -> None:
        last = self._jobs.list(who, PageRequest(1, 1, 1), document_id=document_id).items if retry else ()
        if last and last[0].status == "failed":
            self._jobs.retry(who, last[0].job.id)
        else:
            self._jobs.start(who, document_id, {}, request_key=None)

    def _finish(
        self, message_id: uuid.UUID, thread_id: uuid.UUID, document_id: uuid.UUID | None, reply: Reply, status: str
    ) -> None:
        with self._uow_factory() as uow:
            message = uow.session.get(AssistantMessage, message_id)
            if message is None:  # the conversation was deleted while the action ran
                return
            message.action = {**message.action, "status": status}
            uow.session.get_one(AssistantThread, thread_id).updated_at = func.now()
            _add_answer(uow.session, thread_id, document_id, reply)

    def _allow(self, who: SignedIn) -> Scope:
        actor = who.actor()
        self._authorizer.authorize(actor, "documents.get")
        return actor.scope()


def _add_answer(
    session: Session, thread_id: uuid.UUID, document_id: uuid.UUID | None, reply: Reply, started: float | None = None
) -> AssistantMessage:
    extras: dict[str, Any] = {}
    if reply.blocks:
        extras["blocks"] = reply.blocks
    if reply.suggestions:
        extras["suggestions"] = reply.suggestions
    if reply.steps and started is not None:
        extras["thinking"] = {"steps": reply.steps, "duration_ms": round((time.monotonic() - started) * 1000)}
    message = AssistantMessage(
        thread_id=thread_id, role="assistant", text=reply.text, document_id=document_id,
        action=reply.action, extras=extras or None,
    )
    session.add(message)
    session.flush()
    return message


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


def _own_message(session: Session, who: SignedIn, message_id: uuid.UUID) -> AssistantMessage:
    """Locked until the transaction ends."""
    message = session.scalar(
        select(AssistantMessage)
        .join(AssistantThread, AssistantThread.id == AssistantMessage.thread_id)
        .where(
            AssistantMessage.id == message_id,
            AssistantThread.user_id == who.user_id,
            AssistantThread.account_id == who.account_id,
        )
        .with_for_update(of=AssistantMessage)
    )
    if message is None:
        raise ResourceNotFound("message")
    return message


def _proposal(session: Session, who: SignedIn, message_id: uuid.UUID) -> AssistantMessage:
    message = _own_message(session, who, message_id)
    if message.action is None:
        raise ResourceNotFound("action")
    if message.action["status"] != "proposed":
        raise Conflict("That action was already answered.")
    return message
