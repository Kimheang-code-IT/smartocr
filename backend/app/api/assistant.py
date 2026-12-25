"""Assistant conversations: ``/api/v1/assistant`` (DEC-33).

``mock: true`` tells the screen that no AI model wrote the answer.
"""

from __future__ import annotations

import uuid
from typing import Annotated

from fastapi import APIRouter
from pydantic import Field

from app.api.deps import ApiModel, ServicesDep, Who
from app.modules.ai_assistant.models import AssistantMessage, AssistantThread

router = APIRouter(prefix="/assistant", tags=["assistant"])


class MessageBody(ApiModel):
    text: Annotated[str, Field(max_length=10_000)]  # the exact rule is in the service
    thread_id: uuid.UUID | None = None
    document_id: uuid.UUID | None = None


def thread_body(thread: AssistantThread) -> dict:
    return {
        "id": thread.id,
        "title": thread.title,
        "document_id": thread.document_id,
        "created_at": thread.created_at,
        "updated_at": thread.updated_at,
    }


def message_body(message: AssistantMessage) -> dict:
    return {
        "id": message.id,
        "thread_id": message.thread_id,
        "role": message.role,
        "text": message.text,
        "document_id": message.document_id,
        "created_at": message.created_at,
        "mock": True,
    }


@router.get("/threads")
def list_threads(who: Who, services: ServicesDep) -> list[dict]:
    return [thread_body(thread) for thread in services.assistant.threads(who)]


@router.get("/threads/{thread_id}")
def get_thread(thread_id: uuid.UUID, who: Who, services: ServicesDep) -> dict:
    thread, messages = services.assistant.thread(who, thread_id)
    return {"thread": thread_body(thread), "messages": [message_body(message) for message in messages]}


@router.post("/messages", status_code=201)
def send_message(body: MessageBody, who: Who, services: ServicesDep) -> dict:
    result = services.assistant.send(who, body.text, thread_id=body.thread_id, document_id=body.document_id)
    return {
        "thread_id": result.thread_id,
        "user_message": message_body(result.question),
        "assistant_message": message_body(result.answer),
    }
