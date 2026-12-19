# TECH DEFENDERS ONE — Product Enhancement Plan

Date: 2026-12-11 · Owner role: Principal Product Architect / Full-stack / Security / QA

## 1. Existing application (audited before changes)

- Stack: Express 4 + JWT (httpOnly cookie `td_token`, Bearer also accepted), RBAC in
  `src/util.js` (`ROLE_PERMS`, per-user `moduleAccess`/`appAccess`/`dashboardWidgets`),
  organization isolation via `req.org` on every route, generic document store
  (`db/store.js`: JSON files locally, PostgreSQL `td_collections`/`td_records`/`td_files` in prod).
- Frontend: hash-routed SPA (`public/app.html`), `Core` in `public/js/core.js`, page modules
  `pages-*.js`, unified module-workspace shell, global search box + notification dropdown already present.
- Modules (18 groups / ~124 routes, see `MODULE_FUNCTIONALITY_AUDIT.md`): CRM, Sales, Purchase,
  Inventory, Manufacturing, Service, Finance, HR, Projects, Operations, Reports, Communication,
  Automations, Data Import, Administration + Client Portal + Mobile API. Baseline: `npm run smoke` 69/69 pass.
- DB migrations: `db/migrations.js` v1 `td_files` blob table exists (used by `src/services/file-storage.js`),
  v2 normalized backfill. New collections are safe in the generic store (JSON + Postgres both handle new names).

### Existing document handling found (fragmented)
| Surface | Where | Types | Limits | Gaps |
|---|---|---|---|---|
| Customer documents | `POST /api/crm/customers/:id/documents` | PDF/PNG/JPG/WEBP (data-URL) | 1.5 MB | No signature check; customer-only |
| Sales documents (quotations) | `POST /api/sales/documents` | **any MIME from client** | 2 MB | **No allowlist, no signature check, inline download, no entity/org existence check, crash if blob missing — Priority-1 fix** |
| Employee documents | `/api/workspace/employee-documents` | PDF/PNG/JPG/WEBP | 1.5 MB | No signature check |
| Client documents | `/api/ops/documents` (import studio) | import package files | — | storedPath on disk |
| Service visit photos | `/api/enterprise-controls/service/visits/:id/photos` | PNG/JPG/WEBP | 1.5 MB | photo-only |
| Email artwork / imports | `/api/ops` multer | images / zip,csv,xlsx… | env | one-off |

No universal attachment service, no Document Center aggregating all sources, most create/edit forms
(expenses, invoices, projects, tickets, employees, products, deals, POs…) have no upload section.

### Existing capabilities reused (not rebuilt)
- Global search endpoint (`/api/dashboard/search`, permission-aware), notifications store + bell dropdown,
  CRM `activities` timeline + hash-chained `auditEvents`, approval workflows (`/api/v3/approvals/*` in
  `advanced.js`), Data Import studio (CSV/XLSX/ZIP/PDF with mapping/validation/error report),
  report exports (CSV/PDF), dashboard widgets with real data, file-storage blob service.

## 2. Prioritized implementation plan

1. **P1 Security fixes** — harden legacy sales-document endpoint (allowlist + signature sniff + entity/org
   check + safe headers + missing-blob 404 + audit); signature-check customer/employee document paths via shared validator.
2. **P2 Universal attachments** — new `attachments` collection + `src/services/attachment-service.js`
   (extension+MIME+signature+size+double-extension validation, canonical MIME, safe names, `file-storage`
   blobs, `scanStatus` honest integration point — never claims scanning when unconfigured),
   `src/routes/attachments.js` (`/api/attachments`: modules, record list, multi-upload, metadata, download/preview,
   replace, delete, Document Center list with filters + legacy aggregation + storage usage),
   reusable frontend component `public/js/attachments.js` (drag-drop, multi, progress via XHR, preview, retry, replace/delete).
   Module map covers CRM (lead/customer/contact/deal/meeting/task), Sales (quotation/order/invoice/receipt/credit-note),
   Finance (expense, purchase bill), HR (employee/leave), Projects (project/work-order/task), Service (ticket),
   Inventory (product), Purchase (po/supplier), VAPT, Hosting, generic Document Center uploads.
3. **P3 Form integration** — `Core.formModal` gains staged-attachment support (files staged in modal, uploaded after
   the record is created and its id returned); attachment sections added to detail/edit views
   (customer, quotation edit) and create forms (lead, customer, deal, task, ticket, expense, employee, project,
   product, invoice flow via detail/next-step). Document Center page `#/documents`.
4. **P4 Search / Notifications / Timeline** — extend `/api/dashboard/search` (contacts, deals, tasks, expenses,
   employees, projects, documents; grouped-ready fields), server-side recent searches, keyboard navigation in the
   search popover; notification center page `#/notifications` (history, per-item read, mark-all, preferences with
   server-side filtering + dedupe in `notify()`); unified timeline endpoint `/api/hub/timeline` merging activities +
   audit events + attachment/approval events, rendered as reusable `Core.timeline`.
5. **P5 Tasks & approvals** — task fields (description, start date, reminder, comments, completedAt), assignment +
   overdue reminder notifications via a deduped reminder runner (also hooked into the existing maintenance job);
   approvals already exist — wire expense/document events into notifications and attachment support.
6. **P6 Filters / saved views / export** — `savedViews` collection + `/api/hub/views` CRUD per user/org;
   generic permission-checked CSV export `/api/hub/export/:entity.csv` for major lists; import stays with the
   existing Data Import studio (documented, not duplicated).
7. **P7 Module gaps from audit** — VAPT workflow (`/api/vapt`: assessments, findings lifecycle, severity, evidence via
   attachments, remediation status) and Hosting/Domain register (`/api/hosting`: records, expiry alerts) — both
   listed NOT IMPLEMENTED in `MODULE_FUNCTIONALITY_AUDIT.md`.
8. **P8 Dashboard/UI** — summary gains permission-filtered extras (pending approvals, active projects, upcoming
   deadlines, recent documents) + optional period filter; dashboard renders them from real data only; CSS for the
   new components in the existing White + Ice Blue + Platinum theme, responsive (390/768/1024+), no horizontal overflow.
9. **P9 Tests** — new `attachments-test.js` (isolated DATA_DIR): PDF/image/spreadsheet multi-upload, preview, download,
   replace, delete, invalid + spoofed + oversized rejection, unauthenticated + cross-org denial, persistence after
   re-list, Document Center filters, search/notifications/views/timeline/VAPT/hosting checks, legacy sales-doc hardening;
   then full `npm test` regression.

## 3. Rules followed
Reuse existing auth/RBAC/store/file-storage; no auth architecture change; no DB reset; migrations only additive
(new collections need none in this store; Postgres `td_files` already exists); every new endpoint org-scoped +
permission-checked server-side; no mock data; progress recorded in `PRODUCT_ENHANCEMENT_PROGRESS.md`.
