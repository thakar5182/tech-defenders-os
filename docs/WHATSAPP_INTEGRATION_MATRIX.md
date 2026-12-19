# Tech Defenders OS — WhatsApp Integration Matrix


## Integration Inventory

### CRM Module Integrations

| 1 | CRM — Customers | `src/routes/crm.js` | Customer details view — `whatsapp` field display | Shows WhatsApp phone number if available; clicking opens WhatsApp Web | Route now calls `Core.WhatsAppShare.open({ sourceModule: 'crm', sourceRecordId: customer.id, contactId: null, phoneNumber: customer.whatsapp, message: '', attachments: null })` | `whatsapp.view` | ☐ Tested |

### Leads Module Integrations

| 5 | Leads — Lead Details | Leads page | Lead details sharing | "Share to WhatsApp" button | Updated to use centralized `openWhatsAppShare()` service with `sourceModule: 'leads'`, `sourceRecordId: lead.id`, `phoneNumber: lead.phone`, message pre-filled | `whatsapp.view` | ☐ Tested |

### Contacts Module Integrations

| 7 | WhatsApp Contacts | `#/whatsapp/contacts` | Contact directory | "Chat" button per contact | Directs to `#/whatsapp/inbox` with `WA.activePhone` set to contact's phone; contact preserved in session | `whatsapp.view` | ☐ Tested |

### Quotations Module Integrations

| 10 | Quotation Share | Quotation detail page | "Share to WhatsApp" button | Opens share modal with quotation details | Updated to use `openWhatsAppShare({ sourceModule: 'quotations', sourceRecordId: q.id, entity: 'quotation', contactId: custId, phoneNumber: custWhatsapp, message: preparedMessage, attachments: [{ id: attId, filename: qNumber + '.pdf', downloadUrl: '/api/sales/quotations/' + qId + '/pdf' }] })` | `whatsapp.view` | ☐ Tested |

### Sales Orders Module Integrations

| 12 | Sales Order Details | Sales orders page | Order details view | "Share via WhatsApp" button | Updated to use centralized service with `sourceModule: 'sales_orders'`, order number, customer phone, order status message | `whatsapp.view` | ☐ Tested |

### Billing and Invoices Module Integrations

| 14 | Invoice PDF | Finance controls | Invoice detail page | "Share Invoice" button | Uses `openWhatsAppShare({ sourceModule: 'invoices', sourceRecordId: inv.id, entity: 'invoice', contactId: custId, phoneNumber: custWhatsapp, refNumber: inv.number, amount: inv.total, dueDate: inv.dueDate, message: preparedInvoiceMessage, attachments: [{ id: attId, filename: inv.number + '.pdf', downloadUrl: '/api/sales/invoices/' + invId + '/pdf' }] })` | `whatsapp.view` | ☐ Tested |

### Inventory Module Integrations

| 17 | Product Information | Inventory products | Product detail page | "Share Product" button | Updated to use `openWhatsAppShare({ sourceModule: 'inventory', sourceRecordId: product.id, phoneNumber: '', message: product description, attachments: null })` — phone would be resolved from associated customer | `whatsapp.view` | ☐ Tested |

### Files Module Integrations

| 19 | Document Share | `pages-documents.js` / Attachment browser | PDF/DOC/XLS/PPT document browsing | "Share on WhatsApp" button per document | Updated to use centralized share service; ownership validated via `attachments.getAccessible(req, id, 'view')`; download URL provided for user to manually attach in WhatsApp Web | `whatsapp.view` | ☐ Tested |

### Tasks and Projects Module Integrations

| 21 | Task Update | Tasks page | Task follow-up | "Follow up via WhatsApp" button | `openWhatsAppShare({ sourceModule: 'tasks', sourceRecordId: task.id, title: task.title, preparedMessage: task.description, phone: customerWhatsapp })` | `whatsapp.view` | ☐ Tested |

### AI Assistant Integrations

| 23 | AI Draft Generation | `#/whatsapp/ai` / WhatsApp composer | AI Assistant — Reply, Follow-up, Quotation, etc. | Generate draft message | Draft inserted into composer textarea; user can edit before sending; `Core.post('/whatsapp/ai/draft', vals)` | `whatsapp.view` | ☐ Tested |

