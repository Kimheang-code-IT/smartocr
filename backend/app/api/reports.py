"""Dashboard, reports and recent activity: ``/api/v1/reports`` (DEC-33)."""

from __future__ import annotations

from datetime import date
from typing import Annotated

from fastapi import APIRouter, Query

from app.api.deps import ServicesDep, Who

router = APIRouter(prefix="/reports", tags=["reports"])


def _categories(counts: dict[str, int]) -> list[dict]:
    return [{"category": category, "count": number} for category, number in counts.items()]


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
        "from": data.first,
        "to": data.last,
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
        "by_category": _categories(data.categories),
        "processing_times_ms": durations[-200:],
    }


@router.get("/dashboard")
def dashboard(who: Who, services: ServicesDep) -> dict:
    data = services.reports.dashboard(who)
    return {**data.counts, "by_category": _categories(data.categories)}


@router.get("/activity")
def activity(
    who: Who, services: ServicesDep, limit: Annotated[int, Query(ge=1, le=100)] = 12
) -> list[dict]:
    return [
        {
            "id": item.id,
            "at": item.at,
            "type": item.type,
            "message": item.message,
            "document_id": item.document_id,
        }
        for item in services.reports.activity(who, limit)
    ]
