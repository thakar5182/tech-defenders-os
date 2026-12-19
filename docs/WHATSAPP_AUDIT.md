# Tech Defenders OS — WhatsApp Module Audit Report

**Report Date:** 2026-12-18
**Application:** Tech Defenders Business OS v4.6.0
**Repository:** `c:\Users\thaka\.gemini\antigravity\scratch\tech-defenders-os`


## 0. Executive Summary

## 1. Repository Structure Inspection

### 1.1 Top-Level Files

| File | Size | Description |
|------|------|-------------|
| `package.json` | 2,604 bytes | Project metadata, scripts, dependencies (Playwright installed) |
| `server.js` | 23,002 bytes | Express server, route mounting, job queue, reminder worker, WhatsApp reminder runner |
| `.env` / `.env.example` | — | Environment configuration |
| `db/` | — | Database storage and schemas |

## 2. Backend API Routes (`src/routes/whatsapp.js`)

### 2.1 Public Routes (No Auth Required)

| Path | Method | Description |
|------|--------|-------------|
| `/api/whatsapp/webhook` | GET | Meta webhook verification (hub.mode, hub.verify_token, hub.challenge) |
| `/api/whatsapp/webhook` | POST | Meta webhook signature verification and inbound message processing |

### 2.2 Authenticated Routes (requireAuth middleware)

| Path | Method | Perms | Description |
|------|--------|-------|-------------|
| `/api/whatsapp/overview` | GET | `whatsapp.view` or `communication.view` | KPIs, message counts, reminder stats, unified contacts, public settings |
| `/api/whatsapp/contacts` | GET/POST | `whatsapp.view` / `whatsapp.create` | Unified contact list (CRM customers + contacts + leads), duplicate-safe contact creation |
| `/api/whatsapp/contacts/:id` | PATCH | `whatsapp.edit` | Contact update |
| `/api/whatsapp/conversations` | GET | `whatsapp.view` | Alias for unified contact list |

## 3. Frontend Application Architecture

### 3.1 Navigation Structure

WhatsApp appears in the following navigation locations:

| Location | Path(s) | Group | Items |
|----------|---------|-------|-------|
| **Sidebar** | `#/whatsapp/inbox`, `#/whatsapp/web`, `#/whatsapp/contacts`, `#/whatsapp/reminders`, `#/whatsapp/templates`, `#/whatsapp/ai`, `#/whatsapp/logs`, `#/whatsapp/settings` | WhatsApp group | 8 items |
| **All Apps** | `#/apps` | dashboard | Business Apps |
| **Application Launcher** | — | — | — |
| **Dashboard Shortcuts** | — | — | — |
| **Mobile Navigation** | — | — | — |

### 3.2 Frontend Pages (public/js/pages-whatsapp.js)

| Path | Description |
|------|-------------|
| `#/whatsapp/inbox` | Chats inbox — conversations list, thread pane, composer with send mode switcher (manual_link / cloud_api / note), attachments, AI draft |
| `#/whatsapp/web` | Official WhatsApp Web hub — QR code launching in dedicated window/tab, quick direct chat launcher, copy helper, and transparent notice explaining Meta's `X-Frame-Options: DENY` / CSP `frame-ancestors` policy |
| `#/whatsapp/contacts` | Unified contact directory pulling from CRM `customers`, `customerContacts`, and `leads` deduplicated by normalized E.164 phone digits; duplicate-safe `+ Add Contact` right-side drawer; consent status, notes, last communication date, and next follow-up date |
| `#/whatsapp/reminders` | Smart reminders — persistent `whatsappReminders` collection evaluated every **60 seconds** inside `server.js` `jobQueue` (`system.maintenance`) even when no browser tab is open; supports `none / daily / weekly / monthly` recurrence, snooze, complete, edit/delete, manual scan trigger, OS Notification Centre alerts, and opt-in **Browser Notification API** alerts |
| `#/whatsapp/templates` | Message templates — create, delete, sync from Meta Graph API, language variants |

