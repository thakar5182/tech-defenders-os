/**
 * Admin routes: user management (invite/create, activate/deactivate,
 * role assignment, temp-password reset), document numbering sequences,
 * company settings, HR (employees + leave) and the audit log.
 */
'use strict';
const express = require('express');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const store = require('../../db/store');
const {
  requireAuth, requirePerm, requireSuperAdmin, safeUser,
  signToken, sessionCookieOptions
} = require('../middleware');
const {
  audit, notify, MODULES, APP_CATALOG, DASHBOARD_WIDGETS, effectiveAccess,
  effectiveAppAccess, effectiveDashboardWidgets, stockBalance, r2, can
} = require('../util');
const loc = require('../localization');

const router = express.Router();
router.use(requireAuth);

const STANDARD_ROLES = ['sales_manager', 'sales_exec', 'purchase_manager', 'store_manager',
  'production_manager', 'accountant', 'service_manager', 'engineer', 'employee', 'viewer'];
const SUPER_ADMIN_ASSIGNABLE_ROLES = ['admin', ...STANDARD_ROLES];
const clean = (value, max = 300) => String(value == null ? '' : value).trim().slice(0, max);

function assignableRoles(actor) {
  return actor.role === 'super_admin' ? SUPER_ADMIN_ASSIGNABLE_ROLES : STANDARD_ROLES;
}

function managementError(actor, target) {
  if (target.role === 'super_admin') return 'Super Admin accounts are platform-protected';
  if (target.role === 'admin' && actor.role !== 'super_admin') return 'Only a Super Admin can control an administrator';
  return null;
}

function activeAdmins(orgId, excludingId) {
  return store.find('users', user => user.orgId === orgId && user.id !== excludingId &&
    user.role === 'admin' && user.active && !user.deletedAt && (user.moduleAccess || {}).admin !== false);
}

function nextEmployeeCode(orgId) {
  const highest = store.find('employees', row => row.orgId === orgId).reduce((max, row) => {
    const value = Number(String(row.empCode || '').match(/(\d+)$/)?.[1] || 0);
    return Math.max(max, value);
  }, 0);
  return 'EMP-' + String(highest + 1).padStart(3, '0');
}

function linkWorkforceProfile(user, input = {}) {
  if (!['employee', 'engineer'].includes(user.role)) return null;
  const email = clean(user.email, 200).toLowerCase();
  let employee = store.findOne('employees', row => row.orgId === user.orgId &&
    (row.userId === user.id || (email && clean(row.email, 200).toLowerCase() === email)));
  const patch = {
    userId: user.id,
    name: clean(input.name || user.name, 120),
    email,
    phone: clean(input.phone !== undefined ? input.phone : user.phone, 30),
    department: clean(input.department !== undefined ? input.department : employee?.department, 100),
    designation: clean(input.designation !== undefined ? input.designation : employee?.designation, 100),
    managerEmployeeId: clean(input.managerEmployeeId !== undefined ? input.managerEmployeeId : employee?.managerEmployeeId, 80) || null,
    joinDate: /^\d{4}-\d{2}-\d{2}$/.test(String(input.joinDate || '')) ? input.joinDate : (employee?.joinDate || new Date().toISOString().slice(0, 10)),
    status: employee?.status || 'active',
    loginActive: user.active !== false
  };
  if (patch.managerEmployeeId && !store.findOne('employees', row => row.id === patch.managerEmployeeId && row.orgId === user.orgId)) patch.managerEmployeeId = null;
  employee = employee ? store.update('employees', employee.id, patch) : store.insert('employees', { orgId: user.orgId, empCode: nextEmployeeCode(user.orgId), ...patch });
  if (user.employeeId !== employee.id) store.update('users', user.id, { employeeId: employee.id });
  return employee;
}

function workforceOptions(orgId) {
  return {
    departments: store.find('departments', row => row.orgId === orgId && row.active !== false).map(row => ({ id: row.id, name: row.name })),
    designations: store.find('designations', row => row.orgId === orgId && row.active !== false).map(row => ({ id: row.id, name: row.name, departmentId: row.departmentId || null })),
    managers: store.find('employees', row => row.orgId === orgId && row.status !== 'inactive').map(row => ({ id: row.id, name: row.name, designation: row.designation || '' }))
  };
}

function globalUserView(user) {
  const org = store.byId('organizations', user.orgId);
  return {
    ...safeUser(user),
    organization: org ? { id: org.id, name: org.name, legalName: org.legalName || '', email: org.email || '' } : null,
    effectiveAccess: effectiveAccess(user),
    effectiveAppAccess: effectiveAppAccess(user),
    effectiveDashboardWidgets: effectiveDashboardWidgets(user)
  };
}

function findGlobalTarget(id) {
  return store.findOne('users', user => user.id === id && !user.deletedAt);
}

function deleteUserRecord(target, actorUserId) {
  const previousEmail = target.email;
  store.update('users', target.id, {
    active: false,
    deletedAt: new Date().toISOString(),
    email: 'deleted+' + target.id + '@invalid.local',
    name: 'Deleted user',
    phone: '',
    passwordHash: bcrypt.hashSync(crypto.randomBytes(32).toString('hex'), 10),
    tokenVersion: (target.tokenVersion || 0) + 1
  });
  const employee = store.findOne('employees', row => row.orgId === target.orgId && (row.userId === target.id || row.id === target.employeeId));
  if (employee) store.update('employees', employee.id, { loginActive: false });
  audit(target.orgId, actorUserId, 'delete', 'user', target.id, { previousEmail });
}

