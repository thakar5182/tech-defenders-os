'use strict';
/**
 * Tech Defenders OS — Backend WhatsApp & Follow-Up Reminder Scheduler
 * Runs automatically every 60s via server.js jobQueue (even when browser UI is closed).
 * Never sends unauthorized automated messages — Cloud API sendMode executes ONLY when:
 *  - org has valid Meta Cloud API credentials
 *  - contact has WhatsApp opt-in consent
 *  - approved templateName is specified
 */
const store = require('../../db/store');
const { audit, notify } = require('../util');
const wa = require('./whatsapp-service');

function nextOccurrence(isoStr, recurrence) {
  const d = new Date(isoStr);
  if (isNaN(d.getTime())) return null;
  if (recurrence === 'daily') d.setDate(d.getDate() + 1);
  else if (recurrence === 'weekly') d.setDate(d.getDate() + 7);
  else if (recurrence === 'monthly') d.setMonth(d.getMonth() + 1);
  else return null;
  // Advance past now if server was offline across multiple periods
  const nowMs = Date.now();
  let guard = 0;
  while (d.getTime() <= nowMs && guard < 366) {
    if (recurrence === 'daily') d.setDate(d.getDate() + 1);
    else if (recurrence === 'weekly') d.setDate(d.getDate() + 7);
    else if (recurrence === 'monthly') d.setMonth(d.getMonth() + 1);
    guard++;
  }
  return d.toISOString();
}

async function runWhatsAppRemindersForOrg(orgId) {
  const nowIso = new Date().toISOString();
  const due = store.find('whatsappReminders', r => {
    if (r.orgId !== orgId) return false;
    if (!['pending', 'snoozed'].includes(r.status)) return false;
    const target = r.status === 'snoozed' && r.snoozedUntil ? r.snoozedUntil : r.dueAt;
    return target && String(target) <= nowIso;
  });

  let triggered = 0;
  let sentApi = 0;
  let failedApi = 0;

  for (const r of due) {
    const target = r.status === 'snoozed' && r.snoozedUntil ? r.snoozedUntil : r.dueAt;
    const label = r.contactName ? `${r.contactName} (${wa.formatDisplayPhone(r.phone)})` : wa.formatDisplayPhone(r.phone);
    let deliveryNote = 'Open WhatsApp to send prepared message.';
    let deliveryId = r.deliveryId || null;

    if (r.sendMode === 'cloud_api_template' && r.phone && r.templateName) {
      try {
        const result = await wa.sendCloudApiMessage({
          orgId, to: r.phone, type: 'template',
          templateName: r.templateName, language: r.templateLanguage || 'en_US',
          parameters: r.preparedMessage ? [r.preparedMessage] : [],
          customerId: r.customerId || null
        });
        const delivery = store.insert('messageDeliveries', {
          orgId, channel: 'whatsapp', idempotencyKey: `wa-rem:${r.id}:${target}`,
          recipient: result.phone, reference: r.title, status: result.status,
          provider: result.provider, providerId: result.providerMessageId,
          requestedBy: r.userId || null, attemptCount: 1, acceptedAt: nowIso
        });
        deliveryId = delivery.id;
        store.insert('whatsappMessages', {
          orgId, customerId: r.customerId || null, phone: result.phone,
          direction: 'outbound', mode: 'cloud_api', type: 'template',
          body: r.preparedMessage || `[Template: ${r.templateName}]`,
          templateName: r.templateName, status: 'accepted',
          providerMessageId: result.providerMessageId,
          relatedEntity: 'whatsapp_reminder', relatedId: r.id,
          createdBy: r.userId || null, readByUser: true
        });
        deliveryNote = `Sent via Meta Cloud API template "${r.templateName}".`;
        sentApi++;
        notify(orgId, {
          title: `Scheduled WhatsApp sent: ${r.title}`,
          body: `${label} — ${deliveryNote}`,
          type: 'success', category: 'whatsappScheduled', userId: r.userId || null,
          link: '#/whatsapp/reminders', dedupeKey: `wa-sched:${r.id}:${target}`, dedupeWindowMs: 3600000
        });
      } catch (err) {
        failedApi++;
        deliveryNote = `Auto-send blocked/failed: ${err.message}`;
        store.insert('messageDeliveries', {
          orgId, channel: 'whatsapp', idempotencyKey: `wa-rem-err:${r.id}:${target}`,
          recipient: r.phone, reference: r.title, status: 'failed',
          provider: 'meta', errorCode: err.code || 'REMINDER_SEND_FAILED',
          error: String(err.message).slice(0, 300), requestedBy: r.userId || null,
          attemptCount: 1, failedAt: nowIso
        });
        notify(orgId, {
          title: `WhatsApp reminder send failed: ${r.title}`,
          body: `${label} — ${err.message}`,
          type: 'danger', category: 'whatsappDeliveryFailed', userId: r.userId || null,
          link: '#/whatsapp/reminders', dedupeKey: `wa-fail:${r.id}:${target}`, dedupeWindowMs: 3600000
        });
      }
    }

    notify(orgId, {
      title: `WhatsApp Reminder: ${r.title}`,
      body: `${label ? label + ' · ' : ''}${r.description || r.preparedMessage || deliveryNote}`.slice(0, 220),
      type: 'warning', category: 'whatsappReminder', userId: r.userId || null,
      link: '#/whatsapp/reminders', dedupeKey: `wa-rem:${r.id}:${target}`, dedupeWindowMs: 3600000
    });

    const nextDue = r.recurrence && r.recurrence !== 'none' ? nextOccurrence(target, r.recurrence) : null;
    if (nextDue) {
      store.update('whatsappReminders', r.id, {
        status: 'pending', dueAt: nextDue, snoozedUntil: null,
        lastNotifiedAt: nowIso, occurrenceCount: (Number(r.occurrenceCount) || 0) + 1,
        deliveryId, lastResultNote: deliveryNote
      });
    } else {
      store.update('whatsappReminders', r.id, {
        status: 'notified', snoozedUntil: null,
        lastNotifiedAt: nowIso, occurrenceCount: (Number(r.occurrenceCount) || 0) + 1,
        deliveryId, lastResultNote: deliveryNote
      });
    }
    audit(orgId, r.userId || null, 'trigger', 'whatsapp_reminder', r.id, { recurrence: r.recurrence, sendMode: r.sendMode });
    triggered++;
  }

  return { triggered, sentApi, failedApi, at: nowIso };
}

module.exports = { runWhatsAppRemindersForOrg, nextOccurrence };
