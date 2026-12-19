'use strict';
/**
 * Mobile offline-first sync API (additive; existing web endpoints untouched).
 *
 *  GET  /api/sync/status
 *  GET  /api/sync/pull?since=<cursor>&limit=<n>
 *  POST /api/sync/push                 { operations: [...] }
 *  GET  /api/sync/conflicts
 *  POST /api/sync/conflicts/:id/resolve { resolution: 'server'|'client'|'merge' }
 *
 * Security model: every request is authenticated, scoped to the caller's active
 * organization, and each collection/operation is checked against the caller's
 * RBAC permissions. Pending mobile writes are replayed through the existing
 * REST endpoints (same validation, audit trail and org isolation as the web).
 */
const express = require('express');
const crypto = require('crypto');
const store = require('../../db/store');
const { requireAuth, rateLimit } = require('../middleware');
const { can, audit } = require('../util');

const router = express.Router();
router.use(requireAuth);

/* Collection -> RBAC module. Collections not listed here are never exposed. */
const SYNC_COLLECTION_MODULES = {
  // CRM
  leads: 'crm', customers: 'crm', customerContacts: 'crm', customerAddresses: 'crm', meetings: 'crm', deals: 'crm',
  tasks: 'crm', activities: 'crm', customerSegments: 'crm', assignmentRules: 'crm',
  followUpSequences: 'crm', followUpEnrollments: 'crm',
  // Sales
  quotations: 'sales', quotationVersions: 'sales', proformas: 'sales', salesOrders: 'sales', deliveryChallans: 'sales',
  salesDocuments: 'sales', invoices: 'sales', receipts: 'sales', creditNotes: 'sales', debitNotes: 'sales',
  salesVisits: 'sales', dispatchRecords: 'sales', gatePasses: 'sales', recurringInvoiceProfiles: 'sales',
  customerRecurring: 'sales', paymentLinks: 'sales', salesTargets: 'sales', salesCommissions: 'sales', rmaRequests: 'sales',
  // Purchase
  suppliers: 'purchase', requisitions: 'purchase', rfqs: 'purchase', purchaseOrders: 'purchase', grns: 'purchase',
  purchaseInvoices: 'purchase', purchaseReturns: 'purchase', supplierPayments: 'purchase',
  purchaseMatchReviews: 'purchase', landedCostAllocations: 'purchase',
  // Inventory
  products: 'inventory', productCategories: 'inventory', warehouses: 'inventory', stockReservations: 'inventory',
  priceLists: 'inventory', assetRegister: 'inventory', stockIncidents: 'inventory', inventoryLots: 'inventory',
  inventorySerials: 'inventory', qualityInspections: 'inventory', ncrRecords: 'inventory', stockHolds: 'inventory',
  warehouseBins: 'inventory', cycleCounts: 'inventory', stockTransferRequests: 'inventory',
  reorderRecommendations: 'inventory', stockLedger: 'inventory',
  // Manufacturing
  boms: 'manufacturing', jobOrders: 'manufacturing', workCenters: 'manufacturing', manufacturingRoutings: 'manufacturing',
  mrpRuns: 'manufacturing',
  // Service
  amcContracts: 'service', amcAssets: 'service', maintenanceSchedules: 'service', serviceChecklists: 'service',
  serviceFeedback: 'service', tickets: 'service', ticketMessages: 'service', serviceSlaPolicies: 'service',
  serviceVisits: 'service', serviceEscalations: 'service', serviceDispatches: 'service',
  technicianTimeLogs: 'service', knowledgeArticles: 'service',
  // Finance
  accounts: 'finance', journals: 'finance', expenses: 'finance', bankAccounts: 'finance', bankTransactions: 'finance',
  bankStatementImports: 'finance', bankReconciliations: 'finance', costCenters: 'finance', pettyCashTransactions: 'finance',
  chequeRegisters: 'finance', financialPeriods: 'finance', openingBalances: 'finance', tdsRecords: 'finance',
  taxDeductions: 'finance', accountingAdjustments: 'finance', financialVerifications: 'finance',
  gstPortalReturns: 'finance', gstSubmissions: 'finance', accountingCloseSnapshots: 'finance',
  // HR
  employees: 'hr', leaveRequests: 'hr', departments: 'hr', designations: 'hr', holidays: 'hr', jobOpenings: 'hr',
  candidates: 'hr', performanceReviews: 'hr', trainingCourses: 'hr', trainingEnrollments: 'hr',
  attendanceRecords: 'hr', shifts: 'hr', salaryComponents: 'hr', payrollPolicies: 'hr', payrollRuns: 'hr',
  payslips: 'hr', salaryStructures: 'hr', payrollAdjustments: 'hr',
  // Projects
  projects: 'projects', projectMilestones: 'projects', workOrders: 'projects', timesheets: 'projects',
  projectTemplates: 'projects', projectExpenses: 'projects',
  // Approvals / documents metadata (no binary attachment payloads)
  approvalWorkflows: 'operations', approvalRequests: 'operations',
  clientDocuments: 'dataImport', customerDocuments: 'dataImport', supplierDocuments: 'dataImport',
  employeeDocuments: 'dataImport', documentFolders: 'dataImport', documentGovernance: 'dataImport',
  documentApprovals: 'dataImport',
};

