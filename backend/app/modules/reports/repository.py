"""Account snapshot counts for reports (V2.0 F05.02/F05.04/F05.05; PROVISIONAL).

Ownership: per ``backend/README.md`` the ``reports`` module (routes, dashboard,
export) is Kimheang's and each module's ``repository.py`` is Ladychka's. This
file is only the query; no service, route, export format or usage/quota
metric (F05.03, Kimheang) is defined here.

**Deliberately "as of now", with no date range.** Time-window reports need
the time zone and day-boundary rule (F05.01), which is not decided. Every
count below is a current total.

Metric dictionary (all scoped to one account; decision ``DEC-24``):

==========================  ===================================================
``documents_active``        documents with ``trashed_at IS NULL``
``documents_trashed``       documents with ``trashed_at IS NOT NULL``
``documents_by_ocr_status`` active documents by the derived A02 §9 status
                            (``result_reader.derive_status_from``); the six
                            keys always present and summing to
                            ``documents_active``
``jobs_by_status``          every OCR job of the account (also those of
                            trashed documents), all five states present
``failed_jobs_by_error``    failed jobs grouped by ``last_error_code``
                            (``"unknown"`` when NULL)
``pages_recognized``        page rows of completed jobs, completing attempt
                            only; **every run counts** (a document OCR'd
                            twice contributes its pages twice)
``attempts_recorded``       attempt rows (started attempts, any outcome)
==========================  ===================================================

**Consistency.** All counts come from ONE SQL statement, so they share one
snapshot even under READ COMMITTED: a job finishing mid-report cannot make
the totals disagree with each other. Purged rows are gone from the counts
(F05.06: no history is kept; retention is open).

Status: AI-drafted under ``DEC-24``; student review pending; metric
definitions await Kimheang/Sokry review.
"""

from __future__ import annotations

from dataclasses import dataclass, field

from sqlalchemy import text
from sqlalchemy.orm import Session

from app.modules.ocr.result_reader import derive_status_from
from app.shared.context import Scope

JOB_STATES = ("pending", "queued", "processing", "completed", "failed")
OCR_STATUSES = ("not_processed", "queued", "processing", "needs_review", "completed", "failed")

_SNAPSHOT_SQL = text(
    """
    WITH latest AS (
        SELECT DISTINCT ON (j.document_id) j.document_id, j.status
        FROM ocr_jobs j
        WHERE j.account_id = :account
        ORDER BY j.document_id, j.created_at DESC, j.id DESC
    )
    SELECT 'documents' AS metric,
           CASE WHEN d.trashed_at IS NULL THEN 'active' ELSE 'trashed' END AS k1,
           NULL AS k2, count(*) AS n
    FROM documents d WHERE d.account_id = :account GROUP BY 2
    UNION ALL
    SELECT 'ocr_status', l.status, d.review_state, count(*)
    FROM documents d LEFT JOIN latest l ON l.document_id = d.id
    WHERE d.account_id = :account AND d.trashed_at IS NULL GROUP BY 2, 3
    UNION ALL
    SELECT 'jobs', j.status, NULL, count(*)
    FROM ocr_jobs j WHERE j.account_id = :account GROUP BY 2
    UNION ALL
    SELECT 'failures', coalesce(j.last_error_code, 'unknown'), NULL, count(*)
    FROM ocr_jobs j WHERE j.account_id = :account AND j.status = 'failed' GROUP BY 2
    UNION ALL
    SELECT 'pages', NULL, NULL, count(*)
    FROM page_results p
    JOIN ocr_jobs j ON j.id = p.job_id AND j.account_id = p.account_id
    WHERE p.account_id = :account AND j.status = 'completed' AND p.attempt_number = j.attempt_count
    UNION ALL
    SELECT 'attempts', NULL, NULL, count(*)
    FROM ocr_job_attempts a WHERE a.account_id = :account
    """
)


@dataclass(frozen=True)
class AccountSnapshot:
    documents_active: int = 0
    documents_trashed: int = 0
    documents_by_ocr_status: dict[str, int] = field(default_factory=dict)
    jobs_by_status: dict[str, int] = field(default_factory=dict)
    failed_jobs_by_error: dict[str, int] = field(default_factory=dict)
    pages_recognized: int = 0
    attempts_recorded: int = 0


class ReportRepository:
    """Read-only aggregate queries on the caller's session."""

    def __init__(self, session: Session) -> None:
        self._session = session

    def account_snapshot(self, scope: Scope) -> AccountSnapshot:
        documents = {"active": 0, "trashed": 0}
        by_status = dict.fromkeys(OCR_STATUSES, 0)
        jobs = dict.fromkeys(JOB_STATES, 0)
        failures: dict[str, int] = {}
        pages = attempts = 0
        for metric, k1, k2, n in self._session.execute(
            _SNAPSHOT_SQL, {"account": scope.account_id}
        ).all():
            if metric == "documents":
                documents[k1] = n
            elif metric == "ocr_status":
                by_status[derive_status_from(k1, k2)] += n
            elif metric == "jobs":
                jobs[k1] = n  # an unknown state would add a key, never vanish
            elif metric == "failures":
                failures[k1] = n
            elif metric == "pages":
                pages = n
            elif metric == "attempts":
                attempts = n
        return AccountSnapshot(
            documents_active=documents["active"],
            documents_trashed=documents["trashed"],
            documents_by_ocr_status=by_status,
            jobs_by_status=jobs,
            failed_jobs_by_error=dict(sorted(failures.items())),
            pages_recognized=pages,
            attempts_recorded=attempts,
        )
