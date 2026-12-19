'use strict';
/**
 * Tech Defenders OS — Official WhatsApp Platform Service
 * Handles:
 *  - AES-256-GCM credential encryption at rest
 *  - E.164 phone normalization (defaulting 10-digit numbers to India +91)
 *  - Official Meta WhatsApp Cloud API messaging, template sync & connection test
 *  - Customer opt-in/consent & 24-hour customer service window enforcement
 *  - Unified CRM-synced contact directory (zero duplicates across customers/contacts/leads)
 *  - Multilingual AI WhatsApp Assistant (English, Hindi, Gujarati; optional local Ollama)
 */
const crypto = require('crypto');
const store = require('../../db/store');
const { audit, notify, r2 } = require('../util');

const clean = (v, m = 400) => String(v == null ? '' : v).trim().slice(0, m);

/* Graph API host. Tests may point to a loopback mock via TD_TEST_META_BASE_URL, mirroring integrations.js. */
function metaBaseUrl() {
  const override = process.env.TD_TEST_META_BASE_URL;
  if (override && process.env.NODE_ENV === 'test') {
    try {
      const parsed = new URL(override);
      if (parsed.protocol === 'http:' && ['127.0.0.1', 'localhost', '::1'].includes(parsed.hostname)) return parsed.origin;
    } catch (_) {}
  }
  return 'https://graph.facebook.com';
}

function encryptionKeyInfo() {
  if (process.env.WHATSAPP_CREDENTIAL_KEY && process.env.WHATSAPP_CREDENTIAL_KEY.length >= 16) {
    return { key: crypto.createHash('sha256').update(process.env.WHATSAPP_CREDENTIAL_KEY).digest(), source: 'env_dedicated' };
  }
  if (process.env.BACKUP_ENCRYPTION_KEY && process.env.BACKUP_ENCRYPTION_KEY.length >= 16) {
    return { key: crypto.createHash('sha256').update(process.env.BACKUP_ENCRYPTION_KEY).digest(), source: 'env_shared' };
  }
  if (process.env.JWT_SECRET && process.env.JWT_SECRET.length >= 16) {
    return { key: crypto.createHash('sha256').update('td-wa:' + process.env.JWT_SECRET).digest(), source: 'env_shared' };
  }
  return { key: crypto.createHash('sha256').update('td-wa-local-dev-only-set-env-key').digest(), source: 'local_dev_fallback' };
}

