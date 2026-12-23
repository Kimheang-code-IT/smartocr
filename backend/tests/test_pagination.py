"""Unit tests for the provisional pagination mechanism (B05 §3.3). No database."""

from __future__ import annotations

import pytest

from app.shared.pagination import Page, PageRequest, PaginationError


def test_offset_is_zero_based_and_matches_page_and_size() -> None:
    assert PageRequest(page=1, page_size=20, max_page_size=100).offset == 0
    assert PageRequest(page=3, page_size=20, max_page_size=100).offset == 40
    assert PageRequest(page=2, page_size=1, max_page_size=1).offset == 1


def test_page_request_rejects_invalid_values() -> None:
    for kwargs in (
        {"page": 0, "page_size": 10, "max_page_size": 100},
        {"page": -1, "page_size": 10, "max_page_size": 100},
        {"page": 1, "page_size": 0, "max_page_size": 100},
        {"page": 1, "page_size": 101, "max_page_size": 100},
        {"page": 1, "page_size": 10, "max_page_size": 0},
    ):
        with pytest.raises(PaginationError):
            PageRequest(**kwargs)


def test_page_request_rejects_bools_and_non_ints() -> None:
    with pytest.raises(PaginationError):
        PageRequest(page=True, page_size=10, max_page_size=100)  # type: ignore[arg-type]
    with pytest.raises(PaginationError):
        PageRequest(page="1", page_size=10, max_page_size=100)  # type: ignore[arg-type]


def test_total_pages_matches_the_frontend_convention() -> None:
    assert Page(items=(), page=1, page_size=20, total=0).total_pages == 1
    assert Page(items=(), page=1, page_size=20, total=20).total_pages == 1
    assert Page(items=(), page=1, page_size=50, total=101).total_pages == 3


def test_page_of_materializes_items_and_keeps_totals() -> None:
    request = PageRequest(page=2, page_size=2, max_page_size=50)
    page = Page.of(["c", "d"], request=request, total=5)
    assert page.items == ("c", "d")
    assert (page.page, page.page_size, page.total, page.total_pages) == (2, 2, 5, 3)


def test_page_of_rejects_inconsistent_totals() -> None:
    request = PageRequest(page=1, page_size=10, max_page_size=50)
    with pytest.raises(PaginationError):
        Page.of(["a", "b"], request=request, total=1)


def test_page_rejects_more_items_than_page_size_and_negative_totals() -> None:
    with pytest.raises(PaginationError):
        Page(items=("a", "b"), page=1, page_size=1, total=2)
    with pytest.raises(PaginationError):
        Page(items=(), page=1, page_size=10, total=-1)


def test_page_values_are_immutable() -> None:
    page = Page.of(["a"], request=PageRequest(1, 1, 10), total=1)
    with pytest.raises(Exception):
        page.total = 2  # type: ignore[misc]
