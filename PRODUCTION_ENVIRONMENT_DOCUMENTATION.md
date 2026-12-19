# Tech Defenders One — Production Environment Documentation

Date: 2026-12-19 (UTC)
**This document lists variable names and purposes only. No secret values are recorded here.**

## 1. Runtime Topology

| Component | Provider / Setting |
|-----------|--------------------|
| Hosting | Vercel Hobby (free), project `tech-defenders-os`, team `thakarjigar37-4841s-projects` |
| Production alias | `https://tech-defenders-os.vercel.app` |
| Function entry | `api/index.js` (`module.exports = require('../server')`) |
| Function memory/timeout | Default serverless memory, `maxDuration` 60 seconds |
| Region observed | `iad1` / `bom1` edge (`X-Vercel-Id`) |
| Database | Neon PostgreSQL 18 via Vercel Marketplace, resource `tech-defenders-os-db` |
| Database name / user / port | `neondb` / `neondb_owner` / `5432` |
| SSL | Required (`sslmode=require&channel_binding=require`) |
| Cron | Daily `GET /api/cron/maintenance` via Vercel Cron |
| Build/install | `npm ci --omit=dev` (configured in `vercel.json`) |

## 2. Custom Production Environment Variables

All custom variables are configured for the Production environment in Vercel (Secret/Hidden except `PUBLIC_APP_URL`).

| Variable | Purpose (non-secret description) | Sensitivity |
|----------|----------------------------------|-------------|
| `NODE_ENV` | Runtime mode (`production`) | Config |
| `APP_ENV` | Application environment label | Config |
| `JWT_SECRET` | Signs JWT session tokens | Secret |
| `SESSION_DAYS` | JWT/session lifetime in days | Config |
| `COOKIE_SECURE` | Forces Secure cookie flag | Config |
| `TRUST_PROXY` | Enables Express trust proxy for Vercel | Config |
| `AUTO_SEED` | Clean workspace seed on empty DB only | Config |
| `AUTO_BACKUP` | Backup policy flag | Config |
| `AUTO_AUTOMATION` | Scheduled automation flag | Config |
| `PROVIDER_TIMEOUT_MS` | External provider request timeout | Config |
| `DATABASE_SSL` | Enables SSL for PostgreSQL connections | Config |
| `REQUIRE_PERSISTENT_STORAGE` | Fails production boot if storage not durable | Config |
| `DATABASE_POOL_MAX` | PostgreSQL pool size cap | Config |
| `DATABASE_CONNECT_TIMEOUT_MS` | PostgreSQL connect timeout | Config |
| `MIGRATE_JSON_TO_DATABASE` | One-time JSON import flag (disabled in production) | Config |
| `INITIAL_SUPERADMIN_EMAIL` | Bootstrap superadmin email | Secret/Config |
| `INITIAL_SUPERADMIN_PASSWORD` | Bootstrap superadmin password (rotation supported via `SYNC_SUPERADMIN_PASSWORD`) | Secret |
| `SYNC_SUPERADMIN_PASSWORD` | Controls whether superadmin password sync runs from env | Config |
| `INVOICE_LINK_SECRET` | Signs public invoice links | Secret |
| `CRON_SECRET` | Bearer auth for `/api/cron/maintenance` | Secret |
| `PUBLIC_APP_URL` | Public base URL used in links | Config |
| `ALLOW_DEV_RESET_TOKEN` | Disables dev reset token in production | Config |
| `EMAIL_OTP_TTL_MINUTES` | OTP validity window | Config |
| `DEFAULT_STATE_CODE` | Default Indian state code for GST | Config |
| `IMPORT_MAX_UPLOAD_MB` | Import upload size limit | Config |
| `IMPORT_MAX_FILE_MB` | Import per-file size limit | Config |
| `PACKAGE_MAX_FILE_MB` | Package upload limit | Config |
| `FILE_STORAGE_MAX_MB` | File storage quota setting | Config |

## 3. Platform/Integration-Managed Variables

Provisioned automatically by the Vercel Neon integration and visible to production deployments. These include secret connection credentials; values must never be copied into docs, code, browser, or logs.

- Database/connection: `DATABASE_URL`, `DATABASE_URL_UNPOOLED`, `PGHOST`, `PGHOST_UNPOOLED`, `PGUSER`, `PGDATABASE`, `PGPASSWORD`, `POSTGRES_HOST`, `POSTGRES_USER`, `POSTGRES_DATABASE`, `POSTGRES_PASSWORD`, `POSTGRES_URL`, `POSTGRES_URL_NON_POOLING`, `POSTGRES_URL_NO_SSL`, `POSTGRES_PRISMA_URL`
- Neon platform extras: `NEON_PROJECT_ID`, `NEON_DATA_API_URL`, `NEON_AUTH_BASE_URL`, `NEON_AUTH_JWKS_URL`, `NEON_AI_GATEWAY_BASE_URL`, `NEON_AI_GATEWAY_TOKEN`
- S3-compatible extras: `AWS_ENDPOINT_URL_S3`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_REGION`
- Frontend-exported Neon Auth: `VITE_NEON_AUTH_URL` (not referenced by the Express frontend; keep secret anyway)

Application runtime uses `DATABASE_URL` (pooled) and `DATABASE_URL_UNPOOLED` (direct/migrations when needed). Unused integration variables are left intact and not exposed.

## 4. Database Connection Reference (password masked)

- Direct (unpooled):
  `postgresql://neondb_owner:********@ep-holy-waterfall-bmztnup1.c-18.us-east-1.aws.neon.tech/neondb?channel_binding=require&sslmode=require`
- Pooled:
  `postgresql://neondb_owner:********@ep-holy-waterfall-bmztnup1-pooler.c-18.us-east-1.aws.neon.tech/neondb?channel_binding=require&sslmode=require`

Full credentials are stored only in local, gitignored files:
- Repository root: `PRODUCTION_PRIVATE_CREDENTIALS.txt` (excluded by `.gitignore` and `.vercelignore`)
- Outside repository: `C:\Users\thaka\Documents\Qoder\2026-12-18\fcb9bd98\private\secrets.json`, `private\vercel-prod.env`, `private\vercel-prod-full.env`
- Or retrieve from Vercel with `vercel env pull` into a local untracked `.env` file (requires authenticated Vercel CLI).

## 5. Local Development / Test Environment

- `DATABASE_URL` unset → JSON storage in `data/` (auto-created, gitignored).
- `AUTO_SEED=true` initializes clean workspace only when `users` collection is empty.
- Tests run with `NODE_ENV=test` (no background timers/backups).
- Never point local tests at production `DATABASE_URL` unless a cleanup-safe test script is explicitly designed for it.

## 6. Secret Handling Rules

1. Never commit `.env*`, `PRODUCTION_PRIVATE_CREDENTIALS.txt`, `private/`, `qa-live/`, `data/`, `backups/`.
2. Never put database credentials or JWT/CRON secrets in frontend JavaScript, HTML, public docs, or logs.
3. Rotate secrets through Vercel environment settings; redeploy after rotation. Rotating `JWT_SECRET` invalidates all active sessions.
4. `CRON_SECRET` is checked as `Authorization: Bearer <secret>` on `/api/cron/maintenance`.
5. Admin bootstrap password is supplied only through secure env/private file; seeded role accounts receive random passwords and are not published.
