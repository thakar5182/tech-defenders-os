'use strict';
/**
 * Tech Defenders OS — Official WhatsApp Module REST API (/api/whatsapp)
 */
const express = require('express');
const crypto = require('crypto');
const multer = require('multer');
const store = require('../../db/store');
const { requireAuth, rateLimit } = require('../middleware');
const { audit, can, notify, r2 } = require('../util');
const attachments = require('../services/attachment-service');
const wa = require('../services/whatsapp-service');
const waReminders = require('../services/whatsapp-reminders');

const router = express.Router();
const clean = wa.clean;
const originFor = req => `${req.protocol}://${req.get('host')}`;

function safeEqual(a, b) {
  const ba = Buffer.from(String(a || ''));
  const bb = Buffer.from(String(b || ''));
  return ba.length > 0 && ba.length === bb.length && crypto.timingSafeEqual(ba, bb);
}

/* ---------------- Public Meta Cloud API Webhooks ---------------- */
router.get('/webhook', (req, res) => {
  const mode = req.query['hub.mode'];
  const token = req.query['hub.verify_token'];
  const challenge = req.query['hub.challenge'];
  if (mode !== 'subscribe' || !token) return res.status(403).send('Verification failed');

  // Check env token OR any org's configured encrypted verify token
  let matched = Boolean(process.env.META_WEBHOOK_VERIFY_TOKEN && safeEqual(token, process.env.META_WEBHOOK_VERIFY_TOKEN));
  if (!matched) {
    for (const acc of store.find('whatsappAccounts')) {
      const dec = wa.decryptSecret(acc.webhookVerifyTokenEnc);
      if (dec && safeEqual(token, dec)) { matched = true; break; }
    }
  }
  if (!matched) return res.status(403).send('Invalid verify token');
  return res.status(200).send(String(challenge || ''));
});

router.post('/webhook', (req, res) => {
  if (!rateLimit('wa-webhook:' + (req.ip || req.socket.remoteAddress || 'unknown'), 600, 60000)) {
    return res.status(429).json({ error: 'Too many webhook requests' });
  }
  const rawBody = req.rawBody;
  const sig = req.get('X-Hub-Signature-256');
  const entryVal = req.body && req.body.entry && req.body.entry[0] && req.body.entry[0].changes && req.body.entry[0].changes[0] && req.body.entry[0].changes[0].value;
  const phoneId = clean(entryVal && entryVal.metadata && entryVal.metadata.phone_number_id, 80);

  // Locate matching org account by phoneNumberId
  let acc = phoneId ? store.findOne('whatsappAccounts', a => a.phoneNumberId === phoneId) : null;
  const appSecret = (acc && wa.decryptSecret(acc.appSecretEnc)) || String(process.env.META_APP_SECRET || '').trim();

  if (!appSecret) return res.status(503).json({ error: 'Meta webhook app secret is not configured' });
  if (!rawBody || !sig) return res.status(401).json({ error: 'Missing webhook signature' });
  const expected = 'sha256=' + crypto.createHmac('sha256', appSecret).update(rawBody).digest('hex');
  if (!safeEqual(sig, expected)) return res.status(401).json({ error: 'Invalid webhook signature' });

  const orgId = acc ? acc.orgId : (store.find('organizations')[0] && store.find('organizations')[0].id);
  if (acc) store.update('whatsappAccounts', acc.id, { lastWebhookAt: new Date().toISOString() });

  // 1. Delivery statuses (duplicate provider events are ignored idempotently)
  for (const st of (entryVal && entryVal.statuses) || []) {
    const providerId = clean(st.id, 300);
    const status = clean(st.status, 40).toLowerCase();
    const errText = st.errors && st.errors[0] ? clean(st.errors[0].title || st.errors[0].message, 300) : null;
    const bodyHash = crypto.createHash('sha256').update(providerId + '|' + status + '|' + JSON.stringify(st)).digest('hex');
    if (store.findOne('providerWebhooks', w => w.orgId === orgId && w.provider === 'meta_whatsapp' && w.event === 'message_status' && w.bodyHash === bodyHash)) continue;
    store.insert('providerWebhooks', { orgId, provider: 'meta_whatsapp', providerId, event: 'message_status', status, bodyHash });

    const deliv = providerId ? store.findOne('messageDeliveries', d => d.orgId === orgId && d.providerId === providerId) : null;
    if (deliv) {
      store.update('messageDeliveries', deliv.id, { status, error: errText, lastProviderEventAt: new Date().toISOString() });
    }
    const msg = providerId ? store.findOne('whatsappMessages', m => m.orgId === orgId && m.providerMessageId === providerId) : null;
    if (msg) {
      store.update('whatsappMessages', msg.id, { status, error: errText });
    }
    if (status === 'failed' && orgId) {
      notify(orgId, {
        title: 'WhatsApp delivery failed', body: errText || `Message ${providerId.slice(-8)} failed to deliver`,
        type: 'danger', category: 'whatsappDeliveryFailed', link: '#/whatsapp/logs'
      });
    }
  }

  // 2. Inbound messages (opens 24-hour customer service window!)
  const contactsMeta = (entryVal && entryVal.contacts) || [];
  for (const inc of (entryVal && entryVal.messages) || []) {
    const providerMessageId = clean(inc.id, 300);
    if (providerMessageId && store.findOne('whatsappMessages', m => m.orgId === orgId && m.providerMessageId === providerMessageId)) continue;
    const fromPhone = wa.normalizePhone(inc.from);
    if (!fromPhone) continue;
    const matchedProfile = contactsMeta.find(c => wa.normalizePhone(c.wa_id) === fromPhone);
    const senderName = clean((matchedProfile && matchedProfile.profile && matchedProfile.profile.name) || '', 160);
    const mType = clean(inc.type || 'text', 30);
    const textBody = mType === 'text' ? clean(inc.text && inc.text.body, 4000)
      : mType === 'button' ? clean(inc.button && inc.button.text, 400)
      : mType === 'interactive' ? clean(inc.interactive && (inc.interactive.button_reply?.title || inc.interactive.list_reply?.title), 400)
      : clean((inc[mType] && inc[mType].caption) || `[${mType} received]`, 1000);

    const cust = store.findOne('customers', c => c.orgId === orgId && (wa.normalizePhone(c.whatsapp || c.phone) === fromPhone));
    const contactRec = store.findOne('customerContacts', c => c.orgId === orgId && wa.normalizePhone(c.whatsapp || c.phone) === fromPhone);
    const lead = store.findOne('leads', l => l.orgId === orgId && wa.normalizePhone(l.phone) === fromPhone);
    store.insert('whatsappMessages', {
      orgId, customerId: cust ? cust.id : (contactRec && contactRec.customerId) || null,
      leadId: lead ? lead.id : null, contactId: contactRec ? contactRec.id : null,
      phone: fromPhone, senderName,
      direction: 'inbound', mode: 'webhook_inbound', type: ['image', 'video', 'audio', 'document'].includes(mType) ? mType : 'text',
      body: textBody, status: 'received', providerMessageId,
      readByUser: false
    });
    store.insert('inboundCommunications', {
      orgId, customerId: cust ? cust.id : null, channel: 'whatsapp', from: fromPhone,
      subject: senderName || wa.formatDisplayPhone(fromPhone), body: textBody, status: 'received'
    });
    const activityText = `Inbound WhatsApp message${senderName ? ' from ' + senderName : ''}: ${textBody.slice(0, 300)}`;
    if (cust) store.insert('activities', { orgId, entityType: 'customer', entityId: cust.id, type: 'whatsapp', channel: 'whatsapp', text: activityText, userId: null });
    if (lead) store.insert('activities', { orgId, entityType: 'lead', entityId: lead.id, type: 'whatsapp', channel: 'whatsapp', text: activityText, userId: null });
    if (contactRec) store.insert('activities', { orgId, entityType: 'contact', entityId: contactRec.id, type: 'whatsapp', channel: 'whatsapp', text: activityText, userId: null });
    notify(orgId, {
      title: `WhatsApp message from ${senderName || wa.formatDisplayPhone(fromPhone)}`,
      body: textBody.slice(0, 180), type: 'info', category: 'whatsappInbound', link: '#/whatsapp/inbox'
    });
  }

  res.status(200).json({ received: true });
});

