'use strict';
/**
 * Universal attachment service (TECH DEFENDERS ONE).
 * One secure pipeline for every module: extension + signature + size validation,
 * canonical MIME types, private blob storage via file-storage, org/permission
 * checks on every operation, audit + activity + notification side effects.
 * Malware scanning: `scanStatus()` reports honestly whether an external scanner
 * is configured (ATTACHMENT_MALWARE_SCAN_URL). Files are NEVER reported as
 * scanned when no scanner is configured.
 */
const store = require('../../db/store');
const fileStorage = require('./file-storage');
const { audit, notify, can, canUseApp } = require('../util');

const EXTENSIONS = {
  pdf: 'application/pdf', doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  csv: 'text/csv', ppt: 'application/vnd.ms-powerpoint',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  txt: 'text/plain', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png',
  webp: 'image/webp', gif: 'image/gif',
  mp4: 'video/mp4', webm: 'audio/webm', ogg: 'audio/ogg', mp3: 'audio/mpeg',
  m4a: 'audio/mp4', wav: 'audio/wav', zip: 'application/zip'
};
const ZIP_EXTENSIONS = new Set(['docx', 'xlsx', 'pptx', 'zip']);
const OLE_EXTENSIONS = new Set(['doc', 'xls', 'ppt']);
const DANGEROUS_SEGMENTS = new Set(['exe', 'dll', 'js', 'mjs', 'html', 'htm', 'php', 'phtml', 'sh', 'bash', 'bat', 'cmd', 'com', 'scr', 'jar', 'war', 'asp', 'aspx', 'jsp', 'cgi', 'pl', 'py', 'rb', 'svg', 'swf', 'vbs', 'ps1', 'msi', 'bin', 'elf', 'so', 'dylib']);

function recordLabel(record) {
  if (!record) return '';
  return String(record.number || record.name || record.title || record.subject || record.sku || record.domain || record.serialNo || '').slice(0, 160);
}
function linkFor(moduleKey, recordId) {
  const routes = {
    'crm-lead': '#/crm/leads', 'crm-customer': '#/crm/customers/' + recordId, 'crm-contact': '#/crm/contacts',
    'crm-deal': '#/crm/deals', 'crm-meeting': '#/crm/meetings', 'crm-task': '#/crm/tasks',
    'sales-quotation': '#/sales/quotations', 'sales-order': '#/sales/orders', 'sales-invoice': '#/sales/invoices',
    'sales-receipt': '#/sales/receipts', 'sales-credit-note': '#/sales/credit-notes',
    'finance-expense': '#/finance/expenses', 'purchase-bill': '#/purchase/billing',
    'hr-employee': '#/hr/employees', 'hr-leave': '#/hr/leaves',
    'project': '#/projects/board', 'project-task': '#/projects/board', 'ticket': '#/service/tickets',
    'product': '#/inventory/products', 'purchase-order': '#/purchase/orders', 'supplier': '#/purchase/suppliers',
    'vapt-assessment': '#/service/vapt', 'vapt-finding': '#/service/vapt', 'hosting': '#/admin/hosting',
    'whatsapp-message': '#/whatsapp/inbox',
    'generic': '#/documents'
  };
  return routes[moduleKey] || '#/documents';
}