## 4. Universal Share Service (`Core.WhatsAppShare`)

### 4.1 Existing Mechanism

The share service is implemented through:

1. **`setPendingShare(ctx)`** / **`getPendingShare()`** — sessionStorage-based context holding
2. **`Core.post('/whatsapp/share/context', ctx)`** — backend resolver that pre-fills recipient phone, message preview, attachments based on source entity (invoice, quotation, customer, lead, etc.)
3. **`Pages.renderInbox()`** — reads pending share and sets `WA.activePhone` and `WA.activeContact`
4. **Composer pre-filling** — phone, message, attachment preview from share context
5. **AI polish buttons** — Hindi/Gujarati/English translation/rewrite
6. **Schedule Reminder** — from share context
7. **Dismiss** — clears pending share

### 4.2 Share Flow Example (from CRM Quotation)

```javascript
// When user clicks "Share to WhatsApp" on a quotation:
{
  sourceModule: 'quotations',
  sourceRecordId: 'QUOT-001',
  contactId: 'ct:123',
  phoneNumber: '+919825011223',
  message: 'Hello Customer, please review commercial quotation QUOT-001...',
  attachments: [{ id: 'att-1', filename: 'QUOT-001.pdf', downloadUrl: '/api/sales/quotations/QUOT-001/pdf' }],

## 5. CRM and OS Module Integrations

### 5.1 Discovered WhatsApp Integration Points

| Module | File/Component | Original Behavior | Status |
|--------|---------------|-------------------|--------|
| **CRM Leads** | Leads route/customer-tools | Lead details sharing | ⚠️ Not directly connected to centralized service |
| **CRM Customers** | `/api/crm/customers` | Customer details, whatsapp field | ✅ Uses unified contacts |
| **Quotations** | Quotation detail pages | Share quotation details + PDF | ⚠️ Share modal exists but needs centralized service |
| **Sales Orders** | Sales operations pages | Order details sharing | ⚠️ Not connected |
| **Billing/Invoices** | Finance controls | Invoice PDF, payment receipt | ⚠️ Share context exists |
| **Inventory** | Inventory controls | Product information sharing | ❌ Not connected |
| **Files** | `attachments.js`, `pages-documents.js` | PDF, image, document sharing | ⚠️ Attachment upload works, share workflow partial |
| **Tasks/Projects** | `pages-p0.js`, `pages-release4.js` | Task/project updates | ❌ Not connected |
| **AI Assistant** | `pages-whatsapp.js`, `pages-ai-command.js` | Message generation, translation | ✅ AI draft endpoint exists |
| **Communication History** | `communications.js` service | Inbound/outbound tracking | ✅ WhatsApp messages recorded |

### 5.2 Integration Matrix Required

See `docs/WHATSAPP_INTEGRATION_MATRIX.md` for the complete inventory.

---
  metadata: { entity: 'quotation', id: 'QUOT-001' }

## 6. RBAC and Permission System

### 6.1 Current Permission Checks

| Permission | Used By | Description |
|------------|---------|-------------|
| `whatsapp.view` | WhatsApp routes overview, contacts, messages, logs, templates, settings, preferences | View WhatsApp data |
| `whatsapp.create` | Contacts POST, messages POST, reminders POST, templates POST, settings PUT, preferences PUT | Create/modify WhatsApp data |
| `whatsapp.edit` | Contacts PATCH, reminders PATCH/COMPLETE/SNOOSE/DELETE, templates DELETE, settings PUT, preferences PUT | Edit WhatsApp data |
| `whatsapp.delete` | Reminders DELETE | Delete WhatsApp data |
| `whatsapp.approve` | Settings PUT (alternative to admin) | Approve credential changes |

### 6.2 RBAC Logic (`public/js/core.js`)

```javascript
can(mod, action) {
  const access = this.state.moduleAccess || {};
  if (access[mod] === false) return false;
  if (mod === 'dashboard') return access.dashboard !== false;
  if (access[mod] === true && action === 'view') return true;
  const p = this.state.perms || {};
  if (p['*'] && (p['*'].includes('*') || p['*'].includes(action))) return true;
  const acts = p[mod];
  return !!acts && (acts.includes('*') || acts.includes(action));
}

