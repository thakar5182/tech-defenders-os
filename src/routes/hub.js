'use strict';
/**
 * Product hub APIs mounted at /api/hub:
 * unified activity timeline, per-user saved views, permission-checked CSV export,
 * recent searches, and the reminder runner.
 */
const express = require('express');
const store = require('../../db/store');
const { requireAuth } = require('../middleware');
const { audit, can, r2 } = require('../util');
const attachments = require('../services/attachment-service');
const { runRemindersForOrg } = require('../services/reminders');

const router = express.Router();
router.use(requireAuth);
const clean = (v, m = 300) => String(v == null ? '' : v).trim().slice(0, m);
const fail = (res, error) => res.status(error.status || 400).json({ error: error.message });

/* ---------------- unified timeline ---------------- */
const ENTITY_TO_MODULE = {
  lead: 'crm-lead', customer: 'crm-customer', deal: 'crm-deal', task: 'crm-task', meeting: 'crm-meeting', contact: 'crm-contact',
  quotation: 'sales-quotation', salesOrder: 'sales-order', sales_order: 'sales-order', invoice: 'sales-invoice',
  receipt: 'sales-receipt', creditNote: 'sales-credit-note', credit_note: 'sales-credit-note',
  expense: 'finance-expense', journal: 'finance-journal', purchaseInvoice: 'purchase-bill', purchaseOrder: 'purchase-order',
  supplier: 'supplier', employee: 'hr-employee', leaveRequest: 'hr-leave', leave_request: 'hr-leave',
  project: 'project', workOrder: 'project-task', ticket: 'ticket', product: 'product'
};
router.get('/timeline', (req, res) => {
  try {
    const entityType = clean(req.query.entityType, 60);
    const entityId = clean(req.query.entityId || req.query.recordId, 100);
    const moduleKey = attachments.MODULES[clean(req.query.module, 60)] ? clean(req.query.module, 60) : (ENTITY_TO_MODULE[entityType] || null);
    if (!entityId && !entityType && !moduleKey) throw attachments.fail('entityId (or entityType/module) is required');
    if (moduleKey && !attachments.canViewModule(req, moduleKey)) throw attachments.fail('Permission denied for this record', 403);
    if (!moduleKey && !can(req.user, 'crm', 'view') && !can(req.user, 'admin', 'view')) throw attachments.fail('Permission denied', 403);
    const userName = id => (store.byId('users', id) || {}).name || 'System';
    const items = [];
    const matchActivity = a => a.orgId === req.org.id &&
      (entityId ? a.entityId === entityId : (!entityType || a.entityType === entityType)) &&
      (!moduleKey || entityId ? true : a.entityType === moduleKey);
    for (const a of store.find('activities', matchActivity)) {
      items.push({ kind: 'activity', at: a.createdAt, title: a.text || a.type, by: userName(a.userId), meta: a.type });
    }
    if (entityId) {
      for (const e of store.find('auditEvents', row => row.orgId === req.org.id && row.entityId === entityId)) {
        let detail = '';
        try { const meta = JSON.parse(e.meta || '{}'); detail = meta.filename || meta.title || meta.number || meta.status || ''; } catch (_) {}
        items.push({ kind: 'audit', at: e.createdAt, title: `${e.action} · ${e.entity}`, by: userName(e.actorUserId), meta: detail });
      }
      if (moduleKey) {
        for (const att of store.find('attachments', row => row.orgId === req.org.id && row.module === moduleKey && row.recordId === entityId)) {
          items.push({ kind: 'document', at: att.createdAt, title: `Document attached: ${att.safeName || att.originalName}`, by: att.uploadedByName || userName(att.uploadedBy), meta: att.id, attachmentId: att.id });
          for (const h of att.history || []) {
            if (h.action !== 'uploaded') items.push({ kind: 'document', at: h.at, title: `Document ${h.action}: ${att.safeName || ''}`, by: userName(h.by), meta: att.id, attachmentId: att.id });
          }
        }
      }
      for (const ap of store.find('approvalRequests', row => row.orgId === req.org.id && row.entityId === entityId)) {
        items.push({ kind: 'approval', at: ap.createdAt, title: `Approval ${ap.status}: ${ap.number || ap.entityType}`, by: userName(ap.requestedBy || ap.createdBy), meta: ap.entityType });
      }
    }
    items.sort((a, b) => String(b.at).localeCompare(String(a.at)));
    res.json({ timeline: items.slice(0, 100) });
  } catch (error) { fail(res, error); }
});