/* ---------------- Authenticated Workspace Routes ---------------- */
router.use(requireAuth);

function requireWaPerm(action = 'view') {
  return (req, res, next) => {
    if (can(req.user, 'whatsapp', action) || can(req.user, 'communication', action)) return next();
    return res.status(403).json({ error: `Permission denied: whatsapp:${action}` });
  };
}

function limitKey(prefix, max) {
  return (req, res, next) => {
    if (!rateLimit(`${prefix}:${req.org.id}:${req.user.id}`, max, 60000)) {
      return res.status(429).json({ error: 'Rate limit exceeded. Please wait a moment and try again.', code: 'RATE_LIMITED' });
    }
    next();
  };
}
const limitSend = limitKey('wa-send', 120);
const limitUpload = limitKey('wa-upload', 60);
const limitAi = limitKey('wa-ai', 30);
const limitWrite = limitKey('wa-write', 240);

const uploadMw = multer({
  storage: multer.memoryStorage(),
  limits: { files: 1, fileSize: 16 * 1024 * 1024 }
});

/* Overview KPIs */
router.get('/overview', requireWaPerm('view'), (req, res) => {
  const orgId = req.org.id;
  const msgs = store.find('whatsappMessages', m => m.orgId === orgId);
  const rems = store.find('whatsappReminders', r => r.orgId === orgId);
  const deliveries = store.find('messageDeliveries', d => d.orgId === orgId && d.channel === 'whatsapp');
  const nowIso = new Date().toISOString();
  const contacts = wa.listUnifiedContacts(orgId);
  res.json({
    kpis: {
      contacts: contacts.length,
      unread: msgs.filter(m => m.direction === 'inbound' && !m.readByUser).length,
      totalMessages: msgs.length,
      remindersPending: rems.filter(r => ['pending', 'snoozed'].includes(r.status)).length,
      remindersDue: rems.filter(r => ['pending', 'snoozed'].includes(r.status) && ((r.snoozedUntil || r.dueAt) <= nowIso)).length,
      delivered: deliveries.filter(d => ['delivered', 'read'].includes(d.status)).length,
      failed: deliveries.filter(d => d.status === 'failed').length
    },
    settings: wa.publicSettings(orgId, originFor(req))
  });
});

/* Contacts (Unified with CRM, duplicate-protected) */
router.get('/contacts', requireWaPerm('view'), (req, res) => {
  res.json({ contacts: wa.listUnifiedContacts(req.org.id, req.query.q || '') });
});

router.post('/contacts', requireWaPerm('create'), limitWrite, (req, res) => {
  const name = clean(req.body.name, 160);
  const phone = wa.normalizePhone(req.body.phone, req.body.countryCode || '91');
  if (!name || !phone) return res.status(400).json({ error: 'Contact name and valid WhatsApp phone number are required.' });

  const email = clean(req.body.email, 160).toLowerCase();
  // Prevent duplicates across CRM customers, customerContacts, and leads
  const dupCust = store.findOne('customers', c => c.orgId === req.org.id && (wa.normalizePhone(c.whatsapp || c.phone) === phone || (email && String(c.email || '').toLowerCase() === email)));
  const dupCt = store.findOne('customerContacts', c => c.orgId === req.org.id && wa.normalizePhone(c.whatsapp || c.phone) === phone);
  if ((dupCust || dupCt) && !req.body.updateExisting) {
    return res.status(409).json({
      error: `A CRM record already exists with this phone/email: ${(dupCust || dupCt).name}`,
      code: 'DUPLICATE_CONTACT',
      existing: { id: (dupCust || dupCt).id, type: dupCust ? 'customer' : 'contact', name: (dupCust || dupCt).name }
    });
  }

  let saved;
  if (dupCt) {
    saved = store.update('customerContacts', dupCt.id, {
      name, whatsapp: phone, phone, email: email || dupCt.email,
      company: clean(req.body.company || dupCt.company, 160),
      category: clean(req.body.category || dupCt.category, 60),
      notes: clean(req.body.notes, 1000),
      followUpDate: clean(req.body.followUpDate, 40) || null
    });
  } else {
    saved = store.insert('customerContacts', {
      orgId: req.org.id,
      customerId: clean(req.body.customerId || (dupCust && dupCust.id), 80) || null,
      name, whatsapp: phone, phone, email,
      company: clean(req.body.company, 160),
      category: clean(req.body.category || 'Contact', 60),
      role: clean(req.body.category || 'WhatsApp Contact', 60),
      notes: clean(req.body.notes, 1000),
      followUpDate: clean(req.body.followUpDate, 40) || null,
      source: 'whatsapp'
    });
  }

  if (req.body.consentStatus && ['opted_in', 'opted_out'].includes(req.body.consentStatus)) {
    store.insert('communicationConsents', {
      orgId: req.org.id, customerId: saved.customerId || null,
      channel: 'whatsapp', recipient: phone, status: req.body.consentStatus,
      note: 'Updated via WhatsApp Contacts', recordedBy: req.user.id
    });
  }
  audit(req.org.id, req.user.id, 'upsert', 'whatsapp_contact', saved.id, { phone });
  res.status(dupCt ? 200 : 201).json({ contact: { ...saved, phone, displayPhone: wa.formatDisplayPhone(phone) } });
});

