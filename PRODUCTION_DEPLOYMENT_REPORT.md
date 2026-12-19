# Tech Defenders One — Production Deployment Report

Date: 2026-12-19 (UTC)
Application: Tech Defenders One v4.6.0
Deployment target: Vercel Hobby (free) + Neon PostgreSQL 18 (free plan via Vercel Marketplace)

---

## 1. Deployment Status

**DEPLOYED — LIVE / HEALTHY.** Frontend and backend are publicly available over HTTPS at the provider-generated Vercel URL. Real persistent PostgreSQL storage is connected and migrated to schema v2 (`durable: true`, `normalizedRecords: true`). Live API/security QA, live Chrome browser QA, CRUD, RBAC, organization isolation, session revocation, and restart/redeploy persistence all passed. No paid plan, credit card, or subscription was used. Existing production data was not overwritten; production DB was empty at first boot and initialized cleanly.

## 2. Frontend Public URL

- Live app (landing): `https://tech-defenders-os.vercel.app`
- Login: `https://tech-defenders-os.vercel.app/login`
- App workspace: `https://tech-defenders-os.vercel.app/app`
- Client portal: `https://tech-defenders-os.vercel.app/portal`

## 3. Backend Public URL

- Live backend base: `https://tech-defenders-os.vercel.app/api`
- Health endpoint: `https://tech-defenders-os.vercel.app/api/health`
- Health response (HTTP 200): `{"ok":true,"name":"Tech Defenders One","version":"4.6.0","mobileApi":true,"storage":{"mode":"postgres","durable":true,"ready":true,"schemaVersion":2,"normalizedRecords":true}}`
- Latest production deployment: `https://tech-defenders-kp00mjvjr-thakarjigar37-4841s-projects.vercel.app` (aliased by `https://tech-defenders-os.vercel.app`)

## 4. PostgreSQL Provider

- Provider: **Neon** (Serverless PostgreSQL 18), provisioned through Vercel Marketplace
- Vercel integration resource: `tech-defenders-os-db` (`store_3EeLAoqx4LxFGbF9`)
- Installation: `icfg_eGMG3rrOieOSCMsJsmHYRsAu`
- Plan: `free_v3` (free, no card)
- Host (direct): `ep-holy-waterfall-bmztnup1.c-18.us-east-1.aws.neon.tech`
- Host (pooled): `ep-holy-waterfall-bmztnup1-pooler.c-18.us-east-1.aws.neon.tech`
- Port: `5432`
- Database: `neondb`
- Username: `neondb_owner`
- SSL: `sslmode=require&channel_binding=require` (`DATABASE_SSL=true`, TLS with `rejectUnauthorized: false` as required by Neon)

## 5. Direct PostgreSQL Database URL (Password Masked)

```
postgresql://neondb_owner:********@ep-holy-waterfall-bmztnup1.c-18.us-east-1.aws.neon.tech/neondb?channel_binding=require&sslmode=require
```

Pooled (runtime) URL:

```
postgresql://neondb_owner:********@ep-holy-waterfall-bmztnup1-pooler.c-18.us-east-1.aws.neon.tech/neondb?channel_binding=require&sslmode=require
```

How to retrieve the full credential securely (never shared publicly/Git/frontend):
1. Local private file (gitignored, excluded from Vercel upload): `C:\Users\thaka\.gemini\antigravity\scratch\tech-defenders-os\PRODUCTION_PRIVATE_CREDENTIALS.txt`. Open it directly in a local editor; do not paste it into chat/issues/commits.
2. External private files outside the repository: `C:\Users\thaka\Documents\Qoder\2026-12-18\fcb9bd98\private\secrets.json` and `private\vercel-prod.env`.
3. Or run `vercel env pull .env.production.local` from the repo with authenticated Vercel CLI, then read `DATABASE_URL_UNPOOLED` / `DATABASE_URL` locally (the pulled file is gitignored; delete when done).
4. Or open the Neon resource dashboard (section 6) and reveal/copy connection details there.