/** module key -> collection + RBAC module (+ optional app key). ZIP only where declared. */
const MODULES = {
  'crm-lead': { label: 'Leads', collection: 'leads', perm: 'crm', app: 'crm/leads' },
  'crm-customer': { label: 'Customers', collection: 'customers', perm: 'crm', app: 'crm/customers' },
  'crm-contact': { label: 'Contacts', collection: 'customerContacts', perm: 'crm', app: 'crm/contacts' },
  'crm-deal': { label: 'Deals / Opportunities', collection: 'deals', perm: 'crm', app: 'crm/deals' },
  'crm-meeting': { label: 'Meetings', collection: 'meetings', perm: 'crm', app: 'crm/meetings' },
  'crm-task': { label: 'Tasks & Follow-ups', collection: 'tasks', perm: 'crm', app: 'crm/tasks' },
  'crm-activity': { label: 'CRM Activities', collection: 'activities', perm: 'crm', app: 'crm/customers' },
  'sales-quotation': { label: 'Quotations', collection: 'quotations', perm: 'sales', app: 'sales/quotations' },
  'sales-order': { label: 'Sales Orders', collection: 'salesOrders', perm: 'sales', app: 'sales/orders' },
  'sales-invoice': { label: 'Invoices', collection: 'invoices', perm: 'sales', app: 'sales/invoices' },
  'sales-receipt': { label: 'Payment Receipts', collection: 'receipts', perm: 'sales', app: 'sales/receipts' },
  'sales-credit-note': { label: 'Credit Notes', collection: 'creditNotes', perm: 'sales', app: 'sales/credit-notes' },
  'finance-expense': { label: 'Expenses', collection: 'expenses', perm: 'finance', app: 'finance/expenses' },
  'finance-journal': { label: 'Journal Entries', collection: 'journals', perm: 'finance', app: 'finance/journals' },
  'purchase-bill': { label: 'Purchase Bills', collection: 'purchaseInvoices', perm: 'purchase', app: 'purchase/billing' },
  'purchase-order': { label: 'Purchase Orders', collection: 'purchaseOrders', perm: 'purchase', app: 'purchase/orders' },
  'supplier': { label: 'Suppliers', collection: 'suppliers', perm: 'purchase', app: 'purchase/suppliers' },
  'hr-employee': { label: 'Employees', collection: 'employees', perm: 'hr', app: 'hr/employees' },
  'hr-leave': { label: 'Leave Requests', collection: 'leaveRequests', perm: 'hr', app: 'hr/leaves' },
  'project': { label: 'Projects', collection: 'projects', perm: 'projects', app: 'projects/board', allowZip: true },
  'project-task': { label: 'Project Tasks / Work Orders', collection: 'workOrders', perm: 'projects', app: 'projects/board', allowZip: true },
  'ticket': { label: 'Service Tickets', collection: 'tickets', perm: 'service', app: 'service/tickets' },
  'product': { label: 'Products', collection: 'products', perm: 'inventory', app: 'inventory/products' },
  'vapt-assessment': { label: 'VAPT Assessments', collection: 'vaptAssessments', perm: 'service', app: 'service/vapt', allowZip: true },
  'vapt-finding': { label: 'VAPT Findings', collection: 'vaptFindings', perm: 'service', app: 'service/vapt', allowZip: true },
  'hosting': { label: 'Hosting & Domains', collection: 'hostingRecords', perm: 'admin', app: 'admin/hosting' },
  'whatsapp-message': { label: 'WhatsApp Media', collection: null, perm: 'whatsapp', app: 'whatsapp/inbox' },
  'generic': { label: 'Document Center (general)', collection: null, perm: null, allowZip: true }
};

const cleanName = value => String(value == null ? '' : value).trim().slice(0, 180);
function maxBytes() {
  const wanted = Math.max(1, Math.min(Number(process.env.ATTACHMENT_MAX_MB) || 10, 25));
  const storageCap = Math.max(1, Number(process.env.FILE_STORAGE_MAX_MB) || 10);
  return Math.min(wanted, storageCap) * 1024 * 1024;
}
function scanStatus() {
  return process.env.ATTACHMENT_MALWARE_SCAN_URL ? 'configured' : 'not_configured';
}
function safeDownloadName(name, ext) {
  const base = cleanName(name).split(/[\\/]/).pop().replace(/[^a-zA-Z0-9._ -]/g, '_').replace(/_+/g, '_').trim() || 'file';
  if (ext && !base.toLowerCase().endsWith('.' + ext)) return `${base.replace(/\.[^.]*$/, '')}.${ext}`;
  return base.slice(0, 180);
}

