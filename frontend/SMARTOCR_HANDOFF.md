# SmartOCR: Frontend Handoff

**Status:** the frontend is implemented and runs on sample data. The API client is implemented against **Proposed** contracts and has **not been verified against a running backend**, because none exists yet.

## Layers
| Layer | Where | Notes |
|---|---|---|
| Screens | `app/`, `features/`, `components/` | Call `getApi()` only; never import sample data |
| Service interfaces | `lib/api/contracts.ts`, types in `lib/types.ts` | The same for both transports |
| Transport choice | `lib/config/runtime.ts`, `lib/api/api-client.ts` | `mock` or `http`, fixed when the app is built |
| Sample data | `lib/api/adapters/mock-*.ts`, `lib/mock/` | Kept in the visitor's browser; dates move so the samples look recent |
| Real API | `lib/api/adapters/http-adapter.ts`, `http-client.ts`, `wire.ts` | Every service method is wired; snake_case is converted to camelCase |
| Endpoint list | `lib/api/admin-contracts.ts` (`ADMIN_ENDPOINTS`) | Method, path, required role, rules, error codes |
| Shared settings | `hooks/use-shared-state.ts`, `use-workspace-state.ts`, `lib/api/remote-state.ts` | Rules, models, billing details, plans, support tickets |

`tests/unit/http-adapter-contract.test.ts` calls every service method and fails if a request isn't in `ADMIN_ENDPOINTS`, or if a method was added without a test.

## Sample data
- `lib/mock/fixtures.ts` holds the hand-written records; `generate.ts` builds the rest. Jobs, activity, audit entries and API usage are derived from the documents, so dashboards and lists always agree.
- `organizations.ts` has the customer workspaces and people (`.example` addresses only), `billing.ts` the subscriptions, invoices and payments, `rules.ts` and `tickets.ts` the rest.
- Dates count back from today. The records are kept in the visitor's browser under `smartocr.demo.store.v2`; change the number when the shape changes.
- `tests/integration/sample-data.test.ts` checks that ids are unique, records point at each other and totals match.

## Model logos
`public/models` holds each maker's logo, named in `lib/models-catalog.ts` and shown by `components/shared/model-logo.tsx`. Most come from `@lobehub/icons-static-svg` 1.107.0 (MIT); Datalab, PaddlePaddle and Tesseract use their GitHub organization picture. The logos are trademarks of their owners and only identify the model.

## Speed
- `lib/api/cached-api.ts` shares identical requests and keeps results until something changes, the user refreshes or the account changes (30 seconds at most with the real API). Errors, the session and job progress are never kept.
- Dialogs and the assistant load when first needed (`hooks/use-idle-preload.ts` fetches them while the browser is idle).

## Connecting the backend
1. Implement the endpoints in `ADMIN_ENDPOINTS`, or change the entry and the adapter together if the backend decides otherwise. Screens don't change.
2. Allow the site's origin with credentials (CORS) and use a `Secure`, `HttpOnly` session cookie. The app sends `credentials: "include"` and never sees a token. Cookie requests need CSRF protection.
3. Set `NEXT_PUBLIC_SMARTOCR_API_BASE_URL` and redeploy. Sample data, demo sign-in and the preview notices disappear.
4. Run the workflows in `tests/e2e` against staging with test accounts.

## What the backend must provide
- All access rules. Role checks in the browser only decide what is shown.
- Upload checks (real content type, size, PDF page count) and private storage; `preview_url` is a short-lived signed link.
- OCR jobs that run in the background; the app asks for their status every few seconds.
- Rule enforcement (`workspace-settings/rules`): the app stores rules but doesn't enforce them.
- Embedding the document summary in `GET /ocr/jobs` is worth deciding early: the app now loads each job's document separately (`lib/api/job-rows.ts`).

## Not available yet, and shown that way
- Google, Apple and Meta sign-in, password-reset emails, invitation emails: the identity and email providers aren't chosen.
- Paid plans and payments: no provider and no approved prices. The $19 and $59 plans are examples that appear with sample data only; nothing is charged.
- OCR accuracy: shown as "Not evaluated" until it is measured on the held-out documents.
- Terms and Privacy pages.

## Screen rules
- One `h1` per page, wide tables scroll inside their own box, secondary columns hide on small screens (`className: "hidden md:table-cell"`), and a grid with a flexible column starts with `grid-cols-1`.
- The sidebar is a sheet on phones and starts as icons on tablets.
- `tests/e2e/pages.spec.ts` checks every page of both roles at phone and tablet size.

## Messages
There are no toasts. A change that works shows on the screen itself. One that fails calls `showProblem()` (`lib/problem.ts`), which shows a line under the page header and inside the open dialog (`components/shared/problem-line.tsx`). Forms keep their errors next to the field.
