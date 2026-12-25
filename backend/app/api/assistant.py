"""Assistant conversations: ``/api/v1/assistant`` (DEC-33, DEC-35).

``mock: true`` tells the screen that no AI model wrote the answer.
"""

from __future__ import annotations

import uuid
from typing import Annotated, Literal

from fastapi import APIRouter
from pydantic import Field

from app.api.deps import ApiModel, Paging, ServicesDep, Who, page_body
from app.modules.ai_assistant.models import AssistantMessage, AssistantThread

router = APIRouter(prefix="/assistant", tags=["assistant"])


class MessageBody(ApiModel):
    text: Annotated[str, Field(max_length=10_000)]  # the exact rule is in the service
    thread_id: uuid.UUID | None = None
    document_id: uuid.UUID | None = None


class RatingBody(ApiModel):
    rating: Literal["up", "down"] | None


def thread_body(thread: AssistantThread) -> dict:
    return {
        "id": thread.id,
        "title": thread.title,
        "document_id": thread.document_id,
        "created_at": thread.created_at,
        "updated_at": thread.updated_at,
    }


def message_body(message: AssistantMessage) -> dict:
    body = {
        "id": message.id,
        "thread_id": message.thread_id,
        "role": message.role,
        "text": message.text,
        "document_id": message.document_id,
        "created_at": message.created_at,
        "mock": True,
        "rating": message.rating,
        **(message.extras or {}),  # blocks, suggestions and thinking, when there are any
    }
    return {**body, "action": message.action} if message.action else body


@router.get("/threads")
def list_threads(who: Who, page: Paging, services: ServicesDep) -> dict:
    return page_body(services.assistant.threads(who, page), thread_body)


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


@router.post("/messages/{message_id}/run", status_code=204)
def run_action(message_id: uuid.UUID, who: Who, services: ServicesDep) -> None:
    """The result, good or bad, is a new message in the conversation."""
    services.assistant.run_action(who, message_id)


@router.post("/messages/{message_id}/cancel", status_code=204)
def cancel_action(message_id: uuid.UUID, who: Who, services: ServicesDep) -> None:
    services.assistant.cancel_action(who, message_id)


@router.put("/messages/{message_id}/rating", status_code=204)
def rate_message(message_id: uuid.UUID, body: RatingBody, who: Who, services: ServicesDep) -> None:
    services.assistant.rate(who, message_id, body.rating)