## 7. WhatsApp Business Platform Integration

### 7.1 Cloud API Configuration

| Setting | Source | Status |
|---------|--------|--------|
| `META_WHATSAPP_TOKEN` | Environment variable | ⚠️ May not be set |
| `META_PHONE_NUMBER_ID` | Environment variable | ⚠️ May not be set |
| `META_WABA_ID` | Environment variable or DB | ⚠️ May not be set |
| `META_APP_SECRET` | Environment variable or DB | ⚠️ May not be set |
| `META_WEBHOOK_VERIFY_TOKEN` | Environment variable or DB | ⚠️ May not be set |
| `META_GRAPH_VERSION` | Environment variable (default: v23.0) | ✅ Default set |
| `META_DEFAULT_TEMPLATE` | Environment variable | ⚠️ May not be set |
| `META_DEFAULT_LANGUAGE` | Environment variable (default: en_US) | ✅ Default set |

### 7.2 Effective Config (`whatsapp-service.js`)

```javascript
function getEffectiveConfig(orgId) {
  return {
    enabled: Boolean(row && row.enabled && accessToken && phoneNumberId),
    configured: Boolean(enabled && accessToken && phoneNumberId),
    missing: list of missing vars,

## 8. Central Reminder Engine

### 8.1 Backend Reminder Worker

`server.js` runs `waReminders.runWhatsAppRemindersForOrg(org.id)` in the `system.maintenance` job queue every 60 seconds. Triggers include:
- Lead follow-up
- Quotation follow-up
- Payment reminder
- Invoice overdue reminder
- Order delivery reminder
- Customer callback

### 8.2 Frontend Reminders Page

`#/whatsapp/reminders` lists, snoozes, completes, deletes reminders. Browser notifications supported via Notification API.

### 8.3 Gaps

- ❌ **No integration with OS-wide reminder engine** — separate `whatsappReminders` collection
- ❌ **No cross-module reminder creation** from CRM leads, quotations, invoices, etc.
- ❌ **No unified notification system** integration

---
    source: 'encrypted_org_db' or 'environment' or 'unconfigured',
    accessToken: masked,

## 9. Contact and Communication History

### 9.1 Unified Contact Listing

`listUnifiedContacts()` in `whatsapp-service.js` pulls from:
- `customers` (CRM customers with whatsapp/phone)
- `customerContacts` (dedicated WhatsApp contacts)
- `leads` (leads with phone, status !== converted)
- `whatsappMessages` (inbound messages from unknown senders)

### 9.2 Contact Matching

- Normalized phone number matching (E.164, default +91 for 10-digit)
- Duplicate prevention across customers, contacts, leads
- Consent checking via `communicationConsents`

### 9.3 Communication History

- `whatsappMessages` records all sent/received messages
- `inboundCommunications` records inbound webhook events
- `messageDeliveries` tracks delivery status
- Source module and source record ID preserved


## 10. File and Attachment Sharing

### 10.1 Supported Types

- PDF, JPG/JPEG, PNG, WebP, GIF
- MP4, WebM, OGG, MP3, M4A, WAV (audio)
- Documents: DOC, DOCX, XLS, XLSX, CSV, PPT, PPTX, TXT

### 10.2 Upload Workflow

1. User clicks "Attach" in WhatsApp composer
2. `document.getElementById('wa-file-input').click()`
3. File uploaded to `/api/whatsapp/messages/upload`
4. Attachment stored via `attachments.createAttachments()`
5. Preview rendered in composer
6. On send: `mode === 'manual_link'` → logged & wa.me ready; `mode === 'cloud_api'` → sent via API

### 10.3 Attachment Security