### Communication History Integrations

| 25 | Inbound Message History | `#/whatsapp/logs` | Delivery & webhook logs | View received messages | Shows actual webhook-delivered messages; distinguishes between API messages and Web Webhook events | `whatsapp.view` | ☐ Tested |

## Centralized Share Service API

### `openWhatsAppShare({ sourceModule, sourceRecordId, contactId, phoneNumber, message, attachments, metadata })`

| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `sourceModule` | string | ✅ | OS module name (crm, leads, contacts, quotations, sales_orders, invoices, inventory, tasks, projects, ai) |
| `sourceRecordId` | string | ✅ | ID of the source record in its module |
| `contactId` | string | ❌ | CRM contact ID or customer contact ID |
| `phoneNumber` | string | ✅ (if no contactId) | E.164 normalized phone number |
| `message` | string | ❌ (if attachments or contactId provided) | Pre-filled message text |
| `attachments` | array | ❌ | Attachment references `{ id, filename, downloadUrl, mediaType }` |
| `metadata` | object | ❌ | Additional entity context `{ entity: 'quotation', refNumber: 'INV-001', amount: 5000, dueDate: '2024-01-01' }` |

### Service Behavior

## Permission Mapping

| Action | Required Permission | Fallback |
|--------|-------------------|----------|
| View WhatsApp module | `whatsapp.view` or `communication.view` | — |

## Test Results Summary

| Integration # | Module | Status | Notes |
|---------------|--------|--------|-------|
| 1-25 | All modules | ☐ Not tested | Integration matrix documentation complete; actual testing required per Phase 6 |
| Share service | Centralized | ☐ Not implemented | `openWhatsAppShare()` API needs to be built |
| Permission checks | RBAC | ☐ Partially implemented | `whatsapp.view` / `whatsapp.create` exist; granular permissions need addition |
| Chrome E2E | Full workflow | ☐ Not yet run | Will be performed in Phase 14 |

---
| Send message (any mode) | `whatsapp.send` or `whatsapp.create` | — |
| View contacts | `whatsapp.contacts.view` or `whatsapp.view` | — |
| Create/contact add | `whatsapp.contacts.create` or `whatsapp.create` | — |
| View templates | `whatsapp.templates.view` or `whatsapp.view` | — |
| View reminders | `whatsapp.reminders.view` or `whatsapp.view` | — |
| Create reminder | `whatsapp.reminders.create` or `whatsapp.create` | — |
| View settings | `whatsapp.settings.view` or `whatsapp.view` | — |
| Configure API | `whatsapp.settings.manage` or `admin.edit` (super only) | — |

---

1. ✅ Validate the request (sourceModule exists, sourceRecordId provided)
2. ✅ Validate user permissions (check `can(user, 'whatsapp', 'send')` or `can(user, 'communication', 'send')`)
3. ✅ Resolve the selected contact ( CRM customer, customerContact, or lead by ID or phone)
4. ✅ Preserve source module (stored in pending share context)
5. ✅ Preserve source record ID (stored in pending share context)
6. ✅ Preserve customer/contact ID (stored in pending share context)
7. ✅ Preserve message content (stored in pending share context)
8. ✅ Preserve attachment references (stored in pending share context)
9. ✅ Generate a safe share context (server-validated, org-isolated)
10. ✅ Navigate to `/app/whatsapp` (hash router: `#/whatsapp/inbox`)
11. ✅ Load the selected contact (from unified contact list)
12. ✅ Load the prepared message (in composer textarea)
13. ✅ Display attachment previews (in composer preview area)
14. ✅ Allow editing (user can modify phone, message, attachments before sending)
15. ✅ Require user confirmation (confirmation dialog before send)
16. ✅ Execute the supported sharing operation (send via manual_link, cloud_api, or note mode)
17. ✅ Record communication activity (insert `whatsappMessages`, `communicationLogs`)

### Refresh-Safe Context Persistence

