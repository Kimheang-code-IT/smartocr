"""Authorization port for services (B05-S6, PROVISIONAL).

Services ask "may this actor do this action?" through this port **before**
any write. The answer is not decided here: roles, scopes, quotas and the
permission matrix are Kimheang's (A02 Q14, D1; API-key scopes in
``API_SECURITY.md``). There is deliberately **no implementation and no default
policy in this module**, so no permission rule can be invented by accident.
Tests pass explicit fakes, and production wiring must supply Kimheang's.

Action names are the A02 operation names prefixed by their module
(``documents.upload``, ``ocr.start``), so they can be mapped to whatever role
or scope vocabulary is approved without renaming the services.

Status: AI-drafted under ``DEC-22``; student review and Kimheang's review pending.
"""

from __future__ import annotations

from typing import Any, Protocol

from app.shared.context import ActorContext


class Authorizer(Protocol):
    """Raises ``app.shared.errors.PermissionDenied`` to refuse; returns ``None`` to allow."""

    def authorize(self, actor: ActorContext, action: str, *, resource: Any = None) -> None: ...