- Backend validates ownership via `attachments.getAccessible(req, id, 'view')`
- Expiring signed URLs not implemented
- No leaked storage paths
- File size limit: 16MB (multer)

### 10.4 Gaps

## 11. WhatsApp Web vs. Cloud API Distinction

The system correctly distinguishes:

| Method | Description | Status |
|--------|-------------|--------|
| **WhatsApp Web / wa.me** | Official browser-based QR authentication or direct link | ✅ Implemented |
| **Meta Cloud API** | Server-side API sending with templates, media, delivery tracking | ⚠️ Requires credentials |
| **Embedded iframe** | Blocked by Meta (`X-Frame-Options: DENY`) | ✅ Correctly avoided |

**Important:** The system provides a dedicated browser window (`window.open('https://web.whatsapp.com/', 'td_whatsapp_web', ...)`) rather than a broken iframe.

---

- ❌ **No ownership/access validation** in the share service cross-module calls
- ❌ **No organization boundary enforcement** in attachment sharing
- ❌ **No expiring signed URLs** for secure file references
- ❌ **Browser deep-link attachments** do not accept binary payloads — manual attachment required

---
### 9.4 Gaps

- ❌ **No contact merging/deduplication UI** — unified list shown but no merge operation

## 12. Known Issues and Broken Functionality

| Issue | Root Cause | Impact |
|-------|------------|--------|
| **WhatsApp module hidden from some users** | RBAC filtering may filter based on `moduleAccess` | Users without `whatsapp` permission don't see sidebar link |
| **Share context lost on refresh** | sessionStorage-only, no persistence | Pending share disappears if user refreshes browser |
| **Cloud API not configured** | Missing env vars (`META_WHATSAPP_TOKEN`, `META_PHONE_NUMBER_ID`) | All Cloud API routes return `NOT_CONFIGURED` |
| **Webhook not verified** | Missing `META_APP_SECRET` or incorrect verify token | Inbound messages not received |
| **No cross-module share API** | Implicit sessionStorage mechanism | Other modules can't programmatically trigger WhatsApp share |
| **No organization-level permission granularity** | Binary `moduleAccess[mod]` only | Either all or nothing per module |

---
- ❌ **No organization isolation** in the frontend contact display (relied on backend orgId filtering)
- ❌ **No distinction** between WhatsApp Web activity vs. Business Platform API messages

