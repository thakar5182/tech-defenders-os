'use strict';
/**
 * Hosting & Domain register — /api/hosting
 * Domains, hosting plans and SSL certificates with provider, cost, auto-renew
 * and expiry tracking (evidence via universal attachments, module hosting).
 * Permission module: admin.
 */
const express = require('express');
const store = require('../../db/store');
const { requireAuth, requirePerm } = require('../middleware');
const { audit } = require('../util');

const router = express.Router();
router.use(requireAuth);
const clean = (v, m = 500) => String(v == null ? '' : v).trim().slice(0, m);
const TYPES = ['domain', 'hosting', 'ssl'];
const STATUSES = ['active', 'expiring', 'expired', 'cancelled', 'transferred'];

function daysUntil(dateStr) {
  if (!dateStr) return null;
  const diff = Math.ceil((new Date(dateStr + 'T00:00:00Z') - new Date(new Date().toISOString().slice(0, 10) + 'T00:00:00Z')) / 86400000);
  return Number.isFinite(diff) ? diff : null;
}
function enrich(row) {
  const days = daysUntil(row.expiryDate);
  return { ...row, daysToExpiry: days, expiringSoon: days != null && days >= 0 && days <= 30, expired: days != null && days < 0 };
}
function findRecord(req) {
  return store.findOne('hostingRecords', h => h.id === req.params.id && h.orgId === req.org.id);
}

router.get('/', requirePerm('admin', 'view'), (req, res) => {
  const records = store.find('hostingRecords', h => h.orgId === req.org.id)
    .sort((a, b) => String(a.expiryDate || '9999').localeCompare(String(b.expiryDate || '9999')))
    .map(h => ({ ...enrich(h), customerName: (store.byId('customers', h.customerId) || {}).name || '' }));
  res.json({
    records,
    summary: {
      total: records.length,
      expiringSoon: records.filter(r => r.expiringSoon).length,
      expired: records.filter(r => r.expired).length,
      annualCost: records.reduce((s, r) => s + (Number(r.cost) || 0), 0)
    }
  });
});

router.post('/', requirePerm('admin', 'edit'), (req, res) => {
  const name = clean(req.body?.name, 200);
  if (!name) return res.status(400).json({ error: 'Name (domain / service name) is required' });
  const customerId = clean(req.body?.customerId, 100) || null;
  if (customerId && !store.findOne('customers', c => c.id === customerId && c.orgId === req.org.id)) {
    return res.status(400).json({ error: 'Valid customer is required' });
  }
  const record = store.insert('hostingRecords', {
    orgId: req.org.id, name,
    type: TYPES.includes(req.body?.type) ? req.body.type : 'hosting',
    provider: clean(req.body?.provider, 150), registrar: clean(req.body?.registrar, 150),
    customerId, startDate: clean(req.body?.startDate, 20) || null, expiryDate: clean(req.body?.expiryDate, 20) || null,
    autoRenew: req.body?.autoRenew === true, cost: Math.max(0, Number(req.body?.cost) || 0),
    currency: clean(req.body?.currency, 10) || 'INR',
    status: STATUSES.includes(req.body?.status) ? req.body.status : 'active',
    notes: clean(req.body?.notes, 2000), createdBy: req.user.id
  });
  audit(req.org.id, req.user.id, 'create', 'hosting_record', record.id, { name, type: record.type });
  res.status(201).json({ record: enrich(record) });
});

router.patch('/:id', requirePerm('admin', 'edit'), (req, res) => {
  const record = findRecord(req);
  if (!record) return res.status(404).json({ error: 'Record not found' });
  const patch = {};
  for (const key of ['provider', 'registrar', 'notes']) if (key in (req.body || {})) patch[key] = clean(req.body[key], key === 'notes' ? 2000 : 200);
  for (const key of ['startDate', 'expiryDate']) if (key in (req.body || {})) patch[key] = clean(req.body[key], 20) || null;
  if (req.body?.name) patch.name = clean(req.body.name, 200);
  if (req.body?.type && TYPES.includes(req.body.type)) patch.type = req.body.type;
  if (req.body?.status && STATUSES.includes(req.body.status)) patch.status = req.body.status;
  if ('autoRenew' in (req.body || {})) patch.autoRenew = req.body.autoRenew === true;
  if ('cost' in (req.body || {})) patch.cost = Math.max(0, Number(req.body.cost) || 0);
  if ('customerId' in (req.body || {})) {
    const customerId = clean(req.body.customerId, 100) || null;
    if (customerId && !store.findOne('customers', c => c.id === customerId && c.orgId === req.org.id)) return res.status(400).json({ error: 'Valid customer is required' });
    patch.customerId = customerId;
  }
  const updated = store.update('hostingRecords', record.id, patch);
  audit(req.org.id, req.user.id, 'update', 'hosting_record', record.id, patch);
  res.json({ record: enrich(updated) });
});

router.delete('/:id', requirePerm('admin', 'edit'), (req, res) => {
  const record = findRecord(req);
  if (!record) return res.status(404).json({ error: 'Record not found' });
  store.remove('hostingRecords', record.id);
  audit(req.org.id, req.user.id, 'delete', 'hosting_record', record.id, { name: record.name });
  res.json({ message: 'Record deleted' });
});

module.exports = router;