function dashboardPreview(target) {
  const orgId = target.orgId;
  const enabled = effectiveDashboardWidgets(target);
  const today = new Date().toISOString().slice(0, 10);
  const month = today.slice(0, 7);
  const leads = store.find('leads', item => item.orgId === orgId);
  const deals = store.find('deals', item => item.orgId === orgId);
  const tasks = store.find('tasks', item => item.orgId === orgId && item.status === 'open');
  const invoices = store.find('invoices', item => item.orgId === orgId && !['cancelled', 'credited'].includes(item.status));
  const receipts = store.find('receipts', item => item.orgId === orgId);
  const products = store.find('products', item => item.orgId === orgId && item.type !== 'service');
  const tickets = store.find('tickets', item => item.orgId === orgId);
  const purchaseOrders = store.find('purchaseOrders', item => item.orgId === orgId);
  const lowStock = products.filter(product => stockBalance(orgId, product.id) <= (Number(product.minStock) || 0));
  const outstanding = r2(invoices.reduce((sum, invoice) =>
    sum + Math.max(0, (Number(invoice.totals && invoice.totals.grandTotal) || 0) - (Number(invoice.paidAmount) || 0)), 0));
  const summaries = {
    crmOverview: { primary: leads.filter(lead => !['converted', 'lost'].includes(lead.status)).length, secondary: deals.length + ' total deals' },
    receivables: { primary: outstanding, secondary: 'outstanding receivable', format: 'money' },
    followUps: { primary: tasks.filter(task => task.dueDate && task.dueDate <= today).length, secondary: 'due or overdue tasks' },
    salesMonthly: {
      primary: invoices.filter(invoice => String(invoice.date || invoice.createdAt).slice(0, 7) === month).length,
      secondary: receipts.filter(receipt => String(receipt.date || receipt.createdAt).slice(0, 7) === month).length + ' receipts this month'
    },
    inventoryAlerts: { primary: lowStock.length, secondary: 'low-stock items' },
    serviceLoad: { primary: tickets.filter(ticket => !['resolved', 'closed'].includes(ticket.status)).length, secondary: 'open service tickets' },
    purchaseStatus: { primary: purchaseOrders.filter(order => ['draft', 'sent', 'partial'].includes(order.status)).length, secondary: 'pending purchase orders' },
    salesTrend: { primary: invoices.length, secondary: 'invoices feed the 6-month chart' },
    leadFunnel: { primary: leads.length, secondary: 'leads feed the funnel chart' },
    recentActivity: { primary: store.find('activities', item => item.orgId === orgId).length, secondary: 'CRM activity records' }
  };
  return DASHBOARD_WIDGETS.map(widget => ({
    ...widget,
    enabled: enabled[widget.key] === true,
    ...(summaries[widget.key] || { primary: 0, secondary: '' })
  }));
}

