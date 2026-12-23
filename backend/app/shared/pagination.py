"""Bounded pagination value objects (B05 plan §3.3, PROVISIONAL).

Mechanism only. The page-size **bound** is unapproved (A02 Q6 area), so it is a
required caller argument and no default exists. The shape matches the plan
(``PageRequest(page, page_size)``; ``Page`` exposes
``items, page, page_size, total, total_pages``) and the delivered frontend's
``totalPages = max(1, ceil(total / pageSize))`` convention
(``frontend/lib/mock/db.ts:433``). Page-number clamping is deliberately NOT
done here: a repository applies the offset and returns the rows it finds.

Status: provisional mechanism, AI-assisted under the owner's 2026-12-09
delegation; unreviewed; `B-05` (contract review) open.
"""

from __future__ import annotations

from collections.abc import Iterable
from dataclasses import dataclass
from math import ceil
from typing import Generic, TypeVar

T = TypeVar("T")


class PaginationError(ValueError):
    """A pagination value violates the mechanism's invariants."""


@dataclass(frozen=True, slots=True)
class PageRequest:
    """A validated page request with the caller's maximum page size.

    ``max_page_size`` is policy and therefore required: this module ships no
    default and no approved limit. ``page`` is 1-based.
    """

    page: int
    page_size: int
    max_page_size: int

    def __post_init__(self) -> None:
        for name, value in (
            ("page", self.page),
            ("page_size", self.page_size),
            ("max_page_size", self.max_page_size),
        ):
            # bool is an int subclass; True/False are not page numbers.
            if isinstance(value, bool) or not isinstance(value, int):
                raise PaginationError(f"{name} must be an int, got {type(value).__name__}")
        if self.max_page_size < 1:
            raise PaginationError("max_page_size must be >= 1")
        if self.page < 1:
            raise PaginationError("page is 1-based and must be >= 1")
        if self.page_size < 1:
            raise PaginationError("page_size must be >= 1")
        if self.page_size > self.max_page_size:
            raise PaginationError(
                f"page_size {self.page_size} exceeds the caller-supplied maximum "
                f"{self.max_page_size}"
            )

    @property
    def offset(self) -> int:
        """Zero-based row offset for SQL ``OFFSET`` / list slicing."""
        return (self.page - 1) * self.page_size


@dataclass(frozen=True, slots=True)
class Page(Generic[T]):
    """One page of results plus the totals the API layer needs."""

    items: tuple[T, ...]
    page: int
    page_size: int
    total: int

    def __post_init__(self) -> None:
        if self.page < 1:
            raise PaginationError("page is 1-based and must be >= 1")
        if self.page_size < 1:
            raise PaginationError("page_size must be >= 1")
        if self.total < 0:
            raise PaginationError("total must be >= 0")
        if len(self.items) > self.page_size:
            raise PaginationError("a page cannot contain more items than its page_size")

    @property
    def total_pages(self) -> int:
        """Total pages, at least 1 — mirrors the delivered frontend convention."""
        return max(1, ceil(self.total / self.page_size))

    @classmethod
    def of(
        cls,
        items: Iterable[T],
        *,
        request: PageRequest,
        total: int,
    ) -> "Page[T]":
        """Build a page from an already-sliced result set.

        ``total`` is the unpaginated row count (a separate ``COUNT`` query in a
        repository). It may not be smaller than the number of rows returned.
        """
        materialized = tuple(items)
        if total < len(materialized):
            raise PaginationError("total cannot be smaller than the number of returned items")
        return cls(
            items=materialized,
            page=request.page,
            page_size=request.page_size,
            total=total,
        )