function signatureMatches(ext, buffer) {
  if (!buffer || !buffer.length) return false;
  if (buffer.length >= 2 && buffer[0] === 0x4d && buffer[1] === 0x5a) return false; // MZ executables, always
  if (buffer.length >= 4 && buffer[0] === 0x7f && buffer[1] === 0x45 && buffer[2] === 0x4c && buffer[3] === 0x46) return false; // ELF
  if (ext === 'pdf') return buffer.subarray(0, 5).toString('latin1') === '%PDF-';
  if (ext === 'jpg' || ext === 'jpeg') return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  if (ext === 'png') return buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  if (ext === 'webp') return buffer.subarray(0, 4).toString('latin1') === 'RIFF' && buffer.subarray(8, 12).toString('latin1') === 'WEBP';
  if (ext === 'gif') return buffer.subarray(0, 6).toString('latin1') === 'GIF87a' || buffer.subarray(0, 6).toString('latin1') === 'GIF89a';
  if (ext === 'mp4' || ext === 'm4a') return buffer.length >= 12 && buffer.subarray(4, 8).toString('latin1') === 'ftyp';
  if (ext === 'webm') return buffer.length >= 4 && buffer[0] === 0x1a && buffer[1] === 0x45 && buffer[2] === 0xdf && buffer[3] === 0xa3;
  if (ext === 'ogg') return buffer.subarray(0, 4).toString('latin1') === 'OggS';
  if (ext === 'wav') return buffer.subarray(0, 4).toString('latin1') === 'RIFF' && buffer.subarray(8, 12).toString('latin1') === 'WAVE';
  if (ext === 'mp3') return buffer.subarray(0, 3).toString('latin1') === 'ID3' || (buffer.length >= 2 && buffer[0] === 0xff && (buffer[1] & 0xe0) === 0xe0);
  if (ZIP_EXTENSIONS.has(ext)) {
    const head = buffer.subarray(0, 4);
    return head.equals(Buffer.from([0x50, 0x4b, 0x03, 0x04])) || head.equals(Buffer.from([0x50, 0x4b, 0x05, 0x06])) || head.equals(Buffer.from([0x50, 0x4b, 0x07, 0x08]));
  }
  if (OLE_EXTENSIONS.has(ext)) return buffer.subarray(0, 8).equals(Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]));
  if (ext === 'csv' || ext === 'txt') {
    const sample = buffer.subarray(0, 8192);
    if (sample.includes(0)) return false;
    const head = sample.toString('utf8').trimStart();
    return !(head.startsWith('#!') || head.startsWith('<script') || head.startsWith('<?php'));
  }
  return false;
}

function fail(message, status = 400) {
  const error = new Error(message);
  error.status = status; error.expose = true;
  return error;
}

/** Validate one uploaded file. Client-provided MIME is never trusted; canonical type comes from ext+signature. */
function validateFile({ originalname, buffer, allowZip = false }) {
  const rawName = String(originalname || '');
  if (!rawName || rawName.includes('\0')) throw fail('Invalid file name');
  const base = rawName.split(/[\\/]/).pop().trim();
  if (!base || base === '.' || base === '..') throw fail('Invalid file name');
  const parts = base.toLowerCase().split('.');
  const ext = parts.length > 1 ? parts[parts.length - 1] : '';
  if (parts.slice(1, -1).some(part => DANGEROUS_SEGMENTS.has(part))) throw fail('File name contains a blocked file type');
  if (!EXTENSIONS[ext]) throw fail(`File type ".${ext || '?'}" is not supported. Allowed: ${Object.keys(EXTENSIONS).filter(e => e !== 'zip' || allowZip).join(', ').toUpperCase()}`);
  if (ext === 'zip' && !allowZip) throw fail('ZIP uploads are not permitted for this record type');
  if (!Buffer.isBuffer(buffer) || !buffer.length) throw fail('Uploaded file is empty');
  const limit = maxBytes();
  if (buffer.length > limit) throw fail(`File exceeds the ${Math.round(limit / 1024 / 1024)} MB upload limit`, 413);
  if (!signatureMatches(ext, buffer)) throw fail('File content does not match its extension (possible spoofed or corrupt file)');
  return { ext, mimeType: EXTENSIONS[ext], safeName: safeDownloadName(base, ext) };
}

