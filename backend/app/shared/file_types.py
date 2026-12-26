"""Which files Documents can store, and how they are recognised (DEC-36).

The list is the one the frontend offers (``DOCUMENT_EXTENSIONS``). OCR reads only
``OCR_TYPES``. The name says what a file claims to be, and the first bytes must agree:
a program renamed to "report.pdf" is refused. This is not a virus scan, and the content
is never opened or unpacked on the server.
"""

from __future__ import annotations

from collections.abc import Callable

from app.shared.intake import sniff_content_type

#: Approved for OCR (design decisions of 2026-12-21).
OCR_TYPES = frozenset({"application/pdf", "image/png", "image/jpeg"})

_OFFICE = "application/vnd.openxmlformats-officedocument."
_ODF = "application/vnd.oasis.opendocument."

SHEET_TYPES = frozenset(
    {
        "text/csv", "text/tab-separated-values", "application/vnd.ms-excel",
        "application/vnd.ms-excel.sheet.macroenabled.12", _OFFICE + "spreadsheetml.sheet", _ODF + "spreadsheet",
    }
)

#: Shown by the browser itself. Everything else is sent as a download, because a page
#: or a drawing with a script must not run at the address of the API.
INLINE_TYPES = OCR_TYPES | {
    "image/gif", "image/webp", "image/bmp", "image/avif", "image/tiff",
    "video/mp4", "video/webm", "video/quicktime", "audio/mpeg", "audio/wav", "audio/ogg", "audio/mp4",
}


def _text(data: bytes) -> bool:
    return data.startswith((b"\xff\xfe", b"\xfe\xff")) or b"\x00" not in data


def _starts(*marks: bytes) -> Callable[[bytes], bool]:
    return lambda data: data.startswith(marks)


def _media_box(data: bytes) -> bool:
    """MP4, MOV, M4A, AVIF and HEIC start with a sized box."""
    return data[4:8] in (b"ftyp", b"moov", b"mdat", b"wide", b"free", b"skip")


_ZIP = _starts(b"PK\x03\x04")
_OLD_OFFICE = _starts(b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1")

_TYPES: dict[str, tuple[str, Callable[[bytes], bool]]] = {
    "avif": ("image/avif", _media_box),
    "heic": ("image/heic", _media_box),
    "svg": ("image/svg+xml", _text),
    "xlsx": (_OFFICE + "spreadsheetml.sheet", _ZIP),
    "xlsm": ("application/vnd.ms-excel.sheet.macroenabled.12", _ZIP),
    "xls": ("application/vnd.ms-excel", _OLD_OFFICE),
    "ods": (_ODF + "spreadsheet", _ZIP),
    "csv": ("text/csv", _text),
    "tsv": ("text/tab-separated-values", _text),
    "docx": (_OFFICE + "wordprocessingml.document", _ZIP),
    "doc": ("application/msword", _OLD_OFFICE),
    "odt": (_ODF + "text", _ZIP),
    "rtf": ("application/rtf", _starts(b"{\\rtf")),
    "pptx": (_OFFICE + "presentationml.presentation", _ZIP),
    "ppt": ("application/vnd.ms-powerpoint", _OLD_OFFICE),
    "odp": (_ODF + "presentation", _ZIP),
    "json": ("application/json", _text),
    "html": ("text/html", _text),
    "htm": ("text/html", _text),
    **{
        extension: ("text/plain", _text)
        for extension in "txt md log xml yaml yml css js jsx ts tsx py sql ini".split()
    },
    "mp4": ("video/mp4", _media_box),
    "mov": ("video/quicktime", _media_box),
    "m4a": ("audio/mp4", _media_box),
    "webm": ("video/webm", _starts(b"\x1a\x45\xdf\xa3")),
    "mp3": ("audio/mpeg", _starts(b"ID3", b"\xff\xfb", b"\xff\xf3", b"\xff\xf2", b"\xff\xfa")),
    "wav": ("audio/wav", lambda data: data[:4] == b"RIFF" and data[8:12] == b"WAVE"),
    "ogg": ("audio/ogg", _starts(b"OggS")),
}
#: Recognised by their bytes alone, whatever the name says.
_SNIFFED = OCR_TYPES | {"image/gif", "image/tiff", "image/webp", "image/bmp"}

STORED_TYPES = _SNIFFED | {mime for mime, _ in _TYPES.values()}


def recognize(name: str, data: bytes) -> str | None:
    """The content type of a file, or ``None`` when it is not one that can be stored."""
    extension = name.rpartition(".")[2].lower()
    known = _TYPES.get(extension)
    if known is not None:
        mime, matches = known
        return mime if matches(data) else None
    mime = sniff_content_type(data[:1024])
    # A BMP has only two marker bytes, so the name must agree as well.
    return mime if mime != "image/bmp" or extension == "bmp" else None
