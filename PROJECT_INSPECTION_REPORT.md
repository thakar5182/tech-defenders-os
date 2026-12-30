# Tech Defenders OS — Project Inspection & Local Setup Report

**Audit Date:** 2026-12-29  
**Host Platform:** macOS 27.3.1 (Apple Silicon `arm64`, MacBook Pro M5)  
**Repository Path:** `/Users/jigar/.gemini/antigravity/scratch/tech-defenders-os`  
**GitHub Remote:** `https://github.com/thakar5182/tech-defenders-os.git`  
**Branch / Commit:** `production` (`6b91130` — *Sync production branch to main for native Vercel deployments*)  
**Package:** `tech-defenders-business-os` v`4.6.0`

---

## 1. Architecture Summary

| Layer | Technology / Entry Point | Details |
|---|---|---|
| **Runtime** | Node.js `v22.24.0` (`arm64` native), npm `10.9.9` | Engine constraint: `>=22.3.0` |
| **Application Entry Point** | [server.js](file:///Users/jigar/.gemini/antigravity/scratch/tech-defenders-os/server.js) | Express `^4.22.3` HTTP server; default port `4173` (`process.env.PORT \|\| 4173`) |
| **Serverless Entry Point** | [api/index.js](file:///Users/jigar/.gemini/antigravity/scratch/tech-defenders-os/api/index.js) | Re-exports Express app for Vercel (`vercel.json`) |
| **Backend Routes** | `src/routes/` (40 route modules) | Mounted under `/api/*` with JWT auth, RBAC, per-user app access policies, and idempotency |
| **Backend Services** | `src/services/` (17 service modules) | Attachments, automation engine, backups, communications, email, file storage, finance periods, Google identity, imports, integrations, job queue, monitoring, PDF documents, Phase 2 finance, reminders, WhatsApp reminders & service |
| **Middleware & Core** | `src/load-env.js`, `src/middleware.js`, `src/middleware-idempotency.js`, `src/util.js` | Custom `.env` loader, JWT/cookie auth, RBAC, CSRF Origin check, CSP/security headers, rate limiter, audit hash chain |
| **Frontend SPA** | `public/app.html`, `public/js/` | Vanilla JavaScript hash-routed SPA (`mercio-design-system.css`, `whatsapp.css`, Urbanist webfont, bundled WebP logo) |
| **Public Pages** | `public/landing-v3.html` (`/`), `public/login.html` (`/login`), `public/portal.html` (`/portal`) | Plus standalone marketing pages in `landing-page/` |
| **Database Layer** | [db/store.js](file:///Users/jigar/.gemini/antigravity/scratch/tech-defenders-os/db/store.js), [db/migrations.js](file:///Users/jigar/.gemini/antigravity/scratch/tech-defenders-os/db/migrations.js) | Dual-backend in-memory document store: **atomic JSON files (`data/*.json`)** for local dev/tests; **PostgreSQL (`pg`)** (`td_collections`, `td_records`, `td_files`, `td_job_leases`) when `DATABASE_URL` is configured |
| **Deployment Configs** | `render.yaml`, `vercel.json` | Render Free plan (expects external PostgreSQL such as Neon) and Vercel Serverless with daily cron `/api/cron/maintenance` |
| **Codebase Size** | ~27,975 LOC across JS core/routes/services/db/public | 40 route files, 17 service files, 23 `*-test.js` files (22 wired into `npm test`) |

---

## 2. Authentication & Authorization

- **Mechanism:** JWT (`jsonwebtoken`) signed with `JWT_SECRET` (minimum 32 chars required in production). Delivered via HTTP-only `SameSite=strict` cookie `td_token` (web) or `Authorization: Bearer <token>` (mobile client header `X-TD-Client: mobile`).
- **Session Revocation:** Server-side `authSessions` records + `tokenVersion` on user records.
- **Passwords:** Hashed with `bcryptjs` (cost 10). `safeUser()` strips `passwordHash`, `resetToken*`, `tempPassword`, `googleSub`, and `mfaSecret`.
- **RBAC + App Access:** Role-based permissions (`super_admin`, `admin`, `sales_manager`, `accountant`, `purchase_manager`, `store_manager`, `production_manager`, `service_manager`, `engineer`, `employee`) plus per-user `moduleAccess`, `appAccess`, and `dashboardWidgets` overrides enforced server-side (`enforceAppAccess` in `src/middleware.js`).
- **Multi-Tenancy:** Organization-scoped queries (`req.org.id`); only `super_admin` may view/switch across organizations.
- **Policy Note:** Current `smoke-test.js` and `integration-test.js` confirm public signup, email OTP login, and Google Sign-In auto-signup are disabled by policy in this revision.

---

## 3. Core CRM, ERP & Operational Modules

- **CRM:** Leads, Lead Intelligence, Customers (360°), Contacts, Address Book, Deals Pipeline, Tasks & Follow-ups, Meetings, Sales Automation, Late Payments.
- **Sales:** Quotations (manual & product lines), AI Quote Draft (Ollama-ready), Proforma Invoices, Sales Orders, Delivery Challans, GST Invoices (direct & converted), Receipts, Credit/Debit Notes, Recurring Billing, B2B Commerce.
- **Purchase:** Requisitions, RFQs, Purchase Orders, GRN/QC, Suppliers, Purchase Invoices, Purchase Returns, Supplier Payments, 3-way Matching, Landed Cost.
- **Inventory & Manufacturing:** Products, Categories, Warehouses, Bins, Lots/Serials, Stock Ledger, Reservations, Transfers, Cycle Counts, Quality Inspections, NCR, BOMs, Job Orders, Work Centers, Routings, MRP.
- **Service & Projects:** AMC Contracts, Assets, Maintenance Schedules, Tickets, SLA Control, Field Dispatch, Service Visits/Media/Signatures, Projects, Milestones, Work Orders, Timesheets.
- **Accounts & Finance:** Chart of Accounts (20 seeded accounts), Balanced Journals, Expenses, Bank Accounts/Statements/Reconciliation, Cost Centers, Petty Cash, Cheques, GST Returns, TDS/TCS, Financial Periods, Close Snapshots, Trial Balance, P&L, Balance Sheet, Cash Flow.
- **HR & Workforce:** Employees, Departments, Designations, Attendance, Shifts, Leave Requests, Salary Structures, Payroll Runs, Payslips, Self-Service Desk.
- **Platform Ops:** Approval Workflows, Automation Builder, Data Import & Client Data Package Studio (CSV/XLSX/XLS/JSON/XML/PDF/ZIP), Email Center, WhatsApp Workspace (manual link + Meta Cloud API), Attachments, Backups & DR, Monitoring, VAPT/Hosting records, Mobile Sync (`syncChanges`).

---

## 4. Dependencies

- **Production (`package.json`):** `@e965/xlsx`, `bcryptjs`, `cookie-parser`, `express`, `fast-xml-parser`, `google-auth-library`, `jsonwebtoken`, `multer`, `nodemailer`, `pdf-parse`, `pdfkit`, `pg`, `yauzl`, `yazl`.
- **Dev:** `playwright` (`^1.66.0`).
- **Optional:** `@napi-rs/canvas` (`^1.2.1`).
- **Install Result:** 199 packages installed cleanly on Apple Silicon `arm64` in 6 seconds (`npm install --no-audit --no-fund`).
- **Deprecation Warnings Observed:**
  - `node-domexception@1.0.0` (transitive)
  - `jpeg-exif@1.1.4` (transitive)
  - `crypto-js@4.2.0` (discontinued upstream)

---

## 5. Environment Variables & External Integrations

| Variable / Group | Purpose | Local Status |
|---|---|---|
| `PORT` | HTTP listening port (`4173`) | Configured |
| `NODE_ENV` / `APP_ENV` | Runtime mode (`development`) | Configured |
| `JWT_SECRET` | Session signing key (96-hex-char CSPRNG secret) | Configured (mode `0600`, not printed) |
| `INITIAL_SUPERADMIN_EMAIL` | Seeded Super Admin email (`superadmin@techdefenders.in`) | Configured |
| `INITIAL_SUPERADMIN_PASSWORD` | Required >=12 chars on clean first boot | Generated locally in `.env` (mode `0600`, not printed) |
| `DATABASE_URL` | PostgreSQL connection string | Blank (safe local JSON mode active) |
| `BREVO_API_KEY` / `SMTP_*` | Transactional Email / OTP | Blank — provider reports `disabled` |
| `MSG91_AUTH_KEY` | Automated India DLT SMS | Blank — provider reports `disabled` |
| `META_WHATSAPP_TOKEN`, `META_PHONE_NUMBER_ID` | Meta WhatsApp Cloud API | Blank — provider reports `disabled` |
| `SANDBOX_*` | GST e-Invoice / E-Way Bill | Blank — provider reports `disabled` |
| `GOOGLE_CLIENT_ID` | Google Identity Services Sign-In | Blank — disabled |
| `OLLAMA_ENABLED`, `OLLAMA_URL`, `OLLAMA_MODEL` | Local AI Quote Draft | `false` — Ollama not installed |

---

## 6. Issues, Risks & Mac Compatibility Findings

### Security Risks Identified (Existing Repo)
1. **Plaintext credentials committed in documentation:** `docs/LOCAL_SETUP_GUIDE.md` contains a hardcoded Super Admin email and password, and `START.bat` echoes a legacy credential. These were **not** used or printed. Rotate any matching production password immediately and purge sensitive values from documentation/history.
2. **Legacy `DATABASE_SSL` config:** `db/store.js` uses `{ rejectUnauthorized: false }` when `DATABASE_SSL !== 'false'`. Consider verifying CA certificates in production.
3. **In-memory rate limiter:** `src/middleware.js` stores rate-limit buckets in process memory (single-instance only; documented in `docs/SECURITY.md`).
4. **Deprecated transitive dependency:** `crypto-js@4.2.0` flagged during install.
5. **Uncommitted/scratch scripts tracked in repo:** `scratch/` directory contains historical patch scripts.
6. **Production single-instance JSON caution:** Local JSON store lacks ACID multi-collection transactions and multi-instance locking; production must use PostgreSQL (`DATABASE_URL` + `REQUIRE_PERSISTENT_STORAGE=true`).

### Bugs / Discrepancies Found
1. **Missing landing page asset (`404`):** Playwright verified that `http://localhost:4173/assets/cta-bg.webp` returns `404 Not Found` on the landing page (`public/landing-v3.html`). No UI crash occurs, and the hero renders cleanly.
2. **Stale documentation:** `docs/KNOWN_ISSUES.md` claims `smoke-test.js` fails due to legacy OTP assertions, but `smoke-test.js` currently passes **68/68** checks. `START.bat` lists an outdated 9-character password that fails `db/seed.js`'s 12-character minimum. `README.md` still refers to `v4.2.0` while `package.json` is `v4.6.0`.
3. **API endpoint note:** `GET /api/dashboard` returns `404`; the real dashboard KPI endpoint is `GET /api/dashboard/summary` (returns `200`).

### macOS & Apple Silicon Compatibility
- **No Node.js/Homebrew pre-installed** on the fresh MacBook Pro M5. Installed official SHA-256-verified `node-v22.24.0-darwin-arm64` (native Mach-O `arm64`) under `/Users/jigar/.gemini/antigravity/scratch/tools/node` (no `sudo` required).
- **Windows-only scripts:** `SETUP.bat`, `START.bat`, `CONFIGURE-BREVO.bat`, and `scripts/*.ps1` remain untouched.
- **New macOS scripts added:** [setup-mac.sh](file:///Users/jigar/.gemini/antigravity/scratch/tech-defenders-os/setup-mac.sh) and [start-mac.sh](file:///Users/jigar/.gemini/antigravity/scratch/tech-defenders-os/start-mac.sh) (executable `0755`).
- **`scripts/configure-ollama.js`:** Contains Windows `.exe` fallback paths, but also checks `ollama` on `PATH` and exits gracefully if Ollama is absent.
- **Core server & dependencies:** Fully compatible with macOS Apple Silicon (`arm64`) — no native build errors.

---

## 7. Automated Test Results (All 22 Suites — 100% Isolated Temp Data)

| Suite | Result |
|---|---|
| `npm run smoke` | 68 passed, 0 failed |
| `npm run test:v3` | 34 passed, 0 failed |
| `npm run test:integrations` | 22 passed, 0 failed |
| `npm run test:operations` | 32 passed, 0 failed |
| `npm run test:p0` | 31 passed, 0 failed |
| `npm run test:p1` | 20 passed, 0 failed |
| `npm run test:banking` | 11 passed, 0 failed |
| `npm run test:quality` | 12 passed, 0 failed |
| `npm run test:enterprise` | 17 passed, 0 failed |
| `npm run test:hub` | 19 passed, 0 failed |
| `npm run test:ai-command` | 8 passed, 0 failed |
| `npm run test:workforce` | 13 passed, 0 failed |
| `npm run test:service-lifecycle` | 14 passed, 0 failed |
| `npm run test:release4` | 16 passed, 0 failed |
| `npm run test:role-access` | 13 passed, 0 failed |
| `npm run test:phase0-security` | 10 passed, 0 failed |
| `npm run test:foundation` | 10 passed, 0 failed |
| `npm run test:phase2` | 14 passed, 0 failed |
| `npm run test:persistence` | 2 passed, 0 failed |
| `npm run test:google` | 3 passed, 0 failed |
| `npm run test:attachments` | 63 passed, 0 failed |
| `npm run test:whatsapp` | 77 passed, 0 failed |
| **TOTAL** | **509 passed, 0 failed** |

---

## 8. Live Browser & API Verification (Playwright + Google Chrome)

- `chrome_devtools` MCP was not active in this session, so live browser verification ran via installed **Playwright `1.66.0` + `/Applications/Google Chrome.app`** against `http://localhost:4173`.
- `GET /api/health` -> `200` (`ok: true`, `version: "4.6.0"`, `storage.mode: "json"`, `ready: true`)
- `GET /` -> `200` (*Tech Defenders OS | Business Command Centre*) — renders cleanly; 1 missing asset `404` (`/assets/cta-bg.webp`)
- `GET /portal` -> `200` (*Tech Defenders Secure Portal*)
- `GET /app.html` (unauthenticated) -> redirects cleanly to `http://localhost:4173/login`
- `GET /login` -> `200` (*Sign In — Tech Defenders OS*) — logo, email/password inputs, Sign In button render cleanly
- Invalid login test -> `401`, UI displays `"Invalid email or password"` (confirms live backend connection)
- Valid Super Admin login -> `200`, HTTP-only cookie issued, redirects to `http://localhost:4173/app.html#/dashboard`
- Live routes verified: `#/dashboard`, `#/crm/customers`, `#/sales/invoices`, `#/inventory/products`, `#/admin/platform`
- Live API checks: `GET /api/dashboard/summary` (`200`), `/api/auth/me` (`200`), `/api/crm/leads` (`200`), `/api/crm/customers` (`200`), `/api/sales/quotations` (`200`), `/api/sales/invoices` (`200`), `/api/inventory/products` (`200`), `/api/inventory/summary` (`200`), `/api/admin/global/users` (`200`), `/api/admin/organizations` (`200`), `/api/integrations/status` (`200` — all 4 providers `disabled`), `/api/finance/accounts` (`200`), `POST /api/auth/logout` (`200`)
- JavaScript runtime `pageerror` count: **0**
- Backend server errors: **0**

---

## 9. Restart Instructions

After restarting your MacBook Pro M5:

```bash
cd /Users/jigar/.gemini/antigravity/scratch/tech-defenders-os
./start-mac.sh
```

Then open **http://localhost:4173/login** in your browser. To launch with the browser opening automatically:

```bash
OPEN_BROWSER=true ./start-mac.sh
```

Your local workspace data is stored in `data/` (with automatic startup snapshots in `backups/`), and your local-only configuration is in `.env` (`chmod 600`, ignored by Git).
