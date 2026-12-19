# Tech Defenders OS — WhatsApp Architecture Report


## 2. High-Level Architecture

## 3. Canonical Components

### 3.2 WhatsAppService (Core Service)

### 3.3 WhatsAppShareService (Reusable Service)

### 3.4 WhatsAppBusinessAPIService

### 3.5 WhatsAppReminderService

### 3.6 WhatsAppWebhookService

## 4. Data Flow

### 4.1 Share Flow (from CRM Quotation)

### 4.2 Message Sending Flow

```

## 5. Permission Architecture

### 5.1 Frontend Permissions (`core.state.perms`, `core.state.moduleAccess`)

## 6. Route Architecture

### 6.1 Canonical Routes (All under `#/whatsapp`)

## 7. Integration Pattern

### 7.1 Every Module Calls the Central Share Service

```
Before (disconnected, duplicated):
  ❌ CRM has its own WhatsApp share modal

## 8. Security Architecture

### 8.1 Organization Isolation

- Every database query filters by `orgId`
- Share context is org-scoped (cannot access another organization's data)
- Backend route handlers validate `req.org.id` on every WhatsApp API call
- Frontend `Core.can()` checks both module access and action permissions

### 8.2 Credential Handling


## 9. Refresh-Safe Pattern

### 9.1 Current Limitation

- Pending share context stored in `sessionStorage`
- Lost on browser tab/window refresh
- User loses prepared message, recipient, attachments

### 9.2 Required Pattern

```
1. Frontend sets pending share via:
   Core.setPendingShare(ctx) → sessionStorage.setItem('td_wa_pending_share', JSON.stringify(ctx))
   
   OR (refresh-safe alternative):
   Core.setPendingShare(ctx) → 
     // Also persist to server
     await Core.post('/api/whatsapp/share/persist', ctx)
   
2. On app startup / hash change:
   const saved = Core.getPendingShare()
   if (saved && !Core.isRefresh()) {
     // Restore pending share from server if available
     const restored = await Core.post('/api/whatsapp/share/restore', { orgId: Core.state.org.id })
     WA.pendingShare = restored.ctx || saved
   }
   
3. Backend endpoint /api/whatsapp/share/persist
   - Validates user permissions
   - Stores ctx org-scoped in durable storage
   - Returns context ID
   
4. Backend endpoint /api/whatsapp/share/restore
   - Checks if refresh occurred (via session/token)
   - Returns previously persisted context if exists
   - Falls back to sessionStorage
```

---
- **At rest:** AES-256-GCM encrypted in `whatsappAccounts` collection
- **In transit:** Only used via backend services; never exposed in API responses
- **Masked readback:** `publicSettings()` returns `accessTokenMasked`, `appSecretMasked`, `webhookVerifyTokenMasked`
- **Environment fallback:** `META_WHATSAPP_TOKEN`, `META_PHONE_NUMBER_ID` from env vars

### 8.3 Webhook Security

- `X-Hub-Signature-256` HMAC-SHA256 verification
- Token challenge verification (`hub.verify_token`)
- Per-organization webhook verification token
- Idempotent event processing (deduplication via `providerId`)

### 8.4 Message Consent Enforcement

- `getWhatsAppConsent()` checks `communicationConsents` collection
- Opt-out contacts block sending (`403 CONSENT_OPTED_OUT`)
- 24-hour customer service window enforcement
- Template requirements outside 24-hour window

### 8.5 Attachment Security

- Ownership validation via `attachments.getAccessible(req, id, 'view')`
- File type validation (only supported WhatsApp types)
- File size limit (16MB max)
- No exposed storage paths in responses
- Expiring download URLs via `/api/attachments/${id}/download`

---
  ❌ Quotations has its own WhatsApp share modal
  ❌ Contacts has its own share UI
  ❌ Inconsistent behavior, duplicated code

After (centralized):
  ✅ Every module calls: Core.WhatsAppShare.open({...})
  ✅ Single implementation, consistent behavior
  ✅ Permission-aware at the service layer
  ✅ Refresh-safe context persistence
  ✅ Cross-organization access prevention
  ✅ Attachment validation and ownership checks
```

