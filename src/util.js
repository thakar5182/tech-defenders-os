/**
 * Shared server utilities: money math, GST engine, document numbering,
 * audit trail, notifications and the role/permission matrix.
 */
'use strict';
const crypto = require('crypto');
const store = require('../db/store');

/* ---------------- money / rounding ---------------- */
const r2 = n => Math.round((Number(n) + Number.EPSILON) * 100) / 100;

/* ---------------- financial year (Apr-Mar) ---------------- */
function fyOf(dateStr) {
  const d = dateStr ? new Date(dateStr) : new Date();
  const y = d.getFullYear();
  const m = d.getMonth() + 1; // 1-12
  const startYear = m >= 4 ? y : y - 1;
  return String(startYear % 100).padStart(2, '0') + String((startYear + 1) % 100).padStart(2, '0');
}

/* ---------------- document numbering ---------------- */
const SEQ_PREFIX = {
  quotation: 'QTN', salesOrder: 'SO', invoice: 'INV', receipt: 'RCP', creditNote: 'CN',
  requisition: 'PRQ', rfq: 'RFQ', purchaseOrder: 'PO', grn: 'GRN',
  jobOrder: 'JO', ticket: 'TKT', amc: 'AMC', journal: 'JV', expense: 'EXP',
  proforma: 'PI', deliveryChallan: 'DC', debitNote: 'DN', purchaseInvoice: 'PINV',
  purchaseReturn: 'PRTN', supplierPayment: 'SPAY', reservation: 'RSV',
  approval: 'APR', bankTransaction: 'BTX'
  , importJob: 'IMP', emailCampaign: 'EMC', automationExecution: 'AEX'
};
function nextNumber(orgId, type) {
  const prefix = SEQ_PREFIX[type] || type.toUpperCase().slice(0, 3);
  let seq = store.findOne('sequences', s => s.orgId === orgId && s.type === type);
  if (!seq) {
    seq = store.insert('sequences', { orgId, type, prefix, nextNumber: 1 });
  }
  const num = seq.nextNumber;
  store.update('sequences', seq.id, { nextNumber: num + 1 });
  return `${prefix}-${fyOf()}-${String(num).padStart(4, '0')}`;
}
function peekNumber(orgId, type) {
  const seq = store.findOne('sequences', s => s.orgId === orgId && s.type === type);
  const prefix = SEQ_PREFIX[type] || type.toUpperCase().slice(0, 3);
  return `${prefix}-${fyOf()}-${String(seq ? seq.nextNumber : 1).padStart(4, '0')}`;
}

/* ---------------- GST engine ----------------
 * Intra-state (company state == place of supply): CGST + SGST at rate/2 each.
 * Inter-state: IGST at full rate. */
const INDIAN_STATES = {
  '01': 'Jammu & Kashmir', '02': 'Himachal Pradesh', '03': 'Punjab', '04': 'Chandigarh',
  '05': 'Uttarakhand', '06': 'Haryana', '07': 'Delhi', '08': 'Rajasthan',
  '09': 'Uttar Pradesh', '10': 'Bihar', '11': 'Sikkim', '12': 'Arunachal Pradesh',
  '13': 'Nagaland', '14': 'Manipur', '15': 'Mizoram', '16': 'Tripura',
  '17': 'Meghalaya', '18': 'Assam', '19': 'West Bengal', '20': 'Jharkhand',
  '21': 'Odisha', '22': 'Chhattisgarh', '23': 'Madhya Pradesh', '24': 'Gujarat',
  '26': 'Dadra & Nagar Haveli and Daman & Diu', '27': 'Maharashtra', '29': 'Karnataka',
  '30': 'Goa', '31': 'Lakshadweep', '32': 'Kerala', '33': 'Tamil Nadu',
  '34': 'Puducherry', '35': 'Andaman & Nicobar Islands', '36': 'Telangana',
  '37': 'Andhra Pradesh', '38': 'Ladakh', '97': 'Other Territory'
};
const UT_NO_LEGISLATURE = new Set(['04', '26', '31', '35', '38']);