const FINANCIAL_COLLECTIONS = new Set([
  'invoices', 'receipts', 'creditNotes', 'debitNotes', 'supplierPayments', 'purchaseInvoices', 'journals',
  'expenses', 'bankTransactions', 'pettyCashTransactions', 'chequeRegisters', 'paymentLinks', 'stockLedger',
  'accounts', 'openingBalances', 'accountingAdjustments', 'payrollRuns', 'payslips', 'gstSubmissions',
  'gstPortalReturns', 'accountingCloseSnapshots',
]);

const PUSH_ALLOWED_PREFIXES = [
  '/crm/', '/sales/', '/purchase/', '/inventory/', '/inventory-controls/', '/manufacturing/', '/service/',
  '/finance/', '/finance-controls/', '/finance-production/', '/phase2/', '/enterprise-controls/',
  '/business-hub/', '/report-controls/', '/collections/', '/sales-operations/', '/customer-tools/', '/p0/', '/v3/',
  '/admin/employees/', '/admin/leaves/',
];
const PUSH_BLOCKED_ACTION = /\/(send|email|whatsapp|portal-invite|portal-revoke|share|upload|download|export|print|invite|webhook|ai-draft|draft-ai)(?:\/|$)/i;
const SNAPSHOT_MAX_RECORDS = 5000;
const PULL_MAX_LIMIT = 1000;
const PUSH_MAX_OPERATIONS = 50;

function syncLimit(req, res, next) {
  const subject = req.user ? req.user.id : req.ip;
  if (!rateLimit(`sync:${subject}`, 600, 60_000)) {
    return res.status(429).json({ error: 'Too many sync requests. Please retry shortly.' });
  }
  next();
}
router.use(syncLimit);

function currentCursor() {
  const entries = Array.isArray(store.db.syncChanges) ? store.db.syncChanges : [];
  let max = 0;
  for (const e of entries) if (Number(e.seq) > max) max = Number(e.seq);
  return max;
}

function moduleFor(req, collection) {
  const mod = SYNC_COLLECTION_MODULES[collection];
  if (!mod) return null;
  return can(req.user, mod, 'view') ? mod : null;
}

function normalizeOpPath(rawPath) {
  if (typeof rawPath !== 'string') return null;
  let path = rawPath.trim();
  if (path.startsWith('/api/')) path = path.slice(4);
  return path;
}

function validateOperationPath(rawPath) {
  const path = normalizeOpPath(rawPath);
  if (!path || path.length < 2 || path.length > 500) return { error: 'Invalid operation path.' };
  if (/[\s\\]/.test(path) || path.includes('//') || path.includes('..') || /^[a-z]+:/i.test(path)) {
    return { error: 'Invalid operation path.' };
  }
  if (!path.startsWith('/')) return { error: 'Invalid operation path.' };
  if (!PUSH_ALLOWED_PREFIXES.some((prefix) => path.startsWith(prefix))) {
    return { error: 'This endpoint is online-only and cannot be queued offline.' };
  }
  const pathname = path.split('?')[0];
  if (PUSH_BLOCKED_ACTION.test(pathname)) {
    return { error: 'This action requires a live connection and cannot be queued offline.' };
  }
  return { path };
}