router.patch('/contacts/:id', requireWaPerm('edit'), limitWrite, (req, res) => {
  const id = req.params.id;
  const phone = req.body.phone ? wa.normalizePhone(req.body.phone) : undefined;
  let updated = null;
  const ct = store.findOne('customerContacts', c => c.id === id && c.orgId === req.org.id);
  const cu = !ct ? store.findOne('customers', c => c.id === id && c.orgId === req.org.id) : null;
  if (ct) {
    updated = store.update('customerContacts', ct.id, {
      ...(req.body.name !== undefined ? { name: clean(req.body.name, 160) } : {}),
      ...(phone ? { phone, whatsapp: phone } : {}),
      ...(req.body.company !== undefined ? { company: clean(req.body.company, 160) } : {}),
      ...(req.body.email !== undefined ? { email: clean(req.body.email, 160) } : {}),
      ...(req.body.category !== undefined ? { category: clean(req.body.category, 60) } : {}),
      ...(req.body.notes !== undefined ? { notes: clean(req.body.notes, 1000) } : {}),
      ...(req.body.followUpDate !== undefined ? { followUpDate: clean(req.body.followUpDate, 40) || null } : {})
    });
  } else if (cu) {
    updated = store.update('customers', cu.id, {
      ...(phone ? { whatsapp: phone } : {}),
      ...(req.body.notes !== undefined ? { notes: clean(req.body.notes, 1000) } : {}),
      ...(req.body.followUpDate !== undefined ? { nextFollowUp: clean(req.body.followUpDate, 40) || null } : {})
    });
  } else {
    return res.status(404).json({ error: 'Contact record not found' });
  }
  if (req.body.consentStatus && ['opted_in', 'opted_out'].includes(req.body.consentStatus)) {
    const recPhone = phone || wa.normalizePhone(updated.whatsapp || updated.phone);
    store.insert('communicationConsents', {
      orgId: req.org.id, customerId: cu ? cu.id : (ct.customerId || null),
      channel: 'whatsapp', recipient: recPhone, status: req.body.consentStatus,
      note: 'Updated via WhatsApp Contacts', recordedBy: req.user.id
    });
  }
  audit(req.org.id, req.user.id, 'update', 'whatsapp_contact', id, {});
  res.json({ contact: updated });
});

/* Conversations & Messages */
router.get('/conversations', requireWaPerm('view'), (req, res) => {
  let conversations = wa.listUnifiedContacts(req.org.id, req.query.q || '');
  const archived = String(req.query.archived || '').toLowerCase();
  if (archived === 'true' || archived === '1') conversations = conversations.filter(c => c.archived);
  else if (archived === 'false' || archived === '0') conversations = conversations.filter(c => !c.archived);
  res.json({ conversations });
});

router.post('/conversations/archive', requireWaPerm('edit'), limitWrite, (req, res) => {
  const phone = wa.normalizePhone(req.body.phone);
  if (!phone) return res.status(400).json({ error: 'Valid phone is required' });
  const archived = Boolean(req.body.archived);
  const row = wa.setConversationArchived(req.org.id, phone, archived, req.user.id);
  audit(req.org.id, req.user.id, archived ? 'archive' : 'unarchive', 'whatsapp_conversation', phone, { archived });
  res.json({ ok: true, phone, archived: row.archived, archivedAt: row.archivedAt || null });
});

/* CRM profile context for the right-hand panel (org isolated) */
router.get('/contacts/:phone/profile', requireWaPerm('view'), (req, res) => {
  const profile = wa.getContactProfile(req.org.id, req.params.phone);
  if (!profile) return res.status(400).json({ error: 'Valid phone is required' });
  res.json({ profile });
});

/* Communication analytics (sent/delivered/read/failed where provider supplies statuses) */
router.get('/analytics', requireWaPerm('view'), (req, res) => {
  res.json({ analytics: wa.getAnalytics(req.org.id) });
});

router.get('/messages', requireWaPerm('view'), (req, res) => {
  const phone = wa.normalizePhone(req.query.phone);
  if (!phone) return res.status(400).json({ error: 'Valid phone parameter is required' });
  const messages = store.find('whatsappMessages', m => m.orgId === req.org.id && wa.normalizePhone(m.phone) === phone)
    .sort((a, b) => String(a.createdAt || '').localeCompare(String(b.createdAt || '')));
  const win = wa.getServiceWindow(req.org.id, phone);
  const cust = store.findOne('customers', c => c.orgId === req.org.id && wa.normalizePhone(c.whatsapp || c.phone) === phone);
  const consent = wa.getWhatsAppConsent(req.org.id, phone, cust && cust.id);
  res.json({ phone, displayPhone: wa.formatDisplayPhone(phone), messages, serviceWindow: win, consentStatus: consent.status });
});

router.post('/messages/mark-read', requireWaPerm('view'), (req, res) => {
  const phone = wa.normalizePhone(req.body.phone);
  if (!phone) return res.status(400).json({ error: 'phone required' });
  let count = 0;
  for (const m of store.find('whatsappMessages', x => x.orgId === req.org.id && x.direction === 'inbound' && !x.readByUser && wa.normalizePhone(x.phone) === phone)) {
    store.update('whatsappMessages', m.id, { readByUser: true });
    count++;
  }
  res.json({ updated: count });
});

router.post('/messages/upload', requireWaPerm('create'), limitUpload, (req, res) => {
  uploadMw.single('file')(req, res, async err => {
    if (err) return res.status(err.code === 'LIMIT_FILE_SIZE' ? 413 : 400).json({ error: err.message });
    if (!req.file) return res.status(400).json({ error: 'No file selected' });
    try {
      const results = await attachments.createAttachments(req, {
        moduleKey: 'whatsapp-message', recordId: null,
        description: clean(req.body.description || 'WhatsApp shared attachment', 200),
        files: [req.file]
      });
      const first = results[0];
      if (!first || !first.ok) return res.status(400).json({ error: (first && first.error) || 'Upload rejected' });
      const att = first.attachment;
      const ext = String(att.ext || '').toLowerCase();
      const mediaType = ['jpg', 'jpeg', 'png', 'webp', 'gif'].includes(ext) ? 'image'
        : ['mp4'].includes(ext) ? 'video'
        : ['webm', 'ogg', 'mp3', 'm4a', 'wav'].includes(ext) ? 'audio'
        : 'document';
      res.status(201).json({
        attachment: {
          id: att.id, filename: att.filename || att.safeName || att.originalName,
          mimeType: att.mimeType, size: att.size, ext, mediaType,
          downloadUrl: `/api/attachments/${att.id}/download`,
          inlineUrl: `/api/attachments/${att.id}/download?inline=1`
        }
      });
    } catch (e) {
      res.status(e.status || 400).json({ error: e.message });
    }
  });
});

