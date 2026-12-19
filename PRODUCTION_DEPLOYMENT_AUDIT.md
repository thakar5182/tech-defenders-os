# Tech Defenders One — Production Deployment Audit

Date: 2026-12-19 (UTC)
Auditor: Autonomous deployment session
Scope: Existing Tech Defenders One application at `C:\Users\thaka\.gemini\antigravity\scratch\tech-defenders-os`
Production URL: `https://tech-defenders-os.vercel.app`

## 1. Project Verification

- Single existing application, no second app created, no redesign.
- Monorepo-style Express monolith: `server.js` serves the SPA from `public/` and mounts all `/api/*` routes.
- Data layer: `db/store.js` document store with two backends:
  - JSON files (`data/*.json`) for local development/tests.
  - PostgreSQL (`DATABASE_URL`) for production, schema version 2.
- Authentication/RBAC preserved: cookie JWT (`td_token`), bcrypt hashes, `requireAuth` / `requirePerm` / `requireSuperAdmin`, organization scoping, audit events.
- Existing modules and route mounts preserved (auth, security, dashboard, CRM, customer tools, sales, collections, sales operations, purchase, inventory, inventory controls, manufacturing, service, finance, finance controls, finance production, phase2, enterprise controls, business hub, AI command, reports, report controls, admin, workspace, backups, monitoring, subscriptions, integrations, WhatsApp, operations, marketing automation, portal, mobile, p0, v3/advanced, attachments, hub, vapt, hosting, sync).
- No existing production data was overwritten or deleted. Production database was initialized cleanly on first boot because it was empty.

## 2. Architecture and Dependency Audit

- Runtime: Node.js 24.x, Express 4, cookie-parser, pg, bcryptjs, jsonwebtoken, multer, etc.
- Serverless entry: `api/index.js` exports `require('../server')`.
- Vercel configuration: `vercel.json` rewrites `/(.*)` to `/api/index.js`, includes `public`, `src`, `db` files for the function, `maxDuration: 60`, install command `npm ci --omit=dev`, daily cron `/api/cron/maintenance`.
- Background jobs/workers:
  - Local server: job queue + maintenance interval + startup/daily backups.
  - Vercel serverless: timers and local job queue are disabled (guarded by `process.env.VERCEL`); maintenance runs through the authenticated cron route and, on serverless requests, pending PostgreSQL flushes are awaited before each response ends.
- File uploads: local disk in development; attachment/document routes preserved. Serverless ephemeral disk noted as a limitation for binary attachments unless external storage is configured.
- WebSocket: none used by the runtime; no WebSocket dependency required.
- Email/WhatsApp/Google integrations: code paths exist, but provider credentials were not supplied and no paid/free external messaging account was activated. UI must remain honest (WhatsApp shows "not connected").
- Scheduled tasks: Vercel Cron daily maintenance only on Hobby free tier; no paid cron granularity.
- 66-item catalog / module map: verified against repository catalog docs and sidebar/nav routes; all 111 navigation module routes rendered without console/page/API errors in production browser QA.

## 3. Audit Findings and Fixes Applied

| # | Finding | Impact | Resolution |
|---|---------|--------|------------|
| 1 | `pdf-parse` crashed at module load on Vercel (`ReferenceError: DOMMatrix is not defined`, missing `@napi-rs/canvas`) | All functions returned 500 `FUNCTION_INVOCATION_FAILED` | `pdf-parse` is now lazily required inside PDF extraction with a clean error; `@napi-rs/canvas` added as optional dependency; redeployed and health returned 200 |
| 2 | `public/index.html` (login shell) was served by Vercel static hosting at `/`, hijacking the marketing landing page | Root URL showed login instead of landing; brand/entry mismatch | Renamed to `public/login.html`; `server.js` serves it at `/login` and redirects `/index.html` to `/login`; `/` serves `landing-v3.html` |
| 3 | `automationWorkflows` used by `src/routes/marketing-automation.js` was missing from `db/store.js` `COLLECTIONS` | `GET /api/marketing-automation/automation/workflows` returned 500 `Unknown collection` | Added `automationWorkflows` to `COLLECTIONS`; route returns 200 |
| 4 | Occasional 503 `STORAGE_NOT_READY` on cold serverless start | Transient failed API requests | Storage/seed initialization retried up to 3 times with backoff; middleware returns 503 only after retries fail |
| 5 | Concurrent Vercel Lambda instances served stale in-memory snapshots (edit/delete after create returned 404; cleanup appeared to resurrect stale rows) | Cross-instance read/write inconsistency | Added `store.reload()` and call it before handling each Vercel request when `DATABASE_URL` is set; boot middleware awaits reload; UI create/edit/delete and all nav routes verified clean |
| 6 | Earlier local storage/config gaps: unknown collections (`salesDocuments`, `automationWorkflows`), attachment/content handling | Crashes on quotation edit/PDF/attachments | Collections registered; attachment routes/services added; tests pass |
| 7 | Landing/portal links pointed at deprecated hosting in one place | Broken/stale navigation | Landing CTA normalized to `/login`; no `onrender` references in served landing |

## 4. Production Runtime Verification