function normStateCode(code) {
  const s = String(code || '').trim();
  return /^\d$/.test(s) ? '0' + s : s;
}

function stateName(code) {
  const c = normStateCode(code);
  return INDIAN_STATES[c] || '';
}

function stateLabel(code) {
  const c = normStateCode(code);
  const name = stateName(c);
  return name ? `${name} (${c})` : (c || '—');
}

function isUtWithoutLegislature(code) {
  return UT_NO_LEGISLATURE.has(normStateCode(code));
}

function amountInWords(amount) {
  const num = Number(amount) || 0;
  const abs = Math.abs(num);
  let rupees = Math.floor(abs + 1e-9);
  let paise = Math.round((abs - rupees) * 100);
  if (paise === 100) { rupees += 1; paise = 0; }
  const ones = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
    'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
  const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
  const twoDigits = n => n < 20 ? ones[n] : tens[Math.floor(n / 10)] + (n % 10 ? ' ' + ones[n % 10] : '');
  const intToWords = n => {
    if (!n) return 'Zero';
    const parts = [];
    const crore = Math.floor(n / 10000000); n %= 10000000;
    const lakh = Math.floor(n / 100000); n %= 100000;
    const thousand = Math.floor(n / 1000); n %= 1000;
    const hundred = Math.floor(n / 100); n %= 100;
    if (crore) parts.push((crore >= 100 ? intToWords(crore) : twoDigits(crore)) + ' Crore');
    if (lakh) parts.push(twoDigits(lakh) + ' Lakh');
    if (thousand) parts.push(twoDigits(thousand) + ' Thousand');
    if (hundred) parts.push(ones[hundred] + ' Hundred');
    if (n) parts.push(twoDigits(n));
    return parts.join(' ').trim();
  };
  let text = 'Rupees ' + intToWords(rupees);
  if (paise > 0) text += ' and ' + twoDigits(paise) + ' Paise';
  return (num < 0 ? 'Minus ' : '') + text + ' Only';
}

/* ---------------- GST / Tax Calculation ----------------
 * Returns per-line taxable values plus consolidated totals.
 */
function computeDoc(lines, companyStateCode, placeOfSupplyStateCode, opts = {}) {
  let subtotal = 0, discountTotal = 0, taxable = 0, cgst = 0, sgst = 0, igst = 0;
  const orgCode = normStateCode(companyStateCode);
  const posCode = normStateCode(placeOfSupplyStateCode);
  const intra = orgCode !== '' && orgCode === posCode;
  const isUtgst = intra && isUtWithoutLegislature(posCode);
  const outLines = lines.map(l => {
    const qty = Number(l.qty) || 0;
    const rate = Number(l.rate) || 0;
    const discPct = Number(l.discountPct) || 0;
    const gstRate = Number(l.gstRate) || 0;
    const gross = r2(qty * rate);
    const discount = r2(gross * discPct / 100);
    const lineTaxable = r2(gross - discount);
    const tax = r2(lineTaxable * gstRate / 100);
    const halfTax = r2(tax / 2);
    const secondHalfTax = r2(tax - halfTax);
    subtotal += gross;
    discountTotal += discount;
    taxable += lineTaxable;
    if (intra) { cgst += halfTax; sgst += secondHalfTax; }
    else { igst += tax; }
    return Object.assign({}, l, {
      gross, discount, taxableValue: lineTaxable,
      cgst: intra ? halfTax : 0,
      sgst: intra ? secondHalfTax : 0,
      igst: intra ? 0 : tax,
      lineTotal: r2(lineTaxable + tax)
    });
  });
  const otherCharges = r2(Math.max(0, Number(opts.otherCharges) || 0));
  const rawTotal = r2(taxable + cgst + sgst + igst + otherCharges);
  const applyRoundOff = Boolean(opts.applyRoundOff);
  const roundedTotal = applyRoundOff ? Math.round(rawTotal) : rawTotal;
  const roundOff = applyRoundOff ? r2(roundedTotal - rawTotal) : 0;
  return {
    lines: outLines,
    totals: {
      subtotal: r2(subtotal), discountTotal: r2(discountTotal),
      taxable: r2(taxable), cgst: r2(cgst), sgst: r2(sgst), igst: r2(igst),
      otherCharges,
      roundOff,
      grandTotal: r2(roundedTotal),
      isUtgst
    },
    intra,
    isUtgst
  };
}

