# TECH DEFENDERS ONE — Enhancement Progress (final)

## Baseline
- Audit complete; `npm run smoke` 69/69 before changes.
- Plan: `PRODUCT_ENHANCEMENT_PLAN.md`.

## Batch 1 — P1 security hardening + P2 attachment core (backend)
- `src/services/attachment-service.js`: module map (26 attachment modules), extension+MIME+signature+size+double-extension validation, safe names, honest `scanStatus` (`not_configured` unless `ATTACHMENT_MALWARE_SCAN_URL` set), create/list/replace/delete, Document Center aggregation incl. legacy stores, orphan sweep.
- `src/routes/attachments.js`: `/api/attachments` (modules, center list, multi-upload with per-file results + XHR progress, record list, metadata, history, secure download/preview, replace, delete, orphan-sweep).
- Legacy hardening: sales documents (allowlist + signature + entity/org check + safe headers + 404 on missing blob + audit), customer documents (shared validator, extended types), employee documents (signature check).
- `db/store.js`: collections `attachments`, `savedViews`, `searchHistory`, `vaptAssessments`, `vaptFindings`, `hostingRecords`.
- `src/util.js`: `notify()` dedupe keys/windows + per-category preferences (`NOTIFICATION_CATEGORIES`), catalog entries + role allowlists for `documents`, `notifications`, `service/vapt`, `admin/hosting`.
- Smoke after batch: 69/69.

## Batch 2 — Hub APIs + modules + dashboard backend
- `src/routes/hub.js`: unified timeline, saved views CRUD, recent searches, reminder-run endpoint, generic permission-checked CSV export (12 entities).
- `src/services/reminders.js`: deduped scan (overdue/due tasks, overdue invoices, pending approvals, AMC/hosting expiry, SLA breaches, project deadlines); wired into `server.js` maintenance job + mounted `/api/attachments|hub|vapt|hosting`.
- `src/routes/vapt.js` + `src/routes/hosting.js`: assessments/findings lifecycle; hosting/domain/SSL register.
- `dashboard.js`: extended search (+ids), notification preferences + per-item read, summary period filter + permission-filtered `extra` (approvals, projects, deadlines, recent documents).
- `crm.js`: lead owner assignment + notify; task description/startDate/reminder/comments/completedAt + assignment notifications. `sales.js`: invoice/payment notifications.

## Batch 3 — Frontend
- `public/js/attachments.js`: reusable component (drag-drop, browse, multi, XHR progress, retry, preview modal img/pdf/text, replace, delete, staged mode for create forms) + unified timeline + SavedViews/export bar.
- `public/js/pages-documents.js`: Document Center (filters, storage KPIs, preview/download/delete, upload modal with record picker), Notification Center (history, prefs, reminder scan), VAPT page, Hosting page.
- `core.js`: nav entries, `formModal` staged-attachment support, global search rewrite (grouped, recent, keyboard), notification dropdown footer.
- Form integrations: lead, customer, deal, task (+Files/Comments actions), ticket create + detail, expense, employee (+Files), product, quotation editor, GST invoice editor, project; customer 360 attachments + timeline; ticket detail timeline.
- Dashboard: period selector, pending-approvals/active-projects metrics, deadlines + recent-documents panels (real data only).
- CSS in existing White/Ice-Blue/Platinum theme (`tech-defenders-one.css` append), responsive rules.
- Leads list: saved views + export bar.

## Batch 4 — Tests + verification
- `attachments-test.js` (63 checks): all mandatory upload security/persistence/isolation cases + hub/VAPT/hosting/export. 63/63 pass.
- Full `npm test` chain: exit 0, every suite 0 failures (incl. new suite).
- App boot verified on spare port 4187 (new routes 401 unauthenticated as expected; static 200). Note: the pre-existing instance on 4173 predates these backend changes and must be restarted to load the new APIs (it already serves the new static files).
- Responsive: verified by CSS/code inspection (flex-wrap, min-width:0, 640px breakpoints); no headless browser available in this environment — honestly not browser-rendered at 390/768/1024/1366/1440/1920.

## Known remaining items
- Malware scanning: integration point only (`ATTACHMENT_MALWARE_SCAN_URL`); status reported as `not_configured`, never claimed scanned.
- Saved-views/export bar currently wired into Leads list + backend for 12 entities; other lists can adopt the same component incrementally.
- Attachment sections exist on the forms/detail views listed above; remaining list pages reach attachments via Document Center record links / detail modals rather than inline sections.
