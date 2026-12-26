"""Numbers for the dashboard, the reports and the activity list (DEC-33).

Everything is counted from the tables at the moment of the request; no number is
estimated. OCR accuracy is not here, because nothing has measured it. Days are UTC
days, like in the frontend.
"""

from __future__ import annotations

import uuid
from collections.abc import Callable
from dataclasses import dataclass
from datetime import date, datetime
from typing import Any

from sqlalchemy import text
from sqlalchemy.orm import Session

from app.db.uow import UnitOfWork
from app.modules.auth.context import SignedIn
from app.shared.authorization import Authorizer
from app.shared.errors import ValidationFailed
from app.shared.pagination import Page, PageRequest

CATEGORIES = ("invoice", "receipt", "form", "report", "other")
MAX_DAYS = 366

#: Every job with its user-facing status (the rule of ``derive_status_from``): only
#: the newest job of a document can be waiting for review.
JOBS_WITH_STATUS = """
    SELECT j.id, j.document_id, d.name AS document_name, d.owner_user_id, d.page_count,
           j.created_at, j.finished_at, j.started_at,
           (j.created_at AT TIME ZONE 'UTC')::date AS day,
           CASE WHEN j.status = 'pending' THEN 'queued'
                WHEN j.status = 'completed' AND d.review_state = 'pending' AND NOT EXISTS (
                    SELECT 1 FROM ocr_jobs n WHERE n.document_id = j.document_id
                       AND (n.created_at, n.id) > (j.created_at, j.id)) THEN 'needs_review'
                ELSE j.status END AS status
    FROM ocr_jobs j JOIN documents d ON d.id = j.document_id
"""

_DASHBOARD = text(
    f"""
    WITH jobs AS ({JOBS_WITH_STATUS} WHERE j.account_id = :account)
    SELECT
      (SELECT count(*) FROM documents WHERE account_id = :account AND trashed_at IS NULL) AS files,
      (SELECT count(*) FROM folders WHERE account_id = :account AND trashed_at IS NULL) AS folders,
      (SELECT count(*) FROM jobs WHERE status = 'completed') AS completed,
      (SELECT count(*) FROM jobs JOIN documents d ON d.id = jobs.document_id
        WHERE jobs.status = 'needs_review' AND d.trashed_at IS NULL) AS needs_review,
      (SELECT count(*) FROM jobs WHERE status = 'failed') AS failed,
      (SELECT count(*) FROM jobs WHERE status IN ('queued', 'processing')) AS in_flight,
      (SELECT count(*) FROM usage_events WHERE account_id = :account) AS api_requests
    """
)

_BY_DAY = text(
    f"""
    WITH jobs AS ({JOBS_WITH_STATUS} WHERE j.account_id = :account)
    SELECT days.day::date AS day, count(jobs.id) AS submitted,
           count(*) FILTER (WHERE jobs.status = 'completed') AS completed,
           count(*) FILTER (WHERE jobs.status = 'needs_review') AS needs_review,
           count(*) FILTER (WHERE jobs.status = 'failed') AS failed
    FROM generate_series(CAST(:first AS date), CAST(:last AS date), interval '1 day') AS days(day)
    LEFT JOIN jobs ON jobs.day = days.day::date
    GROUP BY days.day ORDER BY days.day
    """
)

_DURATIONS = text(
    """
    SELECT round(extract(epoch FROM finished_at - started_at) * 1000)::bigint
    FROM ocr_jobs
    WHERE account_id = :account AND status = 'completed'
      AND (created_at AT TIME ZONE 'UTC')::date BETWEEN :first AND :last
    ORDER BY created_at
    """
)

_CATEGORIES = text(
    """
    SELECT coalesce(category, 'other') AS category, count(*) AS n
    FROM documents
    WHERE account_id = :account
      AND (CAST(:first AS date) IS NULL
           OR (created_at AT TIME ZONE 'UTC')::date BETWEEN CAST(:first AS date) AND CAST(:last AS date))
      AND (CAST(:first AS date) IS NOT NULL OR trashed_at IS NULL)
    GROUP BY 1
    """
)