/** Validate a legacy base64 data-URL payload with the same rules. Returns {ext, mimeType, buffer, safeName}. */
function validateDataUrl(contentData, fallbackName = 'document', { allowZip = false, extensions = null } = {}) {
  const match = /^data:([^;,]+);base64,([A-Za-z0-9+/=\s]+)$/.exec(String(contentData || ''));
  if (!match) throw fail('Invalid file format');
  const buffer = Buffer.from(match[2].replace(/\s/g, ''), 'base64');
  const ext = Object.keys(EXTENSIONS).find(key => EXTENSIONS[key] === match[1].toLowerCase())
    || String(fallbackName).split('.').pop().toLowerCase();
  if (extensions && !extensions.includes(ext)) throw fail(`Only ${extensions.join(', ').toUpperCase()} files are allowed`);
  const checked = validateFile({ originalname: `${fallbackName}.${EXTENSIONS[ext] ? ext : 'bin'}`, buffer, allowZip });
  return { ...checked, buffer };
}

function canViewModule(req, moduleKey) {
  const mod = MODULES[moduleKey];
  if (!mod) return false;
  if (!mod.perm) return true; // generic Document Center uploads: any authenticated user, list is perm-filtered
  if (!can(req.user, mod.perm, 'view')) return false;
  if (mod.app && !canUseApp(req.user, mod.app)) return false;
  return true;
}
function isOwnEmployeeRecord(req, record) {
  if (!record) return false;
  return record.userId === req.user.id ||
    (record.email && req.user.email && record.email.toLowerCase() === req.user.email.toLowerCase());
}
function findRecord(req, moduleKey, recordId) {
  const mod = MODULES[moduleKey];
  if (!mod || !mod.collection || !recordId) return null;
  return store.findOne(mod.collection, row => row.id === recordId && row.orgId === req.org.id);
}
function canAccessRecord(req, moduleKey, record, action = 'view') {
  const mod = MODULES[moduleKey];
  if (!mod) return false;
  if (moduleKey === 'hr-employee' && record && req.user.role === 'employee' && !can(req.user, 'hr', 'edit')) {
    return action === 'view' && isOwnEmployeeRecord(req, record);
  }
  if (moduleKey === 'crm-task' && record && action !== 'view') {
    if (record.assignee === req.user.id || record.assignedTo === req.user.id) return true;
  }
  if (!mod.perm) return action === 'view';
  const needed = action === 'view' ? 'view' : 'edit';
  return can(req.user, mod.perm, needed) || can(req.user, mod.perm, 'create');
}
function publicAttachment(row) {
  if (!row) return null;
  const { storageKey, ...rest } = row;
  return {
    ...rest,
    downloadUrl: `/api/attachments/${row.id}/download`,
    previewUrl: `/api/attachments/${row.id}/download?inline=1`,
    previewable: ['pdf', 'jpg', 'jpeg', 'png', 'webp', 'txt', 'csv'].includes(row.ext)
  };
}
function ownerOf(record) {
  if (!record) return null;
  return record.owner || record.ownerId || record.assignedTo || record.assignee || record.technicianId || record.createdBy || null;
}

