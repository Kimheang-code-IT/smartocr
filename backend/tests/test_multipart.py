"""Reading an uploaded file from a multipart body (DEC-35)."""

from __future__ import annotations

import pytest

from app.api.multipart import parse_form
from app.shared.errors import ValidationFailed

FILE = b'--B\r\nContent-Disposition: form-data; name="file"; filename="%s"\r\nContent-Type: x/y\r\n\r\n%s\r\n'
TEXT = b'--B\r\nContent-Disposition: form-data; name="%s"\r\n\r\n%s\r\n'
END = b"--B--\r\n"


def test_the_bytes_of_the_file_are_not_changed():
    content = b"\r\n\r\n--\r\n--A\r\n\x00\xff--B\r\n"
    upload = parse_form(b"B", FILE % ("លិខិត.pdf".encode(), content) + TEXT % (b"parent_id", b"7") + END)
    assert (upload.name, upload.data, upload.fields) == ("លិខិត.pdf", content, {"parent_id": "7"})


@pytest.mark.parametrize("sent", [b"a %22b%22.png", rb"a \"b\".png"])
def test_quotes_in_a_file_name(sent):
    assert parse_form(b"B", FILE % (sent, b"x") + END).name == 'a "b".png'


@pytest.mark.parametrize(
    "body",
    [
        b"",
        END,
        TEXT % (b"file", b"not a file") + END,
        FILE % (b"a.png", b"cut off"),  # the last boundary is missing
        b"--B\r\nno headers\r\n" + END,
        b"--B\r\nContent-Type: x/y\r\n\r\nno name\r\n" + END,
        FILE % (b"a.png", b"x") + TEXT % (b"a", b"\xff") + END,
        FILE % (b"a.png", b"x") + TEXT % (b"a", b"b") * 30 + END,
    ],
)
def test_a_broken_upload_is_refused(body):
    with pytest.raises(ValidationFailed):
        parse_form(b"B", body)