/* ---------------- audit trail ---------------- */
function audit(orgId, actorUserId, action, entity, entityId, meta) {
  const previous = store.find('auditEvents', event => event.orgId === orgId).slice(-1)[0];
  const payload = {
    orgId, actorUserId: actorUserId || null, action, entity,
    entityId: entityId || null,
    meta: meta && typeof meta === 'object' ? JSON.stringify(meta).slice(0, 2000) : (meta || null),
    previousHash: previous && previous.currentHash ? previous.currentHash : null
  };
  payload.currentHash = crypto.createHash('sha256').update(JSON.stringify(payload)).digest('hex');
  store.insert('auditEvents', payload);
}

/* ---------------- notifications ---------------- */
const NOTIFICATION_CATEGORIES = [
  { key: 'leadAssigned', label: 'Lead assignments' },
  { key: 'taskAssigned', label: 'Task assignments & reminders' },
  { key: 'taskOverdue', label: 'Overdue tasks' },
  { key: 'invoiceGenerated', label: 'Invoices generated' },
  { key: 'paymentReceived', label: 'Payments received' },
  { key: 'paymentOverdue', label: 'Payment overdue' },
  { key: 'ticketAssigned', label: 'Ticket assignments & status' },
  { key: 'approvalPending', label: 'Approval requests' },
  { key: 'documentUploaded', label: 'Documents uploaded' },
  { key: 'projectDeadline', label: 'Project deadlines' },
  { key: 'automationFailed', label: 'Automation failures' },
  { key: 'whatsappReminder', label: 'WhatsApp follow-up reminders' },
  { key: 'whatsappInbound', label: 'Inbound WhatsApp messages' },
  { key: 'whatsappDeliveryFailed', label: 'WhatsApp delivery failures' },
  { key: 'whatsappScheduled', label: 'Scheduled WhatsApp sends' },
  { key: 'general', label: 'General announcements' }
];
function notificationPrefsFor(user) {
  const prefs = (user && user.notificationPrefs) || {};
  return Object.fromEntries(NOTIFICATION_CATEGORIES.map(c => [c.key, prefs[c.key] !== false]));
}
function notificationPrefDisabled(user, category) {
  if (!user || !category) return false;
  return notificationPrefsFor(user)[category] === false;
}
function notify(orgId, opts) {
  // opts: {title, body, type, category, link, userId(optional - null = all admins/owners), dedupeKey, dedupeWindowMs}
  const category = opts.category || 'general';
  if (opts.userId) {
    const target = store.byId('users', opts.userId);
    if (target && notificationPrefDisabled(target, category)) return null;
  }
  if (opts.dedupeKey) {
    const windowMs = Number(opts.dedupeWindowMs) || 24 * 3600 * 1000;
    const since = Date.now() - windowMs;
    const duplicate = store.findOne('notifications', n =>
      n.orgId === orgId && n.dedupeKey === opts.dedupeKey &&
      (!n.userId || n.userId === (opts.userId || null)) &&
      new Date(n.createdAt).getTime() >= since);
    if (duplicate) return null;
  }
  return store.insert('notifications', {
    orgId,
    userId: opts.userId || null,
    title: opts.title || 'Notification',
    body: opts.body || '',
    type: opts.type || 'info',           // info | success | warning | danger
    category,
    dedupeKey: opts.dedupeKey || null,
    link: opts.link || null,
    read: false
  });
}

