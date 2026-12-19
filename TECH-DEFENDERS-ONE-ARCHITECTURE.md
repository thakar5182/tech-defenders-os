# Tech Defenders One - Architecture

## Overview

Tech Defenders One is a centralized, full-stack JavaScript enterprise SaaS platform transforming Tech Defenders OS v4.6.0 into a complete all-in-one business operating system. The architecture features dual-mode storage, a comprehensive RBAC matrix, and 66 applications across 9 controlled releases.

## Technology Stack

- **Runtime**: Node.js >= 22.3.0
- **Framework**: Express.js
- **Database**: PostgreSQL (`pg`) or JSON file storage (default)
- **Authentication**: JWT in httpOnly cookies, bcrypt passwords
- **Email**: Brevo transactional API (configured)
- **Deployment**: Render, Heroku, or any Node.js hosting

## Storage Architecture

Dual-mode from `db/store.js`:

1. **JSON File Mode** (default): 100+ collections in `data/`, synchronous API for local development/tests
2. **PostgreSQL Mode**: Requires `DATABASE_URL`, `td_collections`, `td_schema_migrations`, `td_records` tables

## Shared Services (from `src/util.js`)

Central services used by all applications:

- **RBAC Matrix**: `ROLE_PERMS` with 8 roles (super_admin, admin, sales_manager, sales_exec, purchase_manager, store_manager, production_manager, accountant, service_manager, engineer, employee, viewer), `can()`, `canUseApp()`, `effectiveAccess()`
- **Numbering**: `nextNumber()`, `peekNumber()` with fiscal year prefixes (QTN, SO, INV, RCP, CN, PRQ, RFQ, PO, GRN, JO, TKT)
- **GST Engine**: `computeDoc()` - intra-state (CGST+SGST) vs inter-state (IGST)
- **Audit Logging**: `audit()` with SHA-256 hash-chained `auditEvents` collection
- **Notifications**: `notify()` for org-wide notification insertion
- **Dashboard Widgets**: `DASHBOARD_WIDGETS` with `ROLE_WIDGET_ALLOWLIST`
- **Sequence Prefixes**: `SEQ_PREFIX` object (quotation, salesOrder, invoice, etc.)

## Application Ecosystem (66 apps, 9 releases)

**Release 1** (Foundation): Branding, app registry, duplicate detection, design system, app launcher, org management, auth preservation, RBAC, shared services, navigation, global search, audit logging

**Release 2** (CRM/Sales): TD CRM, TD Sales, TD CPQ, TD Bookings, TD Customer Portal, sales analytics

**Release 3** (ERP/Finance): TD Books, TD Invoice, TD Billing, TD Expense, TD Payments, TD Tax, TD Procurement, TD Inventory, TD Warehouse, TD Supply Chain, TD Manufacturing

**Release 4** (Marketing/Commerce): TD Campaigns, TD Marketing Automation, TD Social, TD Forms, TD Surveys, TD Website Studio, TD Commerce, TD Visitor Intelligence, TD Events

**Release 5** (HR/Workforce): TD People, TD Recruit, TD Payroll, TD Performance, TD Learning

**Release 6** (Productivity/Collab): TD Projects, TD Sprints, TD Tasks, TD Calendar, TD Notes, TD WorkDrive, TD Writer, TD Sheet, TD Show, TD Sign, TD Cliq, TD Meeting, TD TeamInbox, TD Connect

**Release 7** (Support/IT): TD Desk, TD Knowledge, TD Assist, TD ITSM, TD Device Manager, TD Security Center, TD Vault, TD Asset Manager, TD Field Service

**Release 8** (Analytics/AI/Dev): TD Analytics, TD DataPrep, TD Data Warehouse, TD Flow, TD Creator, TD RPA, TD Developer Hub, TD App Marketplace, TD Admin Center, TD AI, TD AI Studio, TD Automate

**Release 9** (Testing/Readiness): E2E testing, integration testing, security audit, tenant isolation, performance testing, backup verification, documentation, release candidate, production readiness

## Release Program

Controlled 9-release program (do not create 66 applications in one uncontrolled change). Current focus: Release 1 — Product Foundation.

## Key Directories

- `src/routes/` — Express route handlers (66+ files mounted in `server.js`)
- `src/services/` — Business logic (communications, automation, imports, backup, monitoring)
- `db/` — Migrations, seeding, store layer (100+ COLLECTIONS, seed.js, migrations.js)
- `public/` — Static frontend (index.html, app.html, portal.html, CSS, JS, assets, manifest.webmanifest)
- `routes/` — Legacy route files (pre-refactor, still functional)
- `scripts/` — Bootstrap and configuration scripts (setup.bat, START.bat, CONFIGURE-BREVO.bat)

## Security Model (per master prompt)

- **Authentication**: Email/password only (NO Google login, NO OTP login in production, NO public signup)
- **Authorization**: RBAC matrix enforced server-side on every sensitive API (frontend hiding ≠ security)
- **Organization Isolation**: All API queries filtered by orgId; users cannot access other org's data
- **Session Security**: JWT in httpOnly cookie (td_token), sameSite=strict, tokenVersion revocation check
- **Rate Limiting**: 12 login attempts per 60s per IP (loginLimiter middleware)
- **Production Credentials**: JWT_SECRET must be 32+ chars; INITIAL_SUPERADMIN_PASSWORD must be 12+ chars
- **No Plain-text Passwords**: bcrypt minimum 12 characters
- **Audit Trail**: SHA-256 hash-chained auditEvents for all sensitive actions

## API Design

- **Base Path**: `/api/`
- **Authenticated Routes**: All routes except `/api/health`, `/api/auth/*` (public flow)
- **Response Format**: `{ success: true, data: ... }` or `{ error: "message", code: "ERROR_CODE" }`
- **Health Check**: `{ ok: true, name: "Tech Defenders OS", version, storage: { mode, durable, ready, schemaVersion } }`

## Key Dependencies (package.json)

- `@e965/xlsx`: ^0.20.3, `bcryptjs`: ^2.4.3, `express`: ^4.22.3, `fast-xml-parser`: ^5.11.1, `google-auth-library`: ^11.0.2, `jsonwebtoken`: ^9.0.2, `multer`: ^2.3.0, `nodemailer`: ^10.0.10, `pdf-parse`: ^2.4.5, `pdfkit`: ^0.17.2, `pg`: ^8.23.0, `yauzl`: ^3.4.0, `yazl`: ^3.3.1

## Storage Modes

- **JSON Mode** (default): `node server.js` works without DATABASE_URL, uses `db/store.js` JSON files in `data/`
- **PostgreSQL Mode**: Set `DATABASE_URL` env variable for production, migrations run via `npm run db:migrate`