function findRecordForPath(orgId, path, method) {
  if (!['PATCH', 'PUT', 'DELETE'].includes(method)) return null;
  const pathname = path.split('?')[0];
  const segs = pathname.split('/').filter(Boolean);
  if (segs.length < 3) return null;
  let candidate;
  try {
    candidate = decodeURIComponent(segs[segs.length - 1]);
  } catch (_) {
    return null;
  }
  if (!candidate) return null;
  for (const col of Object.keys(SYNC_COLLECTION_MODULES)) {
    const rec = store.byId(col, candidate);
    if (rec && rec.orgId === orgId) return { collection: col, record: rec };
  }
  return null;
}

function changedFieldsFor(body, serverRecord) {
  if (!body || typeof body !== 'object') return [];
  const fields = Array.isArray(body.fields) ? body.fields : Object.keys(body);
  return fields
    .filter((k) => k !== 'id' && k !== 'orgId' && k !== 'updatedAt' && k !== 'createdAt' && k !== 'baseUpdatedAt' && k !== 'force')
    .map((key) => ({
      field: key,
      clientValue: body[key],
      serverValue: serverRecord ? serverRecord[key] : undefined,
      differsFromServer: JSON.stringify(body[key]) !== JSON.stringify(serverRecord ? serverRecord[key] : undefined),
    }));
}

function loopbackBase(req) {
  if (process.env.SYNC_INTERNAL_BASE_URL) return process.env.SYNC_INTERNAL_BASE_URL.replace(/\/$/, '');
  const port = (req.socket && req.socket.localPort) || process.env.PORT || 4173;
  return `http://127.0.0.1:${port}`;
}

async function replayOperation(req, op, path, idempotencyKey, extraHeaders) {
  const headers = Object.assign(
    {
      Authorization: req.headers.authorization || '',
      'Content-Type': 'application/json',
      Accept: 'application/json',
      'X-TD-Client': 'mobile',
      'Idempotency-Key': idempotencyKey,
    },
    extraHeaders || {}
  );
  const init = { method: op.method, headers };
  if (op.method !== 'DELETE') init.body = JSON.stringify(op.body ?? {});
  let response;
  try {
    response = await fetch(loopbackBase(req) + '/api' + path, init);
  } catch (error) {
    return { networkError: true, error: error && error.message ? error.message : 'Replay failed' };
  }
  const text = await response.text();
  let data;
  try {
    data = text ? JSON.parse(text) : {};
  } catch (_) {
    data = { message: text.slice(0, 500) };
  }
  return { status: response.status, ok: response.ok, body: data };
}

function resultForRecord(rec) {
  return {
    operationId: rec.operationId,
    ok: rec.status === 'done',
    status: rec.httpStatus || (rec.status === 'done' ? 200 : 400),
    error: rec.error || undefined,
    conflict: rec.status === 'conflict',
    conflictId: rec.conflictId || undefined,
    body: rec.responseBody || undefined,
    replayed: true,
  };
}

/* ---------------- status ---------------- */
router.get('/status', (req, res) => {
  const orgId = req.org.id;
  const openConflicts = store.find('syncConflicts', (c) => c.orgId === orgId && c.status === 'open').length;
  res.json({
    serverTime: new Date().toISOString(),
    cursor: currentCursor(),
    openConflicts,
    collections: Object.keys(SYNC_COLLECTION_MODULES).filter((c) => moduleFor(req, c)),
  });
});