router.post('/messages', requireWaPerm('create'), limitSend, async (req, res) => {
  const phone = wa.normalizePhone(req.body.phone);
  if (!phone) return res.status(400).json({ error: 'Valid WhatsApp phone number is required.' });
  const requestedMode = clean(req.body.mode || 'manual_link', 30);
  const mode = ['manual_link', 'cloud_api', 'draft', 'note'].includes(requestedMode) ? requestedMode : 'manual_link';
  const type = clean(req.body.type || 'text', 30);
  const body = clean(req.body.body, 4096);
  const attachmentId = clean(req.body.attachmentId, 80) || null;
  const attachmentName = clean(req.body.attachmentName, 200) || null;
  const attachmentMime = clean(req.body.attachmentMime, 100) || null;
  const idempotencyKey = clean(req.body.idempotencyKey, 200);
  const relatedEntity = clean(req.body.relatedEntity, 50) || null;
  const relatedId = clean(req.body.relatedId, 80) || null;

  if (idempotencyKey) {
    const existing = store.findOne('whatsappMessages', m => m.orgId === req.org.id && m.idempotencyKey === idempotencyKey);
    if (existing) {
      const delivery = store.findOne('messageDeliveries', d => d.orgId === req.org.id && d.idempotencyKey === idempotencyKey) || null;
      return res.status(200).json({
        message: existing, delivery, duplicate: true,
        launchUrl: `https://wa.me/${existing.phone}?text=${encodeURIComponent(existing.body || '')}`,
        webLaunchUrl: `https://web.whatsapp.com/send?phone=${existing.phone}&text=${encodeURIComponent(existing.body || '')}`
      });
    }
  }

  const customer = store.findOne('customers', c => c.orgId === req.org.id && (c.id === req.body.customerId || wa.normalizePhone(c.whatsapp || c.phone) === phone));
  const lead = store.findOne('leads', l => l.orgId === req.org.id && wa.normalizePhone(l.phone) === phone);

  if (!body && !attachmentId && type !== 'template') {
    return res.status(400).json({ error: 'Write a message or attach a file before sending.' });
  }

  // manual_link messages are only prepared/logged inside the OS; they are never auto-sent or auto-opened externally.
  let status = mode === 'draft' ? 'draft' : (mode === 'note' ? 'logged' : (mode === 'cloud_api' ? 'accepted' : 'prepared'));
  let providerMessageId = null;
  let delivery = null;
  const launchUrl = `https://wa.me/${phone}?text=${encodeURIComponent(body || '')}`;
  const webLaunchUrl = `https://web.whatsapp.com/send?phone=${phone}&text=${encodeURIComponent(body || '')}`;

  if (mode === 'cloud_api') {
    try {
      const result = await wa.sendCloudApiMessage({
        orgId: req.org.id, to: phone, type, text: body,
        templateName: req.body.templateName, language: req.body.templateLanguage || 'en_US',
        parameters: req.body.parameters || [],
        mediaUrl: req.body.mediaUrl || '',
        mediaFilename: attachmentName || '',
        customerId: customer ? customer.id : null
      });
      status = result.status;
      providerMessageId = result.providerMessageId;
      delivery = store.insert('messageDeliveries', {
        orgId: req.org.id, channel: 'whatsapp', idempotencyKey: idempotencyKey || `wa-msg:${Date.now()}:${crypto.randomBytes(3).toString('hex')}`,
        recipient: phone, reference: clean(req.body.reference || type, 120), status,
        provider: 'meta', providerId: providerMessageId, requestedBy: req.user.id,
        attemptCount: 1, acceptedAt: new Date().toISOString()
      });
    } catch (e) {
      store.insert('messageDeliveries', {
        orgId: req.org.id, channel: 'whatsapp', idempotencyKey: `wa-err:${Date.now()}:${crypto.randomBytes(3).toString('hex')}`,
        recipient: phone, reference: clean(req.body.reference || type, 120), status: 'failed',
        provider: 'meta', errorCode: e.code || 'SEND_ERROR', error: clean(e.message, 300),
        requestedBy: req.user.id, attemptCount: 1, failedAt: new Date().toISOString()
      });
      return res.status(e.status || 502).json({ error: e.message, code: e.code, launchUrl, webLaunchUrl });
    }
  }

  const msg = store.insert('whatsappMessages', {
    orgId: req.org.id, customerId: customer ? customer.id : null, leadId: lead ? lead.id : null, phone,
    direction: mode === 'note' ? 'note' : 'outbound',
    mode, type, body, attachmentId, attachmentName, attachmentMime,
    templateName: clean(req.body.templateName, 200) || null,
    status, providerMessageId, readByUser: true,
    idempotencyKey: idempotencyKey || null,
    relatedEntity, relatedId,
    createdBy: req.user.id
  });
  store.insert('communicationLogs', {
    orgId: req.org.id, customerId: customer ? customer.id : null,
    channel: 'whatsapp', messageType: clean(req.body.relatedEntity || type, 40),
    status, initiatedBy: req.user.id, mode, deliveryId: delivery ? delivery.id : null
  });
  if (mode !== 'draft') {
    const activityText = mode === 'note'
      ? `WhatsApp internal note: ${(body || attachmentName || '').slice(0, 280)}`
      : `WhatsApp message (${mode}, ${status})${relatedEntity ? ' · ' + relatedEntity : ''}: ${(body || attachmentName || (msg.templateName ? 'Template ' + msg.templateName : '')).slice(0, 280)}`;
    const logActivity = (entityType, entityId) => {
      if (!entityId) return;
      store.insert('activities', { orgId: req.org.id, entityType, entityId, type: 'whatsapp', channel: 'whatsapp', text: activityText, userId: req.user.id, messageId: msg.id, relatedEntity, relatedId });
    };
    if (customer) logActivity('customer', customer.id);
    if (lead) logActivity('lead', lead.id);
    if (!customer && !lead && relatedEntity && relatedId && ['ticket', 'project', 'contact', 'deal', 'quotation', 'invoice'].includes(relatedEntity)) {
      logActivity(relatedEntity, relatedId);
    }
  }
  audit(req.org.id, req.user.id, mode === 'cloud_api' ? 'send' : 'log', 'whatsapp_message', msg.id, { phone, mode, type, status });
  res.status(mode === 'cloud_api' ? 202 : 201).json({ message: msg, delivery, launchUrl, webLaunchUrl });
});