/* ================= PLATFORM CONTROL (SUPER ADMIN ONLY) ================= */
router.get('/organizations', requireSuperAdmin, (req, res) => {
  const count = (collection, orgId) => store.find(collection, item => item.orgId === orgId).length;
  const organizations = store.find('organizations')
    .map(org => ({
      ...org,
      counts: {
        users: count('users', org.id),
        customers: count('customers', org.id),
        invoices: count('invoices', org.id),
        products: count('products', org.id),
        tickets: count('tickets', org.id)
      }
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
  res.json({ organizations, activeOrgId: req.org.id });
});

/* Super Admin: Create a new country-configured organization */
router.post('/organizations', requireSuperAdmin, (req, res) => {
  const b = req.body || {};
  const name = clean(b.name, 160);
  const countryCode = String(b.countryCode || '').trim().toUpperCase();
  if (!name) return res.status(400).json({ error: 'Organization name is required' });
  const country = loc.getCountry(countryCode);
  if (!country) return res.status(400).json({ error: 'Valid ISO 3166-1 country code is required' });

  const currencyCode = String(b.currencyCode || country.defaultCurrency).trim().toUpperCase();
  if (!loc.isValidCurrency(currencyCode)) return res.status(400).json({ error: 'Valid ISO 4217 currency code is required' });

  const lang = loc.getLanguage(b.languageCode || country.defaultLanguage);
  const comp = loc.getComplianceModule(country.code);
  const timezone = clean(b.timezone || country.defaultTimezone, 80);

  let phoneNormalized = '';
  let phoneMeta = null;
  if (b.phone) {
    const pv = loc.parseAndValidatePhone(b.phone, country.code, b.phoneExtension);
    if (!pv.valid) return res.status(400).json({ error: pv.error });
    phoneNormalized = pv.e164;
    phoneMeta = pv;
  }

  const postalCode = clean(b.postalCode || b.address?.postalCode || b.address?.pincode || '', 30);
  if (postalCode && country.address.postalPattern) {
    const postalCheck = loc.validatePostalCode(country.code, postalCode);
    if (!postalCheck.valid) return res.status(400).json({ error: postalCheck.reason });
  }

  const fyStartMonth = Number(b.fiscalYearStartMonth || country.address.fiscalYearStartMonth || 1);
  const fyYear = new Date().getMonth() + 1 >= fyStartMonth ? new Date().getFullYear() : new Date().getFullYear() - 1;
  const financialYearStart = /^\d{4}-\d{2}-\d{2}$/.test(String(b.financialYearStart || ''))
    ? String(b.financialYearStart)
    : `${fyYear}-${String(fyStartMonth).padStart(2, '0')}-01`;

  const regStatus = clean(b.taxRegistrationStatus || 'not_registered', 40);
  const org = store.insert('organizations', {
    name,
    legalName: clean(b.legalName || name, 180),
    businessType: clean(b.businessType || 'company', 80),
    registrationType: clean(b.registrationType || '', 80),
    registrationNumber: clean(b.registrationNumber || '', 80),
    countryCode: country.code,
    countryName: country.name,
    currency: currencyCode,
    currencyCode,
    languageCode: lang.code,
    timezone,
    dateFormat: clean(b.dateFormat || country.address.dateFormat, 24),
    numberFormat: clean(b.numberFormat || country.address.numberLocale, 24),
    taxJurisdiction: comp.jurisdiction,
    email: clean(b.email || '', 180).toLowerCase(),
    phone: phoneNormalized,
    phoneMeta,
    address: {
      line1: clean(b.addressLine1 || b.address?.line1 || '', 200),
      line2: clean(b.addressLine2 || b.address?.line2 || '', 200),
      city: clean(b.city || b.address?.city || '', 100),
      state: clean(b.region || b.state || b.address?.state || '', 100),
      region: clean(b.region || b.state || b.address?.region || '', 100),
      postalCode,
      pincode: postalCode,
      country: country.code
    },
    stateCode: clean(b.stateCode || b.regionCode || '', 16),
    gstin: country.code === 'IN' ? clean(b.taxIds?.gstin || b.gstin || '', 20).toUpperCase() : '',
    pan: country.code === 'IN' ? clean(b.taxIds?.pan || b.pan || '', 16).toUpperCase() : '',
    taxIds: (b.taxIds && typeof b.taxIds === 'object' && !Array.isArray(b.taxIds)) ? b.taxIds : {},
    addressConfiguration: country.address,
    phoneConfiguration: { defaultCountry: country.code, callingCode: country.callingCode },
    fiscalYearConfiguration: { startMonth: fyStartMonth },
    complianceConfiguration: {
      registrationStatus: regStatus,
      taxExempt: b.taxExempt === true || regStatus === 'exempt',
      taxSystem: comp.taxSystem,
      taxLabel: comp.taxLabel,
      verificationStatus: comp.verificationStatus,
      sourceUrl: comp.sourceUrl,
      lastVerifiedDate: comp.lastVerifiedDate,
      reviewedBySuperAdmin: b.reviewedAndApproved === true,
      reviewedAt: b.reviewedAndApproved === true ? new Date().toISOString() : null
    },
    financialYearStart,
    taxMode: 'exclusive',
    allowNegativeStock: false
  });

  // Seed default numbering series for the new organization
  for (const type of [
    'quotation', 'salesOrder', 'invoice', 'receipt', 'creditNote',
    'requisition', 'rfq', 'purchaseOrder', 'grn', 'jobOrder',
    'ticket', 'amc', 'journal', 'expense', 'proforma', 'deliveryChallan',
    'debitNote', 'purchaseInvoice', 'purchaseReturn', 'supplierPayment',
    'reservation', 'approval', 'bankTransaction'
  ]) {
    store.insert('sequences', { orgId: org.id, type, nextNumber: 1 });
  }

  // Seed country-aware chart of accounts (localized tax account label)
  const inputTaxLabel = country.code === 'IN' ? 'GST Input Credit' : `${comp.taxLabel} Input / Receivable`;
  const outputTaxLabel = country.code === 'IN' ? 'GST Output Payable' : `${comp.taxLabel} Output Payable`;
  const coa = [
    ['1000', 'Cash in Hand', 'asset'], ['1010', 'Bank Account', 'asset'],
    ['1100', 'Accounts Receivable', 'asset'], ['1200', 'Inventory', 'asset'],
    ['1300', inputTaxLabel, 'asset'],
    ['2000', 'Accounts Payable', 'liability'], ['2100', outputTaxLabel, 'liability'],
    ['3000', 'Owner Capital', 'equity'], ['3100', 'Retained Earnings', 'equity'],
    ['4000', 'Sales Revenue', 'income'], ['4100', 'Service Revenue', 'income'],
    ['4200', 'AMC Revenue', 'income'],
    ['5000', 'Cost of Goods Sold', 'expense'], ['5100', 'Salaries', 'expense'],
    ['5200', 'Rent', 'expense'], ['5300', 'Utilities', 'expense'],
    ['5400', 'Marketing', 'expense'], ['5500', 'Travel', 'expense'],
    ['5600', 'Office Supplies', 'expense'], ['5700', 'Purchases', 'expense']
  ];
  for (const [code, label, type] of coa) store.insert('accounts', { orgId: org.id, code, name: label, type });

  store.insert('countryConfigHistory', {
    orgId: org.id,
    scope: 'organization',
    actorUserId: req.user.id,
    actorEmail: req.user.email,
    summary: `Created organization "${org.name}" configured for ${country.name} (${country.code}) / ${currencyCode}`,
    changes: { countryCode: country.code, currencyCode, languageCode: lang.code, timezone, taxSystem: comp.taxSystem }
  });
  audit(org.id, req.user.id, 'create', 'organization', org.id, { name: org.name, countryCode: country.code, currencyCode });
  res.status(201).json({ org, localization: loc.resolveOrgLocalization(org) });
});

router.post('/switch-organization', requireSuperAdmin, (req, res) => {
  const org = store.byId('organizations', req.body && req.body.orgId);
  if (!org) return res.status(404).json({ error: 'Organization not found' });
  const storedUser = store.byId('users', req.user.id);
  if (!storedUser || storedUser.role !== 'super_admin') return res.status(403).json({ error: 'Super Admin access required' });
  res.cookie('td_token', signToken(storedUser, org.id, req.authSession?.id), sessionCookieOptions());
  audit(org.id, req.user.id, 'workspace_switch', 'organization', org.id, { organization: org.name });
  res.json({ message: 'Active organization changed', org });
});

/* Global account index: always reads every organization, independent of active workspace. */
router.get('/global/users', requireSuperAdmin, (req, res) => {
  const users = store.find('users', user => !user.deletedAt)
    .map(globalUserView)
    .sort((a, b) => {
      const orgCompare = String(a.organization && a.organization.name).localeCompare(String(b.organization && b.organization.name));
      return orgCompare || a.name.localeCompare(b.name);
    });
  const organizations = store.find('organizations')
    .map(org => ({ id: org.id, name: org.name, legalName: org.legalName || '' }))
    .sort((a, b) => a.name.localeCompare(b.name));
  res.json({
    users,
    roles: SUPER_ADMIN_ASSIGNABLE_ROLES,
    modules: MODULES,
    apps: APP_CATALOG,
    dashboardWidgets: DASHBOARD_WIDGETS,
    organizations
  });
});

router.post('/global/users', requireSuperAdmin, (req, res) => {
  const body = req.body || {};
  const org = store.byId('organizations', body.orgId);
  if (!org) return res.status(400).json({ error: 'Valid organization is required' });
  if (!body.name || !body.email || !body.role) return res.status(400).json({ error: 'Name, email and role are required' });
  if (!SUPER_ADMIN_ASSIGNABLE_ROLES.includes(body.role)) return res.status(400).json({ error: 'Invalid role' });
  const email = String(body.email).trim().toLowerCase();
  if (store.findOne('users', user => user.email === email)) return res.status(409).json({ error: 'Email already in use' });
  const tempPassword = 'Td@' + crypto.randomBytes(4).toString('hex');
  let user = store.insert('users', {
    orgId: org.id,
    name: body.name,
    email,
    passwordHash: bcrypt.hashSync(tempPassword, 10),
    role: body.role,
    phone: body.phone || '',
    active: true,
    tokenVersion: 0,
    moduleAccess: {},
    dashboardWidgets: {},
    mustChangePassword: true
  });
  const employee = linkWorkforceProfile(user, body);
  if (employee) user = store.byId('users', user.id);
  audit(org.id, req.user.id, 'global_create', 'user', user.id, { email, role: body.role });
  res.json({ user: globalUserView(user), employee, tempPassword });
});

router.patch('/global/users/:id', requireSuperAdmin, (req, res) => {
  const target = findGlobalTarget(req.params.id);
  if (!target) return res.status(404).json({ error: 'User not found' });
  if (target.id === req.user.id || target.role === 'super_admin') return res.status(403).json({ error: 'Super Admin accounts are platform-protected' });
  const patch = {};
  if (req.body.name) patch.name = req.body.name;
  if (req.body.phone !== undefined) patch.phone = req.body.phone;
  if (typeof req.body.active === 'boolean') patch.active = req.body.active;
  if (req.body.role) {
    if (!SUPER_ADMIN_ASSIGNABLE_ROLES.includes(req.body.role)) return res.status(400).json({ error: 'Invalid role' });
    patch.role = req.body.role;
    if (req.body.role !== target.role) {
      patch.moduleAccess = {};
      patch.appAccess = {};
      patch.dashboardWidgets = {};
    }
  }
  if (Object.keys(patch).length === 0) return res.status(400).json({ error: 'No supported changes supplied' });
  patch.tokenVersion = (target.tokenVersion || 0) + 1;
  const updated = store.update('users', target.id, patch);
  const employee = linkWorkforceProfile(updated, req.body || {});
  const linkedEmployee = store.findOne('employees', row => row.orgId === target.orgId && (row.userId === target.id || row.id === updated.employeeId));
  if (linkedEmployee && typeof req.body.active === 'boolean') store.update('employees', linkedEmployee.id, { loginActive: req.body.active });
  audit(target.orgId, req.user.id, 'global_update', 'user', target.id, { role: patch.role, active: patch.active });
  res.json({ user: globalUserView(store.byId('users', updated.id)), employee });
});

router.patch('/global/users/:id/password', requireSuperAdmin, (req, res) => {
  const target = findGlobalTarget(req.params.id);
  if (!target) return res.status(404).json({ error: 'User not found' });
  if (target.id === req.user.id || target.role === 'super_admin') return res.status(403).json({ error: 'Super Admin accounts are platform-protected' });
  const newPassword = String((req.body && req.body.newPassword) || '');
  if (newPassword.length < 8) return res.status(400).json({ error: 'New password must be at least 8 characters' });
  const updated = store.update('users', target.id, {
    passwordHash: bcrypt.hashSync(newPassword, 10),
    mustChangePassword: req.body.mustChangePassword !== false,
    resetToken: null,
    resetTokenHash: null,
    resetTokenAt: null,
    tokenVersion: (target.tokenVersion || 0) + 1
  });
  audit(target.orgId, req.user.id, 'global_password_change', 'user', target.id, { targetRole: target.role });
  res.json({ message: 'Password changed and existing sessions revoked', user: globalUserView(updated) });
});

router.patch('/global/users/:id/access', requireSuperAdmin, (req, res) => {
  const target = findGlobalTarget(req.params.id);
  if (!target) return res.status(404).json({ error: 'User not found' });
  if (target.id === req.user.id || target.role === 'super_admin') return res.status(403).json({ error: 'Super Admin accounts are platform-protected' });
  const nextModules = { ...(target.moduleAccess || {}) };
  const nextApps = { ...(target.appAccess || {}) };
  const nextWidgets = { ...(target.dashboardWidgets || {}) };
  const incomingModules = req.body && req.body.moduleAccess;
  const incomingApps = req.body && req.body.appAccess;
  const incomingWidgets = req.body && req.body.dashboardWidgets;
  if ((!incomingModules || typeof incomingModules !== 'object' || Array.isArray(incomingModules)) &&
      (!incomingApps || typeof incomingApps !== 'object' || Array.isArray(incomingApps)) &&
      (!incomingWidgets || typeof incomingWidgets !== 'object' || Array.isArray(incomingWidgets))) {
    return res.status(400).json({ error: 'moduleAccess, appAccess or dashboardWidgets object is required' });
  }
  if (incomingApps && typeof incomingApps === 'object' && !Array.isArray(incomingApps)) {
    for (const app of APP_CATALOG) if (typeof incomingApps[app.key] === 'boolean') nextApps[app.key] = incomingApps[app.key];
  }
  if (incomingModules && typeof incomingModules === 'object' && !Array.isArray(incomingModules)) {
    for (const module of MODULES) if (typeof incomingModules[module.key] === 'boolean') nextModules[module.key] = incomingModules[module.key];
  }
  if (incomingWidgets && typeof incomingWidgets === 'object' && !Array.isArray(incomingWidgets)) {
    for (const widget of DASHBOARD_WIDGETS) if (typeof incomingWidgets[widget.key] === 'boolean') nextWidgets[widget.key] = incomingWidgets[widget.key];
  }
  const updated = store.update('users', target.id, {
    moduleAccess: nextModules,
    appAccess: nextApps,
    dashboardWidgets: nextWidgets,
    tokenVersion: (target.tokenVersion || 0) + 1
  });
  audit(target.orgId, req.user.id, 'global_dashboard_access_update', 'user', target.id, {
    moduleAccess: nextModules,
    appAccess: nextApps,
    dashboardWidgets: nextWidgets
  });
  res.json({
    user: globalUserView(updated),
    effectiveAccess: effectiveAccess(updated),
    effectiveAppAccess: effectiveAppAccess(updated),
    effectiveDashboardWidgets: effectiveDashboardWidgets(updated)
  });
});

router.get('/global/users/:id/dashboard-preview', requireSuperAdmin, (req, res) => {
  const target = findGlobalTarget(req.params.id);
  if (!target) return res.status(404).json({ error: 'User not found' });
  const org = store.byId('organizations', target.orgId);
  res.json({
    user: globalUserView(target),
    organization: org ? { id: org.id, name: org.name } : null,
    widgets: dashboardPreview(target)
  });
});

router.delete('/global/users/:id', requireSuperAdmin, (req, res) => {
  const target = findGlobalTarget(req.params.id);
  if (!target) return res.status(404).json({ error: 'User not found' });
  if (target.id === req.user.id || target.role === 'super_admin') return res.status(403).json({ error: 'Super Admin accounts are platform-protected' });
  deleteUserRecord(target, req.user.id);
  res.json({ message: 'Account deleted, anonymized and all sessions revoked' });
});

/* ================= USERS ================= */
router.get('/users', requirePerm('admin', 'view'), (req, res) => {
  const users = store.find('users', u => u.orgId === req.org.id && !u.deletedAt)
    .map(user => {
      const employee = store.findOne('employees', row => row.orgId === req.org.id && (row.userId === user.id || row.id === user.employeeId));
      return { ...safeUser(user), employeeProfile: employee || null };
    });
  res.json({ users, roles: assignableRoles(req.user), canControlAdmins: req.user.role === 'super_admin', workforceOptions: workforceOptions(req.org.id) });
});

router.post('/users', requirePerm('admin', 'create'), (req, res) => {
  const b = req.body || {};
  if (!b.name || !b.email || !b.role) return res.status(400).json({ error: 'Name, email and role are required' });
  if (!assignableRoles(req.user).includes(b.role)) return res.status(403).json({ error: 'You cannot assign this role' });
  const email = String(b.email).trim().toLowerCase();
  if (store.findOne('users', u => u.email === email)) return res.status(409).json({ error: 'Email already in use' });
  /* generate a one-time temporary password; admin must share it securely */
  const tempPassword = 'Td@' + crypto.randomBytes(4).toString('hex');
  let user = store.insert('users', {
    orgId: req.org.id, name: b.name, email,
    passwordHash: bcrypt.hashSync(tempPassword, 10),
    role: b.role, phone: b.phone || '',
    active: true, tokenVersion: 0,
    moduleAccess: {},
    dashboardWidgets: {},
    mustChangePassword: true
  });
  const employee = linkWorkforceProfile(user, b);
  if (employee) user = store.byId('users', user.id);
  audit(req.org.id, req.user.id, 'create', 'user', user.id, { email, role: b.role });
  notify(req.org.id, { title: 'New team member added', body: `${b.name} joined as ${b.role}`, type: 'info' });
  res.json({ user: safeUser(user), employee, tempPassword });
});

router.patch('/users/:id', requirePerm('admin', 'edit'), (req, res) => {
  const target = store.findOne('users', u => u.id === req.params.id && u.orgId === req.org.id);
  if (!target) return res.status(404).json({ error: 'User not found' });
  if (target.id === req.user.id) return res.status(400).json({ error: 'Use My Account to update your own profile or password' });
  const targetError = managementError(req.user, target);
  if (targetError) return res.status(403).json({ error: targetError });

  /* protect the last active owner/admin from demotion or deactivation */
  const wouldLoseLastAdmin =
    target.role === 'admin' &&
    ((req.body.role && req.body.role !== 'admin') || req.body.active === false) &&
    req.user.role !== 'super_admin' &&
    activeAdmins(req.org.id, target.id).length === 0;
  if (wouldLoseLastAdmin) return res.status(400).json({ error: 'Cannot remove or deactivate the last administrator' });

  const patch = {};
  if (req.body.name) patch.name = req.body.name;
  if (req.body.phone !== undefined) patch.phone = req.body.phone;
  if (req.body.role) {
    if (!assignableRoles(req.user).includes(req.body.role)) return res.status(403).json({ error: 'You cannot assign this role' });
    patch.role = req.body.role;
    if (req.body.role !== target.role) {
      patch.moduleAccess = {};
      patch.appAccess = {};
      patch.dashboardWidgets = {};
    }
  }
  if (typeof req.body.active === 'boolean') patch.active = req.body.active;
  if (req.body.resetPassword) {
    const tempPassword = 'Td@' + crypto.randomBytes(4).toString('hex');
    patch.passwordHash = bcrypt.hashSync(tempPassword, 10);
    patch.mustChangePassword = true;
    patch.resetToken = null;
    patch.resetTokenHash = null;
    patch.resetTokenAt = null;
    patch.tokenVersion = (target.tokenVersion || 0) + 1; // revoke sessions
    patch._generatedTempPassword = tempPassword;
  }
  const generatedTempPassword = patch._generatedTempPassword || null;
  delete patch._generatedTempPassword;
  const updated = store.update('users', target.id, patch);
  const employee = linkWorkforceProfile(updated, req.body || {});
  const linkedEmployee = store.findOne('employees', row => row.orgId === target.orgId && (row.userId === target.id || row.id === updated.employeeId));
  if (linkedEmployee && typeof req.body.active === 'boolean') store.update('employees', linkedEmployee.id, { loginActive: req.body.active });
  audit(req.org.id, req.user.id, 'update', 'user', target.id, {
    role: patch.role, active: patch.active, passwordReset: !!req.body.resetPassword
  });
  res.json({ user: safeUser(store.byId('users', updated.id)), employee, tempPassword: generatedTempPassword });
});

router.delete('/users/:id', requirePerm('admin', 'delete'), (req, res) => {
  const target = store.findOne('users', u => u.id === req.params.id && u.orgId === req.org.id && !u.deletedAt);
  if (!target) return res.status(404).json({ error: 'User not found' });
  if (target.id === req.user.id) return res.status(400).json({ error: 'You cannot delete your own account' });
  const targetError = managementError(req.user, target);
  if (targetError) return res.status(403).json({ error: targetError });
  if (target.role === 'admin' && req.user.role !== 'super_admin' && activeAdmins(req.org.id, target.id).length === 0) {
    return res.status(400).json({ error: 'Cannot delete the last administrator' });
  }
  const previousEmail = target.email;
  store.update('users', target.id, {
    active: false,
    deletedAt: new Date().toISOString(),
    email: `deleted+${target.id}@invalid.local`,
    name: 'Deleted user',
    phone: '',
    passwordHash: bcrypt.hashSync(crypto.randomBytes(32).toString('hex'), 10),
    tokenVersion: (target.tokenVersion || 0) + 1
  });
  const employee = store.findOne('employees', row => row.orgId === target.orgId && (row.userId === target.id || row.id === target.employeeId));
  if (employee) store.update('employees', employee.id, { loginActive: false });
  audit(req.org.id, req.user.id, 'delete', 'user', target.id, { previousEmail });
  res.json({ message: 'User deleted and existing sessions revoked' });
});

router.patch('/users/:id/password', requirePerm('admin', 'edit'), (req, res) => {
  const target = store.findOne('users', user => user.id === req.params.id && user.orgId === req.org.id && !user.deletedAt);
  if (!target) return res.status(404).json({ error: 'User not found' });
  if (target.id === req.user.id) return res.status(400).json({ error: 'Use My Account to change your own password' });
  const targetError = managementError(req.user, target);
  if (targetError) return res.status(403).json({ error: targetError });
  const newPassword = String((req.body && req.body.newPassword) || '');
  if (newPassword.length < 8) return res.status(400).json({ error: 'New password must be at least 8 characters' });
  const updated = store.update('users', target.id, {
    passwordHash: bcrypt.hashSync(newPassword, 10),
    mustChangePassword: req.body.mustChangePassword !== false,
    resetToken: null,
    resetTokenHash: null,
    resetTokenAt: null,
    tokenVersion: (target.tokenVersion || 0) + 1
  });
  audit(req.org.id, req.user.id, 'password_changed_by_admin', 'user', target.id, { targetRole: target.role });
  res.json({ message: 'Password changed and existing sessions revoked', user: safeUser(updated) });
});

/* ================= ACCOUNT ACCESS CONTROL ================= */
router.get('/access-control', requirePerm('admin', 'view'), (req, res) => {
  const users = store.find('users', u => u.orgId === req.org.id && !u.deletedAt)
    .sort((a, b) => a.name.localeCompare(b.name))
    .map(u => ({
      ...safeUser(u),
      effectiveAccess: effectiveAccess(u),
      effectiveAppAccess: effectiveAppAccess(u)
    }));
  res.json({ users, modules: MODULES, apps: APP_CATALOG });
});

router.patch('/users/:id/access', requirePerm('admin', 'edit'), (req, res) => {
  const target = store.findOne('users', u => u.id === req.params.id && u.orgId === req.org.id && !u.deletedAt);
  if (!target) return res.status(404).json({ error: 'User not found' });
  const targetError = managementError(req.user, target);
  if (targetError) return res.status(403).json({ error: targetError });
  const incoming = req.body && req.body.moduleAccess;
  const incomingApps = req.body && req.body.appAccess;
  if ((!incoming || typeof incoming !== 'object' || Array.isArray(incoming)) &&
      (!incomingApps || typeof incomingApps !== 'object' || Array.isArray(incomingApps))) {
    return res.status(400).json({ error: 'moduleAccess or appAccess object is required' });
  }
  const next = { ...(target.moduleAccess || {}) };
  const nextApps = { ...(target.appAccess || {}) };
  for (const { key } of MODULES) {
    if (incoming && typeof incoming[key] === 'boolean') next[key] = incoming[key];
  }
  if (incomingApps && typeof incomingApps === 'object' && !Array.isArray(incomingApps)) {
    for (const app of APP_CATALOG) if (typeof incomingApps[app.key] === 'boolean') nextApps[app.key] = incomingApps[app.key];
  }
  if (target.id === req.user.id && next.admin === false) {
    return res.status(400).json({ error: 'You cannot disable your own Administration access' });
  }
  if (target.role === 'admin' && next.admin === false && req.user.role !== 'super_admin') {
    if (!activeAdmins(req.org.id, target.id).length) return res.status(400).json({ error: 'At least one active administrator must retain Administration access' });
  }
  const updated = store.update('users', target.id, {
    moduleAccess: next,
    appAccess: nextApps,
    tokenVersion: target.id === req.user.id ? (target.tokenVersion || 0) : (target.tokenVersion || 0) + 1
  });
  audit(req.org.id, req.user.id, 'access_control_update', 'user', target.id, { moduleAccess: next, appAccess: nextApps });
  res.json({ user: safeUser(updated), effectiveAccess: effectiveAccess(updated), effectiveAppAccess: effectiveAppAccess(updated) });
});

/* ================= SEQUENCES ================= */
router.get('/sequences', requirePerm('admin', 'view'), (req, res) => {
  res.json({ sequences: store.find('sequences', s => s.orgId === req.org.id).sort((a, b) => a.type.localeCompare(b.type)) });
});
router.patch('/sequences/:id', requirePerm('admin', 'edit'), (req, res) => {
  const seq = store.findOne('sequences', s => s.id === req.params.id && s.orgId === req.org.id);
  if (!seq) return res.status(404).json({ error: 'Sequence not found' });
  const nextNumber = Number(req.body.nextNumber);
  if (!nextNumber || nextNumber < 1) return res.status(400).json({ error: 'Next number must be a positive integer' });
  const updated = store.update('sequences', seq.id, { nextNumber });
  audit(req.org.id, req.user.id, 'update', 'sequence', seq.id, { type: seq.type, nextNumber });
  res.json({ sequence: updated });
});

/* ================= COMPANY SETTINGS ================= */
router.patch('/settings', requirePerm('admin', 'edit'), (req, res) => {
  const allowed = [
    'name', 'legalName', 'tagline', 'gstin', 'pan', 'email', 'phone', 'website', 'stateCode',
    'financialYearStart', 'timezone', 'taxMode', 'allowNegativeStock', 'msmeNo',
    'bankName', 'bankAccountNo', 'bankIfsc', 'upiId', 'invoiceTerms', 'logoData', 'upiQrData',
    'countryCode', 'currencyCode', 'languageCode', 'dateFormat', 'numberFormat',
    'businessType', 'registrationType', 'registrationNumber', 'taxIds',
    'taxJurisdiction', 'addressConfiguration', 'phoneConfiguration',
    'fiscalYearConfiguration', 'complianceConfiguration'
  ];
  const org = store.byId('organizations', req.org.id);
  const patch = {};
  for (const k of allowed) if (k in req.body) patch[k] = req.body[k];

  if (patch.countryCode) {
    const c = loc.getCountry(patch.countryCode);
    if (!c) return res.status(400).json({ error: 'Invalid ISO 3166-1 country code' });
    patch.countryCode = c.code;
    patch.countryName = c.name;
    patch.addressConfiguration = patch.addressConfiguration || c.address;
    patch.phoneConfiguration = patch.phoneConfiguration || { defaultCountry: c.code, callingCode: c.callingCode };
  }
  if (patch.currencyCode) {
    const cur = String(patch.currencyCode).toUpperCase();
    if (!loc.isValidCurrency(cur)) return res.status(400).json({ error: 'Invalid ISO 4217 currency code' });
    patch.currencyCode = cur;
    patch.currency = cur;
  }
  if (patch.phone) {
    const pv = loc.parseAndValidatePhone(patch.phone, patch.countryCode || org.countryCode || 'IN', req.body.phoneExtension);
    if (pv.valid) { patch.phone = pv.e164; patch.phoneMeta = pv; }
  }
  if ('address' in req.body && typeof req.body.address === 'object') {
    patch.address = Object.assign({}, org.address, req.body.address);
  }

  // Historical records (invoices, quotations, journals) are NEVER mutated when org country/currency changes.
  const countryChanged = patch.countryCode && patch.countryCode !== org.countryCode;
  const currencyChanged = patch.currencyCode && patch.currencyCode !== (org.currencyCode || org.currency);
  const updated = store.update('organizations', org.id, patch);

  if (countryChanged || currencyChanged) {
    store.insert('countryConfigHistory', {
      orgId: org.id,
      scope: 'organization',
      actorUserId: req.user.id,
      actorEmail: req.user.email,
      summary: `Updated organization localization (${org.countryCode || 'unset'}/${org.currencyCode || org.currency || 'unset'} -> ${updated.countryCode}/${updated.currencyCode}). Historical transactions unchanged.`,
      changes: { fromCountry: org.countryCode || null, toCountry: updated.countryCode, fromCurrency: org.currencyCode || org.currency || null, toCurrency: updated.currencyCode }
    });
  }
  audit(req.org.id, req.user.id, 'update', 'settings', org.id, patch);
  res.json({
    org: updated,
    localization: loc.resolveOrgLocalization(updated),
    warning: (countryChanged || currencyChanged)
      ? 'Historical invoices, tax records, and transaction currencies were preserved unchanged.'
      : null
  });
});

/* ================= EMPLOYEES (HR) ================= */
router.get('/employees', requirePerm('hr', 'view'), (req, res) => {
  res.json({ employees: store.find('employees', e => e.orgId === req.org.id).sort((a, b) => a.name.localeCompare(b.name)) });
});
router.post('/employees', requirePerm('hr', 'create'), (req, res) => {
  const b = req.body || {};
  if (!b.name) return res.status(400).json({ error: 'Employee name is required' });
  const emp = store.insert('employees', {
    orgId: req.org.id,
    empCode: b.empCode || ('EMP-' + String(store.find('employees', e => e.orgId === req.org.id).length + 1).padStart(3, '0')),
    name: b.name, department: b.department || '', designation: b.designation || '',
    email: b.email || '', phone: b.phone || '',
    joinDate: b.joinDate || new Date().toISOString().slice(0, 10),
    status: 'active'
  });
  audit(req.org.id, req.user.id, 'create', 'employee', emp.id, { name: emp.name });
  res.json({ employee: emp });
});

/* ================= WORKFORCE LIFECYCLE =================
 * Extends the existing HR employee app. It deliberately does not introduce
 * a second HR module, employee master, permission model or notification stack.
 */
router.get('/workforce', requirePerm('hr', 'view'), (req, res) => {
  const scoped = name => store.find(name, row => row.orgId === req.org.id);
  res.json({
    departments: scoped('departments').sort((a, b) => a.name.localeCompare(b.name)),
    designations: scoped('designations').sort((a, b) => a.name.localeCompare(b.name)),
    holidays: scoped('holidays').sort((a, b) => String(a.date).localeCompare(String(b.date))),
    jobOpenings: scoped('jobOpenings').sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))),
    candidates: scoped('candidates').sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))),
    performanceReviews: scoped('performanceReviews').sort((a, b) => String(b.reviewDate).localeCompare(String(a.reviewDate))),
    trainingCourses: scoped('trainingCourses').sort((a, b) => a.title.localeCompare(b.title)),
    trainingEnrollments: scoped('trainingEnrollments')
  });
});

