# TECH DEFENDERS ONE — Product Enhancement Report

Date: 2026-12-11 · Project: `tech-defenders-os` · Companion docs: `PRODUCT_ENHANCEMENT_PLAN.md`, `PRODUCT_ENHANCEMENT_PROGRESS.md`, addendum in `MODULE_FUNCTIONALITY_AUDIT.md`.

## 1. Existing features inspected (before changes)
Express + JWT cookie auth, RBAC (`ROLE_PERMS`, per-user module/app/widget access), org isolation on every route, generic JSON/Postgres document store, blob `file-storage` service, 18 module groups / ~124 routes, hash SPA with unified workspace shell. Baseline `npm run smoke`: **69/69**. Existing partial uploads found: customer documents (PDF/image data-URL), **sales documents with no MIME allowlist/signature/entity check**, employee documents, client documents via import studio, service visit photos, email artwork. Existing reusable capabilities found and extended rather than rebuilt: dashboard search, notifications store, CRM activities + audit log, approval workflows (`/api/v3/approvals`), Data Import studio, report exports.

## 2. Priority-1 fixes (security/data integrity)
- **Legacy sales documents hardened** (`src/routes/sales.js`): entity type allowlist + record must exist in the caller's org; file type verified by extension **and signature** via shared validator (was: any client-supplied MIME, inline disposition, crash on missing blob, no audit). Safe headers (`nosniff`, CSP sandbox, private cache), 404 on missing file, audit on upload/delete.
- Customer documents now use the shared signature validator (types extended to DOC/DOCX/XLS/XLSX/CSV/TXT, legacy 1.5 MB cap retained).
- Employee document publish/version paths now verify file signatures.
- No auth architecture change; no DB reset; production records untouched (all tests use isolated temp DATA_DIRs).

## 3. Universal attachment system — Implemented and tested
- Service `src/services/attachment-service.js` + API `/api/attachments` (`src/routes/attachments.js`):
  modules list, Document Center list, multi-upload (≤10 files, per-file results), record listing, metadata, history, secure download/preview (inline only for PDF/images/TXT/CSV), replace (version++), delete, orphan sweep.
- Validation: extension allowlist (PDF, DOC/DOCX, XLS/XLSX, CSV, PPT/PPTX, TXT, JPG/JPEG, PNG, WEBP; ZIP only on project/VAPT/hosting/generic modules), magic-byte signature per type, MZ/ELF always rejected, double-extension rejection, size cap `ATTACHMENT_MAX_MB` (default 10, clamped 1–25, also bounded by storage cap), canonical MIME from extension+signature (browser MIME never trusted), safe server-side storage keys via existing `file-storage` (private blobs / Postgres `td_files`), no public URLs, auth+org+module/record permission checks on every operation, audit + activity + owner notification (deduped) side effects.
- Metadata stored: id, original/safe names, canonical MIME, ext, size, sha256, storage key (never exposed), module, recordId + label, description, uploadedBy/name, version, download count, history, timestamps, orgId.
- Malware scanning: honest integration point — `scanStatus` is `not_configured` unless `ATTACHMENT_MALWARE_SCAN_URL` is configured; nothing claims files were scanned.
- Frontend component `public/js/attachments.js`: drag-and-drop, browse, multi-select, XHR progress, per-file retry/remove, type badges, preview (image/PDF/text), download, replace, delete, counts, uploader + timestamps; **staged mode** for create forms (files upload after the record is created) via `Core.formModal({ attachments })`.

### Forms/detail views receiving upload support
Lead (create/edit), Customer (create/edit + 360 view), Deal, Task (create + Files/Comments), Service Ticket (create + detail modal), Expense claim, Employee (create + Files), Product (create/edit), Quotation editor, GST Invoice editor, Project (create), VAPT assessment/finding, Hosting record. Legacy customer/sales/employee/client documents remain downloadable and appear in the Document Center aggregation.

### Document Center — Implemented and tested
`#/documents`: permission-filtered across all modules + legacy stores; search by filename/record/description, filter by module/type/date range/uploader/record, storage usage KPIs, preview/download/delete (permission-aware), related-record navigation, upload modal with module + record picker (staged via search ids).

## 4. Platform improvements
- **Global search** — extended to contacts, deals, tasks, expenses, employees, projects, documents (all with record ids, org+permission filtered); frontend: grouped results, server-side recent searches, keyboard navigation (↑/↓/Enter/Esc).
- **Notification Center** — `#/notifications`: history, unread filter, per-item read, mark-all, category preferences (enforced in `notify()` and list filtering), dedupe keys/windows in `notify()`. Events wired: lead/task assignment, invoice generated, payment received, document uploaded, critical/high VAPT findings (+ existing ticket/approval/automation notifications).
- **Activity timeline** — `GET /api/hub/timeline` merging activities + audit events + attachment/approval events; rendered on Customer 360 and Ticket detail (`Core.Attachments.mountTimeline`).
- **Tasks/reminders** — description, start date, reminder lead-time, comments endpoint + UI, `completedAt`; reminder runner (overdue/due tasks, overdue invoices, pending approvals, AMC/hosting expiry, SLA breaches, project deadlines) callable via `POST /api/hub/reminders/run`, Notification Center button, and the existing server maintenance job (hourly, deduped).
- **Approvals** — existing workflow engine reused; pending approvals now surface in dashboard + reminder notifications; expenses/attachments integrate with it. No bypass added.
- **Saved views + export** — `savedViews` collection + `/api/hub/views` CRUD (per user/org); generic permission-checked CSV export `GET /api/hub/export/:entity.csv` (customers, leads, invoices, quotations, expenses, tickets, products, tasks, employees, suppliers, receipts, projects) with q/status/date filters; UI bar wired into Leads. Import remains the existing Data Import studio (mapping/validation/error report already present — not duplicated).
- **Dashboard** — real-data extras only: period filter (month/quarter/year) for collected/invoiced KPIs, pending approvals, active projects, upcoming deadlines, recent documents; permission-gated, with empty states.
- **VAPT module (new, was NOT IMPLEMENTED)** — `/api/vapt`: assessments, findings lifecycle (open→confirmed→remediating→verified/closed/risk_accepted), severity + CVSS, remediation due dates, evidence attachments, summary counts; page `#/service/vapt`.
- **Hosting & Domains register (new)** — `/api/hosting`: domain/hosting/SSL records, provider/registrar, cost, auto-renew, expiry flags; page `#/admin/hosting`. Register/tracking only (no provisioning).

