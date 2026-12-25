# SmartOCR

AI-powered intelligent document processing and management — frontend built with Next.js 16, TypeScript, Tailwind v4 and shadcn/ui (Base UI preset).

- **Documents**: Google Drive-like browser (folders, list/grid, search/filters/sort, upload, trash, preview, simulated OCR statuses).
- **OCR**: upload, background jobs, results to review and correct, exports. Without an API the results are examples.
- **AI assistant**: a side panel that can answer and propose actions.
- **Developer pages**: API keys (shown once), usage, API reference.
- **Two transports, one interface**: sample data in the browser, or the FastAPI backend once its address is set. Screens depend only on `lib/api/contracts.ts`.

See [SMARTOCR_HANDOFF.md](./SMARTOCR_HANDOFF.md) for the architecture and how to connect the backend.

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
| `NEXT_PUBLIC_SMARTOCR_DEMO` | `true` to allow mock mode in a production build; no effect once the API address is set |
| `NEXT_PUBLIC_SMARTOCR_API_BASE_URL` | FastAPI origin; setting it switches the app to `http` |

- `pnpm dev` / tests → **mock**: in-browser data, demo sign-in (not real authentication).
- `pnpm build` → **http** unless `NEXT_PUBLIC_SMARTOCR_DEMO=true`. Without an API address, requests fail with `api_not_configured` and login says SmartOCR isn't available. A failed request never falls back to mock data.
- On Vercel, `vercel.json` turns the preview on until the API address is set.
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
