"""Counts for the platform administration portal (DEC-33).

Platform administrators never see document contents (approved decision AD-19). File
names can already tell a lot, so a failed job is shown with a short id instead.
"""

from __future__ import annotations

from collections.abc import Callable
from typing import Any

from sqlalchemy import text

from app.db.uow import UnitOfWork
from app.modules.auth.context import SignedIn
from app.modules.users.platform_service import require_platform_admin
from app.shared.pagination import Page, PageRequest

OVERVIEW_DAYS = 14
RECENT_FAILURES = 10

_TOTALS = text(
    """
    SELECT
      (SELECT count(*) FROM users WHERE deleted_at IS NULL) AS users,
      (SELECT count(*) FROM users WHERE deleted_at IS NULL AND NOT disabled) AS active_users,
      (SELECT count(*) FROM users WHERE deleted_at IS NULL AND platform_role IS NOT NULL) AS admins,
      (SELECT count(*) FROM accounts) AS workspaces,
      (SELECT count(*) FROM documents WHERE trashed_at IS NULL) AS documents,
      (SELECT coalesce(sum(size_bytes), 0)::bigint FROM documents WHERE trashed_at IS NULL) AS storage_bytes,
      (SELECT count(*) FROM usage_events) AS api_requests,
      (SELECT count(*) FROM usage_events WHERE response_status >= 400) AS api_errors
    """
)
_JOBS = text(
    """
    SELECT count(*) AS total,
           count(*) FILTER (WHERE status = 'completed') AS completed,
           count(*) FILTER (WHERE status = 'failed') AS failed,
           count(*) FILTER (WHERE status IN ('pending', 'queued')) AS queued,
           count(*) FILTER (WHERE status = 'processing') AS processing,
           (SELECT count(*) FROM page_results p JOIN ocr_jobs j ON j.id = p.job_id
             WHERE j.status = 'completed' AND p.attempt_number = j.attempt_count) AS pages
    FROM ocr_jobs
    """
)
_JOBS_BY_DAY = text(
    """
    SELECT days.day::date AS date,
           count(j.id) FILTER (WHERE j.status = 'completed') AS completed,
           count(j.id) FILTER (WHERE j.status = 'failed') AS failed,
           coalesce(sum(p.pages) FILTER (WHERE j.status = 'completed'), 0)::int AS pages
    FROM generate_series((now() AT TIME ZONE 'UTC')::date - CAST(:days AS int) + 1,
                         (now() AT TIME ZONE 'UTC')::date, interval '1 day') AS days(day)
    LEFT JOIN ocr_jobs j ON (j.created_at AT TIME ZONE 'UTC')::date = days.day::date
    LEFT JOIN LATERAL (
        SELECT count(*) AS pages FROM page_results r
        WHERE r.job_id = j.id AND r.attempt_number = j.attempt_count
    ) p ON true
    GROUP BY days.day ORDER BY days.day
    """
)
_WORKSPACES = text(
    """
    SELECT a.id, a.name, a.created_at,
      (SELECT count(*) FROM memberships m WHERE m.account_id = a.id AND m.status = 'active') AS member_count,
      (SELECT count(*) FROM documents d WHERE d.account_id = a.id AND d.trashed_at IS NULL) AS documents,
      (SELECT coalesce(sum(d.size_bytes), 0)::bigint FROM documents d
        WHERE d.account_id = a.id AND d.trashed_at IS NULL) AS storage_bytes,
      (SELECT count(*) FROM ocr_jobs j WHERE j.account_id = a.id) AS ocr_jobs,
      (SELECT coalesce(json_agg(json_build_object('id', u.id, 'name', u.display_name, 'email', u.email)
                                ORDER BY u.email), '[]')
         FROM memberships m JOIN roles r ON r.id = m.role_id JOIN users u ON u.id = m.user_id
        WHERE m.account_id = a.id AND r.key = 'owner' AND m.status = 'active') AS owners
    FROM accounts a ORDER BY a.created_at, a.id LIMIT :limit OFFSET :offset
    """
)
_USAGE_BY_USER = text(
    """
    SELECT u.id AS user_id, u.display_name AS name, u.email,
      (SELECT count(*) FROM documents d WHERE d.owner_user_id = u.id AND d.trashed_at IS NULL) AS documents,
      (SELECT coalesce(sum(d.size_bytes), 0)::bigint FROM documents d
        WHERE d.owner_user_id = u.id AND d.trashed_at IS NULL) AS storage_bytes,
      (SELECT count(*) FROM ocr_jobs j JOIN documents d ON d.id = j.document_id
        WHERE d.owner_user_id = u.id) AS ocr_jobs,
      (SELECT count(*) FROM page_results p JOIN ocr_jobs j ON j.id = p.job_id
         JOIN documents d ON d.id = j.document_id
        WHERE d.owner_user_id = u.id AND j.status = 'completed' AND p.attempt_number = j.attempt_count) AS pages
    FROM users u WHERE u.deleted_at IS NULL
    ORDER BY ocr_jobs DESC, documents DESC, u.email LIMIT 100
    """
)
_FAILURES = text(
    """
    SELECT id AS job_id, document_id, finished_at AS at, last_error_code AS error_code
    FROM ocr_jobs WHERE status = 'failed' ORDER BY finished_at DESC NULLS LAST, id LIMIT :limit
    """
)


class PlatformStatsService:
    def __init__(self, *, uow_factory: Callable[[], UnitOfWork]) -> None:
        self._uow_factory = uow_factory

    def overview(self, who: SignedIn) -> dict[str, Any]:
        totals, jobs, days = self._read(who, (_TOTALS, {}), (_JOBS, {}), (_JOBS_BY_DAY, {"days": OVERVIEW_DAYS}))
        return {"totals": totals[0], "jobs": jobs[0], "days": days}

    def usage(self, who: SignedIn, days: int) -> dict[str, Any]:
        totals, by_day, by_user = self._read(who, (_TOTALS, {}), (_JOBS_BY_DAY, {"days": days}), (_USAGE_BY_USER, {}))
        return {"totals": totals[0], "days": by_day, "users": by_user}

    def health(self, who: SignedIn) -> dict[str, Any]:
        totals, jobs, failures = self._read(who, (_TOTALS, {}), (_JOBS, {}), (_FAILURES, {"limit": RECENT_FAILURES}))
        return {"totals": totals[0], "jobs": jobs[0], "failures": failures}

    def workspaces(self, who: SignedIn, page: PageRequest) -> Page[dict[str, Any]]:
        totals, rows = self._read(
            who, (_TOTALS, {}), (_WORKSPACES, {"limit": page.page_size, "offset": page.offset})
        )
        return Page.of(rows, request=page, total=totals[0]["workspaces"])

    def _read(self, who: SignedIn, *queries) -> list[list[dict[str, Any]]]:
        require_platform_admin(who)
        with self._uow_factory() as uow:
            return [
                [dict(row) for row in uow.session.execute(query, values).mappings()] for query, values in queries
            ]