/* Explicit user action: message was handed off to WhatsApp Web/wa.me outside the OS */
router.post('/messages/:id/mark-opened', requireWaPerm('create'), limitWrite, (req, res) => {
  const msg = store.findOne('whatsappMessages', m => m.id === req.params.id && m.orgId === req.org.id);
  if (!msg) return res.status(404).json({ error: 'Message not found' });
  if (mode_is_provider_tracked(msg)) return res.status(400).json({ error: 'This message is tracked by the provider; its status updates arrive through webhooks.' });
  const updated = store.update('whatsappMessages', msg.id, { status: 'opened_in_whatsapp', openedAt: new Date().toISOString(), openedBy: req.user.id });
  audit(req.org.id, req.user.id, 'open_external', 'whatsapp_message', msg.id, { phone: msg.phone });
  res.json({
    message: updated,
    launchUrl: `https://wa.me/${updated.phone}?text=${encodeURIComponent(updated.body || '')}`,
    webLaunchUrl: `https://web.whatsapp.com/send?phone=${updated.phone}&text=${encodeURIComponent(updated.body || '')}`
  });
});

function mode_is_provider_tracked(msg) {
  return Boolean(msg.providerMessageId) || msg.mode === 'cloud_api';
}

/* Universal Share-to-WhatsApp Context Resolver */
router.get('/share/context', requireWaPerm('view'), (req, res) => {
  const entity = clean(req.query.entity, 40).toLowerCase();
  const id = clean(req.query.id, 100);
  const orgName = req.org.name || 'Tech Defenders';
  const orgId = req.org.id;

  let ctx = { entity, id, title: 'Share to WhatsApp', message: `Hello from ${orgName}.`, phone: '', contactName: '', attachment: null };
  if (entity === 'invoice') {
    const inv = store.findOne('invoices', x => x.id === id && x.orgId === orgId);
    if (!inv) return res.status(404).json({ error: 'Invoice not found' });
    const cust = store.findOne('customers', c => c.id === inv.customerId && c.orgId === orgId);
    const total = r2(inv.totals && inv.totals.grandTotal || 0);
    ctx = {
      entity, id, title: `Share Invoice ${inv.number}`,
      contactName: (cust && cust.name) || inv.customerName || '',
      phone: wa.normalizePhone((cust && (cust.whatsapp || cust.phone)) || inv.customerPhone || ''),
      customerId: cust ? cust.id : null,
      refNumber: inv.number, amount: total, dueDate: inv.dueDate || '',
      message: `Hello ${(cust && cust.name) || 'Customer'},\n\nPlease find your GST Tax Invoice ${inv.number} from ${orgName}.\nAmount: ₹${total.toLocaleString('en-IN', { minimumFractionDigits: 2 })}\nDue Date: ${inv.dueDate || '-'}\n\nThank you for your business!\n${orgName}`,
      attachment: { filename: `${inv.number}.pdf`, downloadUrl: `/api/sales/invoices/${inv.id}/pdf`, mimeType: 'application/pdf', kind: 'pdf' }
    };
  } else if (entity === 'quotation') {
    const q = store.findOne('quotations', x => x.id === id && x.orgId === orgId);
    if (!q) return res.status(404).json({ error: 'Quotation not found' });
    const cust = store.findOne('customers', c => c.id === q.customerId && c.orgId === orgId);
    const total = r2(q.totals && q.totals.grandTotal || 0);
    ctx = {
      entity, id, title: `Share Quotation ${q.number}`,
      contactName: (cust && cust.name) || q.customerName || '',
      phone: wa.normalizePhone((cust && (cust.whatsapp || cust.phone)) || ''),
      customerId: cust ? cust.id : null,
      refNumber: q.number, amount: total, dueDate: q.validUntil || '',
      message: `Hello ${(cust && cust.name) || 'Customer'},\n\nPlease review commercial quotation ${q.number} from ${orgName}.\nTotal Value: ₹${total.toLocaleString('en-IN', { minimumFractionDigits: 2 })}\nValid Until: ${q.validUntil || '-'}\n\nKindly share your feedback or approval.\n${orgName}`,
      attachment: { filename: `${q.number}.pdf`, downloadUrl: `/api/sales/quotations/${q.id}/pdf`, mimeType: 'application/pdf', kind: 'pdf' }
    };
  } else if (entity === 'receipt') {
    const rc = store.findOne('receipts', x => x.id === id && x.orgId === orgId);
    if (!rc) return res.status(404).json({ error: 'Receipt not found' });
    const cust = store.findOne('customers', c => c.id === rc.customerId && c.orgId === orgId);
    ctx = {
      entity, id, title: `Share Payment Receipt ${rc.number}`,
      contactName: (cust && cust.name) || rc.customerName || '',
      phone: wa.normalizePhone((cust && (cust.whatsapp || cust.phone)) || ''),
      customerId: cust ? cust.id : null,
      refNumber: rc.number, amount: Number(rc.amount || 0),
      message: `Hello ${(cust && cust.name) || 'Customer'},\n\nWe have received your payment against receipt ${rc.number}.\nAmount Received: ₹${Number(rc.amount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}\nDate: ${rc.date || '-'}\nMode: ${rc.mode || '-'}\n\nThank you!\n${orgName}`,
      attachment: null
    };
  } else if (entity === 'customer') {
    const c = store.findOne('customers', x => x.id === id && x.orgId === orgId);
    if (!c) return res.status(404).json({ error: 'Customer not found' });
    ctx = {
      entity, id, title: `Share Customer — ${c.name}`,
      contactName: c.name, phone: wa.normalizePhone(c.whatsapp || c.phone), customerId: c.id,
      message: `Hello ${c.name},\n\nThis is ${orgName}. Connecting with you regarding your account.\nPlease let us know how we can assist you today.\n\nBest regards,\n${orgName}`,
      attachment: null
    };
  } else if (entity === 'lead') {
    const l = store.findOne('leads', x => x.id === id && x.orgId === orgId);
    if (!l) return res.status(404).json({ error: 'Lead not found' });
    ctx = {
      entity, id, title: `Share Lead — ${l.name}`,
      contactName: l.name, phone: wa.normalizePhone(l.phone),
      message: `Hello ${l.name},\n\nThank you for your interest in ${orgName}${l.company ? ` (${l.company})` : ''}. Let us know a convenient time to discuss your requirements.\n\nBest regards,\n${orgName}`,
      attachment: null
    };
  } else if (entity === 'task') {
    const t = store.findOne('tasks', x => x.id === id && x.orgId === orgId);
    if (!t) return res.status(404).json({ error: 'Task not found' });
    const cust = t.customerId ? store.findOne('customers', c => c.id === t.customerId && c.orgId === orgId) : null;
    ctx = {
      entity, id, title: `Share Task — ${t.title}`,
      contactName: cust ? cust.name : '', phone: cust ? wa.normalizePhone(cust.whatsapp || cust.phone) : '',
      message: `Task Reminder from ${orgName}\nTitle: ${t.title}\nDue Date: ${t.dueDate || '-'}\nPriority: ${t.priority || 'normal'}\nNotes: ${t.description || '-'}`,
      attachment: null
    };
  } else if (entity === 'contact') {
    const ct = store.findOne('customerContacts', x => x.id === id && x.orgId === orgId);
    if (!ct) return res.status(404).json({ error: 'Contact not found' });
    ctx = {
      entity, id, title: `Chat with ${ct.name}`,
      contactName: ct.name, phone: wa.normalizePhone(ct.whatsapp || ct.phone),
      customerId: ct.customerId || null,
      message: `Hello ${ct.name},\n\nConnecting with you from ${orgName}. Please let us know how we can help today.\n\nBest regards,\n${orgName}`,
      attachment: null
    };
  } else if (entity === 'sales_order') {
    const so = store.findOne('salesOrders', x => x.id === id && x.orgId === orgId);
    if (!so) return res.status(404).json({ error: 'Sales order not found' });
    const cust = store.findOne('customers', c => c.id === so.customerId && c.orgId === orgId);
    const total = r2(so.totals && so.totals.grandTotal || 0);
    ctx = {
      entity, id, title: `Share Sales Order ${so.number}`,
      contactName: (cust && cust.name) || so.customerName || '',
      phone: wa.normalizePhone((cust && (cust.whatsapp || cust.phone)) || ''),
      customerId: cust ? cust.id : null, refNumber: so.number, amount: total,
      message: `Hello ${(cust && cust.name) || 'Customer'},\n\nYour Sales Order ${so.number} (${so.status || 'confirmed'}) from ${orgName} is valued at ₹${total.toLocaleString('en-IN', { minimumFractionDigits: 2 })}.\nOrder Date: ${so.date || '-'}\n\nThank you for your business!\n${orgName}`,
      attachment: null
    };
  } else if (entity === 'product') {
    const pr = store.findOne('products', x => x.id === id && x.orgId === orgId);
    if (!pr) return res.status(404).json({ error: 'Product not found' });
    const rate = Number(pr.salePrice ?? pr.price ?? pr.rate ?? 0);
    ctx = {
      entity, id, title: `Share Product — ${pr.name}`,
      contactName: '', phone: '', refNumber: pr.sku, amount: rate,
      message: `Product Details from ${orgName}\n\nItem: ${pr.name} (SKU: ${pr.sku})\nHSN/SAC: ${pr.hsn || '-'}\nUnit Price: ₹${rate.toLocaleString('en-IN', { minimumFractionDigits: 2 })} / ${pr.uom || 'Nos'}\nGST Rate: ${pr.gstRate ?? pr.taxRate ?? 18}%\n${pr.description ? '\n' + pr.description : ''}`,
      attachment: null
    };
  } else if (entity === 'project') {
    const pj = store.findOne('projects', x => x.id === id && x.orgId === orgId);
    if (!pj) return res.status(404).json({ error: 'Project not found' });
    const cust = pj.customerId ? store.findOne('customers', c => c.id === pj.customerId && c.orgId === orgId) : null;
    ctx = {
      entity, id, title: `Share Project — ${pj.name}`,
      contactName: (cust && cust.name) || pj.customerName || '',
      phone: cust ? wa.normalizePhone(cust.whatsapp || cust.phone) : '',
      customerId: cust ? cust.id : null, refNumber: pj.number,
      message: `Project Update from ${orgName}\n\nProject: ${pj.name} (${pj.number || '-'})\nStatus: ${pj.status || 'active'}\nStart Date: ${pj.startDate || '-'}\nTarget Completion: ${pj.endDate || '-'}`,
      attachment: null
    };
  } else if (entity === 'ticket') {
    const tk = store.findOne('tickets', x => x.id === id && x.orgId === orgId);
    if (!tk) return res.status(404).json({ error: 'Ticket not found' });
    const cust = tk.customerId ? store.findOne('customers', c => c.id === tk.customerId && c.orgId === orgId) : null;
    ctx = {
      entity, id, title: `Share Ticket ${tk.number}`,
      contactName: (cust && cust.name) || tk.customerName || '',
      phone: wa.normalizePhone((cust && (cust.whatsapp || cust.phone)) || ''),
      customerId: cust ? cust.id : null, refNumber: tk.number,
      relatedEntity: 'ticket', relatedId: tk.id,
      message: `Hello ${(cust && cust.name) || 'Customer'},\n\nUpdate on your support ticket ${tk.number} from ${orgName}.\nSubject: ${tk.subject || '-'}\nStatus: ${String(tk.status || 'open').replace(/_/g, ' ')}\nPriority: ${tk.priority || 'normal'}\n\nWe will keep you posted on further progress.\n${orgName}`,
      attachment: null
    };
  } else if (entity === 'project_milestone') {
    const ms = store.findOne('projectMilestones', x => x.id === id && x.orgId === orgId);
    if (!ms) return res.status(404).json({ error: 'Milestone not found' });
    const pj = store.findOne('projects', x => x.id === ms.projectId && x.orgId === orgId);
    const cust = pj && pj.customerId ? store.findOne('customers', c => c.id === pj.customerId && c.orgId === orgId) : null;
    ctx = {
      entity, id, title: `Share Milestone — ${ms.title || 'Milestone'}`,
      contactName: (cust && cust.name) || (pj && pj.customerName) || '',
      phone: wa.normalizePhone((cust && (cust.whatsapp || cust.phone)) || ''),
      customerId: cust ? cust.id : null, refNumber: pj ? (pj.number || '') : '',
      relatedEntity: 'project', relatedId: pj ? pj.id : null,
      message: `Milestone Update from ${orgName}\n\nProject: ${pj ? pj.name : '-'}${pj && pj.number ? ` (${pj.number})` : ''}\nMilestone: ${ms.title || '-'}\nStatus: ${String(ms.status || 'planned').replace(/_/g, ' ')}\nTarget Date: ${ms.dueDate || '-'}`,
      attachment: null
    };
  } else if (entity === 'attachment') {
    const att = attachments.getAccessible(req, id, 'view');
    if (!att) return res.status(404).json({ error: 'File not found' });
    ctx = {
      entity, id, title: `Share File — ${att.filename || att.safeName}`,
      contactName: '', phone: '',
      message: `Hello,\n\nPlease find the shared file "${att.filename || att.safeName}" from ${orgName}.\n${att.description ? '\nNote: ' + att.description : ''}`,
      attachment: { id: att.id, filename: att.filename || att.safeName, downloadUrl: `/api/attachments/${att.id}/download`, mimeType: att.mimeType, kind: att.ext }
    };
  }
  res.json({ context: ctx });
});