/* ---------------- stock ledger helper ---------------- */
function postStock(entry) {
  // entry: {orgId, productId, warehouseId, date, type, qty(+/-), rate, refType, refId, refNumber, note}
  return store.insert('stockLedger', Object.assign({ date: new Date().toISOString().slice(0, 10) }, entry));
}
function stockBalance(orgId, productId, warehouseId) {
  return r2(store.find('stockLedger', e =>
    e.orgId === orgId && e.productId === productId &&
    (!warehouseId || e.warehouseId === warehouseId)
  ).reduce((s, e) => s + (Number(e.qty) || 0), 0));
}

/* ---------------- RBAC matrix ----------------
 * Modules: crm, sales, purchase, inventory, manufacturing, service,
 *          finance, hr, reports, admin
 * Actions: view, create, edit, approve, delete, export
 */
const ROLE_PERMS = {
  super_admin:        { '*': ['*'] },
  admin:              { '*': ['*'] },
  sales_manager:      { crm: ['*'], sales: ['*'], inventory: ['view'], reports: ['view'], service: ['view'], communication: ['*'], whatsapp: ['*'], automation: ['view'], projects: ['*'], operations: ['view', 'create'] },
  sales_exec:         { crm: ['view', 'create', 'edit'], sales: ['view', 'create', 'edit'], inventory: ['view'], reports: ['view'], communication: ['view', 'create', 'edit'], whatsapp: ['view', 'create', 'edit'] },
  purchase_manager:   { purchase: ['*'], inventory: ['view', 'create', 'edit'], reports: ['view'], whatsapp: ['view', 'create', 'edit'] },
  store_manager:      { inventory: ['*'], purchase: ['view', 'edit'], manufacturing: ['view', 'edit'], reports: ['view'], whatsapp: ['view', 'create'] },
  production_manager: { manufacturing: ['*'], inventory: ['view', 'edit'], reports: ['view'], whatsapp: ['view', 'create'] },
  accountant:         { finance: ['*'], sales: ['view', 'edit'], purchase: ['view', 'approve'], reports: ['view'], hr: ['view', 'approve'], communication: ['view', 'create', 'edit'], whatsapp: ['view', 'create', 'edit'], dataImport: ['view', 'create'] },
  service_manager:    { service: ['*'], inventory: ['view', 'edit'], crm: ['view'], reports: ['view'], communication: ['view', 'create', 'edit'], whatsapp: ['*'], projects: ['*'], operations: ['*'] },
  engineer:           { service: ['view', 'edit'], inventory: ['view'], projects: ['view', 'create', 'edit'], operations: ['view', 'create'], whatsapp: ['view', 'create', 'edit'] },
  employee:           { crm: ['view'], tasks: ['view', 'edit'], hr: ['view', 'create', 'edit'], projects: ['view', 'create'], operations: ['view', 'create'], whatsapp: ['view', 'create'] },
  viewer:             { crm: ['view'], sales: ['view'], purchase: ['view'], inventory: ['view'], manufacturing: ['view'], service: ['view'], finance: ['view'], reports: ['view'], whatsapp: ['view'] }
};

const MODULES = [
  { key: 'dashboard', label: 'Dashboard', description: 'Business overview and live KPIs' },
  { key: 'crm', label: 'CRM', description: 'Leads, customers, deals and tasks' },
  { key: 'sales', label: 'Sales', description: 'Quotations, orders, invoices and receipts' },
  { key: 'purchase', label: 'Purchase', description: 'Requisitions, RFQs, POs and GRNs' },
  { key: 'inventory', label: 'Inventory', description: 'Products, warehouses and stock ledger' },
  { key: 'manufacturing', label: 'Manufacturing', description: 'BOMs and job orders' },
  { key: 'service', label: 'Service', description: 'AMC contracts and tickets' },
  { key: 'finance', label: 'Accounts', description: 'Accounts, journals, expenses and P&L' },
  { key: 'hr', label: 'HR', description: 'Employees, attendance, payroll and leave requests' },
  { key: 'projects', label: 'Projects', description: 'Projects, work orders, milestones and profitability' },
  { key: 'operations', label: 'Operations Inbox', description: 'My work, approvals, alerts and activity' },
  { key: 'reports', label: 'Reports', description: 'Sales, receivables, stock and service reports' },
  { key: 'communication', label: 'Communication', description: 'Email, WhatsApp and customer communication history' },
  { key: 'whatsapp', label: 'WhatsApp', description: 'Embedded WhatsApp workspace, CRM contacts, reminders, AI assistant, templates and Cloud API' },
  { key: 'automation', label: 'Automations', description: 'Business triggers, conditions, actions and execution history' },
  { key: 'dataImport', label: 'Data Import', description: 'Securely map, validate and import previous business data' },
  { key: 'admin', label: 'Administration', description: 'Users, company settings and audit log' }
];

