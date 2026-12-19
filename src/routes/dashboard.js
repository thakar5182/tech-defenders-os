/**
 * Dashboard KPIs, global search and notification centre.
 * All numbers are computed from real records - nothing hard-coded.
 */
'use strict';
const express = require('express');
const store = require('../../db/store');
const { requireAuth, requireModule } = require('../middleware');
const { r2, can, canUseApp, effectiveDashboardWidgets, audit, notificationPrefsFor, NOTIFICATION_CATEGORIES } = require('../util');
const attachmentService = require('../services/attachment-service');

const router = express.Router();
router.use(requireAuth);

function monthKey(d) { return String(d).slice(0, 7); }

router.get('/summary', requireModule('dashboard'), (req, res) => {
  const orgId = req.org.id;
  const today = new Date().toISOString().slice(0, 10);
  const access = Object.fromEntries(['crm', 'sales', 'purchase', 'inventory', 'service', 'reports']
    .map(mod => [mod, can(req.user, mod, 'view')]));
  const widgets = effectiveDashboardWidgets(req.user);

  const leads = access.crm ? store.find('leads', l => l.orgId === orgId) : [];
  const deals = access.crm ? store.find('deals', d => d.orgId === orgId) : [];
  const personalWorkOnly = ['employee', 'engineer'].includes(req.user.role);
  const tasks = access.crm ? store.find('tasks', t => t.orgId === orgId && (!personalWorkOnly || t.assignee === req.user.id)) : [];
  const invoices = access.sales ? store.find('invoices', i => i.orgId === orgId && !['cancelled', 'credited'].includes(i.status)) : [];
  const products = access.inventory ? store.find('products', p => p.orgId === orgId && p.type !== 'service') : [];
  const tickets = access.service ? store.find('tickets', t => t.orgId === orgId) : [];
  const receipts = access.sales ? store.find('receipts', r => r.orgId === orgId) : [];
  const pos = access.purchase ? store.find('purchaseOrders', p => p.orgId === orgId) : [];

  /* follow-ups due today or overdue */
  const dueTasks = tasks.filter(t => t.status === 'open' && t.dueDate && t.dueDate <= today);
  const overdueTasks = tasks.filter(t => t.status === 'open' && t.dueDate && t.dueDate < today);

  /* pipeline */
  const openDeals = deals.filter(d => !['won', 'lost'].includes(d.stage));
  const pipelineValue = r2(openDeals.reduce((s, d) => s + (Number(d.value) || 0), 0));
  const weightedForecast = r2(openDeals.reduce((s, d) => s + (Number(d.value) || 0) * ((Number(d.probability) || 0) / 100), 0));

  /* receivables */
  let outstanding = 0, overdueAmount = 0;
  for (const inv of invoices) {
    const due = r2((Number(inv.totals?.grandTotal) || 0) - (Number(inv.paidAmount) || 0));
    if (due > 0) {
      outstanding += due;
      if (inv.dueDate && inv.dueDate < today) overdueAmount += due;
    }
  }
  outstanding = r2(outstanding); overdueAmount = r2(overdueAmount);
  const customerExposure = access.sales ? store.find('customers', customer => customer.orgId === orgId).map(customer => {
    const open = invoices.filter(inv => inv.customerId === customer.id && inv.status !== 'paid');
    const balance = r2(open.reduce((sum, inv) => sum + Math.max(0, Number(inv.totals?.grandTotal || 0) - Number(inv.paidAmount || 0)), 0));
    const overdue = open.some(inv => inv.dueDate && inv.dueDate < today);
    return { customer, balance, overdue, exceeded: Number(customer.creditLimit || 0) > 0 && balance > Number(customer.creditLimit || 0) };
  }) : [];

  /* low stock: balance <= minStock */
  const lowStock = [];
  for (const p of products) {
    const bal = r2(store.find('stockLedger', e => e.orgId === orgId && e.productId === p.id)
      .reduce((s, e) => s + (Number(e.qty) || 0), 0));
    if (bal <= (Number(p.minStock) || 0)) lowStock.push({ id: p.id, sku: p.sku, name: p.name, balance: bal, minStock: p.minStock });
  }

  /* sales trend last 6 months from invoices */
  const trend = {};
  for (let i = 5; i >= 0; i--) {
    const d = new Date(); d.setMonth(d.getMonth() - i);
    trend[monthKey(d.toISOString())] = 0;
  }
  for (const inv of invoices) {
    const k = monthKey(inv.date || inv.createdAt);
    if (k in trend) trend[k] += Number(inv.totals?.grandTotal) || 0;
  }

  /* lead funnel */
  const funnel = {};
  for (const s of ['new', 'contacted', 'qualified', 'converted', 'lost']) {
    funnel[s] = leads.filter(l => l.status === s).length;
  }

  /* optional reporting period for the sales/collections KPIs (default: current month) */
  const period = ['month', 'quarter', 'year', 'custom'].includes(req.query.period) ? req.query.period : 'month';
  let periodFrom = null, periodTo = null;
  {
    const nowDate = new Date();
    if (period === 'month') { periodFrom = today.slice(0, 8) + '01'; periodTo = today; }
    else if (period === 'quarter') {
      const qStartMonth = Math.floor(nowDate.getMonth() / 3) * 3;
      periodFrom = new Date(nowDate.getFullYear(), qStartMonth, 1).toISOString().slice(0, 10); periodTo = today;
    } else if (period === 'year') { periodFrom = `${nowDate.getFullYear()}-01-01`; periodTo = today; }
    else {
      periodFrom = /^\d{4}-\d{2}-\d{2}$/.test(String(req.query.from || '')) ? req.query.from : today.slice(0, 8) + '01';
      periodTo = /^\d{4}-\d{2}-\d{2}$/.test(String(req.query.to || '')) ? req.query.to : today;
      if (periodTo < periodFrom) { const swap = periodFrom; periodFrom = periodTo; periodTo = swap; }
    }
  }
  const inPeriod = value => { const d = String(value || '').slice(0, 10); return d >= periodFrom && d <= periodTo; };

  /* permission-filtered extras: approvals, projects, deadlines, recent documents */
  const extra = { period: { kind: period, from: periodFrom, to: periodTo } };
  extra.pendingApprovals = can(req.user, 'admin', 'view') && can(req.user, 'dashboard', 'view')
    ? store.find('approvalRequests', r => r.orgId === orgId && r.status === 'pending').length : null;
  extra.activeProjects = can(req.user, 'projects', 'view')
    ? store.find('projects', p => p.orgId === orgId && !['completed', 'closed', 'cancelled'].includes(p.status)).length : null;
  const within = (dateStr, days) => {
    if (!dateStr) return false;
    const end = new Date(today + 'T00:00:00Z'); end.setUTCDate(end.getUTCDate() + days);
    const d = String(dateStr).slice(0, 10);
    return d >= today && d <= end.toISOString().slice(0, 10);
  };
  const deadlines = [];
  if (access.crm) for (const t of tasks.filter(t => t.status === 'open' && within(t.dueDate, 14))) {
    deadlines.push({ kind: 'Task', label: t.title, date: t.dueDate, link: '#/crm/tasks' });
  }
  if (access.sales) for (const inv of invoices.filter(i => i.status !== 'paid' && within(i.dueDate, 14))) {
    deadlines.push({ kind: 'Invoice due', label: `${inv.number} · ${r2((Number(inv.totals?.grandTotal) || 0) - (Number(inv.paidAmount) || 0))}`, date: inv.dueDate, link: '#/sales/invoices' });
  }
  if (access.service) for (const amc of store.find('amcContracts', a => a.orgId === orgId && !['cancelled', 'expired'].includes(a.status) && within(a.endDate, 30))) {
    deadlines.push({ kind: 'AMC ending', label: amc.number || 'AMC contract', date: amc.endDate, link: '#/service/amc' });
  }
  if (can(req.user, 'admin', 'view')) for (const h of store.find('hostingRecords', h => h.orgId === orgId && within(h.expiryDate, 30))) {
    deadlines.push({ kind: 'Hosting/domain', label: h.name, date: h.expiryDate, link: '#/admin/hosting' });
  }
  extra.upcomingDeadlines = deadlines.sort((a, b) => String(a.date).localeCompare(String(b.date))).slice(0, 10);
  extra.recentDocuments = store.find('attachments', a => a.orgId === orgId)
    .filter(a => attachmentService.canViewModule(req, a.module))
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))).slice(0, 5)
    .map(a => ({ id: a.id, filename: a.safeName || a.originalName, module: a.module, recordId: a.recordId, recordLabel: a.recordLabel, uploadedByName: a.uploadedByName, createdAt: a.createdAt }));

  res.json({
    access,
    widgets,
    kpis: {
      openLeads: widgets.crmOverview ? leads.filter(l => !['converted', 'lost'].includes(l.status)).length : null,
      pipelineValue: widgets.crmOverview ? pipelineValue : null,
      weightedForecast: widgets.crmOverview ? weightedForecast : null,
      dueToday: widgets.followUps ? dueTasks.length : null,
      overdueTasks: widgets.followUps ? overdueTasks.length : null,
      outstandingReceivable: widgets.receivables ? outstanding : null,
      overdueReceivable: widgets.receivables ? overdueAmount : null,
      creditRiskCustomers: widgets.receivables ? customerExposure.filter(row => row.exceeded || row.overdue).length : null,
      collectionsDueToday: widgets.receivables ? customerExposure.filter(row => row.customer.nextCollectionDate && row.customer.nextCollectionDate <= today).length : null,
      lowStockCount: widgets.inventoryAlerts ? lowStock.length : null,
      openTickets: widgets.serviceLoad ? tickets.filter(t => !['resolved', 'closed'].includes(t.status)).length : null,
      pendingPOs: widgets.purchaseStatus ? pos.filter(p => ['draft', 'sent', 'partial'].includes(p.status)).length : null,
      collectedThisMonth: widgets.salesMonthly
        ? r2(receipts.filter(r => inPeriod(r.date || r.createdAt))
          .reduce((s, r) => s + (Number(r.amount) || 0), 0))
        : null,
      invoicedThisMonth: widgets.salesMonthly ? r2(invoices.filter(i => inPeriod(i.date || i.createdAt))
        .reduce((s, i) => s + (Number(i.totals?.grandTotal) || 0), 0)) : null
    },
    salesTrend: widgets.salesTrend ? Object.entries(trend).map(([month, total]) => ({ month, total: r2(total) })) : [],
    leadFunnel: widgets.leadFunnel ? funnel : {},
    lowStock: widgets.inventoryAlerts ? lowStock.slice(0, 8) : [],
    dueTasksList: widgets.followUps ? dueTasks.slice(0, 8).map(t => ({
      id: t.id, title: t.title, dueDate: t.dueDate, priority: t.priority,
      assignee: (store.byId('users', t.assignee) || {}).name || 'Unassigned'
    })) : [],
    recentActivity: widgets.recentActivity ? store.find('activities', a => a.orgId === orgId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 10)
      : [],
    extra
  });
});

