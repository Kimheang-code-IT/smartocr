# SmartOCR — Client console UI proposal

Status: Proposed; team review required. OpenCode Console is a visual reference only; use original SmartOCR branding. Preserve existing Next.js/TypeScript/Tailwind/shadcn components and centralized typed adapters. Do not treat mock authentication or fixtures as production data.

## Navigation and route mapping
| Label | Existing route or proposed mapping |
|---|---|
| Home | /dashboard |
| OCR | /ocr (not OCR Playground) |
| Documents | /documents |
| Usage | /api-platform/usage and /reports; reconcile before changing |
| Logs | Proposed view; preserve /extraction job history |
| Members | Proposed, subject to account design |
| API | /api-platform, keys and docs |
| Models | Proposed capability catalog |
| Billing | Optional, not core |
| Settings | Existing settings dialog |

Preserve assistant, reports and extraction capabilities; decide where they live rather than deleting routes. Sidebar collapses; responsive layouts, light/dark themes, accessible keyboard focus, Khmer/English rendering, compact cards, charts, activity panel, loading/empty/error states. No invented metrics.

## Home
Account-scoped document/page/request counts, success/failure, trends, recent jobs, model usage, onboarding and shortcuts. Distinguish mock, unavailable and measured values.

## OCR workspace
Upload approved images/PDFs with progress, content/type/size/page validation and duplicate handling. Select only supported model/language/extraction options. Submit asynchronously; show job ID, status, safe errors and eligible retry. Preview original pages beside text, layout/table or structured fields when supported. Preserve raw result, edit corrections with history, validate fields, save and export authorized TXT/JSON/CSV and approved Excel/PDF. Search/filter history and reopen results. Handle unreadable files, multi-page PDFs, mixed languages, network loss and duplicate submissions.

## Documents and developer console
Folders, breadcrumbs, list/grid, filters, search, pagination, rename/move, preview, trash/restore and authorized deletion. Usage by period/model/account; logs with IDs, status, timestamps, duration and safe errors. API key creation (secret shown once), masking, rotation/revocation, docs and quotas. Members and settings must reflect server-side permissions. Never expose secrets or private document content in logs.
