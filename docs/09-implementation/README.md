# SmartOCR — Implementation Records

**Status:** Personal working area for Un Vongvechika (@Ladychka). Proposed, not team-approved.
**Created:** 2026-12-03 (A01, authorized by the personal workspace policy).
**Scope:** Durable engineering records for backend work (PostgreSQL, SQLAlchemy/Alembic, services/repositories, R2 storage adapter, OCR worker, query/report feeds, DB/worker tests).

## Why this directory exists

The shared repository documents **design intent** (`01-project`, `02-architecture`, `04-security`, `06-testing`) but has no place for **implementation records**: what was built, why, how it was verified, and what remains unproven. This directory holds that evidence for the work owned by Vongvechika. It reuses the shared documents by reference and does not duplicate them.

## Layout

```text
docs/09-implementation/
├── README.md          # this file: purpose, conventions, status vocabulary
├── PROGRESS.md        # persistent roadmap progress register (resume point)
├── TEMPLATE.md        # implementation record / ADR / bug record templates
├── THESIS_CAPTURE.md  # what each task must save for the thesis book, and where it already is
├── backend/           # backend implementation records and audits
├── development-logs/  # dated session logs (what happened, what was verified)
├── traceability/      # blocker/decision register, requirement→code→test mapping
├── evidence-index/    # index of test runs, commands and their results (link, not copy)
└── handoffs/          # student/team handoffs for review (Kimheang, Sokry)
```

Directories are created only when they contain a real record. Do not create empty placeholder files.

## Relationship to shared documentation

| Shared document | Reused for |
|---|---|
| `docs/01-project/REQUIREMENTS.md` (FR-01–FR-13) | Requirement identifiers and acceptance expectations |
| `docs/02-architecture/` | Architecture, API, OCR pipeline, candidate database design |
| `docs/04-security/API_SECURITY.md` | Security controls and mandatory negative tests |
| `docs/06-testing/TEST_STRATEGY.md` | Test-case format, quality gates |
| `docs/07-agent/CURRENT_STATE.md` | Dated verified-vs-unverified baseline |

Rules:

- Shared documents remain owned by their listed owners. **Do not edit them from here.** Propose changes via a handoff record and a reviewed PR.
- `smartocr/AGENTS.md` is teammate-owned and is never modified by this workstream.
- Anything in this directory is a **working record**, not an approved requirement or a thesis source.

## Status vocabulary

Keep the three axes separate; never promote without evidence.

- **Design:** Proposed / Approved / Rejected / Deferred / Superseded
- **Implementation:** Not started / In progress / Implemented / Blocked
- **Verification:** Not run / Partial / Failed / Passed for stated tests / Verified against stated acceptance criteria
- **Documentation/review:** Pending / Updated / Reviewed (actual reviewer + date)

## Conventions

- Every record cites a source: a file path with line numbers, a command and its output, or an explicit `TBD`.
- Never record a test as passed without the command, the environment and the observed result.
- Never record GitHub issue/PR status that was not read directly; mark it `UNVERIFIED` and say why.
- Record AI assistance and the human review state honestly.