---
    phoneNumberId,
    wabaId,
    // ...
  };
}
```

### 7.3 States


## 13. Required Changes (Priority Order)

### 13.1 High Priority

1. **Create formal `openWhatsAppShare({...})` public API** — a proper service function that every module calls, with permission validation, context persistence, and refresh-safe behavior.

2. **Fix module registration and visibility** — Ensure WhatsApp appears in all navigation locations (sidebar, all apps, dashboard shortcuts, mobile navigation, search) with permission-aware filtering.

3. **Create centralized share service** — Move the implicit sessionStorage mechanism to a proper reusable service that validates requests, validates user permissions, resolves contacts, preserves source module/record ID, and navigates to /app/whatsapp.

4. **Connect all existing OS modules** to use the centralized sharing service — CRM, Leads, Contacts, Quotations, Sales Orders, Billing/Invoices, Inventory, Files, Tasks/Projects, AI Assistant.

5. **Implement RBAC granularity** — Add specific WhatsApp permissions (`whatsapp.view`, `whatsapp.send`, `whatsapp.contacts.view`, etc.) and ensure frontend and backend authorization checks.

### 13.2 Medium Priority

6. **Create refresh-safe share context** — Use server-side storage (or at least localStorage with org isolation) instead of solely sessionStorage.

7. **Implement attachment validation in share service** — Ownership validation, org access validation, file type/size validation.

8. **Integrate reminders with existing OS scheduler** — Connect `whatsappReminders` with any existing OS reminder/automation engine.

9. **Create contact merging and duplicate detection UI** — Beyond the unified list, provide merge functionality.

10. **Document external requirements** — Meta credentials, business verification, webhook URL, templates, permissions.

## 14. Migration Plan

### Phase 1: Audit & Documentation (Complete)
- ✅ Create `docs/WHATSAPP_AUDIT.md` (this file)

### Phase 2: Fix Module Registration & Visibility
- Ensure WhatsApp appears in all navigation locations
- Fix permission-aware visibility
- Remove any duplicate entries

### Phase 3: Create Centralized Share Service
- Build `openWhatsAppShare({sourceModule, sourceRecordId, contactId, phoneNumber, message, attachments, metadata})`
- Implement permission validation
- Implement contact resolution
- Implement refresh-safe context persistence
- Navigate to /app/whatsapp and load selected contact/message

### Phase 4: Connect All OS Modules
- CRM: Customer WhatsApp action, quotation sharing, follow-up preparation
- Leads: Contact lead, follow-up preparation, reminder creation
- Contacts: Start communication, share contact details
- Quotations: Share quotation details, share PDF, prepare messages
- Sales Orders: Order details, status updates, document sharing
- Billing/Invoices: Invoice PDF, payment receipt, payment reminders
- Inventory: Product information, product images, documents

## 15. Evidence of Current Functionality

**Working:**
- WhatsApp sidebar navigation pill visible
- `#/whatsapp/inbox` loads chats
- `#/whatsapp/contacts` loads unified contacts
- `#/whatsapp/reminders` lists reminders
- `/api/whatsapp/messages/upload` handles file uploads
- `/api/whatsapp/share/context` resolves share contexts
- `/api/whatsapp/templates/sync` syncs from Meta (if credentials set)
- AI draft generation (EN/HI/GU)
- Webhook verification and inbound message processing
- 24-hour customer service window enforcement
- consent checking before send

**Requires Credentials:**
- Cloud API sending (`META_WHATSAPP_TOKEN`, `META_PHONE_NUMBER_ID`)
- Webhook receiving (public HTTPS + Meta App Dashboard registration)
- Template sync from Meta Graph API

**Needs Fix:**
- Centralized share service API
- Permission-aware visibility across all modules
- Cross-module integration
- Refresh-safe share context
- Files: PDF documents, images, office documents, downloadable links
- Tasks/Projects: Task updates, project updates, follow-up reminders
- AI Assistant: Professional message generation, follow-ups, reply generation, translation

### Phase 5: Business API Integration
- Complete Cloud API credential configuration
- Webhook verification
- Template management
- Reminder auto-send (consent/template rules)

### Phase 6: Testing & Validation
- Unit tests for share service, contact resolver, phone normalization
- Backend integration tests for routes, auth, authorization, org isolation
- Frontend tests for sidebar visibility, route loading, contact selection
- Chrome E2E validation

### Phase 7: Documentation
- `docs/WHATSAPP_ARCHITECTURE.md`
- `docs/WHATSAPP_INTEGRATION_MATRIX.md`
- `docs/WHATSAPP_TEST_REPORT.md`
- `docs/WHATSAPP_DEPLOYMENT.md`

---

### 13.3 Low Priority

11. **UI/UX polish** — Consistent design, responsive improvements, accessibility.

12. **Automated test suites** — Unit, integration, and E2E tests.

13. **Performance optimization** — Pagination for communication history, proper database indexes.

---
- **Not configured** — No credentials set
- **Configuration incomplete** — Some credentials missing
- **Connected** — All required credentials present
- **Disconnected** — Credentials revoked/invalid
- **Error** — API call failed
- **Pending verification** — Webhook not verified

### 7.4 Gaps

- ❌ **No default credentials** in the repository — requires user to set env vars
- ❌ **No webhook URL registration** guide in the code
- ❌ **No Meta Business Manager onboarding flow** in the UI
- ❌ **Cloud API sending** will fail with `NOT_CONFIGURED` error if credentials missing

