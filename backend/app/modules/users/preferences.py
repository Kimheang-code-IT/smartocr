"""Personal preferences: allowed values, defaults and partial updates (DEC-33).

A Python version of the frontend's ``lib/preferences-schema.ts`` (version 2). The
JSON keys stay in camelCase because the browser stores and sends this document as
one block. An update that contains any invalid value is refused completely, so
the user is never told "saved" while a part was dropped.
"""

from __future__ import annotations

import copy
import re
from collections.abc import Callable, Mapping
from typing import Any
from zoneinfo import available_timezones

VERSION = 2
NAMING_TOKENS = ("{name}", "{date}", "{language}")
#: Models this server can run; "" means the workspace's primary model.
SERVER_MODELS = ("", "dots-mocr")

Rule = Callable[[Any], bool]


def _one_of(*allowed: Any) -> Rule:
    # type() too, because True == 1 in Python.
    return lambda value: any(value == item and type(value) is type(item) for item in allowed)


def _bool(value: Any) -> bool:
    return isinstance(value, bool)


def _time_zone(value: Any) -> bool:
    return isinstance(value, str) and value in available_timezones()


def _naming_template(value: Any) -> bool:
    if not isinstance(value, str) or not 1 <= len(value) <= 80 or re.search(r'[\\/:*?"<>|]', value):
        return False
    tokens = re.findall(r"\{[^}]*\}", value)
    return "{name}" in tokens and all(token in NAMING_TOKENS for token in tokens)


def _folder_id(value: Any) -> bool:
    return value is None or (isinstance(value, str) and len(value) <= 64)


#: section -> field -> (default, rule)
_FIELDS: dict[str, dict[str, tuple[Any, Rule]]] = {
    "appearance": {
        "theme": ("system", _one_of("light", "dark", "system")),
        "accent": ("neutral", _one_of("neutral", "blue", "violet", "green", "orange", "rose")),
        "density": ("comfortable", _one_of("comfortable", "compact")),
        "fontSize": ("default", _one_of("small", "default", "large")),
        "sidebar": ("expanded", _one_of("expanded", "collapsed")),
        "reduceMotion": (False, _bool),
    },
    "region": {
        "locale": ("en", _one_of("en", "km")),
        "timezone": ("Asia/Phnom_Penh", _time_zone),
        "dateFormat": ("dd MMM yyyy", _one_of("dd MMM yyyy", "dd/MM/yyyy", "MM/dd/yyyy", "yyyy-MM-dd")),
        "timeFormat": ("24h", _one_of("24h", "12h")),
        "numberFormat": ("en-US", _one_of("en-US", "en-GB", "km-KH", "de-DE", "fr-FR")),
        "weekStart": ("monday", _one_of("monday", "sunday")),
    },
    "documents": {
        "ocrLanguage": ("auto", _one_of("auto", "km", "en")),
        "autoDetectLanguage": (True, _bool),
        "modelId": ("", _one_of(*SERVER_MODELS)),
        "outputFormat": ("text", _one_of("text", "markdown", "json")),
        "preprocess": (True, _bool),
        "autoRotate": (True, _bool),
        "preserveLayout": (True, _bool),
        "saveHistory": (True, _bool),
        "defaultFolderId": (None, _folder_id),
        "namingTemplate": ("{name}-{date}", _naming_template),
        "exportFormat": ("json", _one_of("json", "txt", "csv")),
        "defaultView": ("list", _one_of("list", "grid")),
        "ocrAutoRunOnUpload": (False, _bool),
    },
    "privacy": {
        "analytics": (False, _bool),
        "ocrHistoryDays": (0, _one_of(0, 30, 90, 365)),
        "trashDays": (30, _one_of(7, 30, 90)),
    },
}

#: topic -> (in-app default, email default, channels that can never be turned off)
_NOTIFICATIONS: dict[str, tuple[bool, bool, tuple[str, ...]]] = {
    "ocr_completed": (True, False, ()),
    "ocr_failed": (True, True, ()),
    "document_shared": (True, True, ()),
    "usage_limit": (True, True, ()),
    "subscription_renewal": (True, True, ("email",)),
    "payment": (True, True, ("email",)),
    "api_usage": (True, False, ()),
    "security": (True, True, ("inApp", "email")),
    "product": (False, False, ()),
}


def default_preferences() -> dict[str, Any]:
    result: dict[str, Any] = {"version": VERSION}
    for section, fields in _FIELDS.items():
        result[section] = {name: default for name, (default, _) in fields.items()}
    result["notifications"] = {
        topic: {"inApp": in_app, "email": email} for topic, (in_app, email, _) in _NOTIFICATIONS.items()
    }
    return result


def stored_or_default(stored: Mapping[str, Any] | None) -> dict[str, Any]:
    """Fill gaps with defaults, so an older saved document keeps working."""
    value, _ = merge_preferences(default_preferences(), stored or {})
    return value


def merge_preferences(
    current: Mapping[str, Any], patch: Mapping[str, Any]
) -> tuple[dict[str, Any], list[str]]:
    """Apply a partial update. Returns the result and the names of refused fields."""
    result = copy.deepcopy(dict(current))
    rejected: list[str] = []
    for section, fields in patch.items():
        if section == "version" and fields == VERSION:
            continue
        if section == "notifications" and isinstance(fields, Mapping):
            _merge_notifications(result, fields, rejected)
            continue
        if section not in _FIELDS or not isinstance(fields, Mapping):
            rejected.append(section)
            continue
        for name, value in fields.items():
            if isinstance(value, str):
                value = value.strip()
            known = _FIELDS[section].get(name)
            if known is None or not known[1](value):
                rejected.append(f"{section}.{name}")
            else:
                result[section][name] = value
    return result, rejected


def _merge_notifications(result: dict[str, Any], topics: Mapping[str, Any], rejected: list[str]) -> None:
    for topic, channels in topics.items():
        if topic not in _NOTIFICATIONS or not isinstance(channels, Mapping):
            rejected.append(f"notifications.{topic}")
            continue
        locked = _NOTIFICATIONS[topic][2]
        for channel, on in channels.items():
            allowed = channel in ("inApp", "email") and isinstance(on, bool)
            if not allowed or (channel in locked and not on):
                rejected.append(f"notifications.{topic}.{channel}")
            else:
                result["notifications"][topic][channel] = on