/* ---------------- saved views ---------------- */
router.get('/views', (req, res) => {
  const moduleKey = clean(req.query.module, 80);
  const views = store.find('savedViews', v => v.orgId === req.org.id && v.userId === req.user.id && (!moduleKey || v.module === moduleKey))
    .sort((a, b) => String(a.name).localeCompare(String(b.name)));
  res.json({ views });
});
router.post('/views', (req, res) => {
  const moduleKey = clean(req.body?.module, 80), name = clean(req.body?.name, 80);
  if (!moduleKey || !name) return res.status(400).json({ error: 'View module and name are required' });
  const config = (req.body?.config && typeof req.body.config === 'object' && !Array.isArray(req.body.config)) ? JSON.parse(JSON.stringify(req.body.config)) : {};
  const view = store.insert('savedViews', { orgId: req.org.id, userId: req.user.id, module: moduleKey, name, config });
  audit(req.org.id, req.user.id, 'create', 'saved_view', view.id, { module: moduleKey, name });
  res.status(201).json({ view });
});
router.patch('/views/:id', (req, res) => {
  const view = store.findOne('savedViews', v => v.id === req.params.id && v.orgId === req.org.id && v.userId === req.user.id);
  if (!view) return res.status(404).json({ error: 'Saved view not found' });
  const patch = {};
  if (req.body?.name) patch.name = clean(req.body.name, 80);
  if (req.body?.config && typeof req.body.config === 'object') patch.config = req.body.config;
  res.json({ view: store.update('savedViews', view.id, patch) });
});
router.delete('/views/:id', (req, res) => {
  const view = store.findOne('savedViews', v => v.id === req.params.id && v.orgId === req.org.id && v.userId === req.user.id);
  if (!view) return res.status(404).json({ error: 'Saved view not found' });
  store.remove('savedViews', view.id);
  res.json({ message: 'View deleted' });
});

/* ---------------- recent searches ---------------- */
router.get('/search/recent', (req, res) => {
  const rows = store.find('searchHistory', s => s.orgId === req.org.id && s.userId === req.user.id)
    .sort((a, b) => String(b.lastUsedAt).localeCompare(String(a.lastUsedAt))).slice(0, 10);
  res.json({ recent: rows.map(r => r.q) });
});
router.post('/search/recent', (req, res) => {
  const q = clean(req.body?.q, 120);
  if (!q) return res.status(400).json({ error: 'Search text is required' });
  const existing = store.findOne('searchHistory', s => s.orgId === req.org.id && s.userId === req.user.id && s.q.toLowerCase() === q.toLowerCase());
  if (existing) store.update('searchHistory', existing.id, { q, lastUsedAt: new Date().toISOString(), usedCount: (existing.usedCount || 0) + 1 });
  else store.insert('searchHistory', { orgId: req.org.id, userId: req.user.id, q, usedCount: 1, lastUsedAt: new Date().toISOString() });
  const rows = store.find('searchHistory', s => s.orgId === req.org.id && s.userId === req.user.id)
    .sort((a, b) => String(b.lastUsedAt).localeCompare(String(a.lastUsedAt)));
  rows.slice(10).forEach(r => store.remove('searchHistory', r.id));
  res.json({ recent: rows.slice(0, 10).map(r => r.q) });
});
router.delete('/search/recent', (req, res) => {
  const q = clean(req.query.q, 120).toLowerCase();
  for (const row of store.find('searchHistory', s => s.orgId === req.org.id && s.userId === req.user.id && (!q || s.q.toLowerCase() === q))) {
    store.remove('searchHistory', row.id);
  }
  res.json({ message: 'Recent searches cleared' });
});

/* ---------------- reminders ---------------- */
router.post('/reminders/run', (req, res) => {
  const result = runRemindersForOrg(req.org.id);
  audit(req.org.id, req.user.id, 'run', 'reminders', null, result);
  res.json({ result });
});