const appGroup = (module, entries) => entries.map(([key, label]) => ({ key, label, module }));
const APP_CATALOG = [
  ...appGroup('dashboard', [['dashboard','Dashboard'],['documents','Document Center'],['notifications','Notifications'],['ai/command-centre','AI Command Centre'],['my-plan','My Plan'],['apps','All Apps'],['onboarding','Get Started'],['my-backup','My Data Backup']]),
  ...appGroup('crm', [['crm/intelligence','Customer Intelligence'],['crm/automation','Sales Automation'],['crm/leads','Leads'],['crm/customers','Customers'],['crm/contacts','Contacts'],['crm/deals','Deals Pipeline'],['crm/tasks','Tasks & Follow-ups'],['crm/meetings','Meetings'],['crm/daily-work','Daily Work Centre'],['crm/late-payments','Late Payments']]),
  ...appGroup('sales', [['sales/recurring','Recurring & Payments'],['sales/quotations','Quotations'],['sales/ai-quote','AI Quote Draft'],['sales/documents','Sales Documents'],['sales/orders','Sales Orders'],['sales/invoices','GST Invoices'],['sales/receipts','Receipts'],['sales/credit-notes','Credit Notes'],['sales/visits','Sales Visits'],['sales/dispatches','Dispatch'],['sales/gate-passes','Gate Passes'],['sales/collections','Collections Centre'],['sales/b2b-commerce','B2B Commerce']]),
  ...appGroup('purchase', [['purchase/requisitions','Requisitions'],['purchase/rfqs','RFQs & Quotes'],['purchase/orders','Purchase Orders'],['purchase/grns','GRN / Receipts'],['purchase/suppliers','Suppliers'],['purchase/billing','Vendor Billing'],['purchase/matching','3-Way Match & Landed Cost']]),
  ...appGroup('inventory', [['inventory/products','Products'],['inventory/summary','Stock Summary'],['inventory/ledger','Stock Ledger'],['inventory/reservations','Reservations'],['inventory/price-lists','Price Lists'],['inventory/assets','Assets'],['inventory/damage-loss','Damage / Loss'],['inventory/quality','Quality & Traceability'],['inventory/warehouse-operations','Warehouse Operations']]),
  ...appGroup('manufacturing', [['manufacturing/planning','MRP & Work Centres'],['manufacturing/boms','BOMs'],['manufacturing/jobs','Job Orders']]),
  ...appGroup('service', [['service/dispatch','Dispatch & Knowledge'],['service/amc','AMC Contracts'],['service/tickets','Service Tickets'],['service/sla-control','SLA & Technician Control'],['service/vapt','VAPT Assessments']]),
  ...appGroup('finance', [['finance/accounts','Chart of Accounts'],['finance/journals','Journal Entries'],['finance/expenses','Expenses'],['finance/banking','Banking & Reconciliation'],['finance/production-controls','Finance Production Controls'],['finance/petty-cash','Petty Cash'],['finance/cost-centers','Cost Centres'],['finance/cheques','Cheque Status'],['finance/gst-dashboard','GST Dashboard'],['finance/pnl','Profit & Loss'],['finance/ledgers','Ledgers & Statements']]),
  ...appGroup('hr', [['hr/self-service','My Employee Desk'],['hr/employees','Employees'],['hr/attendance','Attendance'],['hr/payroll','Payroll & Payslips'],['hr/leaves','Leave Requests']]),
  ...appGroup('projects', [['projects/board','Projects & Work Orders']]),
  ...appGroup('operations', [['operations/inbox','Operations Inbox']]),
  ...appGroup('reports', [['reports/builder','Report Builder'],['reports/command','Reports Command Centre'],['reports/sales','Sales Report'],['reports/receivables','Receivables'],['reports/stock','Stock Report'],['reports/funnel','Lead Funnel'],['reports/service','Service Report']]),
  ...appGroup('communication', [['communication/governance','Consent & Segmentation'],['communication/email','Email Centre'],['communication/history','Communication History'],['communication/analytics','Delivery Analytics']]),
  ...appGroup('whatsapp', [['whatsapp/inbox','WhatsApp Workspace'],['whatsapp/web','Connection Centre'],['whatsapp/contacts','WhatsApp Contacts'],['whatsapp/reminders','Smart Reminders'],['whatsapp/templates','Message Templates'],['whatsapp/ai','AI WhatsApp Assistant'],['whatsapp/logs','Logs & Analytics'],['whatsapp/settings','Cloud API & Preferences']]),
  ...appGroup('automation', [['automation/builder','Automation Builder']]),
  ...appGroup('dataImport', [['data-package','Data Package Studio'],['data-import','Import Centre'],['client-documents','Client Documents']]),
  ...appGroup('admin', [['admin/api-hub','API & Integration Hub'],['admin/security','Security Centre'],['admin/hosting','Hosting & Domains'],['admin/subscription','Plan & Subscription'],['admin/subscription-manager','Subscription Manager'],['admin/platform','Platform Control'],['admin/localization','Global Localization'],['admin/users','Users & Roles'],['admin/approvals','Approval Center'],['admin/integrations','Live Integrations'],['admin/branches','Branches'],['admin/settings','Company Settings'],['admin/sequences','Numbering Series'],['admin/audit','Audit Log']])
];

