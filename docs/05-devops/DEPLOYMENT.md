# SmartOCR — Deployment and Operations

**Status:** Frontend on Vercel: deployed at the address below, on sample data. Releases still need the checks below. Backend: proposed runbook only.
**Owner:** Moeng Kimheang (infrastructure); Un Vongvechika (DB data integrity)

## Frontend on Vercel

Address: `https://smartocr.smemini.online` (DNS at Namecheap). This replaces the earlier plan to serve Next.js from the Hostinger VPS. Backend, database and worker are still planned for the VPS.

### In the repository
| File | Purpose |
|---|---|
| `frontend/vercel.json` | Next.js preset, pinned pnpm 11.9.0 (same as CI), Singapore region, sample data until an API address is set |
| `frontend/next.config.ts` | Security headers |
| `frontend/proxy.ts` | Sends signed-out visitors to login. Next.js handles all routes, so no SPA rewrites are needed |
| `frontend/lib/seo.ts` | Site address, public page metadata, structured data |
| `frontend/app/robots.ts`, `sitemap.ts` | `/robots.txt` and `/sitemap.xml` |

### Set up once
1. Vercel › **Add New › Project** › import `Kimheang-code-IT/smartocr`.
2. Set **Root Directory** to `frontend`. Leave the build settings alone; they come from `vercel.json`.
3. **Deploy**. No environment variable is needed until the backend exists.
4. Project **Settings › Domains** › add `smartocr.smemini.online`.
5. Namecheap › **Domain List › Manage › Advanced DNS › Add New Record**:

| Type | Host | Value | TTL |
|---|---|---|---|
| CNAME Record | `smartocr` | the value Vercel shows for the domain; `cname.vercel-dns-0.com` if it shows none | Automatic |

Enter only `smartocr` as the host, because Namecheap adds the domain. If Vercel also asks for a TXT record, add it exactly as shown. Vercel issues and renews the HTTPS certificate once DNS resolves.

### Environment variables
| Variable | Without a backend (now) | With FastAPI |
|---|---|---|
| `NEXT_PUBLIC_SMARTOCR_DEMO` | leave unset (`vercel.json` uses `true`) | leave unset; it has no effect |
| `NEXT_PUBLIC_SMARTOCR_API_BASE_URL` | leave unset | the API's HTTPS address |

They are built into the page, so redeploy after changing one, and never put a secret in a `NEXT_PUBLIC_` variable. **Demo mode accepts any 8+ character password and keeps sample data in the visitor's browser: tell visitors not to upload real documents.** To take the preview offline, set `NEXT_PUBLIC_SMARTOCR_DEMO` to `false`: login then says SmartOCR isn't available.

The API must allow this origin with credentials (CORS). Preview deployments have other addresses, so point them at a staging API or leave them on sample data.

### Automatic deployment
- A push to `main` deploys to the live address. Other branches and pull requests get their own preview address.
- The usual flow still applies: feature › `develop` › `staging` › `main`.
- Rollback: Vercel › **Deployments** › choose the last good one › **Instant Rollback**.

### Search engines
Every page is `noindex` unless it opts in through `publicPageMetadata`. Only `/login` and `/signup` do. A new public page must be added to `INDEXED_ROUTES` and allowed for signed-out visitors in `lib/auth-routing.ts`.

### Check after each release
- `https://smartocr.smemini.online` opens login with a valid certificate, and `http://` redirects to it.
- `/dashboard` and `/admin` redirect to login when signed out.
- `/robots.txt`, `/sitemap.xml` and `/og.png` open.

## Planned environments
- Local development: isolated configs, disposable test data and dev storage.
- Staging: HTTPS endpoint with synthetic/consented sample documents, real integration tests.
- Production: only after supervisor approval, code/security review, backup restore and monitoring.

## Components
Next.js on Vercel → Nginx/TLS reverse proxy → FastAPI → PostgreSQL, R2 object store and background jobs → private Vast.ai/vLLM inference. Actual container count, queue technology, identity provider and ports remain design decisions.

## Deployment sequence
1. Review PRs, test outputs, configuration and secret sources.
2. Verify database backup and migration plan in staging.
3. Build versioned images and scan for credentials.
4. Deploy infrastructure with private DB networking, health probes and minimum permissions.
5. Run DB migrations only after backup; verify integrity and startup.
6. Verify API health, OIDC/RBAC, R2 permissions, GPU inference and representative job.
7. Check HTTPS, logs, rate limits, storage and export access isolation.
8. Capture release tag, build digest, test evidence and fallback plan.

## Recovery
Stop traffic/rollback application image if needed; never blindly downgrade DB schema. Coordinate DB restore with Vongvechika and validate R2 consistency. See [backup recovery](BACKUP_RECOVERY.md).

## CI/CD quality gates
Proposed: lint/types, backend unit tests, API contract/security checks, migration review and staging smoke tests. Do not mark gates passed until workflows exist and actually run.

## Operations checklist
Least-privilege secrets, log redaction, retention, monitoring/alerts, disk and DB growth, GPU cost budget, periodic backup restore drill, certificate renewal and TLS verification.

[Environment](ENVIRONMENT.md) · [Architecture](../02-architecture/SYSTEM_ARCHITECTURE.md)