### 7.2 Module Integration Example

```javascript
// CRM Customer share button click
async function onCustomerWhatsAppShare(customer) {
  // Permission check
  if (!Core.can('whatsapp', 'send')) {
    toast('Permission denied', 'You do not have permission to send WhatsApp messages.', 'warning');
    return;
  }
  
  // Call centralized share service
  Core.WhatsAppShare.open({
    sourceModule: 'crm',
    sourceRecordId: customer.id,
    contactId: null,
    phoneNumber: customer.whatsapp || customer.phone,
    message: `Hello ${customer.name}, ${orgName} connecting with you regarding your account.`,
    attachments: null,
    metadata: { entity: 'customer', id: customer.id, name: customer.name }
  });
  
  // Navigate to WhatsApp inbox
  location.hash = '#/whatsapp/inbox';
}
```

---

| Route | Component | Description |
|-------|-----------|-------------|
| `#/whatsapp/inbox` | ChatsInbox | Main chats workspace |
| `#/whatsapp/web` | WhatsAppWeb | Official WhatsApp Web hub |
| `#/whatsapp/contacts` | WhatsAppContacts | CRM-synced contact directory |
| `#/whatsapp/reminders` | WhatsAppReminders | Smart reminder system |
| `#/whatsapp/templates` | WhatsAppTemplates | Business template management |
| `#/whatsapp/ai` | WhatsAppAI | AI Assistant (EN/HI/GU) |
| `#/whatsapp/logs` | WhatsAppLogs | Delivery & webhook logs |
| `#/whatsapp/settings` | WhatsAppSettings | Cloud API setup & preferences |

### 6.2 Route Registration (`core.registerWorkspaceRoutes()`)

```javascript
registerWorkspaceRoutes() {
  const roots = [
    ['crm', 'crm'], ['sales', 'sales'], ['purchase', 'purchase'], ['inventory', 'inventory'],
    ['manufacturing', 'manufacturing'], ['service', 'service'], ['finance', 'finance'],
    ['hr', 'hr'], ['projects', 'projects'], ['operations', 'operations'], ['reports', 'reports'],
    ['communication', 'communication'], ['whatsapp', 'whatsapp'], ['automation', 'automation'],
    ['data-import', 'dataImport'], ['admin', 'admin']
  ];
  roots.forEach(([root, module]) => {
    if (this.routes.some(route => route.pattern === root)) return;
    this.route(root, async () => {
      document.getElementById('content').innerHTML = this.moduleOverview(module);
    });
  });
}
```

WhatsApp route: `['whatsapp', 'whatsapp']` — registers `#/whatsapp` as a workspace root.

### 6.3 Navigation States

- **Active highlighting:** Current tab in WhatsApp workspace highlighted
- **Refresh-safe:** Hash router preserves state; pending share restored on refresh
- **Mobile:** `#/whatsapp/inbox` adapts to single-column layout
- **Tablet:** Two-pane layout (conversations list + thread pane)

---

Populated from `/auth/me` endpoint. Role-based:

| Role | moduleAccess['whatsapp'] | perms['whatsapp'] |
|------|-------------------------|-------------------|
| super_admin | `true` (all permissions) | `['*']` (all actions) |
| admin | `true` or specific actions | specific action arrays |
| manager | `false` or limited | limited actions (view, send own) |
| user/employee | `false` or `view` only | `view` only |

### 5.2 Backend Permissions (`requireWaPerm(action)`)

```javascript
function requireWaPerm(action = 'view') {
  return (req, res, next) => {
    if (can(req.user, 'whatsapp', action) || can(req.user, 'communication', action)) return next();
    return res.status(403).json({ error: `Permission denied: whatsapp:${action}` });
  };
}
```

Checks: `can(req.user, 'whatsapp', action)` OR `can(req.user, 'communication', action)`

### 5.3 Permission Granularity Required