const DASHBOARD_WIDGETS = [
  { key: 'crmOverview', label: 'CRM Overview', description: 'Open leads, pipeline value and weighted forecast', requiredModule: 'crm' },
  { key: 'receivables', label: 'Receivables', description: 'Outstanding and overdue customer balances', requiredModule: 'sales' },
  { key: 'followUps', label: 'Follow-ups', description: 'Due tasks and overdue follow-up list', requiredModule: 'crm' },
  { key: 'salesMonthly', label: 'Monthly Sales', description: 'Invoices and collections for the current month', requiredModule: 'sales' },
  { key: 'inventoryAlerts', label: 'Inventory Alerts', description: 'Low-stock count and reorder list', requiredModule: 'inventory' },
  { key: 'serviceLoad', label: 'Service Load', description: 'Open service-ticket workload', requiredModule: 'service' },
  { key: 'purchaseStatus', label: 'Purchase Status', description: 'Pending purchase-order count', requiredModule: 'purchase' },
  { key: 'salesTrend', label: 'Sales Trend Chart', description: 'Six-month invoiced-value chart', requiredModule: 'sales' },
  { key: 'leadFunnel', label: 'Lead Funnel Chart', description: 'Lead stage and conversion chart', requiredModule: 'crm' },
  { key: 'recentActivity', label: 'Recent Activity', description: 'Latest CRM activity timeline', requiredModule: 'crm' }
];

/* Role categories are secure defaults, not just labels.  A user may only see
 * apps relevant to their job even when their role needs limited read access to
 * the parent module. Explicit per-user switches can further reduce access or
 * grant an exception without changing the category for everyone else. */
