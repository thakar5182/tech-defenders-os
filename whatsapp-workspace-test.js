/** WhatsApp embedded workspace + OS-wide integration regression suite (disposable data dir, mock Graph API). */
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');

const TEST_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'tdos-whatsapp-'));
process.env.DATA_DIR = TEST_DATA_DIR;
process.env.AUTO_SEED = 'true';
process.env.AUTO_BACKUP = 'false';
process.env.AUTO_AUTOMATION = 'false';
process.env.JWT_SECRET = 'whatsapp-test-secret-that-is-longer-than-32-characters';
process.env.NODE_ENV = 'test';
process.env.INITIAL_SUPERADMIN_PASSWORD = 'TestSuperAdmin@123';
process.env.INITIAL_STAFF_PASSWORD = 'TestStaffAccount@123';
['META_WHATSAPP_TOKEN', 'META_PHONE_NUMBER_ID', 'META_GRAPH_VERSION', 'META_APP_SECRET', 'META_WEBHOOK_VERIFY_TOKEN', 'WHATSAPP_CREDENTIAL_KEY'].forEach(k => { delete process.env[k]; });

let appPort;
let passed = 0;
let failed = 0;
const calls = [];

function request(port, method, requestPath, body, cookie, headers) {
  return new Promise((resolve, reject) => {
    const payload = body === undefined || body === null ? null : JSON.stringify(body);
    const req = http.request({
      host: '127.0.0.1', port, path: requestPath, method,
      headers: Object.assign({ 'Content-Type': 'application/json' }, payload ? { 'Content-Length': Buffer.byteLength(payload) } : {}, cookie ? { Cookie: cookie } : {}, headers || {})
    }, response => {
      let raw = '';
      response.on('data', chunk => { raw += chunk; });
      response.on('end', () => {
        let json = {};
        try { json = JSON.parse(raw); } catch (_) {}
        const setCookie = response.headers['set-cookie'];
        resolve({ status: response.statusCode, json, raw, cookie: setCookie?.[0]?.split(';')[0] || cookie });
      });
    });
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

function signedWebhook(payload, secret) {
  const raw = JSON.stringify(payload);
  return { raw, signature: 'sha256=' + crypto.createHmac('sha256', secret).update(raw).digest('hex') };
}

function check(name, condition, extra) {
  if (condition) { passed++; console.log('  PASS  ' + name); }
  else { failed++; console.log('  FAIL  ' + name + (extra ? ' -> ' + JSON.stringify(extra).slice(0, 400) : '')); }
}

let graphSeq = 0;
const mock = http.createServer((req, res) => {
  let raw = '';
  req.on('data', chunk => { raw += chunk; });
  req.on('end', () => {
    let body = {};
    try { body = raw ? JSON.parse(raw) : {}; } catch (_) {}
    calls.push({ method: req.method, url: req.url, headers: req.headers, body });
    res.setHeader('Content-Type', 'application/json');
    if (req.method === 'POST' && req.url === '/v23.0/123456789/messages') {
      graphSeq++;
      const id = 'wamid.' + String(graphSeq).padStart(3, '0');
      return res.end(JSON.stringify({ messaging_product: 'whatsapp', messages: [{ id }] }));
    }
    if (req.method === 'GET' && req.url.startsWith('/v23.0/123456789')) {
      return res.end(JSON.stringify({ display_phone_number: '919000000000', verified_name: 'QA Test Business', quality_rating: 'GREEN' }));
    }
    res.statusCode = 404;
    res.end(JSON.stringify({ error: 'mock route not found' }));
  });
});

async function run() {
  await new Promise(resolve => mock.listen(0, '127.0.0.1', resolve));
  const mockRoot = `http://127.0.0.1:${mock.address().port}`;
  process.env.TD_TEST_META_BASE_URL = mockRoot;

  const app = require('./server');
  const store = require('./db/store');
  const appServer = app.listen(0, '127.0.0.1');
  await new Promise(resolve => appServer.once('listening', resolve));
  appPort = appServer.address().port;
  console.log('\n=== Tech Defenders OS WhatsApp workspace regression ===\n');
  try {
    /* ---------- auth gate ---------- */
    let r = await request(appPort, 'GET', '/api/whatsapp/overview');
    check('WhatsApp API requires authentication', r.status === 401, r.status);

    r = await request(appPort, 'POST', '/api/auth/login', { email: 'superadmin@techdefenders.in', password: 'TestSuperAdmin@123' });
    const cookie = r.cookie;
    check('super admin login works', r.status === 200 && !!cookie, r.status);

    /* ---------- initial disconnected state is honest ---------- */
    r = await request(appPort, 'GET', '/api/whatsapp/overview', null, cookie);
    check('new org reports Cloud API Not Configured with missing credentials',
      r.status === 200 && r.json.settings.configured === false && Array.isArray(r.json.settings.missing) && r.json.settings.missing.length > 0, r.json);
    check('overview never exposes provider secrets', !r.raw.includes('accessToken') || !r.json.settings.accessToken);

    /* ---------- CRM fixtures ---------- */
    r = await request(appPort, 'POST', '/api/crm/customers', { name: 'QA Customer', phone: '9000000091', whatsapp: '9000000091', email: 'qa.customer@example.test', company: 'QA Industries' }, cookie);
    const customer = r.json.customer;
    check('QA customer fixture created', !!customer && !!customer.id, r.json);
    r = await request(appPort, 'POST', '/api/crm/leads', { name: 'QA Lead', company: 'QA Leads Co', phone: '9000000092', email: 'qa.lead@example.test' }, cookie);
    const lead = r.json.lead || (r.json.leads && r.json.leads[0]);
    check('QA lead fixture created', !!lead && !!lead.id, r.json);
    // second lead shares the customer phone to verify multi-record matching
    r = await request(appPort, 'POST', '/api/crm/leads', { name: 'QA Shared Phone Lead', company: 'QA Shared Co', phone: '9000000091', email: 'qa.shared@example.test' }, cookie);
    const sharedLead = r.json.lead || (r.json.leads && r.json.leads[0]);
    check('QA shared-phone lead fixture created', !!sharedLead && !!sharedLead.id, r.json);

    /* ---------- contacts with duplicate protection ---------- */
    r = await request(appPort, 'POST', '/api/whatsapp/contacts', { name: 'QA Contact', phone: '9000000093', email: 'qa.contact@example.test', consentStatus: 'opted_in' }, cookie);
    const contact = r.json.contact;
    check('WhatsApp contact created (201)', r.status === 201 && !!contact && !!contact.id, r.json);
    r = await request(appPort, 'POST', '/api/whatsapp/contacts', { name: 'QA Contact Dup', phone: '9000000093' }, cookie);
    check('duplicate phone returns 409 DUPLICATE_CONTACT', r.status === 409 && r.json.code === 'DUPLICATE_CONTACT', r.json);
    r = await request(appPort, 'POST', '/api/whatsapp/contacts', { name: 'QA Contact Updated', phone: '9000000093', updateExisting: true }, cookie);
    check('duplicate with updateExisting updates the same record', r.status === 200 && r.json.contact.id === contact.id && r.json.contact.name === 'QA Contact Updated', r.json);
    r = await request(appPort, 'GET', '/api/whatsapp/contacts', null, cookie);
    const unified = r.json.contacts || [];
    check('unified contacts include CRM customer, lead and contact without duplicates',
      unified.filter(c => c.phone === '919000000091').length === 1 && unified.some(c => c.phone === '919000000092' && c.source === 'lead') && unified.some(c => c.phone === '919000000093'));
    check('conversation list archived=false filter returns only non-archived entries', (await request(appPort, 'GET', '/api/whatsapp/conversations?archived=false', null, cookie)).json.conversations.every(c => !c.archived));

    /* ---------- manual prepare (no external launch / no provider) ---------- */
    r = await request(appPort, 'POST', '/api/whatsapp/messages', { phone: '9000000091', mode: 'manual_link', body: 'Hello prepared message', idempotencyKey: 'prep-1' }, cookie);
    const prepared = r.json.message;
    check('manual_link message is stored as prepared (not sent externally)', r.status === 201 && prepared.status === 'prepared' && !prepared.providerMessageId && calls.length === 0, r.json);
    r = await request(appPort, 'POST', '/api/whatsapp/messages', { phone: '9000000091', mode: 'manual_link', body: 'Hello prepared message', idempotencyKey: 'prep-1' }, cookie);
    check('idempotencyKey suppresses duplicate prepared message', r.status === 200 && r.json.duplicate === true && r.json.message.id === prepared.id && store.find('whatsappMessages', m => m.idempotencyKey === 'prep-1').length === 1, r.json);

    r = await request(appPort, 'POST', '/api/whatsapp/messages', { phone: '9000000091', mode: 'note', body: 'Internal note text' }, cookie);
    check('internal note is stored as logged note', r.status === 201 && r.json.message.direction === 'note' && r.json.message.status === 'logged', r.json);

    r = await request(appPort, 'POST', '/api/whatsapp/messages', { phone: '9000000091', mode: 'cloud_api', body: 'Should not send yet' }, cookie);
    check('cloud_api send while unconfigured returns 409 NOT_CONFIGURED', r.status === 409 && r.json.code === 'NOT_CONFIGURED', r.json);

    /* ---------- mark-opened only for prepared messages ---------- */
    r = await request(appPort, 'POST', `/api/whatsapp/messages/${prepared.id}/mark-opened`, {}, cookie);
    check('mark-opened transitions prepared message to opened_in_whatsapp', r.status === 200 && r.json.message.status === 'opened_in_whatsapp' && String(r.json.webLaunchUrl).includes('web.whatsapp.com/send'), r.json);

    /* ---------- credentials: org-level encrypted, admin-only ---------- */
    r = await request(appPort, 'POST', '/api/auth/login', { email: 'engineer@techdefenders.in', password: 'TestStaffAccount@123' });
    const engineerCookie = r.cookie;
    check('engineer login works', r.status === 200 && !!engineerCookie);
    r = await request(appPort, 'PUT', '/api/whatsapp/settings', { phoneNumberId: '123456789', accessToken: 'org-token-should-not-leak' }, engineerCookie);
    check('non-admin cannot modify WhatsApp credentials (403)', r.status === 403, r.status);

    r = await request(appPort, 'PUT', '/api/whatsapp/settings', {
      displayName: 'QA WhatsApp Business', phoneNumberId: '123456789', wabaId: '999000111',
      accessToken: 'org-token-secret-value', appSecret: 'org-app-secret-value', webhookVerifyToken: 'org-verify-token-value',
      defaultTemplateName: 'invoice_ready', graphVersion: 'v23.0'
    }, cookie);
    check('admin saves org Cloud API settings encrypted', r.status === 200 && r.json.settings.configured === true, r.json);
    check('settings response never returns plaintext secrets', !r.raw.includes('org-token-secret-value') && !r.raw.includes('org-app-secret-value') && !r.raw.includes('org-verify-token-value'));
    const accRow = store.findOne('whatsappAccounts', a => a.orgId === r.json.settings && true) || store.find('whatsappAccounts')[0];
    check('secrets are encrypted at rest', accRow && accRow.accessTokenEnc && !String(accRow.accessTokenEnc).includes('org-token-secret-value'));
    r = await request(appPort, 'POST', '/api/whatsapp/settings/test', {}, cookie);
    check('Cloud API connection test reaches mock Graph API', r.status === 200 && (r.json.verifiedName === 'QA Test Business' || r.json.qualityRating === 'GREEN'), r.json);

    /* ---------- provider rules before any inbound (window closed) ---------- */
    r = await request(appPort, 'POST', '/api/whatsapp/messages', { phone: '9000000091', mode: 'cloud_api', type: 'text', body: 'Should not send yet' }, cookie);
    check('free-form Cloud API message outside 24h window is rejected (409 TEMPLATE_REQUIRED_OUTSIDE_24H)', r.status === 409 && r.json.code === 'TEMPLATE_REQUIRED_OUTSIDE_24H', r.json);

    // opted-out contact is blocked
    r = await request(appPort, 'PATCH', `/api/whatsapp/contacts/${contact.id}`, { consentStatus: 'opted_out' }, cookie);
    check('contact consent updated to opted_out', r.status === 200, r.json);
    r = await request(appPort, 'POST', '/api/whatsapp/messages', { phone: '9000000093', mode: 'cloud_api', type: 'text', body: 'Should be blocked' }, cookie);
    check('opted-out contact cannot be messaged (403 CONSENT_OPTED_OUT)', r.status === 403 && r.json.code === 'CONSENT_OPTED_OUT', r.json);

    /* ---------- provider send via central service (mock Graph), approved template ---------- */
    r = await request(appPort, 'POST', '/api/whatsapp/messages', { phone: '9000000091', mode: 'cloud_api', type: 'template', templateName: 'invoice_ready', templateLanguage: 'en_US', parameters: ['INV-QA-0'], idempotencyKey: 'api-1' }, cookie);
    const apiMsg = r.json.message;
    const apiDelivery = r.json.delivery;
    check('cloud_api template message accepted via mock provider (202)', r.status === 202 && apiMsg && apiMsg.status === 'accepted' && apiMsg.providerMessageId === 'wamid.001' && apiDelivery && apiDelivery.providerId === 'wamid.001', r.json);
    const graphCall = calls.filter(c => c.url === '/v23.0/123456789/messages').slice(-1)[0];
    check('Graph API call used org-encrypted token and template payload', graphCall && graphCall.headers.authorization === 'Bearer org-token-secret-value' && graphCall.body.type === 'template' && graphCall.body.template.name === 'invoice_ready' && graphCall.body.to === '919000000091', graphCall && { url: graphCall.url, body: graphCall.body });

    r = await request(appPort, 'POST', `/api/whatsapp/messages/${apiMsg.id}/mark-opened`, {}, cookie);
    check('provider-tracked message cannot be marked as externally opened', r.status === 400, r.json);

    /* ---------- integrations.sendWhatsApp delegates to the same central service ---------- */
    r = await request(appPort, 'PATCH', '/api/integrations/whatsapp', { enabled: true }, cookie);
    r = await request(appPort, 'POST', '/api/integrations/whatsapp/send', { to: '+91 90000 00092', templateName: 'payment_due', language: 'en_US', parameters: ['INV-QA-2'] }, cookie);
    const tplCall = calls.filter(c => c.url === '/v23.0/123456789/messages').slice(-1)[0];
    check('integrations sendWhatsApp uses central service with org credentials and template payload', r.status === 202 && r.json.delivery && r.json.delivery.status === 'accepted' && tplCall && tplCall.body.type === 'template' && tplCall.body.template.name === 'payment_due' && tplCall.headers.authorization === 'Bearer org-token-secret-value', r.json);

    /* ---------- webhook verification + signatures ---------- */
    r = await request(appPort, 'GET', '/api/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=org-verify-token-value&hub.challenge=chal-123');
    check('webhook GET verifies configured org token', r.status === 200 && r.raw === 'chal-123', { status: r.status, raw: r.raw });
    r = await request(appPort, 'GET', '/api/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=chal-123');
    check('webhook GET rejects wrong token (403)', r.status === 403);

    const inboundPayload = {
      object: 'whatsapp_business_account',
      entry: [{ changes: [{ value: {
        messaging_product: 'whatsapp',
        metadata: { display_phone_number: '919000000000', phone_number_id: '123456789' },
        contacts: [{ profile: { name: 'QA Customer' }, wa_id: '919000000091' }],
        messages: [{ from: '919000000091', id: 'wamid.in.1', timestamp: '1700000000', type: 'text', text: { body: 'Hi, need an update on my order' } }]
      } }] }]
    };
    r = await request(appPort, 'POST', '/api/whatsapp/webhook', inboundPayload, null, { 'X-Hub-Signature-256': 'sha256=bad' });
    check('webhook rejects invalid signature (401)', r.status === 401);
    const signedIn = signedWebhook(inboundPayload, 'org-app-secret-value');
    r = await request(appPort, 'POST', '/api/whatsapp/webhook', JSON.parse(signedIn.raw), null, { 'X-Hub-Signature-256': signedIn.signature });
    check('signed inbound webhook accepted (200)', r.status === 200 && r.json.received === true, r.json);
    let inboundMsg = store.findOne('whatsappMessages', m => m.providerMessageId === 'wamid.in.1');
    check('inbound message auto-associated with customer and lead', inboundMsg && inboundMsg.customerId === customer.id && inboundMsg.leadId === sharedLead.id && inboundMsg.readByUser === false, inboundMsg);
    check('inbound message recorded activities for customer and lead',
      store.find('activities', a => a.orgId === inboundMsg.orgId && a.entityType === 'customer' && a.entityId === customer.id && String(a.text).includes('Hi, need an update')).length === 1 &&
      store.find('activities', a => a.orgId === inboundMsg.orgId && a.entityType === 'lead' && a.entityId === sharedLead.id && String(a.text).includes('Inbound WhatsApp message')).length === 1);
    check('inbound message creates inboundCommunication and notification',
      store.find('inboundCommunications', c => c.channel === 'whatsapp' && c.from === '919000000091').length >= 1 &&
      store.find('notifications', n => n.category === 'whatsappInbound' && String(n.title).includes('QA Customer')).length >= 1);
    r = await request(appPort, 'POST', '/api/whatsapp/webhook', JSON.parse(signedIn.raw), null, { 'X-Hub-Signature-256': signedIn.signature });
    check('duplicate inbound webhook is ignored idempotently', r.status === 200 && store.find('whatsappMessages', m => m.providerMessageId === 'wamid.in.1').length === 1);

    const statusPayload = {
      object: 'whatsapp_business_account',
      entry: [{ changes: [{ value: {
        messaging_product: 'whatsapp',
        metadata: { phone_number_id: '123456789' },
        statuses: [{ id: 'wamid.001', status: 'delivered', timestamp: '1700000001' }]
      } }] }]
    };
    const signedSt = signedWebhook(statusPayload, 'org-app-secret-value');
    r = await request(appPort, 'POST', '/api/whatsapp/webhook', JSON.parse(signedSt.raw), null, { 'X-Hub-Signature-256': signedSt.signature });
    check('delivery status webhook updates delivery and message to delivered',
      r.status === 200 && store.byId('messageDeliveries', apiDelivery.id).status === 'delivered' && store.byId('whatsappMessages', apiMsg.id).status === 'delivered');
    const readPayload = {
      object: 'whatsapp_business_account',
      entry: [{ changes: [{ value: { messaging_product: 'whatsapp', metadata: { phone_number_id: '123456789' }, statuses: [{ id: 'wamid.001', status: 'read', timestamp: '1700000002' }] } }] }]
    };
    const signedRead = signedWebhook(readPayload, 'org-app-secret-value');
    await request(appPort, 'POST', '/api/whatsapp/webhook', JSON.parse(signedRead.raw), null, { 'X-Hub-Signature-256': signedRead.signature });
    await request(appPort, 'POST', '/api/whatsapp/webhook', JSON.parse(signedRead.raw), null, { 'X-Hub-Signature-256': signedRead.signature });
    check('read receipt webhook updates state and deduplicates provider events',
      store.byId('whatsappMessages', apiMsg.id).status === 'read' &&
      store.find('providerWebhooks', w => w.provider === 'meta_whatsapp' && w.event === 'message_status' && w.status === 'read').length === 1);

    /* ---------- 24h window now open after inbound ---------- */
    r = await request(appPort, 'POST', '/api/whatsapp/messages', { phone: '9000000091', mode: 'cloud_api', type: 'text', body: 'Reply inside 24h window' }, cookie);
    check('free-form reply inside open 24h window is accepted', r.status === 202 && r.json.message.status === 'accepted', r.json);

    /* ---------- profile endpoint ---------- */
    r = await request(appPort, 'GET', '/api/whatsapp/contacts/9000000091/profile', null, cookie);
    const profile = r.json.profile;
    check('profile endpoint returns CRM context for phone',
      r.status === 200 && profile && profile.customer && profile.customer.id === customer.id && profile.lead && profile.lead.id === sharedLead.id &&
      profile.stats.totalMessages >= 4 && profile.stats.inbound >= 1 &&
      profile.activities.some(a => a.entityType === 'customer') && profile.notes.length >= 1 && profile.serviceWindow && profile.serviceWindow.open === true, profile && { stats: profile.stats, customer: !!profile.customer, lead: !!profile.lead });

    /* ---------- archive ---------- */
    r = await request(appPort, 'POST', '/api/whatsapp/conversations/archive', { phone: '9000000092', archived: true }, cookie);
    check('archive conversation marks it archived', r.status === 200 && r.json.archived === true, r.json);
    const convDefault = await request(appPort, 'GET', '/api/whatsapp/conversations?archived=false', null, cookie);
    const convArchived = await request(appPort, 'GET', '/api/whatsapp/conversations?archived=true', null, cookie);
    check('archived conversation hidden from non-archived filter and visible in archived filter',
      convDefault.status === 200 && Array.isArray(convDefault.json.conversations) && !convDefault.json.conversations.some(c => c.phone === '919000000092') && convArchived.status === 200 && convArchived.json.conversations.some(c => c.phone === '919000000092' && c.archived === true), { d: convDefault.status, a: convArchived.status });

    /* ---------- analytics ---------- */
    r = await request(appPort, 'GET', '/api/whatsapp/analytics', null, cookie);
    const an = r.json.analytics;
    check('analytics reports sent/delivered/read/failed totals honestly',
      r.status === 200 && an && an.totals.messages >= 5 && an.totals.inbound >= 1 && an.totals.delivered >= 1 && an.totals.read >= 1 &&
      an.deliveryStatuses.read >= 1 && an.providerConfigured === true && an.daily.length >= 1, an && an.totals);

    /* ---------- share context, persistence, customer-tools ---------- */
    r = await request(appPort, 'GET', `/api/whatsapp/share/context?entity=customer&id=${customer.id}`, null, cookie);
    check('share context resolves customer with phone and message', r.status === 200 && r.json.context.phone === '919000000091' && String(r.json.context.message).includes('QA Customer'));
    r = await request(appPort, 'GET', `/api/whatsapp/share/context?entity=lead&id=${lead.id}`, null, cookie);
    check('share context resolves lead', r.status === 200 && r.json.context.phone === '919000000092');

    const ticket = store.insert('tickets', { orgId: customer.orgId, customerId: customer.id, number: 'TKT-QA-001', subject: 'Router offline', status: 'open', priority: 'high' });
    const project = store.insert('projects', { orgId: customer.orgId, customerId: customer.id, number: 'PRJ-QA-001', name: 'QA Network Rollout', status: 'active', startDate: '2026-12-01', endDate: '2027-01-15' });
    const milestone = store.insert('projectMilestones', { orgId: customer.orgId, projectId: project.id, title: 'Site survey complete', dueDate: '2026-12-22', status: 'in_progress' });
    r = await request(appPort, 'GET', `/api/whatsapp/share/context?entity=ticket&id=${ticket.id}`, null, cookie);
    check('share context resolves ticket with relatedEntity', r.status === 200 && r.json.context.relatedEntity === 'ticket' && r.json.context.refNumber === 'TKT-QA-001' && r.json.context.phone === '919000000091');
    r = await request(appPort, 'GET', `/api/whatsapp/share/context?entity=project_milestone&id=${milestone.id}`, null, cookie);
    check('share context resolves project milestone', r.status === 200 && r.json.context.relatedEntity === 'project' && r.json.context.relatedId === project.id && String(r.json.context.message).includes('Site survey complete'));
    r = await request(appPort, 'GET', '/api/whatsapp/contacts/9000000091/profile', null, cookie);
    check('profile lists related project and ticket',
      r.json.profile.projects.some(p => p.id === project.id) && r.json.profile.tickets.some(t => t.id === ticket.id));

    r = await request(appPort, 'POST', '/api/whatsapp/share/persist', { entity: 'customer', id: customer.id, title: 'Share Customer', message: 'Persisted hi', phone: '919000000091', customerId: customer.id }, cookie);
    check('share context persists server-side', r.status === 200 && r.json.success === true && r.json.persistence === 'server', r.json);
    r = await request(appPort, 'GET', '/api/whatsapp/share/restore?refresh=1', null, cookie);
    check('share context restores from server persistence', r.status === 200 && r.json.ctx && r.json.ctx.message === 'Persisted hi' && r.json.from === 'server_persisted', r.json);
    r = await request(appPort, 'POST', '/api/whatsapp/share/clear', {}, cookie);
    r = await request(appPort, 'GET', '/api/whatsapp/share/restore?refresh=1', null, cookie);
    check('share clear removes persisted context', r.status === 200 && r.json.ctx === null, r.json);

    r = await request(appPort, 'POST', `/api/customer-tools/customers/${customer.id}/whatsapp-share`, {}, cookie);
    check('CRM customer WhatsApp share endpoint prepares context inside the OS', r.status === 200 && r.json.success === true && r.json.phone === '919000000091' && r.json.redirectTo === '#/whatsapp/inbox?share=1', r.json);
    r = await request(appPort, 'GET', '/api/whatsapp/share/restore?refresh=1', null, cookie);
    check('customer share context is persisted for workspace restore', r.json.ctx && r.json.ctx.entity === 'customer' && r.json.ctx.customerId === customer.id, r.json);
    r = await request(appPort, 'POST', `/api/customer-tools/customers/${customer.id}/contacts`, { name: 'QA Contact Person', phone: '9000000096', designation: 'Ops Head', primary: true }, cookie);
    check('customer contacts endpoint regression works after route fix', r.status === 201 && r.json.contact && r.json.contact.name === 'QA Contact Person', r.json);

    /* ---------- RBAC enforcement (engineer vs viewer) ---------- */
    r = await request(appPort, 'GET', '/api/whatsapp/overview', null, engineerCookie);
    check('engineer with view permission can open workspace', r.status === 200);
    r = await request(appPort, 'POST', '/api/whatsapp/messages', { phone: '9000000091', mode: 'manual_link', body: 'Engineer prepared message' }, engineerCookie);
    check('engineer with create permission can prepare messages', r.status === 201, r.json);
    r = await request(appPort, 'POST', '/api/whatsapp/reminders', { title: 'QA reminder', dueAt: new Date(Date.now() + 3600000).toISOString(), phone: '919000000091', contactName: 'QA Customer', recurrence: 'none', sendMode: 'notify_only' }, cookie);
    const reminder = r.json.reminder;
    check('QA reminder created', r.status === 201 && !!reminder, r.json);
    r = await request(appPort, 'DELETE', `/api/whatsapp/reminders/${reminder.id}`, null, engineerCookie);
    check('engineer without delete permission gets 403 on reminder delete', r.status === 403, r.status);

    const viewerHash = bcrypt.hashSync('ViewerAccount@123', 10);
    const orgId = store.find('organizations')[0].id;
    store.insert('users', { orgId, name: 'QA Viewer', email: 'qa.viewer@example.test', role: 'viewer', passwordHash: viewerHash, active: true, tokenVersion: 0, mustChangePassword: false, moduleAccess: {}, dashboardWidgets: {} });
    r = await request(appPort, 'POST', '/api/auth/login', { email: 'qa.viewer@example.test', password: 'ViewerAccount@123' });
    const viewerCookie = r.cookie;
    check('viewer login works', r.status === 200 && !!viewerCookie, r.json);
    r = await request(appPort, 'GET', '/api/whatsapp/overview', null, viewerCookie);
    check('viewer can read workspace', r.status === 200);
    r = await request(appPort, 'POST', '/api/whatsapp/messages', { phone: '9000000091', mode: 'manual_link', body: 'Viewer should not send' }, viewerCookie);
    check('viewer cannot send/prepare messages (403)', r.status === 403, r.status);
    r = await request(appPort, 'POST', '/api/whatsapp/conversations/archive', { phone: '9000000092', archived: false }, viewerCookie);
    check('viewer cannot archive conversations (403)', r.status === 403, r.status);
    r = await request(appPort, 'PUT', '/api/whatsapp/settings', { displayName: 'Hacked' }, viewerCookie);
    check('viewer cannot modify settings (403)', r.status === 403, r.status);

    r = await request(appPort, 'GET', '/api/auth/me', null, engineerCookie);
    const engAccess = r.json.appAccess || {};
    check('engineer app access includes WhatsApp workspace after allowlist update', engAccess['whatsapp/inbox'] === true && engAccess['whatsapp/web'] === true, engAccess);
    r = await request(appPort, 'POST', '/api/auth/login', { email: 'admin@techdefenders.in', password: 'TestStaffAccount@123' });
    const adminCookie = r.cookie;

    /* ---------- org isolation ---------- */
    const org2 = store.insert('organizations', { name: 'QA Other Org', legalName: 'QA Other Org', gstin: '', pan: '', email: 'other@example.test', phone: '', address: { line1: '', city: '', state: 'Gujarat', pincode: '' }, stateCode: '24', currency: 'INR', financialYearStart: '2026-04-01', timezone: 'Asia/Kolkata', taxMode: 'exclusive', allowNegativeStock: false });
    store.insert('users', { orgId: org2.id, name: 'QA Other Admin', email: 'qa.otheradmin@example.test', role: 'admin', passwordHash: bcrypt.hashSync('OtherAdmin@12345', 10), active: true, tokenVersion: 0, mustChangePassword: false, moduleAccess: {}, dashboardWidgets: {} });
    r = await request(appPort, 'POST', '/api/auth/login', { email: 'qa.otheradmin@example.test', password: 'OtherAdmin@12345' });
    const otherCookie = r.cookie;
    check('second org admin login works', r.status === 200 && !!otherCookie, r.json);
    r = await request(appPort, 'GET', '/api/whatsapp/conversations', null, otherCookie);
    check('org isolation: second org sees no first-org conversations', r.status === 200 && (r.json.conversations || []).length === 0, r.json);
    r = await request(appPort, 'GET', '/api/whatsapp/messages?phone=919000000091', null, otherCookie);
    check('org isolation: second org sees no first-org messages', r.status === 200 && (r.json.messages || []).length === 0, r.json);
    r = await request(appPort, 'GET', '/api/whatsapp/contacts/9000000091/profile', null, otherCookie);
    check('org isolation: profile does not leak first-org CRM data', r.status === 200 && r.json.profile && r.json.profile.customer === null && r.json.profile.activities.length === 0, r.json);
    r = await request(appPort, 'GET', '/api/whatsapp/analytics', null, otherCookie);
    check('org isolation: analytics are per organization', r.status === 200 && r.json.analytics.totals.messages === 0 && r.json.analytics.providerConfigured === false, r.json);
    r = await request(appPort, 'POST', `/api/whatsapp/messages/${apiMsg.id}/mark-opened`, {}, otherCookie);
    check('org isolation: second org cannot touch first-org message', r.status === 404, r.status);
    r = await request(appPort, 'POST', `/api/customer-tools/customers/${customer.id}/whatsapp-share`, {}, otherCookie);
    check('org isolation: customer share rejects cross-org customer', r.status === 404, r.status);
    r = await request(appPort, 'GET', '/api/whatsapp/share/restore?refresh=1', null, otherCookie);
    check('org isolation: persisted share context not visible to second org', r.status === 200 && r.json.ctx === null, r.json);

    // cleanup reminder from org1 via admin for realism
    r = await request(appPort, 'DELETE', `/api/whatsapp/reminders/${reminder.id}`, null, cookie);
    check('admin with delete permission can remove reminder', r.status === 200, r.status);

    /* ---------- notification preferences filtering ---------- */
    r = await request(appPort, 'PUT', '/api/whatsapp/preferences', { browserNotifications: false, notifyInbound: false, notifyUpcoming: true, notifyFailures: true, notifyScheduled: true }, cookie);
    check('WhatsApp preferences save', r.status === 200 && r.json.preferences.notifyInbound === false, r.json);
    r = await request(appPort, 'GET', '/api/dashboard/notifications', null, cookie);
    check('dashboard notifications respect whatsapp notifyInbound=false', r.status === 200 && (r.json.notifications || []).every(n => n.category !== 'whatsappInbound'), r.json);
  } finally {
    await new Promise(resolve => appServer.close(resolve));
    await new Promise(resolve => mock.close(resolve));
    store.flushSync();
    fs.rmSync(TEST_DATA_DIR, { recursive: true, force: true });
  }
  console.log(`\nResult: ${passed} passed, ${failed} failed\n`);
  process.exit(failed ? 1 : 0);
}

run().catch(err => { console.error('WhatsApp test crashed:', err); process.exit(1); });