router.post('/workforce/departments', requirePerm('hr', 'create'), (req, res) => {
  const name = clean(req.body?.name, 100), code = clean(req.body?.code, 30).toUpperCase();
  if (!name) return res.status(400).json({ error: 'Department name is required' });
  if (store.findOne('departments', row => row.orgId === req.org.id && row.name.toLowerCase() === name.toLowerCase())) return res.status(409).json({ error: 'Department already exists' });
  const department = store.insert('departments', { orgId: req.org.id, name, code, managerEmployeeId: clean(req.body?.managerEmployeeId, 80) || null, active: true });
  audit(req.org.id, req.user.id, 'create', 'department', department.id, { name });
  res.status(201).json({ department });
});

router.post('/workforce/designations', requirePerm('hr', 'create'), (req, res) => {
  const name = clean(req.body?.name, 100), departmentId = clean(req.body?.departmentId, 80) || null;
  if (!name) return res.status(400).json({ error: 'Designation name is required' });
  if (departmentId && !store.findOne('departments', row => row.id === departmentId && row.orgId === req.org.id)) return res.status(400).json({ error: 'Valid department is required' });
  if (store.findOne('designations', row => row.orgId === req.org.id && row.name.toLowerCase() === name.toLowerCase() && row.departmentId === departmentId)) return res.status(409).json({ error: 'Designation already exists' });
  const designation = store.insert('designations', { orgId: req.org.id, name, departmentId, grade: clean(req.body?.grade, 30), active: true });
  audit(req.org.id, req.user.id, 'create', 'designation', designation.id, { name });
  res.status(201).json({ designation });
});