/* ---------------- global search ---------------- */
router.get('/search', (req, res) => {
  const q = String(req.query.q || '').trim().toLowerCase();
  /* Three typed characters gives fast, useful results without running an
     expensive broad lookup on every accidental key press.  Each word must
     match somewhere in the record, so "acme inv 12" works as expected. */
  if (q.length < 3) return res.json({ results: [], minChars: 3 });
  const orgId = req.org.id;
  const words = q.split(/\s+/).filter(Boolean);
  const like = (...values) => {
    const text = values.flat(Infinity).filter(v => v != null).join(' ').toLowerCase();
    return words.every(word => text.includes(word));
  };
  const results = [];

  if (canUseApp(req.user, 'crm/customers')) for (const c of store.find('customers', x => x.orgId === orgId)) {
    if (like(c.serialNo, c.name, c.contactPerson, c.email, c.phone, c.gstin, c.billingAddress)) results.push({ id: c.id, type: 'Customer', label: c.name, sub: `${c.serialNo || 'CUS-legacy'} · ${c.email || c.phone || ''}`, link: '#/crm/customers/' + c.id });
  }
  if (canUseApp(req.user, 'crm/leads')) for (const l of store.find('leads', x => x.orgId === orgId)) {
    if (like(l.serialNo, l.name, l.company, l.email, l.phone)) results.push({ id: l.id, type: 'Lead', label: l.name, sub: `${l.serialNo || 'LEAD-legacy'} · ${l.company || ''}`, link: '#/crm/leads' });
  }
  if (canUseApp(req.user, 'inventory/products')) for (const p of store.find('products', x => x.orgId === orgId)) {
    if (like(p.serialNo, p.name, p.sku, p.category, p.hsn)) results.push({ id: p.id, type: 'Product', label: `${p.name} (${p.sku})`, sub: `${p.serialNo || 'PRD-legacy'} · ${p.category}`, link: '#/inventory/products' });
  }
  if (canUseApp(req.user, 'sales/quotations')) for (const d of store.find('quotations', x => x.orgId === orgId)) {
    if (like(d.number, d.customerName, d.notes)) results.push({ id: d.id, type: 'Quotation', label: d.number, sub: d.status, link: '#/sales/quotations' });
  }
  if (canUseApp(req.user, 'sales/invoices')) for (const d of store.find('invoices', x => x.orgId === orgId)) {
    if (like(d.number, d.customerName, d.notes, d.lines?.map(line => line.name))) results.push({ id: d.id, type: 'Sales invoice', label: d.number, sub: d.status, link: '#/print/invoice/' + d.id });
  }
  if (canUseApp(req.user, 'purchase/suppliers')) for (const s of store.find('suppliers', x => x.orgId === orgId)) {
    if (like(s.name, s.contactPerson, s.email, s.phone, s.gstin, s.address)) results.push({ id: s.id, type: 'Vendor', label: s.name, sub: s.gstin || s.phone, link: '#/purchase/suppliers' });
  }
  if (canUseApp(req.user, 'purchase/billing')) for (const d of store.find('purchaseInvoices', x => x.orgId === orgId)) {
    const supplier = store.byId('suppliers', d.supplierId) || {};
    if (like(d.number, d.supplierInvoiceNo, supplier.name, d.notes, d.lines?.map(line => line.description))) results.push({ id: d.id, type: 'Purchase bill', label: d.supplierInvoiceNo || d.number, sub: supplier.name || d.status, link: '#/purchase/billing' });
  }
  if (canUseApp(req.user, 'service/tickets')) for (const d of store.find('tickets', x => x.orgId === orgId)) {
    if (like(d.number) || like(d.subject)) results.push({ id: d.id, type: 'Ticket', label: `${d.number} - ${d.subject}`, sub: d.status, link: '#/service/tickets' });
  }
  if (canUseApp(req.user, 'crm/contacts')) for (const c of store.find('customerContacts', x => x.orgId === orgId)) {
    const customer = store.byId('customers', c.customerId) || {};
    if (like(c.name, c.email, c.phone, customer.name)) results.push({ id: c.id, type: 'Contact', label: c.name, sub: customer.name || '', link: '#/crm/contacts' });
  }
  if (canUseApp(req.user, 'crm/deals')) for (const d of store.find('deals', x => x.orgId === orgId)) {
    const customer = store.byId('customers', d.customerId) || {};
    if (like(d.title, customer.name)) results.push({ id: d.id, type: 'Deal', label: d.title, sub: `${d.stage} · ${customer.name || ''}`, link: '#/crm/deals' });
  }
  if (canUseApp(req.user, 'crm/tasks')) for (const t of store.find('tasks', x => x.orgId === orgId)) {
    if (like(t.title, t.notes, t.description)) results.push({ id: t.id, type: 'Task', label: t.title, sub: `${t.status} · due ${t.dueDate || '-'}`, link: '#/crm/tasks' });
  }
  if (canUseApp(req.user, 'finance/expenses')) for (const e of store.find('expenses', x => x.orgId === orgId)) {
    if (like(e.description, e.title, e.category, e.vendor, e.payee)) results.push({ id: e.id, type: 'Expense', label: e.description || e.title || e.category || 'Expense', sub: `${e.status || ''} · ${e.amount || ''}`, link: '#/finance/expenses' });
  }
  if (canUseApp(req.user, 'hr/employees')) for (const e of store.find('employees', x => x.orgId === orgId)) {
    if (like(e.name, e.empCode, e.email, e.phone, e.department)) results.push({ id: e.id, type: 'Employee', label: e.name, sub: `${e.empCode || ''} · ${e.department || ''}`, link: '#/hr/employees' });
  }
  if (canUseApp(req.user, 'projects/board')) for (const p of store.find('projects', x => x.orgId === orgId)) {
    if (like(p.name, p.description)) results.push({ id: p.id, type: 'Project', label: p.name, sub: p.status || '', link: '#/projects/board' });
  }
  for (const a of store.find('attachments', x => x.orgId === orgId)) {
    if (!attachmentService.canViewModule(req, a.module)) continue;
    if (like(a.safeName, a.originalName, a.recordLabel, a.description)) {
      results.push({ id: a.recordId || null, type: 'Document', label: a.safeName || a.originalName, sub: `${attachmentService.MODULES[a.module]?.label || a.module} · ${a.recordLabel || ''}`, link: attachmentService.linkFor(a.module, a.recordId), attachmentId: a.id });
    }
  }
  res.json({ results: results.slice(0, 30) });
});