/* Persist Share Context (Refresh-Safe) */
router.post('/share/persist', requireWaPerm('create'), limitWrite, (req, res) => {
  const orgId = req.org.id;
  const context = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {};
  const saved = wa.persistShareContext(orgId, req.user.id, context);
  res.json({ success: true, context: saved.context, persistence: 'server', persistId: saved.id });
});

router.post('/share/clear', requireWaPerm('view'), limitWrite, (req, res) => {
  wa.clearShareContext(req.org.id, req.user.id);
  res.json({ success: true, cleared: true });
});

/* Refresh-Safe Share Context Restore */
router.get('/share/restore', requireWaPerm('view'), (req, res) => {
  const refreshMarker = req.query.refresh || req.headers['x-refresh-marker'];
  if (!refreshMarker) return res.json({ ctx: null, from: 'none' });
  const record = store.findOne('whatsappSharePersist', row => row.orgId === req.org.id);
  if (record && record.context) return res.json({ ctx: record.context, from: 'server_persisted' });
  res.json({ ctx: null, from: 'no_persistence' });
});

/* Reminders (Backend Scheduled + Recurrence + Snooze) */
router.get('/reminders', requireWaPerm('view'), (req, res) => {
  const status = clean(req.query.status, 30);
  let rows = store.find('whatsappReminders', r => r.orgId === req.org.id);
  if (status) rows = rows.filter(r => r.status === status);
  rows.sort((a, b) => String(a.snoozedUntil || a.dueAt || '').localeCompare(String(b.snoozedUntil || b.dueAt || '')));
  res.json({ reminders: rows });
});