---
```

### 6.3 Gaps

- ❌ **No granular WhatsApp permissions** defined in the RBAC system beyond the generic `whatsapp` module check
- ❌ **No organization-level isolation** in frontend permission checks (relied on backend `orgId` filtering)
- ❌ **`canApp()`** only checks `super_admin` or `appAccess` key — no role-based granularity for WhatsApp
- ❌ **Frontend permissions** (`moduleAccess`, `appAccess`) populated from `/auth/me` backend endpoint

---
}
```

The pending share is set, user navigates to `#/whatsapp/inbox`, and the composer is pre-populated.

### 4.3 Gaps in Current Service

- ❌ **No formal `openWhatsAppShare({...})` public API function** — the mechanism is implicit via sessionStorage
- ❌ **No permission validation in the share service** — any user can set a pending share
- ❌ **No backend endpoint to validate and persist share context** — relies solely on client sessionStorage
- ❌ **No cross-organization access prevention** — share context is org-scoped only by virtue of being session-stored
- ❌ **No guaranteed refresh-safe behavior** — pending share lost on browser refresh
- ❌ **No secure server-side draft/context mechanism** — all state is client-side

---
| `#/whatsapp/ai` | AI Assistant — Reply, Follow-up, Quotation, Payment Reminder, Rewrite, Translate, and Conversation Summary modes (EN/HI/GU). Uses local Ollama when `OLLAMA_ENABLED=true` is configured and reachable; otherwise uses built-in multilingual template engine |
| `#/whatsapp/logs` | Delivery & webhook logs |
| `#/whatsapp/settings` | Cloud API setup, per-user preferences |

### 3.3 Core Navigation Integration (`public/js/core.js`)

- `WORKSPACE_MODULES: ['crm', 'sales', 'purchase', 'inventory', 'manufacturing', 'service', 'finance', 'hr', 'projects', 'operations', 'reports', 'communication', 'whatsapp', 'automation', 'dataImport', 'admin']`
- `navIcon()` — returns WhatsApp SVG icon (green color-styled)
- `workspaceConfig(module)` — returns label='WhatsApp', description='Official WhatsApp Web, chats, CRM contacts, smart reminders, AI assistant and Cloud API'
- `visibleNavGroups()` — filters groups based on user permissions
- `buildSidebar()` — renders sidebar pills including WhatsApp group
- `canApp(hashOrPath)` — checks `super_admin` role or `appAccess` key
- `registerWorkspaceRoutes()` — registers `#/whatsapp` route root

### 3.4 Share Context Mechanism

- `getPendingShare()` / `setPendingShare(ctx)` — sessionStorage-based context holding
- `WA.pendingShare` — client-side state
- Share context structure: `{ entity, id, title, message, phone, contactName, customerId, refNumber, amount, dueDate, attachment }`
- Used when navigating to WhatsApp from other modules (CRM share, quotation share, etc.)
- AI polish buttons (Hindi/Gujarati/English), Schedule Reminder, Attachment preview
- Dismiss clears pending share