function encryptSecret(plaintext) {
  const val = String(plaintext || '').trim();
  if (!val) return '';
  const { key } = encryptionKeyInfo();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const ct = Buffer.concat([cipher.update(val, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1:${iv.toString('hex')}:${tag.toString('hex')}:${ct.toString('hex')}`;
}

function decryptSecret(encoded) {
  const raw = String(encoded || '');
  if (!raw || !raw.startsWith('v1:')) return '';
  try {
    const [, ivHex, tagHex, ctHex] = raw.split(':');
    const { key } = encryptionKeyInfo();
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivHex, 'hex'));
    decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
    return Buffer.concat([decipher.update(Buffer.from(ctHex, 'hex')), decipher.final()]).toString('utf8');
  } catch (_) {
    return '';
  }
}

function maskSecret(val) {
  const s = String(val || '');
  if (!s) return '';
  if (s.length <= 4) return '••••';
  return '••••••••' + s.slice(-4);
}

function normalizePhone(raw, defaultCountry = '91') {
  let digits = String(raw || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1);
  if (digits.length === 10) digits = String(defaultCountry || '91').replace(/\D/g, '') + digits;
  if (digits.length < 8 || digits.length > 15) return '';
  return digits;
}

function formatDisplayPhone(digits) {
  if (!digits) return '';
  if (digits.startsWith('91') && digits.length === 12) return `+91 ${digits.slice(2, 7)} ${digits.slice(7)}`;
  return '+' + digits;
}

function getAccountRow(orgId) {
  return store.findOne('whatsappAccounts', a => a.orgId === orgId) || null;
}

function getEffectiveConfig(orgId) {
  const row = getAccountRow(orgId);
  const accessToken = (row && decryptSecret(row.accessTokenEnc)) || String(process.env.META_WHATSAPP_TOKEN || '').trim();
  const phoneNumberId = clean((row && row.phoneNumberId) || process.env.META_PHONE_NUMBER_ID, 80);
  const wabaId = clean((row && row.wabaId) || process.env.META_WABA_ID, 80);
  const appSecret = (row && decryptSecret(row.appSecretEnc)) || String(process.env.META_APP_SECRET || '').trim();
  const webhookVerifyToken = (row && decryptSecret(row.webhookVerifyTokenEnc)) || String(process.env.META_WEBHOOK_VERIFY_TOKEN || '').trim();
  const graphVersion = clean((row && row.graphVersion) || process.env.META_GRAPH_VERSION || 'v23.0', 20);
  const defaultTemplateName = clean((row && row.defaultTemplateName) || process.env.META_DEFAULT_TEMPLATE, 200);
  const defaultLanguage = clean((row && row.defaultLanguage) || process.env.META_DEFAULT_LANGUAGE || 'en_US', 20);
  const enabled = row ? row.enabled !== false : Boolean(accessToken && phoneNumberId);
  const missing = [];
  if (!accessToken) missing.push('META_WHATSAPP_TOKEN (Access Token)');
  if (!phoneNumberId) missing.push('META_PHONE_NUMBER_ID');
  const configured = Boolean(enabled && accessToken && phoneNumberId);
  const keyInfo = encryptionKeyInfo();
  return {
    row,
    enabled,
    configured,
    missing,
    source: row && row.accessTokenEnc ? 'encrypted_org_db' : (process.env.META_WHATSAPP_TOKEN ? 'environment' : 'unconfigured'),
    accessToken,
    phoneNumberId,
    wabaId,
    appSecret,
    webhookVerifyToken,
    graphVersion,
    defaultTemplateName,
    defaultLanguage,
    encryptionKeySource: keyInfo.source,
    autoScheduleEnabled: Boolean(row && row.autoScheduleEnabled)
  };
}

function publicSettings(orgId, origin = '') {
  const cfg = getEffectiveConfig(orgId);
  return {
    enabled: cfg.enabled,
    configured: cfg.configured,
    source: cfg.source,
    missing: cfg.missing,
    displayName: (cfg.row && cfg.row.displayName) || 'Tech Defenders WhatsApp Business',
    phoneNumberId: cfg.phoneNumberId || '',
    wabaId: cfg.wabaId || '',
    graphVersion: cfg.graphVersion,
    defaultTemplateName: cfg.defaultTemplateName,
    defaultLanguage: cfg.defaultLanguage,
    autoScheduleEnabled: cfg.autoScheduleEnabled,
    hasAccessToken: Boolean(cfg.accessToken),
    accessTokenMasked: maskSecret(cfg.accessToken),
    hasAppSecret: Boolean(cfg.appSecret),
    appSecretMasked: maskSecret(cfg.appSecret),
    hasWebhookVerifyToken: Boolean(cfg.webhookVerifyToken),
    webhookVerifyTokenMasked: maskSecret(cfg.webhookVerifyToken),
    webhookUrl: `${origin || ''}/api/whatsapp/webhook`,
    encryptionKeySource: cfg.encryptionKeySource,
    connectedAt: (cfg.row && cfg.row.connectedAt) || null,
    lastVerifiedAt: (cfg.row && cfg.row.lastVerifiedAt) || null,
    lastWebhookAt: (cfg.row && cfg.row.lastWebhookAt) || null,
    lastError: (cfg.row && cfg.row.lastError) || null
  };
}

function getWhatsAppConsent(orgId, phone, customerId) {
  const norm = normalizePhone(phone);
  const consents = store.find('communicationConsents', c =>
    c.orgId === orgId && c.channel === 'whatsapp' &&
    ((customerId && c.customerId === customerId) || (norm && normalizePhone(c.recipient || c.phone) === norm))
  ).sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
  if (!consents.length) return { status: 'unknown', optedIn: true, explicit: false, record: null };
  const latest = consents[0];
  const st = String(latest.status || latest.consent || '').toLowerCase();
  if (['opted_out', 'revoked', 'blocked', 'denied', 'no', 'unsubscribed'].includes(st)) {
    return { status: 'opted_out', optedIn: false, explicit: true, record: latest };
  }
  if (['opted_in', 'granted', 'consented', 'yes', 'active'].includes(st)) {
    return { status: 'opted_in', optedIn: true, explicit: true, record: latest };
  }
  return { status: 'unknown', optedIn: true, explicit: false, record: latest };
}

function getServiceWindow(orgId, phone) {
  const norm = normalizePhone(phone);
  if (!norm) return { open: false, lastInboundAt: null, expiresAt: null, remainingMinutes: 0 };
  const inbound = store.find('whatsappMessages', m =>
    m.orgId === orgId && m.direction === 'inbound' && normalizePhone(m.phone) === norm
  ).sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
  if (!inbound.length) return { open: false, lastInboundAt: null, expiresAt: null, remainingMinutes: 0 };
  const lastMs = new Date(inbound[0].createdAt).getTime();
  const expiresMs = lastMs + 24 * 60 * 60 * 1000;
  const remainingMs = expiresMs - Date.now();
  return {
    open: remainingMs > 0,
    lastInboundAt: inbound[0].createdAt,
    expiresAt: new Date(expiresMs).toISOString(),
    remainingMinutes: Math.max(0, Math.round(remainingMs / 60000))
  };
}

async function metaFetch(url, opts = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 12000);
  try {
    const res = await fetch(url, { ...opts, signal: ctrl.signal });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      const msg = (body && body.error && (body.error.message || body.error.error_user_msg)) || `Meta Graph API error (${res.status})`;
      const err = new Error(msg);
      err.status = res.status >= 400 && res.status < 500 ? 422 : 502;
      err.code = (body && body.error && body.error.code) || 'META_API_ERROR';
      throw err;
    }
    return body;
  } finally {
    clearTimeout(timer);
  }
}

async function testCloudApiConnection(orgId) {
  const cfg = getEffectiveConfig(orgId);
  if (!cfg.accessToken || !cfg.phoneNumberId) {
    const err = new Error('Access Token and Phone Number ID are required before testing connection.');
    err.status = 400; err.code = 'NOT_CONFIGURED'; throw err;
  }
  const url = `${metaBaseUrl()}/${encodeURIComponent(cfg.graphVersion)}/${encodeURIComponent(cfg.phoneNumberId)}?fields=display_phone_number,verified_name,quality_rating`;
  const data = await metaFetch(url, { headers: { authorization: `Bearer ${cfg.accessToken}` } });
  if (cfg.row) {
    store.update('whatsappAccounts', cfg.row.id, {
      lastVerifiedAt: new Date().toISOString(),
      displayName: data.verified_name || cfg.row.displayName,
      lastError: null
    });
  }
  return { ok: true, phone: data.display_phone_number || cfg.phoneNumberId, verifiedName: data.verified_name || '', qualityRating: data.quality_rating || 'UNKNOWN' };
}

async function fetchMetaTemplates(orgId) {
  const cfg = getEffectiveConfig(orgId);
  if (!cfg.accessToken || !cfg.wabaId) {
    const err = new Error('WABA ID and Access Token are required to sync templates from Meta.');
    err.status = 400; err.code = 'WABA_REQUIRED'; throw err;
  }
  const url = `${metaBaseUrl()}/${encodeURIComponent(cfg.graphVersion)}/${encodeURIComponent(cfg.wabaId)}/message_templates?limit=100`;
  const res = await metaFetch(url, { headers: { authorization: `Bearer ${cfg.accessToken}` } });
  const list = Array.isArray(res.data) ? res.data : [];
  let synced = 0;
  for (const t of list) {
    const bodyComp = (t.components || []).find(c => c.type === 'BODY');
    const footerComp = (t.components || []).find(c => c.type === 'FOOTER');
    const headerComp = (t.components || []).find(c => c.type === 'HEADER');
    const name = clean(t.name, 200);
    const language = clean(t.language || 'en_US', 20);
    const bodyText = clean(bodyComp ? bodyComp.text : '', 2000);
    const vars = Array.from(bodyText.matchAll(/\{\{(\d+)\}\}/g)).map(m => Number(m[1]));
    const existing = store.findOne('whatsappTemplates', x => x.orgId === orgId && x.name === name && x.language === language);
    const payload = {
      orgId, name, language, category: clean(t.category || 'UTILITY', 40),
      headerType: clean(headerComp ? headerComp.format : 'NONE', 20),
      bodyText, footerText: clean(footerComp ? footerComp.text : '', 200),
      variables: [...new Set(vars)].sort((a, b) => a - b),
      approvalStatus: String(t.status || 'PENDING').toLowerCase(),
      metaTemplateId: clean(t.id, 100)
    };
    if (existing) store.update('whatsappTemplates', existing.id, payload);
    else store.insert('whatsappTemplates', payload);
    synced++;
  }
  return { synced, total: list.length };
}

async function sendCloudApiMessage({ orgId, to, type = 'text', text = '', templateName = '', language = 'en_US', parameters = [], mediaUrl = '', mediaFilename = '', customerId = null, bypassWindowCheck = false }) {
  const cfg = getEffectiveConfig(orgId);
  if (!cfg.configured) {
    const err = new Error(`WhatsApp Cloud API is not configured. Missing: ${cfg.missing.join(', ')}. Open Connection Centre or complete Cloud API Setup.`);
    err.status = 409; err.code = 'NOT_CONFIGURED'; throw err;
  }
  const phone = normalizePhone(to);
  if (!phone) {
    const err = new Error('Valid WhatsApp mobile number with country code is required.');
    err.status = 400; err.code = 'INVALID_PHONE'; throw err;
  }
  const consent = getWhatsAppConsent(orgId, phone, customerId);
  if (!consent.optedIn) {
    const err = new Error('Contact has opted out of WhatsApp messages. Sending blocked to respect customer consent.');
    err.status = 403; err.code = 'CONSENT_OPTED_OUT'; throw err;
  }

  let payload;
  if (type === 'template') {
    const tplName = clean(templateName || cfg.defaultTemplateName, 200);
    if (!tplName) {
      const err = new Error('An approved WhatsApp message template name is required.');
      err.status = 400; err.code = 'TEMPLATE_REQUIRED'; throw err;
    }
    const tpl = { name: tplName, language: { code: clean(language || cfg.defaultLanguage || 'en_US', 20) } };
    const cleanParams = (Array.isArray(parameters) ? parameters : []).slice(0, 20).map(v => ({ type: 'text', text: clean(v, 1000) }));
    if (cleanParams.length) tpl.components = [{ type: 'body', parameters: cleanParams }];
    payload = { messaging_product: 'whatsapp', recipient_type: 'individual', to: phone, type: 'template', template: tpl };
  } else {
    if (!bypassWindowCheck) {
      const win = getServiceWindow(orgId, phone);
      if (!win.open) {
        const err = new Error('24-hour WhatsApp customer service window is closed (no inbound reply in last 24h). Per Meta policy, use an approved Message Template or prepare and deliver manually via the optional external launch.');
        err.status = 409; err.code = 'TEMPLATE_REQUIRED_OUTSIDE_24H'; throw err;
      }
    }
    if (['image', 'video', 'document', 'audio'].includes(type) && mediaUrl) {
      const mediaObj = { link: mediaUrl };
      if (type !== 'audio' && text) mediaObj.caption = clean(text, 1024);
      if (type === 'document' && mediaFilename) mediaObj.filename = clean(mediaFilename, 180);
      payload = { messaging_product: 'whatsapp', recipient_type: 'individual', to: phone, type, [type]: mediaObj };
    } else {
      const bodyText = clean(text, 4096);
      if (!bodyText) {
        const err = new Error('Message text cannot be empty.');
        err.status = 400; err.code = 'EMPTY_MESSAGE'; throw err;
      }
      payload = { messaging_product: 'whatsapp', recipient_type: 'individual', to: phone, type: 'text', text: { preview_url: true, body: bodyText } };
    }
  }

  const url = `${metaBaseUrl()}/${encodeURIComponent(cfg.graphVersion)}/${encodeURIComponent(cfg.phoneNumberId)}/messages`;
  const res = await metaFetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${cfg.accessToken}` },
    body: JSON.stringify(payload)
  });
  const providerMessageId = clean(res.messages && res.messages[0] && res.messages[0].id, 300);
  if (!providerMessageId) {
    const err = new Error('Meta accepted the request without returning a message ID.');
    err.status = 502; err.code = 'INVALID_META_RESPONSE'; throw err;
  }
  return { provider: 'meta', providerMessageId, status: 'accepted', phone };
}

