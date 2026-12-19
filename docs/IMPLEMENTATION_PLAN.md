# TECH DEFENDERS ONE — Implementation Plan

1. **Phase 1 — Audit & Checkpoint (Completed):**
   - Created Git tag `pre-transformation-checkpoint`.
   - Documented architecture, auth gaps, and module inventory.
2. **Phase 2 — Super Admin Authentication System:**
   - Update `db/seed.js` to idempotently bootstrap `superadmin@techdefenderss.com` with `Jigar@1990` (hashed via `bcryptjs`, configurable via env vars).
   - Remove public registration, OTP login, forgot/reset password, and Google OAuth routes from `src/routes/auth.js`.
   - Redesign `public/index.html` and `public/js/auth.js` to a premium login-only experience (Email, Password, Show/Hide Password, Remember Me, Sign In).
3. **Phase 3 — Super Admin User Management & RBAC:**
   - Verify and enhance `src/routes/admin.js` and `src/middleware.js` for Super Admin user creation, editing, password reset, activation/suspension, deletion safeguards, role/module/submodule/action permissions, session revocation, and audit logs.
4. **Phase 4 — Premium UI/UX Redesign:**
   - Upgrade `public/css/tech-defenders-one.css` and `public/css/styles.css` with unified enterprise design tokens (black, gold, neutral surfaces), refined typography, tables, modals, buttons, and collapsible sidebar.
   - Redesign `public/app.html` and `public/js/core.js` navigation and dashboard widgets.
5. **Phase 5 & 6 — Modules & Realistic Demo Data:**
   - Create `db/demo-seed.js` with idempotent Indian B2B demo data (INR, GST) across CRM, Sales, Finance, Inventory, Projects, HR, Marketing, Support, and Documents, plus a safe reset mechanism.
   - Verify all modules render and connect to backend APIs cleanly.
6. **Phase 7, 8 & 9 — Verification, Localhost Setup & Final QA:**
   - Create `START-TECH-DEFENDERS-ONE.bat`.
   - Run smoke, auth, RBAC, and module tests.
   - Generate final QA reports in `docs/`.