/* ---------------- pull (snapshot + incremental) ---------------- */
router.get('/pull', (req, res, next) => {
  try {
    const orgId = req.org.id;
    const sinceRaw = req.query.since === undefined || req.query.since === '' ? '0' : String(req.query.since);
    if (!/^\d+$/.test(sinceRaw)) return res.status(400).json({ error: 'since must be a non-negative integer cursor' });
    const since = Number(sinceRaw);
    const limitRaw = req.query.limit === undefined ? 500 : Number(req.query.limit);
    const limit = Math.max(1, Math.min(Number.isFinite(limitRaw) ? Math.floor(limitRaw) : 500, PULL_MAX_LIMIT));
    const serverTime = new Date().toISOString();
    const cursor = currentCursor();

    if (since === 0) {
      const collections = {};
      let total = 0;
      let truncated = false;
      for (const [col, mod] of Object.entries(SYNC_COLLECTION_MODULES)) {
        if (!can(req.user, mod, 'view')) continue;
        const rows = store.find(col, (r) => r && r.orgId === orgId);
        if (total + rows.length > SNAPSHOT_MAX_RECORDS) {
          collections[col] = rows.slice(0, Math.max(0, SNAPSHOT_MAX_RECORDS - total));
          total = SNAPSHOT_MAX_RECORDS;
          truncated = true;
          continue;
        }
        collections[col] = rows;
        total += rows.length;
      }
      return res.json({ mode: 'snapshot', cursor, serverTime, collections, recordCount: total, truncated });
    }

    const allChanges = store.find('syncChanges', (c) => c && c.orgId === orgId).sort((a, b) => Number(a.seq) - Number(b.seq));
    const firstSeq = allChanges.length ? Number(allChanges[0].seq) : 0;
    if (since > cursor || (allChanges.length && since < firstSeq - 1)) {
      return res.json({ mode: 'incremental', cursor: 0, serverTime, resetRequired: true, changes: [], hasMore: false });
    }

    const changes = [];
    let nextCursor = since;
    let hasMore = false;
    for (const ch of allChanges) {
      const seq = Number(ch.seq);
      if (seq <= since) continue;
      if (changes.length >= limit) {
        hasMore = true;
        break;
      }
      nextCursor = seq;
      const mod = SYNC_COLLECTION_MODULES[ch.collection];
      if (!mod || !can(req.user, mod, 'view')) continue;
      if (ch.op === 'delete') {
        changes.push({
          seq,
          collection: ch.collection,
          recordId: ch.recordId,
          op: 'delete',
          updatedAt: ch.updatedAt,
          deletedAt: ch.updatedAt,
        });
        continue;
      }
      const rec = store.byId(ch.collection, ch.recordId);
      if (!rec || rec.orgId !== orgId) {
        changes.push({ seq, collection: ch.collection, recordId: ch.recordId, op: 'delete', updatedAt: ch.updatedAt, deletedAt: ch.updatedAt });
        continue;
      }
      changes.push({
        seq,
        collection: ch.collection,
        recordId: ch.recordId,
        op: 'upsert',
        updatedAt: ch.updatedAt,
        version: rec.updatedAt || rec.createdAt || ch.version || null,
        data: rec,
      });
    }

    res.json({ mode: 'incremental', cursor: nextCursor, serverTime, changes, hasMore, scanned: allChanges.length });
  } catch (error) {
    next(error);
  }
});