| Permission | Description | Default |
|------------|-------------|---------|
| `whatsapp.view` | View WhatsApp module and data | All authenticated users |
| `whatsapp.send` | Send WhatsApp messages | All with module access |
| `whatsapp.contacts.view` | View contact directory | All with module access |
| `whatsapp.contacts.create` | Add new contacts | Admins/managers |
| `whatsapp.templates.view` | View message templates | All with module access |
| `whatsapp.templates.manage` | Create/delete/sync templates | Admins only |
| `whatsapp.reminders.view` | View reminders | All with module access |
| `whatsapp.reminders.manage` | Create/edit/snooze/complete reminders | Managers |
| `whatsapp.settings.manage` | Configure Cloud API credentials | Super Admins only |
| `whatsapp.history.view` | View communication logs | All with module access |

---
User clicks Send in composer
        │
        ▼
const payload = {
  phone: targetPhone,
  customerId: ...,
  mode: WA.sendMode,        // manual_link | cloud_api | note
  type: 'text' | 'template' | 'image' | etc.,
  body: messageText,
  attachmentId: ...,
  attachmentName: ...,
  attachmentMime: ...,
  relatedEntity: ...,
  relatedId: ...
}
        │
        ▼
POST /api/whatsapp/messages
        │
        ► mode === 'cloud_api' → wa.sendCloudApiMessage()
            │
            │   Check configured → 409 NOT_CONFIGURED if missing
            │   Check consent → 403 CONSENT_OPTED_OUT if blocked
            │   Check 24h window → 409 TEMPLATE_REQUIRED_OUTSIDE_24H
            │   POST to Meta Graph API
            │   → return providerMessageId
            │   → insert messageDeliveries
            │   → return { provider, providerMessageId, status }
            │
        ► mode === 'manual_link':
            → launchOfficialWebWindow(wa.me/${phone}?text=...)
            → insert message as mode='outbound', status='opened_in_whatsapp'
            → return { message, delivery, launchUrl, webLaunchUrl }
        ► mode === 'note':
            → insert message as mode='note', status='logged'
            → return { message, delivery: null, launchUrl, webLaunchUrl }
        │
        ▼
Success toast + thread reload
```

---

```
User clicks "Share to WhatsApp" on quotation QUOT-001
        │
        ▼
Core.WhatsAppShare.open({
  sourceModule: 'quotations',
  sourceRecordId: 'QUOT-001',
  contactId: 'ct:123',
  phoneNumber: '+919825011223',
  message: 'Hello Customer, please review commercial quotation QUOT-001...',
  attachments: [{ id: 'att-1', filename: 'QUOT-001.pdf', downloadUrl: '/api/sales/quotations/QUOT-001/pdf' }],
  metadata: { entity: 'quotation', id: 'QUOT-001' }
})
        │
        ▼
Permission check: can(user, 'whatsapp', 'send')
        │
        ▼
Context persistence (server or refresh-safe storage)
        │
        ▼
Navigate to #/whatsapp/inbox
        │
        ▼
Composer pre-filled: recipient phone, message, attachment preview
        │
        ▼
User reviews and clicks Send
        │
        ▼
Mode determined by WA.sendMode:
  - manual_link: openOfficialWebWindow(wa.me/...)
  - cloud_api: POST /api/whatsapp/messages (cloud_api mode)
  - note: log internal CRM note
        │
        ▼
Record in whatsappMessages + communicationLogs
        │
        ▼