const ROLE_APP_ALLOWLIST = {
  sales_exec: [
    'dashboard', 'apps', 'documents', 'notifications', 'crm/leads', 'crm/customers', 'crm/contacts', 'crm/deals',
    'crm/tasks', 'crm/meetings', 'crm/daily-work', 'sales/quotations', 'sales/ai-quote',
    'sales/documents', 'sales/orders', 'sales/invoices', 'sales/receipts', 'sales/visits',
    'inventory/products', 'inventory/summary', 'reports/sales', 'reports/funnel',
    'communication/email', 'communication/history',
    'whatsapp/inbox', 'whatsapp/web', 'whatsapp/contacts', 'whatsapp/reminders', 'whatsapp/templates', 'whatsapp/ai', 'whatsapp/logs'
  ],
  purchase_manager: [
    'dashboard', 'apps', 'documents', 'notifications', 'purchase/requisitions', 'purchase/rfqs', 'purchase/orders',
    'purchase/grns', 'purchase/suppliers', 'purchase/billing', 'purchase/matching',
    'inventory/products', 'inventory/summary', 'inventory/ledger', 'inventory/quality',
    'reports/stock',
    'whatsapp/inbox', 'whatsapp/web', 'whatsapp/contacts', 'whatsapp/reminders', 'whatsapp/ai', 'whatsapp/logs'
  ],
  store_manager: [
    'dashboard', 'apps', 'documents', 'notifications', 'inventory/products', 'inventory/summary', 'inventory/ledger',
    'inventory/reservations', 'inventory/assets', 'inventory/damage-loss', 'inventory/quality',
    'inventory/warehouse-operations', 'purchase/orders', 'purchase/grns',
    'manufacturing/jobs', 'reports/stock',
    'whatsapp/inbox', 'whatsapp/web', 'whatsapp/contacts', 'whatsapp/reminders', 'whatsapp/ai', 'whatsapp/logs'
  ],
  production_manager: [
    'dashboard', 'apps', 'documents', 'notifications', 'manufacturing/planning', 'manufacturing/boms',
    'manufacturing/jobs', 'inventory/products', 'inventory/summary', 'inventory/ledger',
    'inventory/reservations', 'reports/stock',
    'whatsapp/inbox', 'whatsapp/web', 'whatsapp/contacts', 'whatsapp/reminders', 'whatsapp/ai', 'whatsapp/logs'
  ],
  accountant: [
    'dashboard', 'apps', 'documents', 'notifications', 'finance/accounts', 'finance/journals', 'finance/expenses',
    'finance/banking', 'finance/production-controls', 'finance/petty-cash',
    'finance/cost-centers', 'finance/cheques', 'finance/gst-dashboard', 'finance/pnl',
    'finance/ledgers', 'sales/invoices', 'sales/receipts', 'sales/credit-notes',
    'sales/collections', 'purchase/billing', 'purchase/matching', 'hr/payroll',
    'hr/leaves', 'reports/builder', 'reports/command', 'reports/sales',
    'reports/receivables', 'data-package', 'data-import', 'client-documents',
    'communication/email', 'communication/history',
    'whatsapp/inbox', 'whatsapp/web', 'whatsapp/contacts', 'whatsapp/reminders', 'whatsapp/templates', 'whatsapp/ai', 'whatsapp/logs', 'whatsapp/settings'
  ],
  service_manager: [
    'dashboard', 'apps', 'documents', 'notifications', 'service/dispatch', 'service/amc', 'service/tickets',
    'service/sla-control', 'service/vapt', 'crm/customers', 'crm/contacts', 'crm/tasks',
    'inventory/products', 'inventory/summary', 'inventory/assets', 'projects/board',
    'operations/inbox', 'reports/service', 'communication/email', 'communication/history',
    'whatsapp/inbox', 'whatsapp/web', 'whatsapp/contacts', 'whatsapp/reminders', 'whatsapp/templates', 'whatsapp/ai', 'whatsapp/logs', 'whatsapp/settings'
  ],
  engineer: [
    'dashboard', 'apps', 'documents', 'notifications', 'ai/command-centre', 'service/dispatch', 'service/tickets', 'service/sla-control', 'service/vapt',
    'inventory/products', 'inventory/summary', 'inventory/assets', 'projects/board',
    'operations/inbox',
    'whatsapp/inbox', 'whatsapp/web', 'whatsapp/contacts', 'whatsapp/reminders', 'whatsapp/ai', 'whatsapp/logs'
  ],
  employee: [
    'dashboard', 'documents', 'notifications', 'hr/self-service', 'crm/tasks', 'projects/board', 'operations/inbox',
    'whatsapp/inbox', 'whatsapp/web', 'whatsapp/contacts', 'whatsapp/reminders', 'whatsapp/ai'
  ]
};