/* ---------------- Unified CRM-synced Contacts ---------------- */
function listUnifiedContacts(orgId, query = '') {
  const q = String(query || '').toLowerCase().trim();
  const byPhone = new Map();
  const messages = store.find('whatsappMessages', m => m.orgId === orgId);
  const reminders = store.find('whatsappReminders', r => r.orgId === orgId && ['pending', 'snoozed'].includes(r.status));
  const customersById = new Map(store.find('customers', c => c.orgId === orgId).map(c => [c.id, c]));

  const lastMsgMap = new Map();
  const unreadMap = new Map();
  const lastInMap = new Map();
  for (const m of messages) {
    const ph = normalizePhone(m.phone);
    if (!ph) continue;
    const prev = lastMsgMap.get(ph);
    if (!prev || String(m.createdAt) > String(prev.createdAt)) lastMsgMap.set(ph, m);
    if (m.direction === 'inbound') {
      const pi = lastInMap.get(ph);
      if (!pi || String(m.createdAt) > String(pi)) lastInMap.set(ph, m.createdAt);
      if (!m.readByUser) unreadMap.set(ph, (unreadMap.get(ph) || 0) + 1);
    }
  }
  const nextRemMap = new Map();
  for (const r of reminders) {
    const ph = normalizePhone(r.phone);
    if (!ph) continue;
    const dt = r.snoozedUntil || r.dueAt;
    const prev = nextRemMap.get(ph);
    if (!prev || String(dt) < String(prev)) nextRemMap.set(ph, dt);
  }

  const upsert = (entry) => {
    const ph = normalizePhone(entry.phone);
    if (!ph) return;
    const existing = byPhone.get(ph);
    if (!existing) {
      byPhone.set(ph, { ...entry, phone: ph, displayPhone: formatDisplayPhone(ph) });
    } else {
      if (!existing.customerId && entry.customerId) existing.customerId = entry.customerId;
      if (!existing.company && entry.company) existing.company = entry.company;
      if (!existing.email && entry.email) existing.email = entry.email;
      if (!existing.notes && entry.notes) existing.notes = entry.notes;
      if (!existing.contactId && entry.contactId) existing.contactId = entry.contactId;
      if (entry.source === 'customer') existing.source = 'customer';
    }
  };

  for (const c of store.find('customers', x => x.orgId === orgId)) {
    upsert({
      id: 'cust:' + c.id, source: 'customer', customerId: c.id, contactId: null, leadId: null,
      name: c.name || 'Customer', phone: c.whatsapp || c.phone, company: c.company || c.name || '',
      email: c.email || '', category: c.segment || c.category || 'Customer', notes: c.notes || '',
      followUpDate: c.nextFollowUp || null
    });
  }
  for (const ct of store.find('customerContacts', x => x.orgId === orgId)) {
    const cust = customersById.get(ct.customerId);
    upsert({
      id: 'ct:' + ct.id, source: 'contact', customerId: ct.customerId || null, contactId: ct.id, leadId: null,
      name: ct.name || 'Contact', phone: ct.whatsapp || ct.phone, company: ct.company || (cust && cust.name) || '',
      email: ct.email || '', category: ct.category || ct.role || 'Contact', notes: ct.notes || '',
      followUpDate: ct.followUpDate || null
    });
  }
  for (const l of store.find('leads', x => x.orgId === orgId && x.status !== 'converted')) {
    upsert({
      id: 'lead:' + l.id, source: 'lead', customerId: null, contactId: null, leadId: l.id,
      name: l.name || 'Lead', phone: l.phone, company: l.company || '',
      email: l.email || '', category: 'Lead', notes: l.notes || '',
      followUpDate: l.nextFollowUp || null
    });
  }
  // Include phones that exist in WhatsApp messages (e.g. inbound unknown sender)
  for (const [ph, lm] of lastMsgMap.entries()) {
    if (!byPhone.has(ph)) {
      byPhone.set(ph, {
        id: 'wa:' + ph, source: 'whatsapp', customerId: lm.customerId || null, contactId: null, leadId: null,
        name: lm.senderName || formatDisplayPhone(ph), phone: ph, displayPhone: formatDisplayPhone(ph),
        company: '', email: '', category: 'WhatsApp', notes: '', followUpDate: null
      });
    }
  }

  const metaMap = getConversationMetaMap(orgId);
  let out = [...byPhone.values()].map(c => {
    const lm = lastMsgMap.get(c.phone);
    const lastIn = lastInMap.get(c.phone) || null;
    const winOpen = lastIn ? (Date.now() - new Date(lastIn).getTime() < 24 * 60 * 60 * 1000) : false;
    const consent = getWhatsAppConsent(orgId, c.phone, c.customerId);
    const meta = metaMap.get(c.phone);
    return {
      ...c,
      lastMessage: lm ? { body: lm.body || (lm.attachmentName ? `Attachment: ${lm.attachmentName}` : lm.templateName || ''), direction: lm.direction, status: lm.status, createdAt: lm.createdAt, type: lm.type } : null,
      lastCommunicationAt: lm ? lm.createdAt : null,
      followUpDate: nextRemMap.get(c.phone) || c.followUpDate || null,
      unreadCount: unreadMap.get(c.phone) || 0,
      windowOpen: winOpen,
      lastInboundAt: lastIn,
      consentStatus: consent.status,
      archived: Boolean(meta && meta.archived),
      archivedAt: (meta && meta.archived && meta.archivedAt) || null
    };
  });

  if (q) {
    out = out.filter(c => `${c.name} ${c.phone} ${c.displayPhone} ${c.company} ${c.email} ${c.category} ${c.notes}`.toLowerCase().includes(q));
  }

  out.sort((a, b) => {
    const ta = a.lastCommunicationAt || '';
    const tb = b.lastCommunicationAt || '';
    if (ta && tb && ta !== tb) return tb.localeCompare(ta);
    if (ta && !tb) return -1;
    if (!ta && tb) return 1;
    return String(a.name).localeCompare(String(b.name));
  });
  return out;
}

