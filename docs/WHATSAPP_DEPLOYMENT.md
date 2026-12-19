# Tech Defenders OS — WhatsApp Deployment Guide


## 2. Credential Storage

## 3. Startup Steps

## 4. Webhook Registration

## 5. Meta Business Manager Setup

## 6. Template Approval

## 7. Permission Configuration

## 8. Organization Isolation

## 9. Rollback Procedure

## 10. Known Limitations

| Limitation | Workaround |
|------------|------------|
| WhatsApp Web embedding blocked by Meta | Use dedicated browser window (`window.open`) instead of iframe |
| Browser deep-link attachments don't accept binary payloads | User downloads file then manually attaches in WhatsApp Web |
| Cloud API requires external credentials | WhatsApp Web / wa.me sharing works immediately without credentials |
| Refresh-safe share context lost on browser refresh | Documented; user must re-trigger share if refresh occurs |
| Webhook requires public HTTPS endpoint | Use ngrok or similar for local testing; not required for WhatsApp Web workflow |

---

1. Disable WhatsApp navigation pill in `core.js` `visibleNavGroups()` filtering
2. Remove `whatsapp` from `WORKSPACE_MODULES` or gate behind permission check
3. Remove centralized share service references from all module pages
4. Remove `openWhatsAppShare()` function from `core.js`
5. Keep backend routes intact (they don't break other functionality)
6. Document rollback in `docs/WHATSAPP_DEPLOYMENT.md`

---

Every WhatsApp API query must filter by `orgId`:

```javascript
// Example from whatsapp-service.js listUnifiedContacts:
const customersById = new Map(
  store.find('customers', c => c.orgId === orgId).map(c => [c.id, c])
);

// Share context validation (conceptual):
if (ctx.orgId !== req.org.id) return res.status(403).json({ error: 'Cross-organization access denied' });
```

---

### Frontend RBAC

- Super Admin: `moduleAccess['whatsapp'] = true`, `perms['whatsapp'] = ['*']`
- Admin/Manager: Configure based on organizational needs
- Regular users: `moduleAccess['whatsapp'] = false` or `['view']` only

### Backend RBAC

- `requireWaPerm('view')` — for reading data
- `requireWaPerm('create')` — for creating contacts, messages, reminders, templates
- `requireWaPerm('edit')` — for updating contacts, reminders, templates
- `requireWaPerm('delete')` — for deleting reminders
- `can(req.user, 'whatsapp', action)` OR `can(req.user, 'communication', action)`

---

1. Create message templates in Meta Business Manager
2. Templates must be approved by Meta before use in Cloud API sends
3. Template categories: UTILITY, MARKETING, AUTHENTICATION
4. Template variables: `{{1}}`, `{{2}}\), etc. for dynamic content
5. Template languages: Configure language variants (en_US, hi_IN, gu_IN, etc.)
6. Sync templates via `POST /api/whatsapp/templates/sync` or manually via UI

---

1. Create a WhatsApp Business Account (WABA) in Meta Business Manager
2. Obtain Access Token with `whatsapp_business_management` permission
3. Obtain Phone Number ID for the registered phone number
4. Obtain App Secret for webhook verification
5. Set up webhook callback URL as above
6. Submit business verification if required (WhatsApp Business Policy compliance)

---

1. Obtain public HTTPS URL: `https://<your-domain>/api/whatsapp/webhook`
2. Register in Meta App Dashboard:
   - Webhook URL: `https://<your-domain>/api/whatsapp/webhook`
   - Verify token: `META_WEBHOOK_VERIFY_TOKEN`
3. Ensure firewall allows `POST` requests to the webhook endpoint
4. Webhook verification:
   - `GET /api/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=<token>&hub.challenge=<challenge>` → 200 with challenge
   - `POST /api/whatsapp/webhook` with `X-Hub-Signature-256` HMAC-SHA256 verification

---

1. Set all required environment variables in `.env` or server environment
2. Run `npm install` to install dependencies
3. Run `npm start` (or `node server.js`)
4. Application boots with:
   - `store.initialize()` — JSON or PostgreSQL hydration
   - `db.seed()` — Optional demo data
   - Route registration including `/api/whatsapp`
   - Job queue: `system.maintenance` runs `waReminders.runWhatsAppRemindersForOrg()` every 60s
   - Frontend: `Core.boot()` → `/auth/me` → populate permissions → `buildSidebar()` → render WhatsApp nav pill
5. Verify WhatsApp appears in sidebar (super_admin always sees it; others need `whatsapp.view` permission)

---

- **At rest:** AES-256-GCM encrypted in `whatsappAccounts` database collection
- **Encryption key:** `WHATSAPP_CREDENTIAL_KEY` environment variable (32+ characters)
- **Key sources:** `env_dedicated` (preferred) or `env_shared` (fallback) or `local_dev_fallback`
- **Masked readback:** API never returns plaintext credentials; `publicSettings()` returns masked values
- **Environment fallback:** If no org-level credentials, `META_WHATSAPP_TOKEN` and `META_PHONE_NUMBER_ID` from env vars are used

---
**Report Date:** 2026-12-18
**Application:** Tech Defenders Business OS v4.6.0

## 1. Environment Variables

The following environment variables must be configured for WhatsApp functionality:

| Variable | Required | Description |
|----------|----------|-------------|
| `META_WHATSAPP_TOKEN` | ⚠️ | Permanent System User Access Token from Meta Business Manager |
| `META_PHONE_NUMBER_ID` | ⚠️ | WhatsApp Business Phone Number ID |
| `META_WABA_ID` | ✓ | WhatsApp Business Account ID (needed for `Sync from Meta` templates) |
| `META_APP_SECRET` | ✓ | Used to verify `X-Hub-Signature-256` on `POST /api/whatsapp/webhook` |
| `META_WEBHOOK_VERIFY_TOKEN` | ✓ | Secret string matched during Meta webhook `GET` subscription challenge |
| `META_GRAPH_VERSION` | ✓ | Graph API version (default: `v23.0`) |
| `META_DEFAULT_TEMPLATE` | ✓ | Default message template name for sends |
| `META_DEFAULT_LANGUAGE` | ✓ | Default template language (default: `en_US`) |
| `WHATSAPP_CREDENTIAL_KEY` | ✓ | Dedicated 32+ char key for AES-256-GCM encryption of DB-stored credentials |
| `OLLAMA_ENABLED` | ✓ | Set to `true` to enable local LLM drafting instead of built-in EN/HI/GU templates |
| `PUBLIC_APP_URL` | ✓ | Canonical HTTPS origin for the app |
| `WHATSAPP_WEBHOOK_URL` | ✓ | Public HTTPS webhook URL to register in Meta App Dashboard |

---
