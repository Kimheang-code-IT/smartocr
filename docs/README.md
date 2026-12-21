# SmartOCR — Documentation Index

**Status:** Planned design and academic management documentation; not evidence of deployed software.
**Project:** AUB/FST Group 11 — SmartOCR multilingual document OCR
**Start here:** [Repository README](../README.md) → [Agent rules](../AGENTS.md) → [Current State](07-agent/CURRENT_STATE.md)

## Google Docs and Eraser submission package
- [Thesis Google Docs register](08-thesis/GOOGLE_DOCS_REGISTER.md) — editable master thesis, proposal, SRS, SDD, test plan, manuals and submission logbook.
- [Eraser diagram register](02-architecture/ERASER_DIAGRAMS.md) — architecture, OCR workflow, ERD and secure submission sequence.
- [Google Drive thesis folder](https://drive.google.com/drive/folders/10yZrg5wVVEpaezD7Ux7J9rsjiB6iHkpX) — supporting working documents (master original doc may remain outside folder).
- [Eraser thesis architecture workspace](https://app.eraser.io/workspace/h1FVCoCQXDctHBC8dYp4) — restricted link access; explicit workspace permission required.

## 01 — Project and requirements
| File | Purpose | Owner |
|---|---|---|
| [Project Overview](01-project/PROJECT_OVERVIEW.md) | Context, goals, users, scope, open questions | Sokry |
| [Requirements](01-project/REQUIREMENTS.md) | FR IDs, acceptance rules, status, validation | All / Sokry coordinates |
| [Roadmap](01-project/ROADMAP.md) | University 20-week lifecycle, demos, dependencies | Sokry |
| [Team Roles](01-project/TEAM_ROLES.md) | Work ownership and review boundaries | Sokry |
| [Decisions Register](01-project/DECISIONS.md) | Approved engineering decisions (AD), blocked proposals and open decisions | Kimheang |

## 02 — Architecture
| File | Purpose | Owner |
|---|---|---|
| [System Architecture](02-architecture/SYSTEM_ARCHITECTURE.md) | Architecture and data flow | Kimheang |
| [Database Design](02-architecture/DATABASE_DESIGN.md) | 3NF candidate schema, indexes, migrations | Vongvechika |
| [API Design](02-architecture/API_DESIGN.md) | FastAPI contracts, validation and error models | Kimheang |
| [OCR Pipeline](02-architecture/OCR_PIPELINE.md) | Queue, inference, model results, failures | Kimheang + Vongvechika |

## 03 — Development
| File | Purpose | Owner |
|---|---|---|
| [Development Setup](03-development/DEVELOPMENT_SETUP.md) | Local setup and environment verification | Kimheang |
| [Coding Standards](03-development/CODING_STANDARDS.md) | Code boundaries, practices, reviews | Kimheang |
| [Module Specifications](03-development/MODULE_SPECIFICATIONS.md) | Behavior, errors and acceptance cases per module | All |
| [Git Workflow](03-development/GIT_WORKFLOW.md) | Branches, PRs, reviews and CI expectations | Kimheang |

## 04 — Security
| File | Purpose | Owner |
|---|---|---|
| [Security Design](04-security/SECURITY_DESIGN.md) | Trust boundaries, threats and controls | Kimheang |
| [API Security](04-security/API_SECURITY.md) | OIDC, RBAC, API keys, limits and access tests | Kimheang |

## 05 — DevOps
| File | Purpose | Owner |
|---|---|---|
| [Deployment](05-devops/DEPLOYMENT.md) | Staging/prod release and rollback plan | Kimheang |
| [Environment](05-devops/ENVIRONMENT.md) | Config and secret inventory | Kimheang |
| [Backup & Recovery](05-devops/BACKUP_RECOVERY.md) | Postgres/R2 recovery procedure | Kimheang + Vongvechika |

## 06 — Testing and evaluation
| File | Purpose | Owner |
|---|---|---|
| [Test Strategy](06-testing/TEST_STRATEGY.md) | Unit/API/security/UAT cases and quality gates | All |
| [OCR Evaluation](06-testing/OCR_EVALUATION.md) | Khmer/English CER/WER and field metrics | All |

## 07 — Agent operations
| File | Purpose | Owner |
|---|---|---|
| [Agent Workflow](07-agent/AGENT_WORKFLOW.md) | Approved agent review/debug routine | Kimheang |
| [Agent Handoff](07-agent/AGENT_HANDOFF.md) | End-of-session checklist and evidence | Kimheang |
| [Current State](07-agent/CURRENT_STATE.md) | Facts verified versus proposals | All |

## 08 — Academic thesis
| File | Purpose | Owner |
|---|---|---|
| [Research Plan](08-thesis/RESEARCH_PLAN.md) | Objectives, baselines, methodology, data ethics | Sokry + All |
| [Thesis Guidelines](08-thesis/THESIS_GUIDELINES.md) | FST timeline and unresolved citation/chapter style | Sokry |
| [Weekly Logbook](08-thesis/WEEKLY_LOGBOOK.md) | Progress, individual evidence and supervisor notes | Sokry |
| [Deliverables](08-thesis/DELIVERABLES.md) | Defense and final submission checklist | Sokry |

## Existing guides retained
- [Existing detailed requirements baseline](SMARTOCR_REQUIREMENTS.md) — FR-01–FR-13 and provisional decisions
- [Existing backend workstreams](BACKEND_WORKSTREAMS.md) — GitHub issues #49–#58 and ownership
- [Existing GitHub MCP handoff](MCP_AGENT_HANDOFF.md) — original agent session brief
- [Existing project management](PROJECT_MANAGEMENT.md) — original phase/issue coordination
- [GitHub Projects setup](../project-management/README.md) — CLI and project access instructions
- [Contributing](../CONTRIBUTING.md) — human contributor rules
- [GitHub task board/issue backlog](https://github.com/Kimheang-code-IT/smartocr/issues) — actual task status, which may change

## Source-of-truth policy
1. Approved individual requirement records: `01-project/REQUIREMENTS.md`; provisional detail: `SMARTOCR_REQUIREMENTS.md`.
2. Project decisions: relevant architecture/security document plus linked PR and supervisor sign-off where academic.
3. Ownership: `01-project/TEAM_ROLES.md`.
4. Live implementation: inspect actual code/tests/PRs. `07-agent/CURRENT_STATE.md` is only a dated snapshot.
5. Progress: GitHub Issues/PR evidence, not stale statistics in documentation.
6. University academic formatting: supervisor's approved instruction overrides unresolved proposal conflicts.

**Academic AI restriction:** All three students retain authorship and technical understanding. Per provided FST guidance, AI may assist debugging and grammar, but must not generate entire project or full thesis.

## Console completion proposal (2026-12-21)
- [System completion plan](01-project/CONSOLE_COMPLETION_PLAN.md) — FR traceability and delivery order.
- [Console UI specification](03-development/CONSOLE_UI_SPEC.md) — navigation and OCR workspace.
- [Integration review](02-architecture/CONSOLE_INTEGRATION_REVIEW.md) — API, data, inference, security and deployment.
- [Acceptance checklist](06-testing/CONSOLE_ACCEPTANCE.md) — test and evidence gates.
- [Reusable review prompt](07-agent/CONSOLE_REVIEW_PROMPT.md) — policy-compliant AI review workflow.

These are proposed supplements, not approved requirements or implementation evidence.