/* ---------------- Conversation Metadata (archive state per org+phone) ---------------- */
function getConversationMetaMap(orgId) {
  const map = new Map();
  for (const row of store.find('whatsappConversationMeta', r => r.orgId === orgId && r.phone)) map.set(row.phone, row);
  return map;
}

function setConversationArchived(orgId, phone, archived, userId) {
  const existing = store.findOne('whatsappConversationMeta', r => r.orgId === orgId && r.phone === phone);
  const patch = {
    orgId, phone, archived: Boolean(archived),
    archivedAt: archived ? new Date().toISOString() : null,
    archivedBy: archived ? userId : null,
    updatedBy: userId
  };
  return existing ? store.update('whatsappConversationMeta', existing.id, patch) : store.insert('whatsappConversationMeta', patch);
}

/* ---------------- Server-side Share Context Persistence ---------------- */
function persistShareContext(orgId, userId, context) {
  const existing = store.findOne('whatsappSharePersist', row => row.orgId === orgId);
  const patch = {
    orgId,
    context: { ...(context && typeof context === 'object' ? context : {}), orgId },
    persistedAt: new Date().toISOString(),
    persistedBy: userId
  };
  return existing ? store.update('whatsappSharePersist', existing.id, patch) : store.insert('whatsappSharePersist', patch);
}

