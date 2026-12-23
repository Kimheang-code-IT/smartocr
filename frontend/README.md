# SmartOCR

AI-powered intelligent document processing and management — **frontend demo** built with Next.js 16, TypeScript, Tailwind v4 and shadcn/ui (Base UI preset).

- **Documents**: Google Drive-like browser (folders, list/grid, search/filters/sort, upload, trash, preview, simulated OCR statuses).
- **OCR workspace & extraction queue**: deterministic simulated jobs, editable extracted fields, exports.
- **AI assistant**: global right-side Sheet + full page, built on AI Elements, deterministic fixture-backed demo replies.
- **Developer console**: demo API keys (shown-once), usage, OpenAPI-style docs.
- **Mock backend**: one centralized typed mock adapter (`lib/api/adapters/mock-adapter.ts`); screens depend only on service contracts. No real secrets, no live OCR.

See [SMARTOCR_HANDOFF.md](./SMARTOCR_HANDOFF.md) for architecture, flows and deferred backend contracts.

## Getting started

```bash
pnpm install
pnpm dev
```

Demo login (development only): `demo@smartocr.local` (workspace owner) or `admin@smartocr.local` (platform super admin), any password with 8+ characters.

## API mode and demo authentication

The transport is chosen in `lib/config/runtime.ts` from build-time variables:

| Variable | Meaning |
| --- | --- |
| `NEXT_PUBLIC_SMARTOCR_API_MODE` | `mock` or `http` (optional) |
| `NEXT_PUBLIC_SMARTOCR_DEMO` | `true` to allow mock mode in a production build (demo deployments only) |
| `NEXT_PUBLIC_SMARTOCR_API_BASE_URL` | FastAPI origin for `http` mode |

- `pnpm dev` / tests → **mock**: in-browser data, demo sign-in (not real authentication).
- `pnpm build` → **http** unless `NEXT_PUBLIC_SMARTOCR_DEMO=true`. Without `NEXT_PUBLIC_SMARTOCR_API_BASE_URL` every request fails with `api_not_configured` and the login page says so. There is never a fallback to mock data.
- Roles shown or checked in the browser (`lib/permissions.ts`, admin route guard) are UX only. The FastAPI backend must enforce every rule; see the proposed contract in `lib/api/admin-contracts.ts` and `docs/02-architecture/API_DESIGN.md`.

Deployment to Vercel: see [docs/05-devops/DEPLOYMENT.md](../docs/05-devops/DEPLOYMENT.md#frontend-on-vercel).

## Personal settings

The Settings dialog (`components/layout/settings.tsx`, sections in `components/settings/`) has eight categories: Profile, Account & Security, Appearance, Language & Region, Notifications, Document Preferences, Developer & API, Privacy & Data.

- Preferences are one validated object per user (`lib/preferences-schema.ts`), loaded and applied app-wide by `PreferencesProvider` (`lib/preferences.tsx`: theme, accent, density, font size, reduced motion, language, date/time/number formats). Changes save immediately with a partial update; a failed save is rolled back to what the server has.
- In mock mode they are stored per demo account in this browser (`lib/mock/account-store.ts`); in http mode they go to the Proposed `/api/v1/me/*` endpoints (see `docs/02-architecture/API_DESIGN.md`). Nothing is synced across devices until that backend exists.
- Sensitive actions ask for the password again (`components/settings/reauth.tsx`). Features the backend or auth provider doesn't support yet (password change, 2FA, Google/Microsoft sign-in, email delivery, webhooks, privacy/terms pages) are shown as unavailable, not as working.
- UI text lives in `lib/i18n/messages/{en,km}.json` (same keys; Khmer needs review by a native speaker).

## Tests

```bash
pnpm test        # Vitest: unit (tests/unit) + integration (tests/integration), jsdom
pnpm test:e2e    # Playwright: tests/e2e, uses the installed Google Chrome and the dev server on :3000
```