Show success toast
```

---
- **Location:** `src/routes/whatsapp.js` (webhook handlers)
- **Responsibilities:**
  - Meta webhook verification (GET and POST)
  - Inbound message processing
  - Delivery status updates
  - Provider webhook event recording
  - 24-hour customer service window enforcement
  - Consent-based message processing

---
- **Location:** `src/services/whatsapp-reminders.js` + `server.js` job queue
- **Responsibilities:**
  - Scheduled reminder execution (every 60 seconds)
  - Lead follow-up, quotation follow-up, payment reminder, invoice overdue
  - Recurrence (none/daily/weekly/monthly)
  - Snooze/complete/delete operations
  - OS Notification integration
  - Browser Notification API

---
- **Location:** `src/services/whatsapp-service.js` (`sendCloudApiMessage`, `testCloudApiConnection`, `fetchMetaTemplates`)
- **Responsibilities:**
  - Access token management (AES-256-GCM encrypted)
  - Phone number ID and WABA ID configuration
  - Message sending (text, template, media)
  - Template synchronization from Meta Graph API
  - Webhook signature verification
  - Consent checking (24-hour window, opt-out enforcement)
  - Delivery status tracking

---
- **Location:** Frontend `Core.WhatsAppShare` in `public/js/core.js`
- **Interface:** `openWhatsAppShare({ sourceModule, sourceRecordId, contactId, phoneNumber, message, attachments, metadata })`
- **Responsibilities:**
  1. Validate the request
  2. Validate user permissions
  3. Resolve the selected contact
  4. Preserve source module
  5. Preserve source record ID
  6. Preserve customer/contact ID
  7. Preserve message content
  8. Preserve attachment references
  9. Generate a safe share context
  10. Navigate to `/app/whatsapp`
  11. Load the selected contact
  12. Load the prepared message
  13. Display attachment previews
  14. Allow editing
  15. Require user confirmation
  16. Execute the supported sharing operation
  17. Record communication activity

---
- **Location:** `src/services/whatsapp-service.js`
- **Key Functions:**
  - `normalizePhone()` — E.164 normalization (default +91 for 10-digit)
  - `formatDisplayPhone()` — Formatted phone display
  - `listUnifiedContacts()` — CRM customers + contacts + leads + messages
  - `getEffectiveConfig()` — Credential status and missing vars
  - `publicSettings()` — Public-facing settings (masked)
  - `sendCloudApiMessage()` — Meta Graph API sending
  - `testCloudApiConnection()` — Connection test
  - `fetchMetaTemplates()` — Template sync from Meta
  - `getWhatsAppConsent()` — Opt-in/opt-out check
  - `getServiceWindow()` — 24-hour window enforcement
  - `listUnifiedContacts()` — Unified contact directory

---

### 3.1 WhatsAppModule
- **Location:** `src/routes/whatsapp.js` (backend), `public/js/pages-whatsapp.js` (frontend)
- **Route:** `/app/whatsapp` (hash: `#/whatsapp/inbox` and sub-routes)
- **Permission:** `whatsapp.view` (or `communication.view`)
- **Responsibilities:**
  - API route handlers for all WhatsApp operations
  - Contact resolution and unification
  - Message sending (manual_link, cloud_api, draft, note modes)
  - Template management and Meta API sync
  - Reminder scheduling and execution
  - AI Assistant draft generation
  - Share context resolution

---

```
OS Modules (CRM, Leads, Contacts, Quotations, Sales Orders,
           Billing/Invoices, Inventory, Files, Tasks/Project,
           AI Assistant)                     
                │
                ▼
    Global WhatsApp Share Service (Core.WhatsAppShare)
                │
                ▼
     Central WhatsApp Integration Layer
                │
    ┌───────────────┼─────────────────────┐
    │               │                     │
    ▼               ▼                     ▼
WhatsApp Web    WhatsApp Business   Templates/
Handoff         Cloud API             Management
                │                     │
    └───────┬─────┘                     └───────┬─────┘
            │                             │
            ▼                             ▼
    +-----------------+           +-------------------+
    | Communication   |           | Notification      |
    | History Service |           | Service           |
    +-----------------+           +-------------------+
                │
                ▼
     Canonical Route: /app/whatsapp
                │
                ▼
      WhatsApp Module UI (8 sub-pages)
```

---
**Report Date:** 2026-12-18
**Application:** Tech Defenders Business OS v4.6.0

## 1. Overview

The Tech Defenders OS WhatsApp subsystem follows a centralized architecture pattern with one canonical module, one canonical route, and one reusable sharing service. All existing OS modules integrate through this single layer rather than maintaining disconnected WhatsApp implementations.

---