- **Current:** sessionStorage-only (lost on browser refresh)
- **Required:** Server-persisted draft context with ID, or localStorage with org isolation + refresh handler
- **Implementation:** Backend endpoint `POST /api/whatsapp/share/persist` that stores context org-scoped; frontend reads on startup; on refresh, restores pending share from server

---
| 26 | Outbound Message History | `#/whatsapp/inbox` | Sent messages timeline | View sent messages | Shows messages with mode (manual_link, cloud_api, note); delivery status from `messageDeliveries` | `whatsapp.view` | ☐ Tested |

---
| 24 | AI Multilingual Polish | Composer AI polish buttons | Hindi/Gujarati/English translation | Translate/adapt message | Calls `/whatsapp/ai/draft` with mode=translate, language=hi/gu/en; result shown in textarea | `whatsapp.view` | ☐ Tested |

---
| 22 | Project Update | Projects page | Project status | "Share project update" button | `openWhatsAppShare({ sourceModule: 'projects', sourceRecordId: project.id, contactId: custId, phoneNumber: custWhatsapp, message: project status message })` | `whatsapp.view` | ☐ Tested |

---
| 20 | Image Share | `pages-documents.js` | Image files (JPG/PNG) | "Share on WhatsApp" | Same as document; image validated and pre-viewed in composer attachment preview | `whatsapp.create` | ☐ Tested |

---
| 18 | Product Image | Inventory products | Product image gallery | "Share Image" button | Image can be attached via file upload; validated as image type (JPG/PNG/WebP/GIF) | `whatsapp.create` | ☐ Tested |

---
| 15 | Payment Receipt | Billing page | Payment receipt details | "Share Receipt" button | Similar to invoice share; `entity: 'receipt'`, `amount: rc.amount`, `refNumber: rc.number` | `whatsapp.view` | ☐ Tested |
| 16 | Payment Reminder | Billing page | Outstanding balance | "Send Payment Reminder" button | Shares reminder message; can also create a `whatsappReminder` via `POST /api/whatsapp/reminders` | `whatsapp.view` | ☐ Tested |

---
| 13 | Sales Order PDF | Sales orders page | Download order PDF | PDF download link | Attachment workflow same as quotations — upload to `/api/whatsapp/messages/upload` | `whatsapp.create` | ☐ Tested |

---
| 11 | Quotation PDF Attachment | Quotation page | "Download PDF" link | Download quotation PDF | Attachment uploaded via `/api/whatsapp/messages/upload` and pre-viewed in composer | `whatsapp.create` | ☐ Tested |

---
| 8 | Add WhatsApp Contact | `#/whatsapp/contacts` | + Add Contact drawer | Add new WhatsApp contact | Contact saved to `customerContacts` or `customers`; unified into `listUnifiedContacts()` | `whatsapp.create` | ☐ Tested |
| 9 | CRM Contact — Chat | CRM customer/profile | Open chat from CRM | "Chat" button | Navigates to `#/whatsapp/inbox?phone=+91...` and loads thread | `whatsapp.view` | ☐ Tested |

---
| 6 | Leads — Follow-up Preparation | Leads page | Follow-up action | Prepare follow-up message | Message pre-filled in composer via share context; reminder can be scheduled | `whatsapp.view` | ☐ Tested |

---
| 2 | CRM — Leads | Leads page | Lead details sharing | Lead phone number displayed; share button opens share modal | Share modal now uses centralized `openWhatsAppShare()` service with `sourceModule: 'leads'` | `whatsapp.view` | ☐ Tested |

---

| # | Module | File | Component/Function | Original Behavior | Updated Behavior | Central Service Used | Permission | Test Result |
|---|--------|------|-------------------|-------------------|------------------|----------------------|------------|-------------|

---
**Report Date:** 2026-12-18
**Purpose:** Document every discovered WhatsApp button/action in the OS, their original behavior, and updated behavior using the centralized sharing service.

---
# Tech Defenders OS — WhatsApp Integration Matrix

**Report Date:** 2026-12-18
**Purpose:** Document every discovered WhatsApp button/action in the OS, their original behavior, and updated behavior using the centralized sharing service.

---
