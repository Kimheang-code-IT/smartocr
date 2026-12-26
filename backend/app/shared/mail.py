"""Sending codes by email: a DEVELOPMENT stand-in (DEC-35).

No mail service is chosen yet, so the code is written to the API's terminal. The
development login, the only user of this, is refused outside development.
"""

from __future__ import annotations

import logging
from collections.abc import Callable

logger = logging.getLogger(__name__)

#: (address, what the code is for, code)
SendCode = Callable[[str, str, str], None]


def print_code(address: str, purpose: str, code: str) -> None:
    logger.warning("No mail service. %s code for %s: %s", purpose, address, code)
