# SmartOCR — Client console UI proposal

Status: Proposed; team review required. OpenCode Console is a visual reference only; use original SmartOCR branding. Preserve existing Next.js/TypeScript/Tailwind/shadcn components and centralized typed adapters. Do not treat mock authentication or fixtures as production data.

## Navigation (Approved 2026-12-21 — [DECISIONS](../01-project/DECISIONS.md) AD-12, AD-13, AD-23, AD-24)
Sidebar, in order: **Home, OCR, Documents, Usage, Logs, API, Models, Settings**. Use "OCR", never "OCR Playground".

| Item | Route | Contains |
|---|---|---|
| Home | `/dashboard` | Usage summary, recent requests, getting started, quick upload |
| OCR | `/ocr` | New (upload queue) · History (was `/extraction`) · result view `/ocr/[jobId]` (new) |
| Documents | `/documents`, `/documents/[documentId]` | Browser; details with Text, Fields, Results (current + candidates), Jobs, Corrections |
| Usage | `/usage` (new) | Overview · Reports · API usage (was `/api-platform/usage`) |
| Logs | `/logs` (new) | Requests · Audit (was `/system-logs`) |
| API | `/api-platform`, `/api-platform/keys`, `/api-platform/docs` | Overview, Keys, Reference |
| Models | `/models` (new) | dots.mOCR: revision, modes, limits, evaluation status (fixed info, no selector) |
| Settings | `/settings` (new page) | Profile, preferences; the existing dialog stays as a shortcut |

**Route migration:** `/extraction` → OCR › History, `/api-platform/usage` → Usage › API, `/system-logs` → Logs › Audit by redirects (query strings kept, defined in `next.config`, each covered by a navigation test) once the target exists. `/quotations` (no requirement) and `/directory` (Members, deferred) are hidden from navigation but keep their routes until a removal PR. `/admin/*` is a separate interface shown only to Platform Administrators, with no document-content columns; the API enforces this, not the hidden menu. Assistant entry points are hidden until FR-06 scope is approved; Billing is excluded from the thesis release.

**Components:** new list screens use `components/shared/data-table`. `json-data-table` (used only by `/quotations`, `/directory`, `/system-logs`) is removed in its own PR once nothing imports it. Keep `lucide-react` while any file imports it.

## Status presentation
Job, review and document statuses each get their own badge (icon + text + colour token; never colour alone). Labels: Pending, Queued, Processing, Completed, Failed · Needs review, In review, Reviewed · In trash. The review badge appears only when a result exists. Khmer labels are drafts until a native speaker approves them. Result views label each result **Current** or **Candidate**; a banner offers "Compare" when a newer candidate exists; "Make current" is Owner-only.

## Khmer typography (AD-14 — evaluate)
Geist stays for Latin. Evaluate Noto Sans Khmer (`next/font/google`, `khmer` subset) as the Khmer face via a font stack, with `lang="km"` on Khmer content, line-height ≥ 1.6 for Khmer body text and no letter-spacing on Khmer. Test combining characters, mixed Khmer/English lines, inputs, table cells, OCR result text and 360 px layouts. Machine-translated terms are not final.

Preserve assistant, reports and extraction capabilities in code; they are moved, hidden or redirected, never silently deleted. Sidebar collapses; responsive layouts, light/dark themes, accessible keyboard focus, Khmer/English rendering, compact cards, charts, activity panel, loading/empty/error states. No invented metrics.

## Home
Account-scoped document/page/request counts, success/failure, trends, recent jobs, model usage, onboarding and shortcuts. Distinguish mock, unavailable and measured values.

## OCR workspace
Upload approved images/PDFs with progress, content/type/size/page validation and duplicate handling. Select only supported model/language/extraction options. Submit asynchronously; show job ID, status, safe errors and eligible retry. Preview original pages beside text, layout/table or structured fields when supported. Preserve raw result, edit corrections with history, validate fields, save and export authorized TXT/JSON/CSV and approved Excel/PDF. Search/filter history and reopen results. Handle unreadable files, multi-page PDFs, mixed languages, network loss and duplicate submissions.

## Documents and developer console
Folders, breadcrumbs, list/grid, filters, search, pagination, rename/move, preview, trash/restore and authorized deletion. Usage by period/model/account; logs with IDs, status, timestamps, duration and safe errors. API key creation (secret shown once), masking, rotation/revocation, docs and quotas. Members and settings must reflect server-side permissions. Never expose secrets or private document content in logs.