/* ---------------- push (idempotent replay of queued writes) ---------------- */
router.post('/push', async (req, res, next) => {
  try {
    const orgId = req.org.id;
    const operations = req.body && Array.isArray(req.body.operations) ? req.body.operations : null;
    if (!operations) return res.status(400).json({ error: 'operations[] is required' });
    if (operations.length > PUSH_MAX_OPERATIONS) return res.status(400).json({ error: `At most ${PUSH_MAX_OPERATIONS} operations per request` });

    const results = [];
    for (const rawOp of operations) {
      const op = rawOp && typeof rawOp === 'object' ? rawOp : {};
      const operationId = typeof op.operationId === 'string' ? op.operationId.trim() : '';
      const idempotencyKey = typeof op.idempotencyKey === 'string' ? op.idempotencyKey.trim() : '';
      const method = typeof op.method === 'string' ? op.method.toUpperCase() : '';
      const baseResult = { operationId: operationId || null };
      if (operationId.length < 8 || operationId.length > 140) {
        results.push(Object.assign({}, baseResult, { ok: false, status: 400, error: 'operationId is required (8-140 chars)', permanent: true }));
        continue;
      }
      if (idempotencyKey.length < 8 || idempotencyKey.length > 200) {
        results.push(Object.assign({}, baseResult, { ok: false, status: 400, error: 'idempotencyKey is required (8-200 chars)', permanent: true }));
        continue;
      }
      if (!['POST', 'PATCH', 'PUT', 'DELETE'].includes(method)) {
        results.push(Object.assign({}, baseResult, { ok: false, status: 400, error: 'Unsupported method', permanent: true }));
        continue;
      }
      const validated = validateOperationPath(op.path);
      if (validated.error) {
        results.push(Object.assign({}, baseResult, { ok: false, status: 400, error: validated.error, permanent: true }));
        continue;
      }
      const path = validated.path;

      let existingOp = store.findOne('syncOperations', (r) => r.orgId === orgId && r.operationId === operationId);
      if (existingOp && existingOp.status !== 'pending') {
        results.push(resultForRecord(existingOp));
        continue;
      }
      if (!existingOp) {
        existingOp = store.insert('syncOperations', {
          orgId,
          userId: req.user.id,
          operationId,
          idempotencyKey,
          method,
          path,
          status: 'pending',
          httpStatus: null,
          responseBody: null,
          error: null,
          conflictId: null,
        });
      }

      // Optimistic concurrency: a cached baseUpdatedAt that no longer matches the
      // central record means the web/another device changed it. Never overwrite.
      const target = findRecordForPath(orgId, path, method);
      if (target && typeof op.baseUpdatedAt === 'string' && op.baseUpdatedAt && !op.force && !op.resolvedConflict) {
        const serverVersion = target.record.updatedAt || target.record.createdAt || null;
        if (serverVersion && serverVersion !== op.baseUpdatedAt) {
          const conflict = store.insert('syncConflicts', {
            orgId,
            userId: req.user.id,
            operationId,
            idempotencyKey,
            method,
            path,
            collection: target.collection,
            recordId: target.record.id,
            clientBody: op.body && typeof op.body === 'object' ? op.body : null,
            baseUpdatedAt: op.baseUpdatedAt,
            serverUpdatedAt: serverVersion,
            serverRecord: target.record,
            changedFields: changedFieldsFor(op.body, target.record),
            financial: FINANCIAL_COLLECTIONS.has(target.collection),
            status: 'open',
            resolution: null,
            resolvedAt: null,
            resolvedBy: null,
          });
          const message = 'Record changed on the server since it was cached on this device.';
          store.update('syncOperations', existingOp.id, {
            status: 'conflict',
            httpStatus: 409,
            error: message,
            conflictId: conflict.id,
            completedAt: new Date().toISOString(),
          });
          audit(orgId, req.user.id, 'sync_conflict_detected', 'syncConflict', conflict.id, {
            collection: target.collection,
            recordId: target.record.id,
            operationId,
          });
          results.push({
            operationId,
            ok: false,
            status: 409,
            conflict: true,
            conflictId: conflict.id,
            error: message,
            serverUpdatedAt: serverVersion,
          });
          continue;
        }
      }

      const replay = await replayOperation(req, op, path, idempotencyKey, { 'X-Sync-Operation-Id': operationId });
      if (replay.networkError) {
        store.update('syncOperations', existingOp.id, { status: 'failed', httpStatus: 502, error: 'Backend replay failed', attempts: 1 });
        results.push({ operationId, ok: false, status: 502, error: 'Backend replay failed; retry later.', transient: true });
        continue;
      }
      const ok = replay.ok;
      const error = ok ? null : (replay.body && (replay.body.error || replay.body.message)) || `Request failed (${replay.status})`;
      store.update('syncOperations', existingOp.id, {
        status: ok ? 'done' : 'failed',
        httpStatus: replay.status,
        responseBody: replay.body || null,
        error,
        completedAt: new Date().toISOString(),
      });
      results.push({
        operationId,
        ok,
        status: replay.status,
        body: replay.body,
        error: error || undefined,
        permanent: !ok && replay.status >= 400 && replay.status < 500,
        transient: !ok && replay.status >= 500,
      });
    }

    const okCount = results.filter((r) => r.ok).length;
    const conflictCount = results.filter((r) => r.conflict).length;
    if (operations.length) {
      audit(orgId, req.user.id, 'sync_push', 'sync', null, {
        operations: operations.length,
        ok: okCount,
        conflicts: conflictCount,
        failed: results.length - okCount,
      });
    }
    res.json({ results, serverTime: new Date().toISOString(), cursor: currentCursor() });
  } catch (error) {
    next(error);
  }
});

