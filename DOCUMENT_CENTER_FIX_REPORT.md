# Document Center Fix Report — "API endpoint not found"

Date: 2026-12-11 · Project: TECH DEFENDERS ONE (`tech-defenders-os`)

## Exact root cause
**Stale server processes.** The Document Center backend (`GET /api/attachments`, registered in
`server.js:146` as `app.use('/api/attachments', require('./src/routes/attachments'))`) existed and was
correct in the code on disk, but the Node processes serving the app had been started **before** that
route was added and were never restarted. Express loaded all routes into memory at boot, so requests
fell through every router to the terminal handler `app.use('/api', …404…)`
→ `{"error":"API endpoint not found"}`. The frontend was served fresh from disk on every request
(static files), which is why the new Document Center page rendered while its API 404'd.

### Evidence (captured live before the fix)
| Check | Result |
|---|---|
| Frontend call | `public/js/pages-documents.js:29` → `Core.get('/attachments?…')`; `core.js:66` prefixes `/api` ⇒ **`GET /api/attachments?…`** (and `/api/attachments/modules` from the upload modal) |
| Backend registration | `server.js:146-149` mounts `/api/attachments`, `/api/hub`, `/api/vapt`, `/api/hosting` — present on disk |
| Running processes | PID 38248 (port 4175, started 17:40:44) and PID 44248 (port 4174, started 17:42:56); nothing on default 4173 |
| File timestamps | `src/routes/attachments.js` written **17:53:05**, `server.js` mount **17:54:07** — both *after* the running processes started |
| Probe of both instances | `GET /api/attachments/modules` → **404 `{"error":"API endpoint not found"}`** while `GET /app.html` → 200 (new static UI over stale API) |

So: the endpoint was **not missing from the codebase** — it was missing from the *running processes*.
No frontend URL/method was wrong, auth/RBAC were not blocking (requests never reached auth middleware),
and no database/service was missing.

## Fix applied
1. Stopped both stale processes (PIDs 38248, 44248 — verified `node server.js` for this project).
2. Started one fresh instance from the current code on the canonical port:
   `node server.js` → **http://localhost:4173** (persistent background process, PID 45876; banner/logs clean).
3. Verified the discriminator on the live instance: `GET /api/attachments/modules` and
   `GET /api/attachments?limit=5` without a session now return
   **401 `{"error":"Authentication required"}`** instead of 404 — route registered, auth enforced.
   `/app.html`, `/js/pages-documents.js`, `/js/attachments.js` all 200.

**No production code changes were needed in this repair** — the route, service, auth and org-isolation
logic were already implemented and tested in the enhancement pass. The repair was process lifecycle:
one current instance instead of two stale ones (which also removes the hazard of two processes writing
the same JSON data directory).

## Correct API route (as implemented previously, now live)
`GET /api/attachments` (list/Search/filter), `GET /api/attachments/modules`, `POST /api/attachments/upload`,
`GET /api/attachments/record/:module/:recordId`, `GET /api/attachments/:id`,
`GET /api/attachments/:id/download[?inline=1]`, `POST /api/attachments/:id/replace`,
`DELETE /api/attachments/:id`, `GET /api/attachments/:id/history` — all behind `requireAuth`,
org-scoped, permission-checked per module/record in `src/services/attachment-service.js`,
backed by the existing `file-storage` blob service (no duplicate storage system).

## Database changes
None in this repair. The `attachments` collection and related collections were added additively in the
enhancement pass (`db/store.js`); no migration, reset, or data change was performed here. Real user
data was not touched (only the server's normal startup snapshot backup was created, as on every boot).

## Test results (executed, not claimed)
New `doc-center-e2e-test.js` spawns a **real `node server.js` subprocess** on an isolated temp
`DATA_DIR` and runs the full Document Center flow over HTTP — **25 passed, 0 failed**:
- Route registered (401 unauthenticated, not 404); login works; modules endpoint returns modules.
- Upload test PDF → appears in Document Center list → persists after re-list (refresh) →
  filter by module + type → preview inline (`%PDF-`, inline disposition) → download
  (attachment disposition) → replace (v2) → delete → no longer retrievable.
- Security: unauthenticated list/download = 401; second-organization user: foreign download = 404,
  upload to foreign record rejected, document invisible in foreign list.
- Legacy regression: legacy CRM customer-document upload/download still work, and the legacy document
  appears in the Document Center aggregation; dashboard summary and CRM list still work.

Existing suites re-run on the final code: `npm run smoke` **69/69**, `npm run test:attachments`
**63/63**. (The full 21-suite `npm test` chain passed earlier on identical production code; no
production code changed during this repair.)

## Build and startup results
There is no build step (plain Node/Express + static SPA). Fresh instance boots cleanly on 4173
("TECH DEFENDERS ONE v4.6.0 · Running at http://localhost:4173"), serves the updated frontend,
and the new APIs respond behind authentication. The previous stale instances on 4174/4175 were
stopped; use **http://localhost:4173** now (hard-refresh the browser tab once so any cached page
shell picks up the current frontend if needed).

## Files modified in this repair
- Runtime only: stopped PIDs 38248/44248; started persistent instance on 4173.
- Created: `doc-center-e2e-test.js` (verification harness, isolated data dir), this report.
- No changes to routes, services, frontend, or database schema were required.

## Remaining blockers
- None for Document Center functionality. Authenticated verification against your *real* workspace
  data requires your login session in the browser (no credentials were available to this session);
  the identical code path was verified end-to-end against a spawned real server with isolated data.
- Malware scanning remains an integration point (`scanStatus: not_configured` until
  `ATTACHMENT_MALWARE_SCAN_URL` is configured) — unrelated to this bug.
- Operational note: after future backend code changes, restart the `node server.js` process —
  static frontend updates apply instantly, backend route changes only apply on restart.