router.post('/reminders', requireWaPerm('create'), limitWrite, (req, res) => {
  const title = clean(req.body.title, 180);
  const dueAt = req.body.dueAt ? new Date(req.body.dueAt) : null;
  if (!title || !dueAt || isNaN(dueAt.getTime())) return res.status(400).json({ error: 'Reminder title and valid date/time are required.' });
  const recurrence = ['none', 'daily', 'weekly', 'monthly'].includes(req.body.recurrence) ? req.body.recurrence : 'none';
  const sendMode = req.body.sendMode === 'cloud_api_template' ? 'cloud_api_template' : 'notify_only';
  const phone = wa.normalizePhone(req.body.phone);
  if (sendMode === 'cloud_api_template' && (!phone || !req.body.templateName)) {
    return res.status(400).json({ error: 'Contact WhatsApp phone and approved template name are required for Cloud API auto-send.' });
  }
  const row = store.insert('whatsappReminders', {
    orgId: req.org.id, userId: req.user.id, title,
    description: clean(req.body.description, 1000),
    phone, contactName: clean(req.body.contactName, 160),
    customerId: clean(req.body.customerId, 80) || null,
    preparedMessage: clean(req.body.preparedMessage, 2000),
    dueAt: dueAt.toISOString(), recurrence, sendMode,
    templateName: clean(req.body.templateName, 200) || null,
    templateLanguage: clean(req.body.templateLanguage || 'en_US', 20),
    status: 'pending', snoozedUntil: null, lastNotifiedAt: null, occurrenceCount: 0,
    relatedEntity: clean(req.body.relatedEntity, 50) || null,
    relatedId: clean(req.body.relatedId, 80) || null
  });
  audit(req.org.id, req.user.id, 'create', 'whatsapp_reminder', row.id, { dueAt: row.dueAt, recurrence });
  res.status(201).json({ reminder: row });
});

router.patch('/reminders/:id', requireWaPerm('edit'), limitWrite, (req, res) => {
  const row = store.findOne('whatsappReminders', r => r.id === req.params.id && r.orgId === req.org.id);
  if (!row) return res.status(404).json({ error: 'Reminder not found' });
  const patch = {};
  if (req.body.title !== undefined) patch.title = clean(req.body.title, 180);
  if (req.body.description !== undefined) patch.description = clean(req.body.description, 1000);
  if (req.body.phone !== undefined) patch.phone = wa.normalizePhone(req.body.phone);
  if (req.body.contactName !== undefined) patch.contactName = clean(req.body.contactName, 160);
  if (req.body.preparedMessage !== undefined) patch.preparedMessage = clean(req.body.preparedMessage, 2000);
  if (req.body.dueAt) { const d = new Date(req.body.dueAt); if (!isNaN(d.getTime())) { patch.dueAt = d.toISOString(); patch.status = 'pending'; patch.snoozedUntil = null; } }
  if (['none', 'daily', 'weekly', 'monthly'].includes(req.body.recurrence)) patch.recurrence = req.body.recurrence;
  if (['notify_only', 'cloud_api_template'].includes(req.body.sendMode)) patch.sendMode = req.body.sendMode;
  if (req.body.templateName !== undefined) patch.templateName = clean(req.body.templateName, 200) || null;
  const updated = store.update('whatsappReminders', row.id, patch);
  res.json({ reminder: updated });
});

router.post('/reminders/:id/complete', requireWaPerm('edit'), limitWrite, (req, res) => {
  const row = store.findOne('whatsappReminders', r => r.id === req.params.id && r.orgId === req.org.id);
  if (!row) return res.status(404).json({ error: 'Reminder not found' });
  const updated = store.update('whatsappReminders', row.id, { status: 'completed', completedAt: new Date().toISOString() });
  res.json({ reminder: updated });
});

router.post('/reminders/:id/snooze', requireWaPerm('edit'), limitWrite, (req, res) => {
  const row = store.findOne('whatsappReminders', r => r.id === req.params.id && r.orgId === req.org.id);
  if (!row) return res.status(404).json({ error: 'Reminder not found' });
  const mins = Math.max(5, Math.min(10080, Number(req.body.minutes) || 60));
  const until = new Date(Date.now() + mins * 60000).toISOString();
  const updated = store.update('whatsappReminders', row.id, { status: 'snoozed', snoozedUntil: until });
  res.json({ reminder: updated });
});

router.delete('/reminders/:id', requireWaPerm('delete'), (req, res) => {
  const row = store.findOne('whatsappReminders', r => r.id === req.params.id && r.orgId === req.org.id);
  if (!row) return res.status(404).json({ error: 'Reminder not found' });
  store.remove('whatsappReminders', row.id);
  audit(req.org.id, req.user.id, 'delete', 'whatsapp_reminder', row.id, {});
  res.json({ ok: true });
});

router.post('/reminders/run', requireWaPerm('edit'), async (req, res) => {
  const result = await waReminders.runWhatsAppRemindersForOrg(req.org.id);
  res.json(result);
});

/* Message Templates */
router.get('/templates', requireWaPerm('view'), (req, res) => {
  res.json({ templates: store.find('whatsappTemplates', t => t.orgId === req.org.id) });
});

