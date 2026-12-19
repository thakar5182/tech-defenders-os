# Tech Defenders One — Production Deployment Plan

Date: 2026-12-19 (UTC)
Target: Deploy the existing application as-is to a free public cloud environment with a real persistent PostgreSQL database, run live API/security/browser QA, and preserve all existing functionality and data.

## 1. Constraints and Principles

- Preserve architecture, modules, routes, RBAC, authentication, and design.
- Never destroy or reset an existing production database; initialize a clean workspace only when the database is empty.
- No paid plans, no credit card, no paid subscriptions.
- No credentials in Git, frontend JavaScript, public docs, or terminal logs.
- Work autonomously for ordinary deployment/testing steps; stop only for actions needing account/DNS credentials.
- Do not report untested features as passed.

## 2. Provider Evaluation (verified free tiers)

| Candidate | Role considered | Free-tier finding | Decision |
|-----------|-----------------|-------------------|----------|
| Vercel Hobby | Full-stack hosting (static + Node serverless) | Free Hobby plan supports serverless functions (60s max duration), static hosting, daily cron, HTTPS and custom domains; no paid upgrade required | **Selected** for frontend + backend. Existing `api/index.js` + `vercel.json` serverless adapter fits the Express app |
| Neon via Vercel Marketplace | Managed PostgreSQL | Free plan `free_v3`, serverless PG 18, pooled + direct connections, no credit card; integration provisioned `tech-defenders-os-db` | **Selected** as production database |
| Render | Node web service + DB | Old service on `os.techdefenderss.com` is suspended (`suspend-by-user`); Render CLI token expired 2026-09-08 and API returns 401 requiring interactive login; free web services also spin down | Not selected; existing Render DNS target left untouched |
| Railway / Fly.io | Containers/PG | Typically require account/card verification for usable free allowances; no authorization to risk paid usage | Not selected |
| Cloudflare Pages/Workers | Static/edge | Would require rewriting/adapting Express runtime; unnecessary risk to existing app architecture | Not selected |
| Netlify | Static/functions | Express monolith requires similar adapter rework; no advantage over existing Vercel config | Not selected |
| Supabase | Managed PG | Not needed; Neon already integrated and provisioned through Vercel | Not selected |

## 3. Architecture

- Public frontend + API: Vercel Hobby project `thakarjigar37-4841s-projects/tech-defenders-os`.
- Serverless entry: `api/index.js` → `server.js` (Express app).
- Routing: `vercel.json` rewrites all paths to `/api/index.js`; Express serves landing, login, app shell, portal and API; static assets from `public/` with `includeFiles`.
- Database: Neon PostgreSQL 18 via `DATABASE_URL` (pooled) and `DATABASE_URL_UNPOOLED` (direct) with SSL required.
- Persistence model on serverless:
  - Boot: `store.initialize()` runs migrations and hydrates memory; retried 3× on transient failure.
  - Per request: `store.reload()` refreshes snapshot from PostgreSQL in Vercel mode.
  - Before response end: middleware overrides `res.end` to await `store.flush()` so writes commit before the Lambda freezes.
- Cron: `/api/cron/maintenance` protected by `Authorization: Bearer $CRON_SECRET`, invoked daily by Vercel Cron.
- Local dev/tests remain JSON-file backed and unchanged; production requires persistent storage (`REQUIRE_PERSISTENT_STORAGE=true`).

## 4. Phased Execution Plan

### Phase 0 — Baseline and safety
1. Inspect repository, branches, diff, existing docs and secrets handling.
2. Verify `.gitignore` / `.vercelignore` exclude `.env*`, `PRODUCTION_PRIVATE_CREDENTIALS.txt`, `data/`, `backups/`, logs, QA artifacts.
3. Confirm no existing production database to protect; Neon resource starts empty.

### Phase 1 — Hosting and database provisioning
1. Authenticate Vercel CLI (already logged in as `thakarjigar37-4841`).
2. Link/create Vercel project `tech-defenders-os`.
3. Provision Neon PostgreSQL through Vercel Marketplace (free plan, no card).
4. Create production-only secrets (JWT, CRON, invoice link, superadmin bootstrap/rotation, etc.) and add env vars with `vercel env add production`; never echo values.
5. Document variable names only.

### Phase 2 — Deployment hardening
1. Add Vercel serverless entry, `vercel.json`, `.vercelignore`.
2. Guard local timers/jobs/backups when `VERCEL` is set.
3. Add flush-before-response and per-request reload for correctness across instances.
4. Fix discovered runtime issues (`pdf-parse`/canvas, static index hijack, missing collection, cold-start retry).
5. Deploy `vercel --prod --yes`; diagnose runtime logs on any failure and redeploy.

### Phase 3 — Production verification
1. API/security/RBAC/DB QA (`qa-live/prod-api-qa.js`): health identity, storage mode/schema, headers, route reachability, auth gates, cookie flags, CRUD with PostgreSQL verification, RBAC 403s, logout/session revocation, audit, validation, cron auth.
2. Live browser QA over Chrome CDP: landing, login, dashboard, all nav/module routes, module forms, UI CRUD, responsive viewports, session/logout, console/network checks.
3. Restart/redeploy persistence test: create disposable record → `vercel --prod --yes` → read → delete.
4. Cleanup disposable records; verify production database equals clean seeded state.
5. Domain check: inspect DNS without modifying; document exact safe cutover for `os.techdefenderss.com`.

### Phase 4 — Documentation and Git
1. Write required docs (audit, plan, log, environment documentation, final report) with no secrets.
2. Create dedicated `production` branch from current work without rewriting history.
3. Stage only runtime/config/docs/tests; exclude local debug artifacts and credentials.
4. Secret-scan staged content; commit; push `production` to GitHub; verify remote contains no secret files.

## 5. Security Controls

- HTTPS/HSTS via Vercel; CSP and security headers from Express.
- Cookie: `HttpOnly`, `Secure`, `SameSite=Strict`; JWT expiry 7 days; token version revocation on logout/password reset.
- bcrypt password hashing; strict RBAC and organization scoping; validation errors as clean JSON; no stack traces.
- Login rate limiting; same-origin mutation guard; cron bearer secret; DB SSL; secrets as Vercel hidden env vars.
- No auth/security bypasses to work around deployment issues.

## 6. Rollback and Recovery

- Vercel retains prior deployments; rollback via `vercel rollback` or promote a previous deployment.
- Database backups: Neon continuous history/branching on free plan; app backup policies/`store.backupSync()` for local/full snapshots; do not run destructive migrations.
- Code rollback: revert commits on `production` branch (no force-push, no history reset).
- DNS is not modified until custom-domain cutover is approved and performed with domain-owner access; existing records remain intact.

## 7. Deliverables

- Live frontend and backend URLs.
- Masked direct PostgreSQL URL in final report; full credentials only in gitignored `PRODUCTION_PRIVATE_CREDENTIALS.txt` and private env files.
- Five deployment documents, production branch pushed to GitHub, QA evidence and known limitations.