/* ---------------- generic CSV export ---------------- */
const csvCell = v => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
const EXPORTS = {
  customers: { perm: 'crm', rows: orgId => store.find('customers', r => r.orgId === orgId), columns: [['Name', r => r.name], ['Contact', r => r.contactPerson], ['Email', r => r.email], ['Phone', r => r.phone], ['GSTIN', r => r.gstin], ['State', r => r.stateCode], ['Credit limit', r => r.creditLimit || 0]] },
  leads: { perm: 'crm', rows: orgId => store.find('leads', r => r.orgId === orgId), columns: [['Name', r => r.name], ['Company', r => r.company], ['Email', r => r.email], ['Phone', r => r.phone], ['Value', r => r.value || 0], ['Status', r => r.status], ['Priority', r => r.priority]] },
  invoices: { perm: 'sales', rows: orgId => store.find('invoices', r => r.orgId === orgId), columns: [['Number', r => r.number], ['Date', r => r.date], ['Customer', r => (store.byId('customers', r.customerId) || {}).name || ''], ['Status', r => r.status], ['Total', r => r.totals?.grandTotal || 0], ['Paid', r => r.paidAmount || 0], ['Due date', r => r.dueDate]] },
  quotations: { perm: 'sales', rows: orgId => store.find('quotations', r => r.orgId === orgId), columns: [['Number', r => r.number], ['Date', r => r.date], ['Customer', r => (store.byId('customers', r.customerId) || {}).name || ''], ['Status', r => r.status], ['Total', r => r.totals?.grandTotal || 0]] },
  expenses: { perm: 'finance', rows: orgId => store.find('expenses', r => r.orgId === orgId), columns: [['Date', r => r.date], ['Description', r => r.description || r.title || r.category], ['Category', r => r.category || ''], ['Amount', r => r.amount || 0], ['Status', r => r.status || '']] },
  tickets: { perm: 'service', rows: orgId => store.find('tickets', r => r.orgId === orgId), columns: [['Number', r => r.number], ['Subject', r => r.subject], ['Customer', r => (store.byId('customers', r.customerId) || {}).name || ''], ['Status', r => r.status], ['Priority', r => r.priority || ''], ['Created', r => r.createdAt]] },
  products: { perm: 'inventory', rows: orgId => store.find('products', r => r.orgId === orgId), columns: [['SKU', r => r.sku], ['Name', r => r.name], ['Type', r => r.type], ['HSN', r => r.hsn], ['Sale price', r => r.salePrice || 0], ['GST %', r => r.gstRate || 0]] },
  tasks: { perm: 'crm', rows: orgId => store.find('tasks', r => r.orgId === orgId), columns: [['Title', r => r.title], ['Assignee', r => (store.byId('users', r.assignee) || {}).name || ''], ['Priority', r => r.priority], ['Status', r => r.status], ['Due date', r => r.dueDate]] },
  employees: { perm: 'hr', rows: orgId => store.find('employees', r => r.orgId === orgId), columns: [['Name', r => r.name], ['Code', r => r.empCode], ['Email', r => r.email], ['Phone', r => r.phone], ['Department', r => r.department], ['Designation', r => r.designation], ['Status', r => r.status]] },
  suppliers: { perm: 'purchase', rows: orgId => store.find('suppliers', r => r.orgId === orgId), columns: [['Name', r => r.name], ['Contact', r => r.contactPerson], ['Email', r => r.email], ['Phone', r => r.phone], ['GSTIN', r => r.gstin], ['State', r => r.stateCode]] },
  receipts: { perm: 'sales', rows: orgId => store.find('receipts', r => r.orgId === orgId), columns: [['Number', r => r.number], ['Date', r => r.date], ['Customer', r => (store.byId('customers', r.customerId) || {}).name || ''], ['Amount', r => r.amount || 0], ['Mode', r => r.mode || '']] },
  projects: { perm: 'projects', rows: orgId => store.find('projects', r => r.orgId === orgId), columns: [['Name', r => r.name], ['Customer', r => (store.byId('customers', r.customerId) || {}).name || ''], ['Status', r => r.status], ['Budget', r => r.budget || 0], ['End date', r => r.endDate]] }
};
router.get('/export/:entity.csv', (req, res) => {
  const def = EXPORTS[req.params.entity];
  if (!def) return res.status(404).json({ error: 'Export not supported for this list' });
  const allowed = can(req.user, def.perm, 'export') || can(req.user, def.perm, 'edit') || can(req.user, def.perm, 'approve');
  if (!allowed) return res.status(403).json({ error: `Export permission denied: ${def.perm}:export` });
  const q = clean(req.query.q, 200).toLowerCase();
  const status = clean(req.query.status, 60).toLowerCase();
  const from = clean(req.query.from, 20), to = clean(req.query.to, 20);
  let rows = def.rows(req.org.id);
  if (status) rows = rows.filter(r => String(r.status || '').toLowerCase() === status);
  if (from || to) rows = rows.filter(r => { const d = String(r.date || r.createdAt || '').slice(0, 10); return (!from || d >= from) && (!to || d <= to); });
  if (q) rows = rows.filter(r => def.columns.some(([, fn]) => String(fn(r) || '').toLowerCase().includes(q)));
  const lines = [def.columns.map(([h]) => h).join(','), ...rows.map(r => def.columns.map(([, fn]) => csvCell(fn(r))).join(','))];
  audit(req.org.id, req.user.id, 'export', 'export', req.params.entity, { rows: rows.length });
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${req.params.entity}-export.csv"`);
  res.setHeader('Cache-Control', 'private, no-store');
  res.send('\uFEFF' + lines.join('\n'));
});

module.exports = router;