function clearShareContext(orgId, userId) {
  const existing = store.findOne('whatsappSharePersist', row => row.orgId === orgId);
  if (!existing) return null;
  return store.update('whatsappSharePersist', existing.id, { context: null, clearedAt: new Date().toISOString(), clearedBy: userId });
}

/* ---------------- CRM Context for a WhatsApp Contact (right panel) ---------------- */
function getContactProfile(orgId, rawPhone) {
  const phone = normalizePhone(rawPhone);
  if (!phone) return null;
  const unified = listUnifiedContacts(orgId).find(c => c.phone === phone) || null;
  const customers = store.find('customers', c => c.orgId === orgId);
  const contactRecord = store.find('customerContacts', c => c.orgId === orgId)
    .find(c => normalizePhone(c.whatsapp || c.phone) === phone) || null;
  const customer = customers.find(c => normalizePhone(c.whatsapp || c.phone) === phone)
    || (unified && unified.customerId ? customers.find(c => c.id === unified.customerId) : null)
    || (contactRecord && contactRecord.customerId ? customers.find(c => c.id === contactRecord.customerId) : null)
    || null;
  const leads = store.find('leads', l => l.orgId === orgId && normalizePhone(l.phone) === phone)
    .sort((a, b) => (a.status === 'converted') - (b.status === 'converted'));
  const lead = leads[0] || null;
  const customerId = customer ? customer.id : null;

  const projects = customerId
    ? store.find('projects', p => p.orgId === orgId && p.customerId === customerId)
    : [];
  const tickets = customerId
    ? store.find('tickets', t => t.orgId === orgId && t.customerId === customerId)
    : [];

  const activities = [];
  const pushActivities = (entityType, entityId) => {
    if (!entityId) return;
    for (const a of store.find('activities', x => x.orgId === orgId && x.entityType === entityType && x.entityId === entityId)) {
      activities.push({ id: a.id, entityType, entityId, type: a.type || 'activity', text: a.text || '', createdAt: a.createdAt, userId: a.userId || null });
    }
  };
  pushActivities('customer', customerId);
  pushActivities('contact', contactRecord && contactRecord.id);
  pushActivities('lead', lead && lead.id);
  const seenAct = new Set();
  const activityHistory = activities
    .filter(a => (seenAct.has(a.id) ? false : (seenAct.add(a.id), true)))
    .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')))
    .slice(0, 30);

  const communications = store.find('communicationLogs', c => c.orgId === orgId && c.channel === 'whatsapp' &&
      ((customerId && c.customerId === customerId) || (!c.customerId && unified && unified.source === 'whatsapp')))
    .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')))
    .slice(0, 15)
    .map(c => ({ id: c.id, channel: c.channel, messageType: c.messageType, status: c.status, mode: c.mode, createdAt: c.createdAt }));

  const reminders = store.find('whatsappReminders', r => r.orgId === orgId &&
      ((customerId && r.customerId === customerId) || normalizePhone(r.phone) === phone))
    .sort((a, b) => String(a.snoozedUntil || a.dueAt || '').localeCompare(String(b.snoozedUntil || b.dueAt || '')));

  const msgs = store.find('whatsappMessages', m => m.orgId === orgId && normalizePhone(m.phone) === phone);
  const notes = msgs.filter(m => m.direction === 'note')
    .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')))
    .slice(0, 10)
    .map(m => ({ id: m.id, body: m.body, createdAt: m.createdAt, createdBy: m.createdBy || null }));
  const windowInfo = getServiceWindow(orgId, phone);
  const consent = getWhatsAppConsent(orgId, phone, customerId);

  return {
    phone,
    displayPhone: formatDisplayPhone(phone),
    contact: unified,
    customer: customer ? {
      id: customer.id, name: customer.name, company: customer.company || '', phone: customer.phone || '',
      whatsapp: customer.whatsapp || '', email: customer.email || '', segment: customer.segment || customer.category || '',
      status: customer.status || '', notes: customer.notes || '', nextFollowUp: customer.nextFollowUp || null
    } : null,
    contactRecord: contactRecord ? { id: contactRecord.id, name: contactRecord.name, designation: contactRecord.designation || '', email: contactRecord.email || '', customerId: contactRecord.customerId || null } : null,
    lead: lead ? { id: lead.id, name: lead.name, company: lead.company || '', status: lead.status || '', source: lead.source || '', email: lead.email || '', owner: lead.owner || lead.assignee || lead.assignedTo || null } : null,
    projects: projects.map(p => ({ id: p.id, number: p.number || '', name: p.name || p.title || 'Project', status: p.status || '', startDate: p.startDate || null, endDate: p.endDate || null })),
    tickets: tickets.map(t => ({ id: t.id, number: t.number || '', subject: t.subject || '', status: t.status || '', priority: t.priority || '', createdAt: t.createdAt || null })),
    activities: activityHistory,
    communications,
    reminders: reminders.map(r => ({ id: r.id, title: r.title, status: r.status, dueAt: r.snoozedUntil || r.dueAt, sendMode: r.sendMode })),
    notes,
    stats: {
      totalMessages: msgs.length,
      inbound: msgs.filter(m => m.direction === 'inbound').length,
      outbound: msgs.filter(m => m.direction === 'outbound').length,
      notes: msgs.filter(m => m.direction === 'note').length,
      unread: msgs.filter(m => m.direction === 'inbound' && !m.readByUser).length
    },
    serviceWindow: windowInfo,
    consentStatus: consent.status
  };
}