router.post('/workforce/holidays', requirePerm('hr', 'create'), (req, res) => {
  const name = clean(req.body?.name, 100), date = clean(req.body?.date, 10);
  if (!name || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return res.status(400).json({ error: 'Holiday name and date are required' });
  if (store.findOne('holidays', row => row.orgId === req.org.id && row.date === date)) return res.status(409).json({ error: 'A holiday already exists on this date' });
  const holiday = store.insert('holidays', { orgId: req.org.id, name, date, optional: !!req.body?.optional, branchId: clean(req.body?.branchId, 80) || null });
  audit(req.org.id, req.user.id, 'create', 'holiday', holiday.id, { name, date });
  res.status(201).json({ holiday });
});

router.post('/workforce/job-openings', requirePerm('hr', 'create'), (req, res) => {
  const title = clean(req.body?.title, 120);
  if (!title) return res.status(400).json({ error: 'Job title is required' });
  const opening = store.insert('jobOpenings', { orgId: req.org.id, title, departmentId: clean(req.body?.departmentId, 80) || null, location: clean(req.body?.location, 120), openings: Math.max(1, Number(req.body?.openings) || 1), status: 'open', description: clean(req.body?.description, 2000), createdBy: req.user.id });
  audit(req.org.id, req.user.id, 'create', 'job_opening', opening.id, { title });
  res.status(201).json({ opening });
});

router.post('/workforce/candidates', requirePerm('hr', 'create'), (req, res) => {
  const name = clean(req.body?.name, 120), email = clean(req.body?.email, 180), jobOpeningId = clean(req.body?.jobOpeningId, 80);
  const opening = store.findOne('jobOpenings', row => row.id === jobOpeningId && row.orgId === req.org.id);
  if (!name || !opening) return res.status(400).json({ error: 'Candidate name and valid job opening are required' });
  const candidate = store.insert('candidates', { orgId: req.org.id, jobOpeningId: opening.id, name, email, phone: clean(req.body?.phone, 40), source: clean(req.body?.source, 80), stage: 'applied', rating: 0, notes: clean(req.body?.notes, 1000), createdBy: req.user.id });
  audit(req.org.id, req.user.id, 'create', 'candidate', candidate.id, { jobOpeningId: opening.id });
  res.status(201).json({ candidate });
});

router.patch('/workforce/candidates/:id', requirePerm('hr', 'edit'), (req, res) => {
  const candidate = store.findOne('candidates', row => row.id === req.params.id && row.orgId === req.org.id);
  if (!candidate) return res.status(404).json({ error: 'Candidate not found' });
  const patch = {};
  if (req.body?.stage !== undefined) {
    if (!['applied', 'screening', 'interview', 'offered', 'hired', 'rejected'].includes(req.body.stage)) return res.status(400).json({ error: 'Invalid candidate stage' });
    patch.stage = req.body.stage;
  }
  if (req.body?.rating !== undefined) patch.rating = Math.max(0, Math.min(5, Number(req.body.rating) || 0));
  if (req.body?.notes !== undefined) patch.notes = clean(req.body.notes, 1000);
  const updated = store.update('candidates', candidate.id, patch);
  audit(req.org.id, req.user.id, 'update', 'candidate', candidate.id, patch);
  res.json({ candidate: updated });
});

router.post('/workforce/performance-reviews', requirePerm('hr', 'create'), (req, res) => {
  const employee = store.findOne('employees', row => row.id === clean(req.body?.employeeId, 80) && row.orgId === req.org.id);
  const period = clean(req.body?.period, 30);
  if (!employee || !period) return res.status(400).json({ error: 'Valid employee and review period are required' });
  const score = Math.max(0, Math.min(5, Number(req.body?.score) || 0));
  const review = store.insert('performanceReviews', { orgId: req.org.id, employeeId: employee.id, period, reviewDate: clean(req.body?.reviewDate, 10) || new Date().toISOString().slice(0, 10), score, goals: clean(req.body?.goals, 1500), achievements: clean(req.body?.achievements, 1500), developmentPlan: clean(req.body?.developmentPlan, 1500), status: 'completed', reviewerId: req.user.id });
  audit(req.org.id, req.user.id, 'create', 'performance_review', review.id, { employeeId: employee.id, period, score });
  res.status(201).json({ review });
});

router.post('/workforce/training-courses', requirePerm('hr', 'create'), (req, res) => {
  const title = clean(req.body?.title, 120);
  if (!title) return res.status(400).json({ error: 'Training title is required' });
  const course = store.insert('trainingCourses', { orgId: req.org.id, title, provider: clean(req.body?.provider, 120), mode: ['online', 'classroom', 'hybrid'].includes(req.body?.mode) ? req.body.mode : 'online', durationHours: Math.max(0, Number(req.body?.durationHours) || 0), mandatory: !!req.body?.mandatory, active: true });
  audit(req.org.id, req.user.id, 'create', 'training_course', course.id, { title });
  res.status(201).json({ course });
});

router.post('/workforce/training-enrollments', requirePerm('hr', 'edit'), (req, res) => {
  const employee = store.findOne('employees', row => row.id === clean(req.body?.employeeId, 80) && row.orgId === req.org.id);
  const course = store.findOne('trainingCourses', row => row.id === clean(req.body?.courseId, 80) && row.orgId === req.org.id);
  if (!employee || !course) return res.status(400).json({ error: 'Valid employee and training course are required' });
  if (store.findOne('trainingEnrollments', row => row.orgId === req.org.id && row.employeeId === employee.id && row.courseId === course.id && row.status !== 'cancelled')) return res.status(409).json({ error: 'Employee is already enrolled' });
  const enrollment = store.insert('trainingEnrollments', { orgId: req.org.id, employeeId: employee.id, courseId: course.id, status: 'assigned', dueDate: clean(req.body?.dueDate, 10) || null, assignedBy: req.user.id });
  notify(req.org.id, { userId: employee.userId || null, title: 'Training assigned', body: course.title, type: 'info', link: '#/hr/employees' });
  audit(req.org.id, req.user.id, 'create', 'training_enrollment', enrollment.id, { employeeId: employee.id, courseId: course.id });
  res.status(201).json({ enrollment });
});

router.get('/leaves', requirePerm('hr', 'view'), (req, res) => {
  const list = store.find('leaveRequests', l => l.orgId === req.org.id)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map(l => ({ ...l, employeeName: (store.byId('employees', l.employeeId) || {}).name || '?' }));
  res.json({ leaves: list });
});
router.post('/leaves', requireAuth, (req, res) => {
  const b = req.body || {};
  const emp = store.findOne('employees', e => e.id === b.employeeId && e.orgId === req.org.id);
  if (!emp) return res.status(400).json({ error: 'Valid employee is required' });
  const canCreateForOthers = can(req.user, 'hr', 'approve') || ['admin', 'super_admin'].includes(req.user.role);
  const ownEmployee = store.findOne('employees', e => e.orgId === req.org.id &&
    (e.userId === req.user.id || e.id === req.user.employeeId));
  if (!canCreateForOthers && (!ownEmployee || ownEmployee.id !== emp.id)) {
    return res.status(403).json({ error: 'You can submit leave only for your own employee profile' });
  }
  const datePattern = /^\d{4}-\d{2}-\d{2}$/;
  if (!datePattern.test(String(b.fromDate || '')) || !datePattern.test(String(b.toDate || ''))) {
    return res.status(400).json({ error: 'Valid from and to dates are required' });
  }
  const fromTime = Date.parse(b.fromDate + 'T00:00:00Z');
  const toTime = Date.parse(b.toDate + 'T00:00:00Z');
  if (!Number.isFinite(fromTime) || !Number.isFinite(toTime) || toTime < fromTime) {
    return res.status(400).json({ error: 'Leave end date cannot be before start date' });
  }
  const days = Math.round((toTime - fromTime) / 86400000) + 1;
  const leave = store.insert('leaveRequests', {
    orgId: req.org.id, employeeId: emp.id, type: b.type || 'casual',
    fromDate: b.fromDate, toDate: b.toDate, days,
    reason: b.reason || '', status: 'pending'
  });
  audit(req.org.id, req.user.id, 'create', 'leave_request', leave.id);
  res.json({ leave });
});
router.post('/leaves/:id/approve', requirePerm('hr', 'approve'), (req, res) => {
  const leave = store.findOne('leaveRequests', l => l.id === req.params.id && l.orgId === req.org.id);
  if (!leave) return res.status(404).json({ error: 'Leave request not found' });
  if (leave.status !== 'pending') return res.status(400).json({ error: 'Leave already processed' });
  const decision = req.body.decision === 'rejected' ? 'rejected' : 'approved';
  const updated = store.update('leaveRequests', leave.id, { status: decision, decidedBy: req.user.id });
  audit(req.org.id, req.user.id, decision, 'leave_request', leave.id);
  res.json({ leave: updated });
});

/* ================= AUDIT LOG ================= */
router.get('/audit', requirePerm('admin', 'view'), (req, res) => {
  const list = store.find('auditEvents', a => a.orgId === req.org.id)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 300)
    .map(a => ({ ...a, actorName: (store.byId('users', a.actorUserId) || {}).name || 'System' }));
  res.json({ events: list });
});

module.exports = router;