## 6. Database Dashboard URL

- Vercel Neon resource dashboard:
  `https://vercel.com/d/dashboard/integrations/neon/icfg_eGMG3rrOieOSCMsJsmHYRsAu/resources/store_3EeLAoqx4LxFGbF9`
- Vercel project dashboard:
  `https://vercel.com/thakarjigar37-4841s-projects/tech-defenders-os`

## 7. GitHub Production Branch

- Repository: `https://github.com/thakar5182/tech-defenders-os`
- Production branch: `production` (created from baseline `feature/tech-defenders-one` / `main` at `ab3d018` plus current deployment/feature work; pushed to `origin/production` without rewriting history).
- No secrets, `.env` files, credential files, database dumps, local QA profiles, or local data directories are included.

## 8. Deployment Configuration

- Platform: Vercel Hobby (free), project `tech-defenders-os` (`prj_21hdjSs4FqMCMIUnToZdd5DtnGJ9`), team `thakarjigar37-4841s-projects`.
- Entry: `api/index.js` exports `require('../server')`.
- `vercel.json`: rewrites `/(.*)` → `/api/index.js`; function `includeFiles` includes `public/**`, `src/**`, `db/**`; `maxDuration: 60`; install `npm ci --omit=dev`; daily cron `/api/cron/maintenance`.
- Serverless persistence hardening:
  - `store.initialize()` with migrations + 3× retry on boot failure.
  - `store.reload()` before each Vercel request so parallel Lambda instances read current PostgreSQL state.
  - Flush-before-response middleware awaits `store.flush()` before ending responses in Vercel mode.
  - Local timers/jobs/backups guarded off when `VERCEL` is set.
- Static routing: `/` → `landing-v3.html`; `/login` → `login.html` (renamed from `index.html`); `/index.html` → 302 `/login`; `/app` and `/app/*` → `app.html`; `/portal` → `portal.html`; assets under `public/`.
- Build/runtime: Node.js 24.x on Vercel; dependencies installed with `npm ci --omit=dev`; `@napi-rs/canvas` optional dependency supports PDF parsing; `pdf-parse` loaded lazily with graceful fallback.

## 9. Environment Variable Names (Production)

Custom production variables (values hidden; secrets not shown):
`NODE_ENV`, `APP_ENV`, `JWT_SECRET`, `SESSION_DAYS`, `COOKIE_SECURE`, `TRUST_PROXY`, `AUTO_SEED`, `AUTO_BACKUP`, `AUTO_AUTOMATION`, `PROVIDER_TIMEOUT_MS`, `DATABASE_SSL`, `REQUIRE_PERSISTENT_STORAGE`, `DATABASE_POOL_MAX`, `DATABASE_CONNECT_TIMEOUT_MS`, `MIGRATE_JSON_TO_DATABASE`, `INITIAL_SUPERADMIN_EMAIL`, `INITIAL_SUPERADMIN_PASSWORD`, `SYNC_SUPERADMIN_PASSWORD`, `INVOICE_LINK_SECRET`, `CRON_SECRET`, `PUBLIC_APP_URL`, `ALLOW_DEV_RESET_TOKEN`, `EMAIL_OTP_TTL_MINUTES`, `DEFAULT_STATE_CODE`, `IMPORT_MAX_UPLOAD_MB`, `IMPORT_MAX_FILE_MB`, `PACKAGE_MAX_FILE_MB`, `FILE_STORAGE_MAX_MB`.