const ROLE_WIDGET_ALLOWLIST = {
  sales_exec: ['crmOverview', 'followUps', 'salesMonthly', 'salesTrend', 'leadFunnel', 'recentActivity'],
  purchase_manager: ['inventoryAlerts', 'purchaseStatus'],
  store_manager: ['inventoryAlerts', 'purchaseStatus'],
  production_manager: ['inventoryAlerts'],
  accountant: ['receivables', 'salesMonthly', 'purchaseStatus', 'salesTrend'],
  service_manager: ['followUps', 'inventoryAlerts', 'serviceLoad', 'recentActivity'],
  engineer: ['serviceLoad'],
  employee: []
};

function can(subject, module, action) {
  const role = typeof subject === 'string' ? subject : subject && subject.role;
  const overrides = typeof subject === 'object' && subject ? (subject.moduleAccess || {}) : {};
  // Platform Super Admin access cannot be reduced by per-user switches.
  if (role === 'super_admin') return true;
  if (overrides[module] === false) return false;
  if (module === 'dashboard') return overrides[module] !== false;
  if (overrides[module] === true && action === 'view') return true;
  if (role === 'admin') return true;
  const m = ROLE_PERMS[role];
  if (!m) return false;
  if (m['*'] && (m['*'].includes('*') || m['*'].includes(action))) return true;
  const acts = m[module];
  if (!acts) return false;
  return acts.includes('*') || acts.includes(action);
}
function permsForRole(role) {
  if (role === 'super_admin' || role === 'admin') return { '*': ['*'] };
  return ROLE_PERMS[role] || {};
}

function effectiveAccess(user) {
  return Object.fromEntries(MODULES.map(m => [m.key, can(user, m.key, 'view')]));
}

function canUseApp(user, key) {
  const app = APP_CATALOG.find(item => item.key === key);
  if (!app) return true;
  if (!can(user, app.module, 'view')) return false;
  if (user && user.role === 'super_admin') return true;
  if (user && user.appAccess && typeof user.appAccess[key] === 'boolean') return user.appAccess[key];
  const roleApps = user && ROLE_APP_ALLOWLIST[user.role];
  return !roleApps || roleApps.includes(key);
}

function effectiveAppAccess(user) {
  return Object.fromEntries(APP_CATALOG.map(app => [app.key, canUseApp(user, app.key)]));
}

function canSeeDashboardWidget(user, key) {
  const widget = DASHBOARD_WIDGETS.find(item => item.key === key);
  if (!widget || !can(user, 'dashboard', 'view') || !can(user, widget.requiredModule, 'view')) return false;
  if (user && user.role === 'super_admin') return true;
  if (user && user.dashboardWidgets && typeof user.dashboardWidgets[key] === 'boolean') return user.dashboardWidgets[key];
  const roleWidgets = user && ROLE_WIDGET_ALLOWLIST[user.role];
  return !roleWidgets || roleWidgets.includes(key);
}

function effectiveDashboardWidgets(user) {
  return Object.fromEntries(DASHBOARD_WIDGETS.map(widget => [widget.key, canSeeDashboardWidget(user, widget.key)]));
}

module.exports = {
  r2, fyOf, SEQ_PREFIX, nextNumber, peekNumber, computeDoc, audit, notify,
  INDIAN_STATES, normStateCode, stateName, stateLabel, isUtWithoutLegislature, amountInWords,
  NOTIFICATION_CATEGORIES, notificationPrefsFor, notificationPrefDisabled,
  postStock, stockBalance, ROLE_PERMS, MODULES, APP_CATALOG, DASHBOARD_WIDGETS, can,
  permsForRole, effectiveAccess, canUseApp, effectiveAppAccess, canSeeDashboardWidget, effectiveDashboardWidgets,
  ROLE_APP_ALLOWLIST, ROLE_WIDGET_ALLOWLIST
};
