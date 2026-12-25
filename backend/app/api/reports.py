"""Dashboard, reports and recent activity: ``/api/v1/reports`` and ``/api/v1/activity``."""

from __future__ import annotations

from datetime import date
from typing import Annotated

from fastapi import APIRouter, Query

from app.api.deps import Paging, ServicesDep, Who, page_body, present
from app.modules.reports.service import Activity

router = APIRouter(prefix="/reports", tags=["reports"])
activity = APIRouter(prefix="/activity", tags=["reports"])


def _categories(counts: dict[str, int], unit: str) -> list[dict]:
    return [{"category": category, unit: number} for category, number in counts.items()]


@router.get("")
def report(
    who: Who,
    services: ServicesDep,
    first: Annotated[date, Query(alias="from")],
    last: Annotated[date, Query(alias="to")],
) -> dict:
    data = services.reports.report(who, first, last)
    total = {
        name: sum(day[name] for day in data.days) for name in ("submitted", "completed", "needs_review", "failed")
    }
    recognized = total["completed"] + total["needs_review"]  # the text exists, reviewed or not
    durations = data.durations_ms
    return {
        "range": {"from": data.first, "to": data.last},
        "totals": {
            "documents": data.documents,
            "jobs_submitted": total["submitted"],
            "jobs_completed": total["completed"],
            "jobs_failed": total["failed"],
            "needs_review": total["needs_review"],
            "completion_rate": round(100 * recognized / total["submitted"]) if total["submitted"] else 0,
            "avg_processing_ms": round(sum(durations) / len(durations)) if durations else 0,
        },
        "by_day": [{"date": day.pop("day"), **day} for day in data.days],
        "by_category": _categories(data.categories, "documents"),
        "processing_time_sample_ms": durations[-200:],
        "caption": "Counted from this workspace's documents and OCR jobs. Days are UTC.",
    }


@router.get("/dashboard")
def dashboard(who: Who, services: ServicesDep) -> dict:
    data = services.reports.dashboard(who)
    counts = data.counts
    return {
        "total_files": counts["files"],
        "total_folders": counts["folders"],
        "completed_jobs": counts["completed"],
        "needs_review": counts["needs_review"],
        "failed_jobs": counts["failed"],
        "processing_now": counts["in_flight"],
        "api_requests_sample": counts["api_requests"],
        "category_counts": _categories(data.categories, "count"),
        "accuracy": {"label": "Not evaluated", "detail": "OCR accuracy has not been measured yet."},
    }


def activity_body(item: Activity) -> dict:
    return present(
        {"id": item.id, "at": item.at, "type": item.type, "message": item.message, "document_id": item.document_id}
    )


@activity.get("")
def list_activity(who: Who, page: Paging, services: ServicesDep) -> dict:
    return page_body(services.reports.activity(who, page), activity_body)