/* ---------------- Communication Analytics (sent/delivered/read/failed where provider supplies) ---------------- */
function getAnalytics(orgId) {
  const msgs = store.find('whatsappMessages', m => m.orgId === orgId);
  const deliveries = store.find('messageDeliveries', d => d.orgId === orgId && d.channel === 'whatsapp');
  const deliveryStatuses = { accepted: 0, sent: 0, delivered: 0, read: 0, failed: 0, other: 0 };
  for (const d of deliveries) {
    const st = String(d.status || '').toLowerCase();
    if (Object.prototype.hasOwnProperty.call(deliveryStatuses, st)) deliveryStatuses[st]++;
    else deliveryStatuses.other++;
  }
  const byMode = {};
  const byStatus = {};
  const dailyMap = new Map();
  for (const m of msgs) {
    const mode = m.mode || 'unknown';
    byMode[mode] = (byMode[mode] || 0) + 1;
    const status = m.status || 'unknown';
    byStatus[status] = (byStatus[status] || 0) + 1;
    const day = String(m.createdAt || '').slice(0, 10);
    if (!day) continue;
    if (!dailyMap.has(day)) dailyMap.set(day, { date: day, inbound: 0, outbound: 0, notes: 0 });
    const row = dailyMap.get(day);
    if (m.direction === 'inbound') row.inbound++;
    else if (m.direction === 'note') row.notes++;
    else row.outbound++;
  }
  const inbound = msgs.filter(m => m.direction === 'inbound').length;
  const outbound = msgs.filter(m => m.direction === 'outbound').length;
  const notes = msgs.filter(m => m.direction === 'note').length;
  const sent = deliveryStatuses.accepted + deliveryStatuses.sent + deliveryStatuses.delivered + deliveryStatuses.read;
  const delivered = deliveryStatuses.delivered + deliveryStatuses.read;
  const read = deliveryStatuses.read;
  const failed = deliveryStatuses.failed;
  const attempted = sent + failed;
  return {
    totals: {
      messages: msgs.length, inbound, outbound, notes,
      apiAttempted: attempted, accepted: deliveryStatuses.accepted + deliveryStatuses.sent,
      sent, delivered, read, failed,
      deliveryRate: attempted ? r2(delivered / attempted * 100) : 0,
      readRate: attempted ? r2(read / attempted * 100) : 0,
      failureRate: attempted ? r2(failed / attempted * 100) : 0
    },
    deliveryStatuses,
    byMode,
    byStatus,
    daily: [...dailyMap.values()].sort((a, b) => a.date.localeCompare(b.date)).slice(-14),
    providerConfigured: getEffectiveConfig(orgId).configured
  };
}