async function createAttachments(req, { moduleKey, recordId, description, files }) {
  const mod = MODULES[moduleKey];
  if (!mod) throw fail('Unknown attachment module');
  let record = null;
  if (mod.collection) {
    if (!recordId) throw fail('A related record is required for this module');
    record = findRecord(req, moduleKey, recordId);
    if (!record) throw fail('Related record not found', 404);
    if (!canAccessRecord(req, moduleKey, record, 'edit')) throw fail('You do not have permission to add attachments to this record', 403);
  } else if (!canViewModule(req, moduleKey)) {
    throw fail('You do not have permission to upload documents', 403);
  }
  if (!Array.isArray(files) || !files.length) throw fail('Choose at least one file');
  if (files.length > 10) throw fail('You can upload at most 10 files at once');
  const results = [];
  for (const file of files) {
    const originalname = file.originalname || file.filename || 'file';
    try {
      const checked = validateFile({ originalname, buffer: file.buffer, allowZip: Boolean(mod.allowZip) });
      const stored = await fileStorage.put({ orgId: req.org.id, filename: checked.safeName, mimeType: checked.mimeType, buffer: file.buffer });
      const row = store.insert('attachments', {
        orgId: req.org.id, module: moduleKey, recordId: record ? record.id : null,
        recordLabel: record ? recordLabel(record) : '', description: cleanName(description).slice(0, 500),
        originalName: cleanName(originalname).slice(0, 180), safeName: checked.safeName,
        mimeType: checked.mimeType, ext: checked.ext, sizeBytes: stored.sizeBytes, sha256: stored.sha256,
        storageKey: stored.storageKey, scanStatus: scanStatus(),
        uploadedBy: req.user.id, uploadedByName: req.user.name || '',
        version: 1, downloadCount: 0,
        history: [{ action: 'uploaded', at: new Date().toISOString(), by: req.user.id }]
      });
      audit(req.org.id, req.user.id, 'upload', 'attachment', row.id, { module: moduleKey, recordId: row.recordId, filename: checked.safeName, sizeBytes: row.sizeBytes });
      if (record) {
        store.insert('activities', { orgId: req.org.id, entityType: moduleKey, entityId: record.id, type: 'document', text: `Attached "${checked.safeName}"`, userId: req.user.id });
        const owner = ownerOf(record);
        if (owner && owner !== req.user.id) {
          notify(req.org.id, {
            title: 'Document uploaded', body: `"${checked.safeName}" was attached to ${row.recordLabel || mod.label}`,
            type: 'info', category: 'documentUploaded', userId: owner,
            link: linkFor(moduleKey, record.id), dedupeKey: `doc-upload:${moduleKey}:${record.id}`,
            dedupeWindowMs: 5 * 60 * 1000
          });
        }
      }
      results.push({ ok: true, attachment: publicAttachment(row) });
    } catch (error) {
      results.push({ ok: false, filename: cleanName(originalname), error: error.message });
    }
  }
  return results;
}

function listForRecord(req, moduleKey, recordId) {
  const mod = MODULES[moduleKey];
  if (!mod) throw fail('Unknown attachment module');
  if (mod.collection) {
    const record = findRecord(req, moduleKey, recordId);
    if (!record) throw fail('Related record not found', 404);
    if (!canAccessRecord(req, moduleKey, record, 'view')) throw fail('Permission denied for this record', 403);
  }
  const rows = store.find('attachments', row => row.orgId === req.org.id && row.module === moduleKey && row.recordId === recordId)
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  return rows.map(publicAttachment);
}

function getAccessible(req, attachmentId, action = 'view') {
  const row = store.findOne('attachments', item => item.id === attachmentId && item.orgId === req.org.id);
  if (!row) return null;
  const mod = MODULES[row.module];
  if (!mod) return null;
  if (mod.collection && row.recordId) {
    const record = findRecord(req, row.module, row.recordId);
    if (!record || !canAccessRecord(req, row.module, record, action)) return null;
  } else if (!canViewModule(req, row.module)) return null;
  return row;
}

async function replaceAttachment(req, attachmentId, file) {
  const row = getAccessible(req, attachmentId, 'edit');
  if (!row) throw fail('Attachment not found', 404);
  const mod = MODULES[row.module];
  const checked = validateFile({ originalname: file.originalname || 'file', buffer: file.buffer, allowZip: Boolean(mod.allowZip) });
  const stored = await fileStorage.put({ orgId: req.org.id, filename: checked.safeName, mimeType: checked.mimeType, buffer: file.buffer });
  const previous = { storageKey: row.storageKey, originalName: row.originalName };
  const updated = store.update('attachments', row.id, {
    originalName: cleanName(file.originalname).slice(0, 180), safeName: checked.safeName,
    mimeType: checked.mimeType, ext: checked.ext, sizeBytes: stored.sizeBytes, sha256: stored.sha256,
    storageKey: stored.storageKey, scanStatus: scanStatus(), version: (row.version || 1) + 1,
    replacedBy: req.user.id, replacedAt: new Date().toISOString(),
    history: [...(row.history || []), { action: 'replaced', at: new Date().toISOString(), by: req.user.id, previousName: previous.originalName }]
  });
  if (previous.storageKey && previous.storageKey !== stored.storageKey) {
    await fileStorage.remove(previous.storageKey, req.org.id).catch(() => {});
  }
  audit(req.org.id, req.user.id, 'replace', 'attachment', row.id, { filename: checked.safeName });
  return publicAttachment(updated);
}

