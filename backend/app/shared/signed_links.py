"""Short-lived links to a stored file (DEC-35).

An ``<img>``, an ``<iframe>`` or a plain ``fetch`` for a download does not always
send the session cookie, so the link itself proves that somebody who may read the
document asked for it. Whoever has the link can open that one file until it expires,
also after signing out.
"""

from __future__ import annotations

import hashlib
import hmac
import secrets
import time
import uuid


class LinkSigner:
    def __init__(self, key: str | None, seconds: int) -> None:
        # Without a key in the settings, the links stop working when the server restarts.
        self._key = key.encode() if key else secrets.token_bytes(32)
        self._seconds = seconds

    def sign(self, account_id: uuid.UUID, document_id: uuid.UUID) -> str:
        expires = int(time.time()) + self._seconds
        return f"{account_id.hex}.{expires}.{self._signature(account_id, document_id, expires)}"

    def account_of(self, token: str, document_id: uuid.UUID) -> uuid.UUID | None:
        """The workspace the link was made in; ``None`` for a wrong or expired link."""
        try:
            account, expires, signature = token.split(".")
            account_id, until = uuid.UUID(hex=account), int(expires)
        except ValueError:
            return None
        expected = self._signature(account_id, document_id, until)
        if not hmac.compare_digest(signature.encode(), expected.encode()) or until < time.time():
            return None
        return account_id

    def _signature(self, account_id: uuid.UUID, document_id: uuid.UUID, expires: int) -> str:
        message = f"document-content:{account_id.hex}:{document_id.hex}:{expires}"
        return hmac.new(self._key, message.encode(), hashlib.sha256).hexdigest()
