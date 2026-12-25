"""Checks for names, emails, phones and avatars (DEC-33).

Same limits and messages as the frontend's ``lib/validation.ts``; the server
checks again because a browser check can be skipped.
"""

from __future__ import annotations

import base64
import binascii
import re

from app.shared.errors import ValidationFailed
from app.shared.intake import sniff_content_type

_EMAIL = re.compile(r"[^\s@]+@[^\s@]+\.[^\s@]+")
_PHONE = re.compile(r"\+?[\d\s().-]+")
_AVATAR = re.compile(r"data:image/(?:png|jpeg|webp);base64,([A-Za-z0-9+/]+=*)")
AVATAR_MAX_LENGTH = 400_000
MIN_PASSWORD, MAX_PASSWORD = 8, 128


def invalid(field: str, message: str) -> ValidationFailed:
    return ValidationFailed(message, details={"field": field})


def clean_email(value: str) -> str:
    email = value.strip().lower()
    if len(email) > 254 or not _EMAIL.fullmatch(email):
        raise invalid("email", "Enter a valid email address.")
    return email


def clean_name(value: str) -> str:
    name = value.strip()
    if not name:
        raise invalid("name", "Enter your full name.")
    if len(name) > 80:
        raise invalid("name", "Keep your name under 80 characters.")
    return name


def clean_optional(field: str, value: str | None, limit: int, label: str) -> str | None:
    text = (value or "").strip()
    if len(text) > limit:
        raise invalid(field, f"Keep the {label} under {limit} characters.")
    return text or None


def clean_phone(value: str | None) -> str | None:
    phone = (value or "").strip()
    if not phone:
        return None
    digits = re.sub(r"\D", "", phone)
    if not _PHONE.fullmatch(phone) or not 7 <= len(digits) <= 15:
        raise invalid("phone", "Enter a phone number with 7–15 digits, e.g. +855 12 345 678.")
    return phone


def check_new_password(value: str) -> str:
    if len(value) < MIN_PASSWORD:
        raise invalid("password", f"Password must be at least {MIN_PASSWORD} characters.")
    if len(value) > MAX_PASSWORD:
        raise invalid("password", f"Password must be at most {MAX_PASSWORD} characters.")
    return value


def decode_avatar(data_url: str) -> tuple[str, bytes]:
    """The image's real type (from its bytes, not from the label) and its bytes."""
    match = _AVATAR.fullmatch(data_url) if len(data_url) <= AVATAR_MAX_LENGTH else None
    error = invalid("image", "Upload a PNG, JPEG or WebP image.")
    if match is None:
        raise error
    try:
        data = base64.b64decode(match.group(1), validate=True)
    except binascii.Error:
        raise error from None
    mime = sniff_content_type(data)
    if mime not in ("image/png", "image/jpeg", "image/webp"):
        raise error
    return mime, data
