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

Demo login: `demo@smartocr.local` / any password with 8+ characters.