_ACTIVITY = text(
    """
    SELECT id, at, activity_type AS type, details AS message,
           CASE WHEN target_type = 'Document' THEN target_id END AS document_id
    FROM audit_events WHERE account_id = :account AND activity_type IS NOT NULL
    UNION ALL
    SELECT j.id, j.finished_at, CASE WHEN j.status = 'failed' THEN 'ocr_failed' ELSE 'ocr_completed' END,
           CASE WHEN j.status = 'failed' THEN 'OCR failed for ' ELSE 'OCR finished for ' END || d.name, d.id
    FROM ocr_jobs j JOIN documents d ON d.id = j.document_id
    WHERE j.account_id = :account AND j.status IN ('completed', 'failed') AND j.finished_at IS NOT NULL
    ORDER BY at DESC, id LIMIT :limit OFFSET :offset
    """
)

_ACTIVITY_COUNT = text(
    """
    SELECT (SELECT count(*) FROM audit_events WHERE account_id = :account AND activity_type IS NOT NULL)
         + (SELECT count(*) FROM ocr_jobs WHERE account_id = :account AND status IN ('completed', 'failed')
             AND finished_at IS NOT NULL)
    """
)


@dataclass(frozen=True, slots=True)
class Dashboard:
    counts: dict[str, int]
    categories: dict[str, int]


@dataclass(frozen=True, slots=True)
class Report:
    first: date
    last: date
    documents: int
    days: list[dict[str, Any]]
    categories: dict[str, int]
    durations_ms: list[int]


@dataclass(frozen=True, slots=True)
class Activity:
    id: uuid.UUID
    at: datetime
    type: str
    message: str
    document_id: uuid.UUID | None


class ReportService:
    def __init__(self, *, uow_factory: Callable[[], UnitOfWork], authorizer: Authorizer) -> None:
        self._uow_factory = uow_factory
        self._authorizer = authorizer

    def dashboard(self, who: SignedIn) -> Dashboard:
        account = self._allow(who)
        with self._uow_factory() as uow:
            row = uow.session.execute(_DASHBOARD, {"account": account}).mappings().one()
            return Dashboard(dict(row), _categories(uow.session, account, None, None))

    def report(self, who: SignedIn, first: date, last: date) -> Report:
        account = self._allow(who)
        if not 0 <= (last - first).days < MAX_DAYS:
            raise ValidationFailed(
                f"Choose a period of at most {MAX_DAYS} days.", details={"field": "to"}
            )
        values = {"account": account, "first": first, "last": last}
        with self._uow_factory() as uow:
            session = uow.session
            categories = _categories(session, account, first, last)
            return Report(
                first=first,
                last=last,
                documents=sum(categories.values()),
                days=[dict(row) for row in session.execute(_BY_DAY, values).mappings()],
                categories=categories,
                durations_ms=list(session.scalars(_DURATIONS, values)),
            )

    def activity(self, who: SignedIn, page: PageRequest) -> Page[Activity]:
        """Newest first."""
        account = self._allow(who)
        with self._uow_factory() as uow:
            total = uow.session.scalar(_ACTIVITY_COUNT, {"account": account})
            values = {"account": account, "limit": page.page_size, "offset": page.offset}
            rows = uow.session.execute(_ACTIVITY, values).mappings().all()
            return Page.of((Activity(**row) for row in rows), request=page, total=total)

    def _allow(self, who: SignedIn) -> uuid.UUID:
        actor = who.actor()
        self._authorizer.authorize(actor, "reports.view")
        return actor.account_id


def _categories(
    session: Session, account: uuid.UUID, first: date | None, last: date | None
) -> dict[str, int]:
    counts = dict.fromkeys(CATEGORIES, 0)
    for category, number in session.execute(_CATEGORIES, {"account": account, "first": first, "last": last}):
        # An unknown category is counted as "other", never dropped.
        counts[category if category in counts else "other"] += number
    return counts
