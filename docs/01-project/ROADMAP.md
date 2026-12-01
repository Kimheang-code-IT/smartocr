# SmartOCR — Academic Roadmap (20 Weeks)

**Status:** University-relative timetable; no confirmed calendar start date
**Owner:** Seab Sokry
**Reference:** Existing university FST guidance summarized in [project management](../PROJECT_MANAGEMENT.md); review actual supervisor instructions before scheduling.

| Phase | Weeks | Required outcome | Tracking issue |
|---|---|---|---|
| P1 | 1–2 | Team eligibility, FST-01 proposal, supervisor confirmation | #1 |
| P2 | 3–5 | 8–15 page proposal, benchmark ≥3 solutions, Gantt/WBS and defense | #2 |
| P3 | 6–8 | SRS, UML/use cases, schema/3NF/ERD, UI prototype and SDD | #3 |
| P4 | 9–16 | Student-developed system; Week 11 **≥60% core-feature** demo | #4 |
| P5 | 17–18 | Unit/integration/security tests; 8–10 UAT participants, SUS and report | #5 |
| P6 | 17–19 | Student-authored thesis and revisions, similarity below 20% | #6 |
| P7 | 20 | Final defense, live demo, code review and submissions | #7 |

## Engineering sequence
W6–8 approve data models, API contracts, threat model, OCR test plan.
W9–10 backend & frontend foundations, DB migrations, OIDC design, R2 and GPU baseline.
W11 demo upload → queued OCR → text/result preview → authorized review, and document the feature-completion calculation.
W12–13 multipage OCR, search, history, data extraction.
W14–15 reporting, exports, developer OCR API, quotas and security.
W16 integration and staging verification.
W17–18 testing and defect closure; documentation and research analysis continue.

## Sprint routine
Weekly: prioritize ≤ realistic capacity per member; assign one accountable owner per task; record blocker and dependencies; demo actual progress and update logbook. Use GitHub Issues and PR evidence, not just percentages.

## Schedule unknowns
Record actual academic start/end dates, holiday breaks, supervisor checkpoint dates and approved feature scope before entering GitHub Projects calendar fields. Avoid treating these relative weeks as dated commitments.

[Project tasks](https://github.com/Kimheang-code-IT/smartocr/issues) · [Weekly logbook](../08-thesis/WEEKLY_LOGBOOK.md)
