"""The options of one OCR job (DEC-33): what the request asks for, else the user's settings.

The Python version of ``resolveJobOptions`` in the frontend's ``lib/ocr-options.ts``.
The server has one model, so every option in the settings is supported.
"""

from __future__ import annotations

from collections.abc import Mapping
from typing import Any

#: job option -> name in the user's document preferences
_FROM_PREFERENCES = {
    "language": "ocrLanguage",
    "autoDetectLanguage": "autoDetectLanguage",
    "modelId": "modelId",
    "outputFormat": "outputFormat",
    "preprocess": "preprocess",
    "autoRotate": "autoRotate",
    "preserveLayout": "preserveLayout",
}
PRIMARY_MODEL = "dots-mocr"


def resolve_options(preferences: Mapping[str, Any], overrides: Mapping[str, Any]) -> dict[str, Any]:
    """``overrides`` are already checked by the route; missing or ``None`` means "use my setting"."""
    options = {
        name: overrides[name] if overrides.get(name) is not None else preferences[setting]
        for name, setting in _FROM_PREFERENCES.items()
    }
    if options["language"] == "auto":
        options["autoDetectLanguage"] = True
    if options["modelId"] == PRIMARY_MODEL:
        options["modelId"] = ""  # "" is how the frontend writes "the primary model"
    return options