/* ---------------- AI WhatsApp Assistant (English, Hindi, Gujarati) ---------------- */
async function tryOllama(prompt) {
  if (process.env.OLLAMA_ENABLED !== 'true') return null;
  const host = String(process.env.OLLAMA_HOST || 'http://127.0.0.1:11434').replace(/\/$/, '');
  const model = String(process.env.OLLAMA_MODEL || 'qwen3:4b');
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 14000);
  try {
    const res = await fetch(`${host}/api/generate`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ model, prompt, stream: false }), signal: ctrl.signal
    });
    if (!res.ok) return null;
    const data = await res.json();
    const text = clean(data.response, 3000);
    return text ? { text, engine: 'ollama_local', model } : null;
  } catch (_) {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function smartTranslateOrRewrite({ mode, language, text, name, company, orgName, refNumber, amount, dueDate }) {
  const n = name || 'Sir/Madam';
  const org = orgName || 'Tech Defenders';
  const amt = amount ? `₹${Number(amount).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : '';
  const due = dueDate || '';
  const ref = refNumber || '';

  if (mode === 'summarize') {
    const lines = String(text || '').split('\n').map(l => l.trim()).filter(Boolean);
    if (!lines.length) {
      return language === 'hi' ? 'सारांश के लिए कोई चैट संदेश उपलब्ध नहीं है।'
        : language === 'gu' ? 'સારાંશ માટે કોઈ ચેટ સંદેશ ઉપલબ્ધ નથી.'
        : 'No conversation messages available to summarize.';
    }
    const tail = lines.slice(-6);
    const keyNums = Array.from(new Set(String(text).match(/(?:QTN|INV|PO|SO|TKT|RCP)-\S+|₹[\d,.]+/gi) || []));
    if (language === 'hi') {
      return `बातचीत का सारांश (${lines.length} संदेश):\n• मुख्य संदर्भ: ${keyNums.length ? keyNums.join(', ') : 'सामान्य फॉलो-अप'}\n• नवीनतम चर्चा:\n${tail.slice(-3).map(x => '  - ' + x.slice(0, 140)).join('\n')}\n• सुझाया गया अगला कदम: स्पष्ट समय-सीमा के साथ पुष्टि संदेश भेजें।`;
    }
    if (language === 'gu') {
      return `વાતચીતનો સારાંશ (${lines.length} સંદેશા):\n• મુખ્ય સંદર્ભ: ${keyNums.length ? keyNums.join(', ') : 'સામાન્ય ફોલો-અપ'}\n• તાજેતરની ચર્ચા:\n${tail.slice(-3).map(x => '  - ' + x.slice(0, 140)).join('\n')}\n• આગલું પગલું: સ્પષ્ટ સમય સાથે પુષ્ટિ સંદેશ મોકલો.`;
    }
    return `Conversation Summary (${lines.length} messages):\n• Key references: ${keyNums.length ? keyNums.join(', ') : 'General inquiry / follow-up'}\n• Latest points:\n${tail.slice(-3).map(x => '  - ' + x.slice(0, 140)).join('\n')}\n• Recommended next action: Confirm decision timeline and share next deliverable.`;
  }

  if (mode === 'rewrite') {
    const cleaned = clean(text, 1200).replace(/\s+/g, ' ');
    if (language === 'hi') return `नमस्ते ${n} जी,\n\n${cleaned || 'आपके संदेश के लिए धन्यवाद।'}\n\nयदि किसी अतिरिक्त जानकारी की आवश्यकता हो तो कृपया बताएं।\n\nसादर,\n${org}`;
    if (language === 'gu') return `નમસ્તે ${n} જી,\n\n${cleaned || 'આપના સંદેશ બદલ આભાર.'}\n\nકોઈપણ વધારાની માહિતી માટે કૃપા કરીને જણાવશો.\n\nઆભાર,\n${org}`;
    const body = cleaned ? (cleaned.charAt(0).toUpperCase() + cleaned.slice(1) + (/[.!?]$/.test(cleaned) ? '' : '.')) : 'Thank you for reaching out to us.';
    return `Hello ${n},\n\n${body}\n\nPlease let us know if you need any further assistance or would like to schedule a quick call.\n\nBest regards,\n${org}`;
  }

  if (mode === 'translate') {
    const src = clean(text, 1000) || (ref ? `Regarding ${ref}` : 'Thank you for your business.');
    if (language === 'hi') return `नमस्ते ${n} जी,\n\n${src}\n\n(कृपया अपने शब्दों के अनुसार समीक्षा करके भेजें।)\n\nसादर,\n${org}`;
    if (language === 'gu') return `નમસ્તે ${n} જી,\n\n${src}\n\n(કૃપા કરીને મોકલતા પહેલા એકવાર ચકાસી લેશો.)\n\nઆભાર,\n${org}`;
    return `Hello ${n},\n\n${src}\n\nBest regards,\n${org}`;
  }

  if (mode === 'quotation') {
    if (language === 'hi') return `नमस्ते ${n} जी,\n\n${org} की ओर से आपका कोटेशन ${ref || ''} ${amt ? `(कुल राशि: ${amt})` : ''} तैयार है।${due ? `\nवैधता तिथि: ${due}` : ''}\n\nकृपया कोटेशन देखकर अपनी स्वीकृति या कोई संशोधन बताएं। हम तुरंत आगे बढ़ने के लिए तैयार हैं।\n\nसादर,\n${org}`;
    if (language === 'gu') return `નમસ્તે ${n} જી,\n\n${org} તરફથી આપનું કોટેશન ${ref || ''} ${amt ? `(કુલ રકમ: ${amt})` : ''} તૈયાર છે.${due ? `\nમાન્યતા તારીખ: ${due}` : ''}\n\nકૃપા કરીને વિગતો જોઈ આપની મંજૂરી અથવા ફેરફાર જણાવશો.\n\nઆભાર,\n${org}`;
    return `Hello ${n},\n\nYour commercial quotation ${ref ? ref + ' ' : ''}from ${org}${amt ? ` for ${amt}` : ''} is ready for review.${due ? `\nValid until: ${due}` : ''}\n\nPlease let us know once reviewed so we can proceed with the next steps.\n\nBest regards,\n${org}`;
  }

  if (mode === 'payment_reminder') {
    if (language === 'hi') return `नमस्ते ${n} जी,\n\nयह ${org} की ओर से इनवॉइस ${ref || ''} ${amt ? `(बकाया राशि: ${amt})` : ''} के भुगतान का विनम्र अनुस्मारक है।${due ? `\nदेय तिथि: ${due}` : ''}\n\nयदि भुगतान पहले ही किया जा चुका है तो कृपया इस संदेश को नज़रअंदाज़ करें। किसी सहायता के लिए हमसे संपर्क करें।\n\nधन्यवाद,\n${org}`;
    if (language === 'gu') return `નમસ્તે ${n} જી,\n\nઆ ${org} તરફથી ઇન્વોઇસ ${ref || ''} ${amt ? `(બાકી રકમ: ${amt})` : ''} ની ચુકવણી માટે નમ્ર સ્મરણપત્ર છે.${due ? `\nચુકવણી તારીખ: ${due}` : ''}\n\nજો ચુકવણી થઈ ગઈ હોય તો આ સંદેશને અવગણશો. સહાય માટે સંપર્ક કરશો.\n\nઆભાર,\n${org}`;
    return `Hello ${n},\n\nThis is a gentle reminder from ${org} regarding invoice ${ref || ''}${amt ? ` with an outstanding amount of ${amt}` : ''}.${due ? `\nDue date: ${due}` : ''}\n\nIf payment has already been completed, please share the transaction reference or disregard this message.\n\nThank you,\n${org}`;
  }

  if (mode === 'followup') {
    if (language === 'hi') return `नमस्ते ${n} जी,\n\nआशा है आप स्वस्थ होंगे।${company ? ` ${company} के साथ` : ''} हमारी पिछली चर्चा के संदर्भ में यह एक छोटा फॉलो-अप संदेश है।\n\nक्या इस विषय में कोई नया अपडेट है? यदि उचित हो तो हम 10 मिनट की कॉल पर बात कर सकते हैं।\n\nसादर,\n${org}`;
    if (language === 'gu') return `નમસ્તે ${n} જી,\n\nઆશા છે આપ કુશળ હશો.${company ? ` ${company} સાથેની` : ''} અમારી અગાઉની ચર્ચાના સંદર્ભમાં આ ફોલો-અપ સંદેશ છે.\n\nકૃપા કરીને જણાવશો કે આગળના પગલાં માટે ક્યારે વાત કરવી યોગ્ય રહેશે.\n\nઆભાર,\n${org}`;
    return `Hello ${n},\n\nI hope you are doing well. Following up on our recent conversation${company ? ` regarding ${company}` : ''}.\n\nPlease let us know if you have any questions or a convenient time for a quick call this week.\n\nBest regards,\n${org}`;
  }

  // Default: reply
  if (language === 'hi') return `नमस्ते ${n} जी,\n\nसंपर्क करने के लिए धन्यवाद। आपकी आवश्यकता प्राप्त हो गई है और हमारी टीम इसे देखकर शीघ्र ही आपको सटीक जानकारी साझा करेगी।\n\nसादर,\n${org}`;
  if (language === 'gu') return `નમસ્તે ${n} જી,\n\nસંપર્ક કરવા બદલ આભાર. આપની વિગત અમને મળી ગઈ છે અને અમારી ટીમ ટૂંક સમયમાં આપને જવાબ આપશે.\n\nઆભાર,\n${org}`;
  return `Hello ${n},\n\nThank you for reaching out to ${org}. We have received your message and our team will share a detailed update shortly.\n\nBest regards,\n${org}`;
}

async function draftAiMessage(params) {
  const mode = clean(params.mode || 'reply', 40).toLowerCase();
  const language = ['hi', 'gu', 'en'].includes(params.language) ? params.language : 'en';
  const prompt = `You are a professional WhatsApp business assistant for ${params.orgName || 'Tech Defenders'}.
Task: ${mode}. Language: ${language === 'hi' ? 'Hindi (Devanagari)' : language === 'gu' ? 'Gujarati' : 'English'}.
Tone: ${clean(params.tone || 'professional', 40)}.
Customer: ${clean(params.name || '', 120)} (${clean(params.company || '', 120)}).
Reference: ${clean(params.refNumber || '', 80)}, Amount: ${params.amount || ''}, Due: ${params.dueDate || ''}.
Input/History:
${clean(params.text || '', 2000)}

Write ONLY the ready-to-send WhatsApp message. Keep it concise, polite, and accurate. Do not add disclaimers.`;

  const ollama = await tryOllama(prompt);
  if (ollama) return { message: ollama.text, engine: ollama.engine, model: ollama.model, language, mode, requiresApproval: true };
  const text = smartTranslateOrRewrite({ ...params, mode, language });
  return {
    message: text,
    engine: 'smart_multilingual_templates',
    model: null,
    language,
    mode,
    requiresApproval: true,
    note: process.env.OLLAMA_ENABLED === 'true' ? 'Local Ollama unreachable — generated via built-in multilingual templates.' : 'Generated via built-in English/Hindi/Gujarati assistant (configure OLLAMA_ENABLED=true for LLM mode).'
  };
}

module.exports = {
  clean, encryptSecret, decryptSecret, maskSecret, encryptionKeyInfo,
  normalizePhone, formatDisplayPhone, getAccountRow, getEffectiveConfig, publicSettings,
  getWhatsAppConsent, getServiceWindow, testCloudApiConnection, fetchMetaTemplates,
  sendCloudApiMessage, listUnifiedContacts, draftAiMessage,
  metaBaseUrl, getConversationMetaMap, setConversationArchived, persistShareContext, clearShareContext,
  getContactProfile, getAnalytics
};
