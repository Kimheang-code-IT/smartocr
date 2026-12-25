"""Reads one uploaded file from a ``multipart/form-data`` body (DEC-35).

FastAPI's own form support needs the package python-multipart, which is not among the
approved dependencies. The file is limited to 20 MB and is checked in memory anyway,
so a small reader is enough. If the team approves the package, delete this file.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field

from fastapi import Request

from app.api.deps import read_body
from app.shared.errors import PayloadTooLarge, ValidationFailed

MAX_PARTS = 20
#: Room for the boundaries, the headers and the small fields around the file.
OVERHEAD = 64 * 1024

_BOUNDARY = re.compile(r'multipart/form-data\s*;.*?\bboundary=(?:"([^"]{1,70})"|([^\s;"]{1,70}))', re.IGNORECASE)
_QUOTED = r'(?:^|;)\s*{}="((?:[^"\\]|\\.)*)"'


@dataclass(slots=True)
class Upload:
    name: str
    data: bytes
    fields: dict[str, str] = field(default_factory=dict)


def _broken() -> ValidationFailed:
    return ValidationFailed("The upload could not be read. Try again.", details={"field": "file"})


async def read_upload(request: Request) -> Upload:
    """The part called ``file``, and the text fields next to it."""
    limit = request.app.state.settings.upload_max_bytes
    found = _BOUNDARY.match(request.headers.get("content-type", ""))
    if found is None:
        raise ValidationFailed("Send the file as multipart/form-data.", details={"field": "file"})
    upload = parse_form((found[1] or found[2]).encode(), await read_body(request, limit + OVERHEAD))
    if len(upload.data) > limit:
        raise PayloadTooLarge(f"The file is larger than {limit // (1024 * 1024)} MB.")
    return upload


def parse_form(boundary: bytes, body: bytes) -> Upload:
    # The line break before a boundary belongs to the boundary, not to the content.
    parts = (b"\r\n" + body).split(b"\r\n--" + boundary)
    if len(parts) < 3 or len(parts) > MAX_PARTS + 2 or not parts[-1].startswith(b"--"):
        raise _broken()  # also when the upload was cut off: the last boundary is missing
    file: Upload | None = None
    fields: dict[str, str] = {}
    for part in parts[1:-1]:
        head, separator, content = part.partition(b"\r\n\r\n")
        if not separator:
            raise _broken()
        name, filename = _names(head)
        if filename is not None and name == "file" and file is None:
            file = Upload(filename, content)
        elif filename is None:
            try:
                fields[name] = content.decode()
            except UnicodeDecodeError:
                raise _broken() from None
    if file is None:
        raise ValidationFailed("Choose a file to upload.", details={"field": "file"})
    file.fields = fields
    return file


def _names(head: bytes) -> tuple[str, str | None]:
    """The field name and, for a file, the file name."""
    for line in head.decode("utf-8", errors="replace").split("\r\n"):
        key, _, value = line.partition(":")
        if key.strip().lower() == "content-disposition":
            name, filename = _quoted("name", value), _quoted("filename", value)
            if name is not None:
                return name, filename
    raise _broken()


def _quoted(key: str, header: str) -> str | None:
    found = re.search(_QUOTED.format(key), header, re.IGNORECASE)
    if found is None:
        return None
    # Browsers write a quote as %22, other programs as \".
    return re.sub(r"\\(.)", r"\1", found[1]).replace("%22", '"').replace("%0D", "").replace("%0A", " ")