/* ---------------- notifications ---------------- */
router.get('/notifications', (req, res) => {
  const prefs = notificationPrefsFor(req.user);
  const waPrefs = store.findOne('whatsappPreferences', p => p.orgId === req.org.id && p.userId === req.user.id);
  const waBlocked = cat => {
    if (!waPrefs) return false;
    if (cat === 'whatsappInbound' && waPrefs.notifyInbound === false) return true;
    if (cat === 'whatsappDeliveryFailed' && waPrefs.notifyFailures === false) return true;
    if (cat === 'whatsappReminder' && waPrefs.notifyUpcoming === false) return true;
    if (cat === 'whatsappScheduled' && waPrefs.notifyScheduled === false) return true;
    return false;
  };
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 30));
  const all = store.find('notifications', n =>
    n.orgId === req.org.id && (!n.userId || n.userId === req.user.id) && prefs[n.category || 'general'] !== false && !waBlocked(n.category)
  ).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const withReadState = all.map(n => ({
    ...n,
    read: n.read === true || (n.readBy || []).includes(req.user.id)
  }));
  res.json({
    notifications: withReadState.slice(0, limit),
    unread: withReadState.filter(n => !n.read).length,
    total: withReadState.length
  });
});
router.post('/notifications/read', (req, res) => {
  for (const n of store.find('notifications', n =>
    n.orgId === req.org.id && (!n.userId || n.userId === req.user.id))) {
    const readBy = [...new Set([...(n.readBy || []), req.user.id])];
    store.update('notifications', n.id, { readBy });
  }
  res.json({ message: 'All marked as read' });
});
router.post('/notifications/:id/read', (req, res) => {
  const n = store.findOne('notifications', row => row.id === req.params.id && row.orgId === req.org.id && (!row.userId || row.userId === req.user.id));
  if (!n) return res.status(404).json({ error: 'Notification not found' });
  const readBy = [...new Set([...(n.readBy || []), req.user.id])];
  res.json({ notification: store.update('notifications', n.id, { readBy }) });
});
router.get('/notifications/preferences', (req, res) => {
  res.json({ categories: NOTIFICATION_CATEGORIES, preferences: notificationPrefsFor(req.user) });
});
router.patch('/notifications/preferences', (req, res) => {
  const incoming = (req.body && typeof req.body === 'object') ? req.body : {};
  const next = { ...(notificationPrefsFor(req.user)), };
  for (const c of NOTIFICATION_CATEGORIES) {
    if (c.key in incoming) next[c.key] = incoming[c.key] !== false;
  }
  // Persist only explicit choices on the user record (defaults stay implicit).
  const stored = {};
  for (const c of NOTIFICATION_CATEGORIES) if (c.key in incoming) stored[c.key] = incoming[c.key] !== false;
  const user = store.byId('users', req.user.id);
  if (user) store.update('users', user.id, { notificationPrefs: { ...(user.notificationPrefs || {}), ...stored } });
  audit(req.org.id, req.user.id, 'update', 'notification_preferences', req.user.id, stored);
  res.json({ preferences: next });
});

module.exports = router;