async function removeAttachment(req, attachmentId) {
  const row = getAccessible(req, attachmentId, 'edit');
  if (!row) throw fail('Attachment not found', 404);
  store.remove('attachments', row.id);
  if (row.storageKey) await fileStorage.remove(row.storageKey, req.org.id).catch(() => {});
  audit(req.org.id, req.user.id, 'delete', 'attachment', row.id, { module: row.module, recordId: row.recordId, filename: row.safeName });
  return true;
}

const LEGACY_SALES_ENTITY_MODULE = { quotation: 'sales-quotation', salesOrder: 'sales-order', invoice: 'sales-invoice', receipt: 'sales-receipt', creditNote: 'sales-credit-note' };
function legacyItems(req) {
  const items = [];
  const userName = id => (store.byId('users', id) || {}).name || '';
  if (canViewModule(req, 'crm-customer')) for (const doc of store.find('customerDocuments', row => row.orgId === req.org.id)) {
    items.push({
      id: `legacy:customer:${doc.id}`, legacy: true, source: 'customerDocuments', module: 'crm-customer',
      recordId: doc.customerId, recordLabel: recordLabel(store.byId('customers', doc.customerId)),
      filename: doc.title || 'document', mimeType: doc.mimeType || '', ext: String(doc.title || '').split('.').pop().toLowerCase(),
      sizeBytes: doc.sizeBytes || null, uploadedBy: doc.uploadedBy || null, uploadedByName: userName(doc.uploadedBy),
      createdAt: doc.createdAt, description: '',
      downloadUrl: `/api/crm/customers/${doc.customerId}/documents/${doc.id}/download`
    });
  }
  for (const doc of store.find('salesDocuments', row => row.orgId === req.org.id)) {
    const moduleKey = LEGACY_SALES_ENTITY_MODULE[doc.entityType] || 'sales-quotation';
    if (!canViewModule(req, moduleKey)) continue;
    items.push({
      id: `legacy:sales:${doc.id}`, legacy: true, source: 'salesDocuments', module: moduleKey,
      recordId: doc.entityId, recordLabel: doc.entityType,
      filename: doc.title || 'document', mimeType: doc.mimeType || '', ext: String(doc.title || '').split('.').pop().toLowerCase(),
      sizeBytes: doc.sizeBytes || null, uploadedBy: doc.uploadedBy || null, uploadedByName: userName(doc.uploadedBy),
      createdAt: doc.createdAt, description: '',
      downloadUrl: `/api/sales/documents/${doc.id}/download`
    });
  }
  if (canViewModule(req, 'hr-employee')) for (const doc of store.find('employeeDocuments', row => row.orgId === req.org.id)) {
    if (req.user.role === 'employee' && !isOwnEmployeeRecord(req, store.byId('employees', doc.employeeId))) continue;
    items.push({
      id: `legacy:employee:${doc.id}`, legacy: true, source: 'employeeDocuments', module: 'hr-employee',
      recordId: doc.employeeId, recordLabel: doc.employeeName || '',
      filename: doc.title || 'document', mimeType: doc.mimeType || '', ext: String(doc.mimeType || '').includes('pdf') ? 'pdf' : '',
      sizeBytes: null, uploadedBy: doc.uploadedBy || null, uploadedByName: userName(doc.uploadedBy),
      createdAt: doc.createdAt, description: doc.type || '',
      downloadUrl: `/api/workspace/documents/employee/${doc.id}/download`
    });
  }
  if (can(req.user, 'dataImport', 'view')) for (const doc of store.find('clientDocuments', row => row.orgId === req.org.id)) {
    items.push({
      id: `legacy:client:${doc.id}`, legacy: true, source: 'clientDocuments', module: 'generic',
      recordId: null, recordLabel: doc.clientName || doc.category || '',
      filename: doc.filename || doc.name || doc.title || 'document', mimeType: doc.mimeType || doc.type || '',
      ext: String(doc.filename || doc.name || '').split('.').pop().toLowerCase(),
      sizeBytes: doc.size || doc.sizeBytes || null, uploadedBy: doc.uploadedBy || null, uploadedByName: userName(doc.uploadedBy),
      createdAt: doc.createdAt, description: doc.category || '',
      downloadUrl: `/api/ops/documents/${doc.id}/download`
    });
  }
  return items;
}