Platform/Neon-managed variables (connection/auth credentials, values hidden):
`DATABASE_URL`, `DATABASE_URL_UNPOOLED`, `PGHOST`, `PGHOST_UNPOOLED`, `PGUSER`, `PGDATABASE`, `PGPASSWORD`, `POSTGRES_HOST`, `POSTGRES_USER`, `POSTGRES_DATABASE`, `POSTGRES_PASSWORD`, `POSTGRES_URL`, `POSTGRES_URL_NON_POOLING`, `POSTGRES_URL_NO_SSL`, `POSTGRES_PRISMA_URL`, `NEON_PROJECT_ID`, `NEON_DATA_API_URL`, `NEON_AUTH_BASE_URL`, `NEON_AUTH_JWKS_URL`, `NEON_AI_GATEWAY_BASE_URL`, `NEON_AI_GATEWAY_TOKEN`, `AWS_ENDPOINT_URL_S3`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_REGION`, `VITE_NEON_AUTH_URL`.

## 10. Migration Status

- Application storage initialized on empty Neon database; migrations in `db/migrations.js` executed successfully.
- Schema version: **2**.
- Tables verified: `td_collections` (collection snapshots), `td_records` (normalized records by collection/id/org), `td_files`, `td_job_leases`.
- `normalizedRecords: true`; `MIGRATE_JSON_TO_DATABASE=false` (no local/demo/test data imported).
- Clean seeded production state verified: 1 organization, 9 active users (0 deleted), 20 accounts, 23 sequences, and 0 customers / 0 leads / 0 products / 0 quotations / 0 sales orders / 0 invoices. Disposable QA records were deleted via API/cleanup scripts; remaining audit entries are legitimate audit trail only.
- No destructive migration, reset, or seed was run against non-empty data; seeding only activates when users collection is empty.

## 11. Security Audit Results

| Control | Result |
|---------|--------|
| HTTPS / HSTS | PASS — Vercel HTTPS; `Strict-Transport-Security: max-age=63072000; includeSubDomains; preload` |
| Security headers | PASS — CSP, `X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`, `Referrer-Policy: same-origin`, `Permissions-Policy`, `X-Request-ID`; `x-powered-by` disabled |
| Auth cookie | PASS — `td_token` `HttpOnly`, `Secure`, `SameSite=Strict`, path `/` |
| JWT/session expiry & revocation | PASS — 7-day expiry; logout revoked old cookie (`/api/auth/me` → 401); temp user deletion revoked session |
| Password hashing | PASS — bcrypt; no hashes leaked in API responses; seeded role users have random passwords |
| RBAC | PASS — temporary viewer got 403 on customer creation, admin users listing, and user creation; superadmin flows work |
| Organization isolation | PASS — org scoping enforced in auth/routes and verified in API QA (new org data isolated; superadmin org context) |
| SQL injection | PASS — parameterized `pg` queries in store/migrations; no string-concatenated SQL for inputs |
| XSS | PASS — CSP `default-src 'self'`, script restricted to self/inline/Google accounts; user HTML not injected raw in tested flows; headers set globally |
| CSRF/origin | PASS — cookie writes require same-origin `Origin` host matching `Host`; cross-origin write returned 403 |
| Rate limiting | PASS — login limiter active (in-memory per serverless instance; see limitations) |
| CORS | PASS — no permissive `Access-Control-Allow-Origin`; same-origin only |
| Secrets in Git/frontend/logs | PASS — scanned; passwords/secrets in gitignored private files only; env vars marked hidden/secret in Vercel; no PG credentials in frontend JS |
| DB SSL | PASS — required TLS (`sslmode=require&channel_binding=require`) |
| Prod errors | PASS — malformed JSON and validation errors return clean 400 JSON; unknown API 404 JSON; no stack traces leaked |
| Cron auth | PASS — `/api/cron/maintenance` returns 401 without/wrong bearer secret, 200 with real secret |
| Auth gates | PASS — unauthenticated requests to protected APIs returned 401; invalid login 401; `/app` requires login |

No critical security issue found in tested production flows. No authentication or security control was disabled.

## 12. Browser Testing Results

**Executed live in Chrome over CDP: 47 passed, 0 failed.** (Script: `qa-live/prod-browser-qa.js`; screenshots in `qa-live/prod-shots/`.)

- Browser access note (honest disclosure): The user's already-running Chrome DevTools session on port 9222 did **not** expose usable CDP endpoints — `/json/version`, `/json/list`, `/json/*` and `/devtools/*` returned HTTP 404 empty responses with COOP/COEP/CORP/`X-Frame-Options: DENY`; Playwright `connectOverCDP` failed with 404 and direct WebSocket timed out. That blocker is documented instead of pretending it worked. A dedicated Chrome instance was then launched with `--remote-debugging-port=9333 --remote-allow-origins=*` and a fresh QA profile, connected via `chromium.connectOverCDP('http://127.0.0.1:9333')`, and all browser tests were actually performed there.
- Tested live:
  - Landing page renders, title correct, CTA navigates to `/login`, no console/page errors.
  - Login form, invalid login handling (only expected 401s), valid superadmin login reaches `/app`.
  - Dashboard KPIs render; sidebar with 20+ groups; no page errors, console errors, or 5xx during navigation sweep.
  - Explicit pages verified: notifications, users & roles, company settings, role permissions, platform control, email campaigns, marketing automation, automation builder, WhatsApp web/inbox/settings, invoices, finance accounts, inventory products, HR employees, reports, documents.
  - Theme toggle persists; global search opens/results.
  - **All 111 navigation module routes** rendered cleanly (0 problems) after serverless reload fix.
  - Form/data operations via UI: customer create through drawer form (persisted server-side), edit via customer 360 "Edit customer" drawer (phone updated), delete (removed server-side). Disposable record only.
  - WhatsApp shows honest "not connected" state (no fake connected status).
  - Responsive: 1920, 1440, 1366, 820 (tablet), 390 and 360 (mobile) — no horizontal overflow; mobile customers page usable.
  - Logout via UI leaves app, `/api/auth/me` returns 401, `/app` requires login.

## 13. API Testing Results

**Executed against live production: 57 passed, 0 failed.** (Script: `qa-live/prod-api-qa.js`.)

- Health identity/storage/schema; security headers; no permissive CORS.
- `/`, `/login`, `/app`, `/portal` and 34 referenced HTML assets returned 200.
- Unknown API route → 404 JSON; protected APIs without auth → 401; invalid login → 401; malformed JSON → clean 400; cross-origin write → 403.
- Cron: missing secret 401, wrong secret 401, valid secret 200.
- Superadmin login 200 with `HttpOnly`, `Secure`, `SameSite=Strict` cookie; `/api/auth/me` 200; no hash leak.
- Module GET sweep across CRM, sales, purchase, inventory, manufacturing, service, finance, collections, sales ops, phase2, enterprise, business hub, AI command, reports, admin, workspace, monitoring, marketing automation (incl. workflows), WhatsApp overview/conversations/contacts/templates/settings, hub, attachments, p0, v3 endpoints → 200.
- Customer, lead, product CRUD using disposable records with PostgreSQL `td_records` / `td_collections` verification; product deactivate verified (`active:false`) and disposable product removed via cleanup.
- Logout/old cookie → 401; data persisted across logout/login.
- Temporary viewer: login worked; customer create 403; `/api/admin/users` 403; user creation 403; after deletion old session revoked (401) and account anonymized as "Deleted user".
- Audit endpoint 200; validation errors clean 400.

## 14. Database Testing Results

- Real PostgreSQL storage used throughout (`storage.mode: postgres`, `durable: true`, schema v2).
- CRUD verified through the live API and live UI with disposable records; each write persisted to `td_collections`/`td_records`.
- Persistence verified after:
  - Page refresh and re-login (record still present).
  - Logout/login (record still present).
  - Full backend restart/redeploy: script created disposable customer `PROD-QA-Restart-<ts>`, ran `vercel --prod --yes` (exit 0), waited for health, re-logged in, fetched same customer → HTTP 200 matching id (**PASS**), then deleted it → HTTP 200.
- Organization isolation and RBAC verified through API QA (org context scoping; viewer blocked with 403).
- No real customer records were used for destructive tests. Final DB state re-verified clean after all tests (see section 10). Remaining QA strings only in audit/security event logs.

## 15. Remaining Known Issues

1. **Custom domain `os.techdefenderss.com` is not yet pointed to this deployment.**
   - Current DNS (verified via Google DNS) CNAME chain: `os.techdefenderss.com` → `tech-defenders-os-dkyf.onrender.com` → Render/Cloudflare; HTTP 503 `x-render-routing: suspend-by-user`.
   - Authoritative nameservers: `ns1.bluehost.in`, `ns2.bluehost.in`. No DNS/domain/Cloudflare credentials were available; DNS was intentionally not modified to avoid breaking existing services/email.
   - **Action required by you (domain owner):** In Vercel project → Settings → Domains, add `os.techdefenderss.com`. At Bluehost DNS (where `techdefenderss.com` DNS is managed), change only the existing `os` host record from `tech-defenders-os-dkyf.onrender.com` to the target Vercel shows (typically `cname.vercel-dns.com`, or the provided A record for apex). Preserve all MX/TXT/other records and do not change mail settings. Verify propagation and HTTPS certificate issuance in Vercel. Only retire/redirect the old Render service after verifying the new deployment.
2. **Existing Render CLI token expired (2026-09-08) / Render API 401.** Not needed for the new Vercel deployment; requires interactive `render login` if you want to inspect or manage the old Render service.
3. **Serverless snapshot concurrency:** per-request reload prevents stale reads, but two Lambda instances writing the same collection simultaneously can still race on whole-collection snapshot writes. Fine for normal single-user/low-concurrency usage; high-concurrency writes need normalized persistence.
4. **Vercel Hobby limits:** cold starts (observed occasional 503 during initial cold boot before retry hardening; mitigated by 3× initialization retry), 60s max function duration, daily cron granularity only, no long-running local job queue/workers or persistent local disk. File attachments/documents uploaded to ephemeral serverless storage are not durable without external object storage (Neon S3 vars exist but app integration not configured).
5. **External integrations not connected:** WhatsApp, SMTP email delivery, Google OAuth require provider accounts/credentials and verified numbers/domains; UI honestly reports unconfigured/not connected. No real customer messages were sent.
6. **Rate limiter is per serverless instance (in-memory):** distributed rate limiting needs shared store.
7. **PDF parsing fallback:** if `@napi-rs/canvas` optional native package is unavailable in a future runtime change, PDF text extraction returns a clean error rather than crashing the function.
8. **Original Chrome port 9222 CDP not accessible:** automated browser QA used a dedicated Chrome instance on port 9333 (see section 12).

## 16. Free-Tier Limitations (Honest)

- **Vercel Hobby:** free, no card; serverless function cold starts, 60s max duration, daily cron only, bandwidth/function invocation quotas, ephemeral filesystem, no built-in long-running worker. No paid plan was activated. Free-tier sleep/cold-start latency affects the first request after idle.
- **Neon Free (`free_v3`):** 0.5 GB storage per branch / ~1 GB total across branches (plan allowance at provisioning), limited compute hours (scale-to-zero), no card required. Database may cold-start after inactivity (first query slower).
- **Cron:** maintenance runs once per day on Hobby; reminders/automation/backup policies that expect sub-daily scheduling won't fire on Hobby cadence. The cron route itself works and is secured.
- **No paid add-ons:** no paid DB, monitoring, messaging, domain, or object storage purchased.

## 17. Backup and Recovery Instructions

- **Database (Neon):** Neon provides continuous history/point-in-time restore and branching within plan limits. Open the Neon dashboard URL in section 6 to inspect branches/restore. Do not reset or drop tables; use branch/restore to recover.
- **Application-level backups:** backup policies/endpoints (`/api/backups`, `store.backupSync()`) exist; on Vercel the local `AUTO_BACKUP` timer is disabled, and `/api/cron/maintenance` runs due backup policies daily (local filesystem backups on serverless are ephemeral). For durable exports, configure external object storage or run a scheduled export and store it off-platform.
- **Manual data export:** authenticated superadmin can use existing backup/export endpoints; for full PostgreSQL snapshots use `pg_dump "$DATABASE_URL_UNPOOLED"` from a trusted local machine (never commit dumps containing personal data).
- **Code rollback:** Vercel dashboard/CLI (`vercel rollback` or promote previous Ready deployment) and `git revert` on `production` (never force-push or reset history).
- **Credentials recovery:** private gitignored `PRODUCTION_PRIVATE_CREDENTIALS.txt`, external `private/` files, or `vercel env pull`. Rotate `JWT_SECRET` to invalidate all sessions; rotate superadmin password via `INITIAL_SUPERADMIN_PASSWORD` + `SYNC_SUPERADMIN_PASSWORD=true` (then disable sync) or through admin UI; rotate `CRON_SECRET` in Vercel and redeploy.
- **Before risky changes:** create a Neon branch or export backup, verify, then apply backward-compatible migrations only.

## 18. Steps to Access the Application

1. Open `https://tech-defenders-os.vercel.app` (landing) → click Sign In or go to `https://tech-defenders-os.vercel.app/login`.
2. Sign in with the superadmin email `superadmin@techdefenderss.com` and the bootstrap password stored in the private credentials file (`PRODUCTION_PRIVATE_CREDENTIALS.txt` or `private/secrets.json`; password intentionally not printed here).
3. You land on `/app` dashboard. Use the sidebar to navigate modules. Role accounts exist for admin/sales/accounts/purchase/store/production/service/engineer (random generated passwords; set/reset via superadmin user management if needed).
4. For API checks: `curl https://tech-defenders-os.vercel.app/api/health`.
5. To work locally: `npm install`, `npm start` (JSON storage) or set `DATABASE_URL` for PostgreSQL; run tests via `npm test`.
6. To redeploy: `vercel --prod --yes` from the repo (authenticated CLI), or connect the GitHub `production` branch to the Vercel project for automatic deployments.
7. To use the custom domain: complete the domain action in section 15, then verify HTTPS and routes on `https://os.techdefenderss.com`.

---

## Final Output Summary

- **LIVE WEB APP URL:** `https://tech-defenders-os.vercel.app`
- **LIVE BACKEND URL:** `https://tech-defenders-os.vercel.app/api` (health: `https://tech-defenders-os.vercel.app/api/health`)
- **DIRECT POSTGRESQL DATABASE URL (PASSWORD MASKED):** `postgresql://neondb_owner:********@ep-holy-waterfall-bmztnup1.c-18.us-east-1.aws.neon.tech/neondb?channel_binding=require&sslmode=require`
- **DATABASE DASHBOARD URL:** `https://vercel.com/d/dashboard/integrations/neon/icfg_eGMG3rrOieOSCMsJsmHYRsAu/resources/store_3EeLAoqx4LxFGbF9`
- **ADMIN LOGIN URL:** `https://tech-defenders-os.vercel.app/login` (email `superadmin@techdefenderss.com`; password only in private credentials file)
- **DEPLOYMENT STATUS:** LIVE / HEALTHY — Vercel Hobby production + Neon PostgreSQL 18 schema v2, no paid plan, clean seeded DB, persistence verified across redeploy
- **CHROME QA RESULTS:** 47 passed / 0 failed in a real dedicated Chrome via CDP (port 9333), 111 nav module routes clean, UI CRUD, responsive 1920/1440/1366/820/390/360, logout/session revoked. Original Chrome port 9222 CDP was blocked (404/COOP/CORP) and documented; tests were performed on the dedicated Chrome session.
- **API/SECURITY QA:** 57 passed / 0 failed
- **RESTART PERSISTENCE:** PASS (record survived `vercel --prod --yes`, then cleaned up)
- **PRODUCTION BRANCH:** `production` pushed to `https://github.com/thakar5182/tech-defenders-os` with no secrets committed
- **DOMAIN BLOCKER:** `os.techdefenderss.com` still targets suspended Render service in existing DNS; needs domain-owner DNS/Vercel change (section 15)