## 5. Database / migrations
Additive only: new store collections `attachments`, `savedViews`, `searchHistory`, `vaptAssessments`, `vaptFindings`, `hostingRecords` (work in both JSON-file and Postgres `td_records` modes; blobs reuse existing `td_files`). No destructive migration, no existing collection/records altered structurally (new optional fields only).

## 6. Files created / modified
Created: `src/services/attachment-service.js`, `src/services/reminders.js`, `src/routes/attachments.js`, `src/routes/hub.js`, `src/routes/vapt.js`, `src/routes/hosting.js`, `public/js/attachments.js`, `public/js/pages-documents.js`, `attachments-test.js`, `PRODUCT_ENHANCEMENT_PLAN.md`, `PRODUCT_ENHANCEMENT_PROGRESS.md`, `PRODUCT_ENHANCEMENT_REPORT.md`.
Modified: `db/store.js`, `src/util.js`, `src/routes/dashboard.js`, `src/routes/crm.js`, `src/routes/sales.js`, `src/routes/document-self-service.js`, `server.js`, `public/app.html`, `public/js/core.js`, `public/js/pages-core.js`, `public/js/pages-commerce.js`, `public/js/pages-ops.js`, `public/js/pages-p0.js`, `public/css/tech-defenders-one.css`, `package.json`, `MODULE_FUNCTIONALITY_AUDIT.md` (addendum).
Note: the working tree already contained unrelated uncommitted changes (landing pages, styles, smoke-test, inventory docs) before this session; those were left untouched.

## 7. Tests executed
- Syntax: `node --check` on every created/modified JS file — pass.
- New suite `attachments-test.js`: **63 passed, 0 failed** — PDF/image/spreadsheet/CSV multi-upload, preview, download, replace (+content verification), delete, executable rejection, spoofed-PDF rejection, double-extension rejection, oversized rejection, ZIP policy per module, unauthenticated denial, cross-org download/upload denial, viewer permission boundaries, persistence after re-list, Document Center filters + tenant isolation, legacy sales-doc hardening (4 checks), search incl. documents/tasks, recent searches, assignment notification + per-item read + preference suppression, timeline document events, saved views CRUD, reminder runner, CSV export allow/deny, VAPT lifecycle + evidence, hosting expiry + permission, dashboard period, unauthenticated list.
- Full regression `npm test`: **exit 0** — every pre-existing suite passes (smoke 69, + 20 suites, + new attachments 63). Existing auth/RBAC/org isolation/records intact; no feature removed (legacy document endpoints remain compatible).

## 8. Classification
| Feature | Status |
|---|---|
| Universal attachments API + component + Document Center | **Implemented and tested** |
| Form attachment sections (listed in §3) | **Implemented and tested** (backend + component); browser-render not headlessly verified |
| Legacy upload hardening | **Implemented and tested** |
| Global search extension, recents, keyboard | **Implemented and tested** (API + component logic; browser render not headlessly verified) |
| Notification Center + preferences + dedupe + reminders | **Implemented and tested** |
| Activity timeline endpoint + customer/ticket UI | **Implemented and tested** |
| Task enhancements (description/dates/comments/reminders) | **Implemented and tested** |
| Saved views + CSV export backend; Leads UI bar | **Implemented and tested**; UI adoption on remaining lists = incremental (component ready) |
| Dashboard period + real-data widgets | **Implemented and tested** |
| VAPT workflow + Hosting register | **Implemented and tested** |
| Malware scanning | **Blocked by external dependency** — integration point + honest status only; configure `ATTACHMENT_MALWARE_SCAN_URL` + scanner to enable |
| Excel/PDF export beyond existing report studio | **Not implemented in this pass** (CSV export + existing report exports cover current workflows) |
| Responsive browser verification at 390/768/1024/1366/1440/1920 | **Implemented but not fully tested** — CSS follows existing responsive system with 640px fallbacks for new components; no headless browser exists in this environment to render-verify |

## 9. Build / run status
No build step exists (plain Node/Express + static SPA). App verified booting on a spare port with new routes responding (401 unauthenticated). A pre-existing instance was already listening on port 4173 from before these changes: it serves the new static files but its in-memory backend is stale — **restart that process** (`node server.js`) to activate the new APIs.

## 10. Remaining blockers / next steps
1. Restart the 4173 process to load new backend routes.
2. Configure a malware scanner (`ATTACHMENT_MALWARE_SCAN_URL`) if policy requires scanning; UI already reports status honestly.
3. Roll the SavedViews/export bar and inline attachment sections out to remaining list pages incrementally (component is generic).
4. Browser-render responsive pass at the six target widths once a browser test environment is available.
