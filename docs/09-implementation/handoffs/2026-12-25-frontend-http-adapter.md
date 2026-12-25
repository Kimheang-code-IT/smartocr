# Handoff to Kimheang: connect the frontend to the API

> **Superseded on 2026-12-25 (`DEC-35`). Do not apply the patch.** The frontend on `main` (`a675d03`) has its own API client, and the backend now follows it.

**From:** Un Vongvechika (@Ladychka). **Status:** not sent. AI-drafted, for your review.
**File:** `2026-12-25-frontend-http-adapter.patch`, made for `frontend/` at `main` `d5ea859`.
It is a patch because this branch has an older frontend and these files are yours.

## Try it

```bash
# from smartocr/, in a separate folder so this branch stays as it is
git worktree add --detach ../smartocr-frontend d5ea859
cd ../smartocr-frontend
git apply ../smartocr/docs/09-implementation/handoffs/2026-12-25-frontend-http-adapter.patch
cd frontend && pnpm install
NEXT_PUBLIC_SMARTOCR_API_MODE=http NEXT_PUBLIC_SMARTOCR_API_BASE_URL=http://localhost:8000 pnpm dev
```

The API and worker must be running (`backend/README.md`). Without the two variables the demo works as before.

## What changed

| File | Change |
|---|---|
| `lib/api/adapters/http-workspace.ts`, `lib/api/workspace-contracts.ts` | New: documents, OCR, assistant, keys, reports, members, platform numbers. Screens refresh every 2 s while a job runs |
| `lib/api/adapters/http-adapter.ts`, `lib/api/http-client.ts` | Use the new file; upload sends the raw file |
| `components/ui/dropdown-menu.tsx`, `context-menu.tsx` | **Bug fix, also in demo mode:** menu items written with `onSelect` did nothing when clicked, because Base UI only has `onClick`. This affected New folder, Upload, Rename, Move, Trash and others |
| `features/ocr/ocr-route-view.tsx`, `app/(app)/ocr/page.tsx` | With the API, `/ocr` shows the existing `OcrWorkspace`. The current page simulates results in the browser, so it stays for demo mode only |
| `features/ocr/extraction-field-editor.tsx` | Page text is edited in a text area. A one-line input deleted the line breaks |
| `features/documents/dialogs.tsx`, `item-menu.tsx` | The Move dialog no longer reads the demo store; downloads send the session cookie |
| `features/platform-admin/system-page.tsx`, `admin-shell.tsx`, `ocr-workspace.tsx` | No "no backend" or "simulated" label when the API is used |
| `tests/unit/http-client.test.ts`, `tests/e2e/http-mode.spec.ts` | New tests |

## Still demo text or missing

- Dashboard, usage, billing, members and admin pages still print "demo" labels and fixed limits.
- Billing, plans, support, rules, model settings and platform settings have no API.
- `pnpm typecheck` reports one error that `main` already had: `configs/tables/quotations.json` is missing.

## Please review

1. Login, session cookie, `Origin` check and API keys in `backend/app/modules/auth` and `developer_api`.
2. Role names: owner, member, viewer (frontend) or Owner, Developer, Member (decisions of 2026-12-21).
3. New development packages `httpx` and `uvicorn` in `pyproject.toml` (`B-06`).