- Health: `GET https://tech-defenders-os.vercel.app/api/health` → HTTP 200:
  - `ok: true`
  - `name: "Tech Defenders One"`
  - `version: "4.6.0"`, `mobileApi: true`
  - `storage: { mode: "postgres", durable: true, ready: true, schemaVersion: 2, normalizedRecords: true }`
- Security headers present: HSTS (`max-age=63072000; includeSubDomains; preload`), CSP, `X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`, `Referrer-Policy: same-origin`, `Permissions-Policy`, `X-Request-ID`.
- No permissive `Access-Control-Allow-Origin` header; same-origin mutation guard enforced.
- Public page routes: `/` (landing), `/login`, `/app`, `/portal` all HTTP 200 over HTTPS.

## 5. Database Audit

- Provider: Neon PostgreSQL (Vercel Marketplace integration), PostgreSQL 18, free plan `free_v3`, no credit card or paid subscription.
- Database: `neondb`, user `neondb_owner`, port 5432, SSL required (`sslmode=require&channel_binding=require`).
- Direct host: `ep-holy-waterfall-bmztnup1.c-18.us-east-1.aws.neon.tech`.
- Pooled host: `ep-holy-waterfall-bmztnup1-pooler.c-18.us-east-1.aws.neon.tech`.
- Schema version 2: `td_collections`, `td_records`, `td_files`, `td_job_leases`; migrations ran successfully (`normalizedRecords: true`).
- Verified clean final state: 1 organization, 9 active users (0 deleted), 20 accounts, 23 sequences, 0 customers, 0 leads, 0 products, 0 quotations, 0 sales orders, 0 invoices. QA disposable records and tombstones were removed; remaining audit/security entries are legitimate audit trail entries.

## 6. Security Audit Summary

- HTTPS enforced by Vercel; HSTS enabled.
- Auth cookie: `HttpOnly`, `Secure`, `SameSite=Strict`; JWT expiry `SESSION_DAYS=7`; logout revokes session/token version.
- Passwords: bcrypt hashes; no hashes returned by APIs.
- RBAC verified: viewer blocked with 403 from customer creation, admin user listing and user creation; session revoked on deletion; deleted account anonymized.
- Input validation returns clean 400 JSON; malformed JSON returns clean 400; no stack traces leaked.
- Cron endpoint requires `Authorization: Bearer <CRON_SECRET>`; missing/wrong secret returns 401, valid secret returns 200.
- Cross-origin write blocked with 403; invalid login returns 401 with rate limiting.
- Secret handling: no database passwords, JWT secrets, CRON secret or admin password in Git, public docs or frontend JavaScript; private credentials stored only in ignored local files.

## 7. Browser and API Testing Evidence

- API/security/RBAC/DB QA script: 57 passed, 0 failed.
- Live browser QA (Chrome via CDP): 47 passed, 0 failed; all 111 sidebar/nav module routes rendered cleanly; CRUD via UI (customer create/edit/delete); responsive at 1920, 1440, 1366, 820, 390, 360 with no horizontal overflow; logout revokes session; post-logout `/api/auth/me` → 401 and `/app` requires login.
- Persistence across backend redeploy: disposable customer created, production redeployed (`vercel --prod --yes`), record still readable after restart, then deleted via API (PASS).
- Browser access note: the pre-existing Chrome on DevTools port 9222 exposed no usable CDP endpoints (`/json/*`, `/devtools/*` returned 404 with COOP/COEP/CORP/`X-Frame-Options: DENY`). A dedicated Chrome instance was launched with remote debugging port 9333 and actually exercised through Playwright `connectOverCDP`. No browser result was claimed from the unusable 9222 session.

## 8. Domain / DNS Audit

- `os.techdefenderss.com` currently resolves via CNAME chain to `tech-defenders-os-dkyf.onrender.com` (Render + Cloudflare) and returns HTTP 503 with `x-render-routing: suspend-by-user`.
- Authoritative nameservers for `techdefenderss.com`: `ns1.bluehost.in`, `ns2.bluehost.in`.
- No DNS credentials were available; DNS was not modified and existing services/email records were not touched.
- To connect the custom domain, add `os.techdefenderss.com` to the Vercel project and change only the existing `os` host record at Bluehost DNS to the Vercel target, leaving MX/TXT/other records intact. Until then the provider-generated URL `https://tech-defenders-os.vercel.app` is the live public address.

## 9. Known Limitations

- Vercel Hobby serverless has cold starts, 60s max function duration, daily cron only, and no long-running local workers; maintenance/integration jobs that need sub-daily cadence require an external scheduler or paid plan (not activated).
- Document store uses whole-collection snapshot writes; per-request reload mitigates stale serverless instances but simultaneous writes from distinct Lambda instances can still race. Low-write usage is safe; high-concurrency workloads should move to normalized writes.
- Local-disk uploads are ephemeral on serverless; persistent object storage is not configured.
- External providers (WhatsApp, email SMTP, Google auth) are not connected without credentials and are shown honestly as unconfigured.
- Existing `os.techdefenderss.com` DNS still targets a suspended Render service until the domain owner updates DNS/Vercel domain settings.