---
| `/api/whatsapp/messages` | GET | `whatsapp.view` | Messages filtered by phone number |
| `/api/whatsapp/messages/mark-read` | POST | `whatsapp.view` | Mark inbound messages as read |
| `/api/whatsapp/messages/upload` | POST | `whatsapp.create` | File attachment upload (multer memory storage, max 16MB) |
| `/api/whatsapp/messages` | POST | `whatsapp.create` | Send message (manual_link / cloud_api / draft / note modes) |
| `/api/whatsapp/share/context` | GET | `whatsapp.view` | Universal share context resolver (invoice, quotation, customer, lead, etc.) |
| `/api/whatsapp/reminders` | GET/POST | `whatsapp.view` / `whatsapp.create` | List/create WhatsApp reminders |
| `/api/whatsapp/reminders/:id` | PATCH | `whatsapp.edit` | Update reminder |
| `/api/whatsapp/reminders/:id/complete` | POST | `whatsapp.edit` | Complete reminder |
| `/api/whatsapp/reminders/:id/snooze` | POST | `whatsapp.edit` | Snooze reminder |
| `/api/whatsapp/reminders/:id/delete` | DELETE | `whatsapp.delete` | Delete reminder |
| `/api/whatsapp/reminders/run` | POST | `whatsapp.edit` | Run reminder scan for org |
| `/api/whatsapp/templates` | GET/POST | `whatsapp.view` / `whatsapp.create` | Template list/create/delete |
| `/api/whatsapp/templates/sync` | POST | `whatsapp.edit` | Sync templates from Meta Graph API |
| `/api/whatsapp/logs` | GET | `whatsapp.view` | Delivery logs and webhook history |
| `/api/whatsapp/settings` | GET | `whatsapp.view` | Public settings (enabled, configured, missing vars) |
| `/api/whatsapp/settings` | PUT | `admin/edit` or `whatsapp/approve` | Configure Cloud API credentials |
| `/api/whatsapp/settings/test` | POST | `whatsapp/edit` | Test Cloud API connection |
| `/api/whatsapp/preferences` | GET/PUT | `whatsapp.view` | Per-user browser preferences |
| `/api/whatsapp/ai/draft` | POST | `whatsapp.view` | AI message draft generation (EN/HI/GU) |

### 2.3 Permission Middleware

- `requireWaPerm(action)` — checks `can(req.user, 'whatsapp', action)` OR `can(req.user, 'communication', action)`
- RBAC filtering uses `core.state.moduleAccess` and `core.state.perms`
- Super Admin bypass: `this.state.user.role === 'super_admin'` grants access to all apps

---
| `src/` | — | Source code |
| `public/` | — | Static frontend (SPA) |
| `docs/` | — | Documentation |
| `deliverables/` | — | QA and delivery artifacts |

### 1.2 Source Code Structure

```
src/
├── routes/
│   └── whatsapp.js          ← 390+ lines of WhatsApp API routes
│   └── (40+ other route modules)
├── services/
│   ├── whatsapp-service.js  ← 32,571 bytes — Core service
│   ├── whatsapp-reminders.js ← 5,962 bytes — Reminder engine
│   ├── attachments.js       ← 25,962 bytes — Attachment service
│   ├── communications.js  ← 9,474 bytes — Communication helpers
│   └── other services
└── util.js                  ← Shared helpers, RBAC, audit, numbering

public/
├── js/pages-whatsapp.js    ← 1,085 lines — WhatsApp UI pages
├── js/core.js              ← 1,697 lines — Core navigation, RBAC, hash routing
├── css/whatsapp.css        ← 473 lines — WhatsApp theming
├── app.html                ← App shell with sidebar/navigation
└── js/                     ← Other page modules
```

### 1.3 Database Store Collections (JSON)

The following collections exist in `db/store.js`:

| Collection | Description |
|------------|-------------|
| `whatsappAccounts` | Org-level WhatsApp Business config (access token, phone number ID, WABA ID, encryption) |
| `whatsappMessages` | Sent/received messages with full metadata |
| `whatsappReminders` | Scheduled follow-up reminders |
| `whatsappTemplates` | Approved message templates |
| `whatsappPreferences` | Per-user browser notification and preference settings |
| `customerContacts` | WhatsApp-specific contacts (duplicate-protected) |
| `customers` | CRM customers with whatsapp/phone fields |
| `leads` | Sales leads with phone fields |
| `communicationConsents` | Opt-in/opt-out consent records |
| `messageDeliveries` | Delivery status tracking |
| `providerWebhooks` | Meta webhook event signatures |

---

The Tech Defenders OS already has a substantial WhatsApp communication subsystem implemented with backend API routes, frontend pages, CRM-synced contacts, Cloud API integration, template management, reminders, AI Assistant, and a universal share service. However, the module requires architectural consolidation and permission-aware navigation fixes to become a truly centralized, permission-aware communication system across the entire OS.

**Key Finding:** WhatsApp is already partially implemented but needs architectural consolidation and permission-aware navigation fixes to become a truly centralized, permission-aware communication system across the entire OS.

---