function centerList(req, query = {}) {
  const moduleFilter = String(query.module || '');
  const recordFilter = String(query.recordId || '');
  const q = String(query.q || '').trim().toLowerCase();
  const from = String(query.from || ''), to = String(query.to || '');
  const uploadedBy = String(query.uploadedBy || '');
  const extFilter = String(query.ext || '').trim().toLowerCase().replace(/^\./, '');
  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.min(200, Math.max(1, Number(query.limit) || 50));
  let rows = store.find('attachments', row => row.orgId === req.org.id)
    .filter(row => canViewModule(req, row.module))
    .map(row => ({ ...publicAttachment(row), legacy: false, source: 'attachments' }));
  rows = rows.concat(legacyItems(req));
  const totalBytes = rows.reduce((sum, row) => sum + (Number(row.sizeBytes) || 0), 0);
  const filtered = rows.filter(row =>
    (!moduleFilter || row.module === moduleFilter) &&
    (!recordFilter || row.recordId === recordFilter) &&
    (!uploadedBy || row.uploadedBy === uploadedBy) &&
    (!extFilter || String(row.ext).toLowerCase() === extFilter) &&
    (!from || String(row.createdAt) >= from) &&
    (!to || String(row.createdAt).slice(0, 10) <= to) &&
    (!q || `${row.filename || row.safeName || ''} ${row.originalName || ''} ${row.recordLabel || ''} ${row.description || ''}`.toLowerCase().includes(q))
  ).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  const uploaders = [...new Map(rows.filter(r => r.uploadedBy).map(r => [r.uploadedBy, r.uploadedByName || r.uploadedBy])).entries()]
    .map(([id, name]) => ({ id, name }));
  return {
    attachments: filtered.slice((page - 1) * limit, page * limit),
    total: filtered.length, page, limit,
    modules: Object.entries(MODULES).filter(([key]) => canViewModule(req, key)).map(([key, mod]) => ({ key, label: mod.label })),
    uploaders,
    storage: {
      count: rows.length, bytes: totalBytes,
      maxMbPerFile: Math.round(maxBytes() / 1024 / 1024),
      scanStatus: scanStatus(),
      mode: fileStorage.status().mode
    }
  };
}

function orphanSweep(req) {
  // Remove blobs/metadata whose parent record (same org) no longer exists.
  let removed = 0;
  for (const row of store.find('attachments', item => item.orgId === req.org.id)) {
    const mod = MODULES[row.module];
    if (mod && mod.collection && row.recordId && !findRecord(req, row.module, row.recordId)) {
      store.remove('attachments', row.id);
      if (row.storageKey) fileStorage.remove(row.storageKey, req.org.id).catch(() => {});
      removed++;
    }
  }
  return removed;
}

module.exports = {
  MODULES, EXTENSIONS, validateFile, validateDataUrl, signatureMatches, maxBytes, scanStatus,
  safeDownloadName, canViewModule, canAccessRecord, findRecord, recordLabel, linkFor,
  createAttachments, listForRecord, getAccessible, replaceAttachment, removeAttachment,
  publicAttachment, centerList, orphanSweep, fail
};