/* ---------------- conflicts ---------------- */
router.get('/conflicts', (req, res) => {
  const orgId = req.org.id;
  const includeResolved = String(req.query.status || 'open') === 'all';
  const conflicts = store
    .find('syncConflicts', (c) => c && c.orgId === orgId && (includeResolved || c.status === 'open'))
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  res.json({ conflicts, serverTime: new Date().toISOString() });
});

router.post('/conflicts/:id/resolve', async (req, res, next) => {
  try {
    const orgId = req.org.id;
    const resolution = req.body && req.body.resolution;
    if (!['server', 'client', 'merge'].includes(resolution)) {
      return res.status(400).json({ error: "resolution must be 'server', 'client' or 'merge'" });
    }
    const conflict = store.findOne('syncConflicts', (c) => c.id === req.params.id && c.orgId === orgId);
    if (!conflict) return res.status(404).json({ error: 'Conflict not found' });
    if (conflict.status !== 'open') {
      return res.json({ conflict, applied: conflict.status === 'resolved' && conflict.resolution !== 'server', alreadyResolved: true });
    }
    if (resolution === 'merge' && FINANCIAL_COLLECTIONS.has(conflict.collection)) {
      return res.status(400).json({
        error: 'Financial record conflicts require an explicit keep-server or use-mine resolution.',
        code: 'FINANCIAL_CONFLICT_REQUIRES_EXPLICIT_RESOLUTION',
      });
    }

    const nowIso = new Date().toISOString();
    if (resolution === 'server') {
      const updated = store.update('syncConflicts', conflict.id, {
        status: 'resolved',
        resolution: 'server',
        resolvedAt: nowIso,
        resolvedBy: req.user.id,
      });
      const op = store.findOne('syncOperations', (r) => r.orgId === orgId && r.operationId === conflict.operationId);
      if (op) store.update('syncOperations', op.id, { status: 'discarded', resolution: 'server', completedAt: nowIso });
      audit(orgId, req.user.id, 'sync_conflict_resolve', 'syncConflict', conflict.id, { resolution, recordId: conflict.recordId });
      return res.json({ conflict: updated, applied: false });
    }

    const op = {
      method: conflict.method,
      path: conflict.path,
      body: conflict.clientBody || {},
      force: true,
      resolvedConflict: true,
    };
    const replay = await replayOperation(req, op, conflict.path, `${conflict.idempotencyKey}:resolved`, {
      'X-Sync-Operation-Id': conflict.operationId,
      'X-Sync-Resolution': resolution,
    });
    if (replay.networkError) {
      return res.status(502).json({ error: 'Could not reach the backend to apply the resolution. Retry.', code: 'REPLAY_FAILED' });
    }
    if (!replay.ok) {
      store.update('syncConflicts', conflict.id, { lastResolutionError: replay.body && (replay.body.error || replay.body.message) || `Request failed (${replay.status})` });
      return res.status(replay.status >= 500 ? 502 : replay.status).json({
        error: (replay.body && (replay.body.error || replay.body.message)) || `Resolution failed (${replay.status})`,
        resolutionStatus: replay.status,
        body: replay.body,
        conflict,
      });
    }

    const updated = store.update('syncConflicts', conflict.id, {
      status: 'resolved',
      resolution,
      resolvedAt: nowIso,
      resolvedBy: req.user.id,
      resolutionResult: { status: replay.status, body: replay.body || null },
    });
    const opRec = store.findOne('syncOperations', (r) => r.orgId === orgId && r.operationId === conflict.operationId);
    if (opRec) {
      store.update('syncOperations', opRec.id, {
        status: 'done',
        httpStatus: replay.status,
        responseBody: replay.body || null,
        error: null,
        resolution,
        completedAt: nowIso,
      });
    }
    audit(orgId, req.user.id, 'sync_conflict_resolve', 'syncConflict', conflict.id, {
      resolution,
      recordId: conflict.recordId,
      collection: conflict.collection,
    });
    res.json({ conflict: updated, applied: true, result: { status: replay.status, body: replay.body || null } });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
module.exports.SYNC_COLLECTION_MODULES = SYNC_COLLECTION_MODULES;
module.exports.FINANCIAL_COLLECTIONS = FINANCIAL_COLLECTIONS;
module.exports.validateOperationPath = validateOperationPath;
