# SmartOCR — Project Overview

**Status:** Proposed project brief; supervisor approval pending
**Owner:** Seab Sokry (documentation coordinator)
**Group:** 11 — AUB Faculty of Science and Technology
**Thesis title:** Design and Development of an AI-Powered Multilingual Document Processing and Management System Using Optical Character Recognition (OCR)

## Problem
Manual extraction from Khmer/English invoices, receipts and forms is time-consuming and error-prone. SmartOCR proposes a document workflow for extraction, review, storage and authorized reuse. No claimed accuracy or user-demand finding is verified until the team conducts research.

## Goals
1. Measure Khmer and English OCR quality using approved, held-out examples.
2. Support secure document upload, asynchronous extraction, preview and manual corrections.
3. Organize searchable documents and extracted structured fields with proper access control.
4. Provide usable reporting and optional developer-facing OCR API.
5. Demonstrate original implementation, evaluation and maintainable architecture for defense.

## Users and scope
- **User:** uploads, manages and corrects only authorized documents.
- **Admin:** manages authorized users, permissions and system activity.
- **Developer:** manages API keys and usage within an authorized account.
- **Supervisor/panel:** reviews methodology, artifacts and individual contributions.

## Proposed core workflow
Upload → validation → private storage → OCR job → GPU inference → persisted result → user review/correction → search/export.

## Proposed technology
Next.js / TypeScript / Tailwind / shadcn/ui; Python FastAPI; PostgreSQL and migrations; Cloudflare R2; dots.mOCR + vLLM on Vast.ai; Docker Compose and GitHub Actions; Hostinger VPS with Nginx/TLS; OAuth 2.0/OIDC and RBAC.

## Boundaries
- Backend API & security, frontend, inference infrastructure and DevOps: **Moeng Kimheang**.
- Domain services, DB, migrations, R2 storage internals and workers: **Un Vongvechika**.
- Student-authored SRS/SDD, research and thesis coordination: **Seab Sokry**.
- Research, testing and defense: all three.

## Unknowns
Model Khmer performance, real hosting costs, provider configuration, release dates, implementation status, consented dataset, precise MVP scope and university formatting discrepancies all require verification.

## Links
[Requirements](../01-project/REQUIREMENTS.md) · [Architecture](../02-architecture/SYSTEM_ARCHITECTURE.md) · [Roadmap](ROADMAP.md) · [GitHub issues](https://github.com/Kimheang-code-IT/smartocr/issues)