router.post('/templates', requireWaPerm('create'), limitWrite, (req, res) => {
  const name = clean(req.body.name, 200).toLowerCase().replace(/[^a-z0-9_]/g, '_');
  const bodyText = clean(req.body.bodyText, 2000);
  if (!name || !bodyText) return res.status(400).json({ error: 'Template name (lowercase_underscore) and body text are required.' });
  const vars = [...new Set(Array.from(bodyText.matchAll(/\{\{(\d+)\}\}/g)).map(m => Number(m[1])))].sort((a, b) => a - b);
  const row = store.insert('whatsappTemplates', {
    orgId: req.org.id, name,
    category: ['UTILITY', 'MARKETING', 'AUTHENTICATION'].includes(req.body.category) ? req.body.category : 'UTILITY',
    language: clean(req.body.language || 'en_US', 20),
    headerType: clean(req.body.headerType || 'NONE', 20),
    bodyText, footerText: clean(req.body.footerText, 200),
    variables: vars, approvalStatus: 'draft', createdBy: req.user.id
  });
  res.status(201).json({ template: row });
});

router.delete('/templates/:id', requireWaPerm('delete'), (req, res) => {
  const row = store.findOne('whatsappTemplates', t => t.id === req.params.id && t.orgId === req.org.id);
  if (!row) return res.status(404).json({ error: 'Template not found' });
  store.remove('whatsappTemplates', row.id);
  res.json({ ok: true });
});

router.post('/templates/sync', requireWaPerm('edit'), limitWrite, async (req, res) => {
  try {
    const out = await wa.fetchMetaTemplates(req.org.id);
    res.json(out);
  } catch (e) { res.status(e.status || 502).json({ error: e.message, code: e.code }); }
});

/* Delivery & Webhook Logs */
router.get('/logs', requireWaPerm('view'), (req, res) => {
  const deliveries = store.find('messageDeliveries', d => d.orgId === req.org.id && d.channel === 'whatsapp')
    .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || ''))).slice(0, 150);
  const webhooks = store.find('providerWebhooks', w => w.orgId === req.org.id && ['meta', 'meta_whatsapp'].includes(w.provider))
    .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || ''))).slice(0, 150);
  res.json({ deliveries, webhooks });
});

/* Cloud API Settings & Per-User Preferences */
router.get('/settings', requireWaPerm('view'), (req, res) => {
  res.json({ settings: wa.publicSettings(req.org.id, originFor(req)) });
});

router.put('/settings', requireWaPerm('edit'), limitWrite, (req, res) => {
  if (!can(req.user, 'admin', 'edit') && !can(req.user, 'whatsapp', 'approve')) {
    return res.status(403).json({ error: 'Administrator permission required to modify WhatsApp Business API credentials.' });
  }
  const existing = wa.getAccountRow(req.org.id);
  const patch = {
    orgId: req.org.id,
    displayName: clean(req.body.displayName || (existing && existing.displayName) || 'Tech Defenders WhatsApp Business', 160),
    phoneNumberId: clean(req.body.phoneNumberId !== undefined ? req.body.phoneNumberId : (existing && existing.phoneNumberId), 80),
    wabaId: clean(req.body.wabaId !== undefined ? req.body.wabaId : (existing && existing.wabaId), 80),
    graphVersion: clean(req.body.graphVersion || (existing && existing.graphVersion) || 'v23.0', 20),
    defaultTemplateName: clean(req.body.defaultTemplateName !== undefined ? req.body.defaultTemplateName : (existing && existing.defaultTemplateName), 200),
    defaultLanguage: clean(req.body.defaultLanguage || (existing && existing.defaultLanguage) || 'en_US', 20),
    enabled: req.body.enabled !== undefined ? Boolean(req.body.enabled) : (existing ? existing.enabled : true),
    autoScheduleEnabled: req.body.autoScheduleEnabled !== undefined ? Boolean(req.body.autoScheduleEnabled) : Boolean(existing && existing.autoScheduleEnabled),
    updatedBy: req.user.id
  };
  if (req.body.accessToken) patch.accessTokenEnc = wa.encryptSecret(req.body.accessToken);
  if (req.body.appSecret) patch.appSecretEnc = wa.encryptSecret(req.body.appSecret);
  if (req.body.webhookVerifyToken) patch.webhookVerifyTokenEnc = wa.encryptSecret(req.body.webhookVerifyToken);

  if (existing) store.update('whatsappAccounts', existing.id, patch);
  else store.insert('whatsappAccounts', { ...patch, connectedAt: new Date().toISOString() });

  audit(req.org.id, req.user.id, 'configure', 'whatsapp_account', existing ? existing.id : 'new', { phoneNumberId: patch.phoneNumberId, enabled: patch.enabled });
  res.json({ settings: wa.publicSettings(req.org.id, originFor(req)) });
});

router.post('/settings/test', requireWaPerm('edit'), async (req, res) => {
  try {
    const out = await wa.testCloudApiConnection(req.org.id);
    res.json(out);
  } catch (e) { res.status(e.status || 502).json({ error: e.message, code: e.code }); }
});

router.get('/preferences', requireWaPerm('view'), (req, res) => {
  const row = store.findOne('whatsappPreferences', p => p.orgId === req.org.id && p.userId === req.user.id);
  res.json({
    preferences: row || {
      browserNotifications: false, soundEnabled: true, defaultCountryCode: '91',
      defaultLanguage: 'en', signature: req.org.name || 'Tech Defenders',
      openMode: 'web_popup', notifyUpcoming: true, notifyFailures: true, notifyInbound: true, notifyScheduled: true
    }
  });
});

router.put('/preferences', requireWaPerm('view'), limitWrite, (req, res) => {
  const existing = store.findOne('whatsappPreferences', p => p.orgId === req.org.id && p.userId === req.user.id);
  const patch = {
    orgId: req.org.id, userId: req.user.id,
    browserNotifications: Boolean(req.body.browserNotifications),
    soundEnabled: req.body.soundEnabled !== false,
    defaultCountryCode: clean(req.body.defaultCountryCode || '91', 5).replace(/\D/g, '') || '91',
    defaultLanguage: ['en', 'hi', 'gu'].includes(req.body.defaultLanguage) ? req.body.defaultLanguage : 'en',
    signature: clean(req.body.signature, 120),
    openMode: req.body.openMode === 'wa_me' ? 'wa_me' : 'web_popup',
    notifyUpcoming: req.body.notifyUpcoming !== false,
    notifyFailures: req.body.notifyFailures !== false,
    notifyInbound: req.body.notifyInbound !== false,
    notifyScheduled: req.body.notifyScheduled !== false
  };
  const saved = existing ? store.update('whatsappPreferences', existing.id, patch) : store.insert('whatsappPreferences', patch);
  res.json({ preferences: saved });
});

/* AI WhatsApp Assistant (English, Hindi, Gujarati — human approval required) */
router.post('/ai/draft', requireWaPerm('view'), limitAi, async (req, res) => {
  try {
    const out = await wa.draftAiMessage({
      mode: req.body.mode, language: req.body.language, tone: req.body.tone,
      text: req.body.text, name: req.body.name, company: req.body.company,
      orgName: req.org.name, refNumber: req.body.refNumber,
      amount: req.body.amount, dueDate: req.body.dueDate
    });
    res.json(out);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

module.exports = router;
