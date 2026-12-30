/**
 * Tech Defenders Business OS - Data Layer
 * ---------------------------------------
 * Synchronous in-memory document API backed by either PostgreSQL
 * (DATABASE_URL) for production or atomic JSON files for local use/tests.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const DATA_DIR = process.env.DATA_DIR
  ? path.resolve(process.env.DATA_DIR)
  : path.join(__dirname, '..', 'data');

const COLLECTIONS = [
  'organizations', 'subscriptions', 'subscriptionEvents', 'branches', 'users', 'sequences',
  'leads', 'customers', 'customerContacts', 'customerAddresses', 'meetings', 'suppliers', 'deals', 'tasks', 'activities',
  'products', 'productCategories', 'warehouses', 'stockReservations', 'priceLists', 'assetRegister', 'stockIncidents',
  'inventoryLots', 'inventorySerials', 'qualityInspections', 'ncrRecords', 'stockHolds',
  'warehouseBins', 'cycleCounts', 'stockTransferRequests', 'reorderRecommendations',
  'quotations', 'proformas', 'salesOrders', 'deliveryChallans', 'salesVisits', 'dispatchRecords', 'gatePasses',
  'invoices', 'receipts', 'creditNotes', 'debitNotes',
  'requisitions', 'rfqs', 'purchaseOrders', 'grns',
  'purchaseInvoices', 'purchaseReturns', 'supplierPayments',
  'stockLedger', 'boms', 'jobOrders',
  'amcContracts', 'amcAssets', 'maintenanceSchedules', 'serviceChecklists', 'serviceFeedback', 'tickets', 'ticketMessages', 'serviceSlaPolicies',
  'serviceVisits', 'serviceMedia', 'serviceSignatures', 'serviceEscalations',
  'accounts', 'journals', 'expenses', 'bankAccounts', 'bankTransactions', 'bankStatementImports', 'bankReconciliations', 'costCenters', 'pettyCashTransactions', 'chequeRegisters',
  'employees', 'leaveRequests', 'departments', 'designations', 'holidays',
  'jobOpenings', 'candidates', 'performanceReviews', 'trainingCourses', 'trainingEnrollments',
  'approvalWorkflows', 'approvalRequests',
  'automationRules', 'automationWorkflows', 'backgroundJobs', 'integrationConfigs', 'messageDeliveries',
  'importJobs', 'importFiles', 'importRecords', 'importMappings', 'importErrors',
  'clientDocuments', 'customerDocuments', 'supplierDocuments', 'employeeDocuments', 'documentFolders', 'documentGovernance', 'documentApprovals', 'documentAccessEvents', 'portalAccess', 'portalActivities',
  'emailTemplates', 'emailCampaigns', 'emailQueue', 'emailSuppressions', 'communicationLogs',
  'automationExecutions', 'whatsappIntegrations',
  'providerWebhooks', 'gstSubmissions', 'aiDrafts', 'authChallenges', 'authSessions', 'securityEvents',
  'savedReports', 'reportSchedules', 'reportRuns', 'notifications', 'auditEvents', 'backupRestoreRequests',
  'mobileDevices', 'mobileAttendance', 'mobileCrashReports',
  'attendanceRecords', 'shifts', 'salaryComponents', 'payrollPolicies', 'payrollRuns', 'payslips',
  'salaryStructures', 'payrollAdjustments', 'financialPeriods', 'openingBalances', 'tdsRecords', 'taxDeductions', 'accountingAdjustments', 'financialVerifications',
  'gstPortalReturns', 'accountingCloseSnapshots', 'documentRevisions',
  'projects', 'projectMilestones', 'workOrders', 'timesheets', 'projectTemplates', 'projectExpenses', 'mentions', 'backupSnapshots', 'backupPolicies', 'backupAgentHeartbeats', 'disasterRecoveryLogs'
  ,'customerSegments', 'assignmentRules', 'recurringInvoiceProfiles', 'customerRecurring', 'paymentLinks'
  ,'followUpSequences', 'followUpEnrollments', 'quotationVersions', 'rmaRequests', 'salesTargets', 'salesCommissions'
  ,'purchaseMatchReviews', 'landedCostAllocations', 'workCenters', 'manufacturingRoutings', 'mrpRuns'
  ,'serviceDispatches', 'technicianTimeLogs', 'knowledgeArticles'
  ,'apiKeys', 'apiWebhooks', 'apiRequestLogs', 'customReports'
  ,'communicationSegments', 'communicationConsents', 'templateApprovals', 'inboundCommunications'
  ,'unsubscribeEvents', 'campaignEvents', 'communicationTimelines'
  ,'commerceCatalogs', 'commercePrices', 'commerceCarts', 'commerceOrders'
  ,'aiConversations', 'aiRecommendations', 'aiActionRequests', 'salesDocuments'
  ,'attachments', 'savedViews', 'searchHistory', 'vaptAssessments', 'vaptFindings', 'hostingRecords'
  ,'whatsappAccounts', 'whatsappMessages', 'whatsappTemplates', 'whatsappReminders', 'whatsappPreferences', 'whatsappSharePersist'
  ,'whatsappConversationMeta'
  ,'syncChanges', 'syncOperations', 'syncConflicts', 'idempotencyKeys'
  ,'platformLocalization', 'exchangeRates', 'countryConfigHistory'
];

const db = {};
const dirty = new Set();
let loaded = false;
let mode = 'json';
let pool = null;
let timer = null;
let writeChain = Promise.resolve();
let lastPersistenceError = null;
let schemaVersion = 0;

function filePath(col) { return path.join(DATA_DIR, col + '.json'); }
function emptyMemory() { for (const col of COLLECTIONS) db[col] = []; }

function loadJsonIntoMemory() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  for (const col of COLLECTIONS) {
    const file = filePath(col);
    db[col] = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : [];
  }
}

function load() {
  if (loaded) return;
  if (process.env.DATABASE_URL) {
    throw new Error('PostgreSQL storage must be initialized with await store.initialize() before use');
  }
  mode = 'json';
  loadJsonIntoMemory();
  loaded = true;
  initSyncSeq();
}

async function initialize(options = {}) {
  if (loaded && !options.force) return;
  const databaseUrl = options.databaseUrl === undefined ? process.env.DATABASE_URL : options.databaseUrl;
  if (!databaseUrl && !options.pool) {
    load();
    return;
  }

  mode = 'postgres';
  pool = options.pool;
  if (!pool) {
    const { Pool } = require('pg');
    pool = new Pool({
      connectionString: databaseUrl,
      ssl: process.env.DATABASE_SSL === 'false' ? false : { rejectUnauthorized: false },
      max: Math.max(1, Math.min(Number(process.env.DATABASE_POOL_MAX) || 5, 10)),
      connectionTimeoutMillis: Number(process.env.DATABASE_CONNECT_TIMEOUT_MS) || 15000
    });
  }

  await pool.query(`
    CREATE TABLE IF NOT EXISTS td_collections (
      name TEXT PRIMARY KEY,
      records JSONB NOT NULL DEFAULT '[]'::jsonb,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  schemaVersion = await require('./migrations').runMigrations(pool);
  const result = await pool.query('SELECT name, records FROM td_collections');
  emptyMemory();
  for (const row of result.rows) {
    if (COLLECTIONS.includes(row.name) && Array.isArray(row.records)) db[row.name] = row.records;
  }
  loaded = true;
  lastPersistenceError = null;
  initSyncSeq();

  if (result.rows.length === 0 && process.env.MIGRATE_JSON_TO_DATABASE === 'true') {
    for (const col of COLLECTIONS) {
      const file = filePath(col);
      db[col] = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : [];
      dirty.add(col);
    }
    await flush();
  }
}

/* Serverless instances must not serve stale in-memory copies after another
 * instance writes; reload the snapshot before each request. */
async function reload() {
  if (mode !== 'postgres' || !pool || !loaded) return;
  await flush();
  const result = await pool.query('SELECT name, records FROM td_collections');
  emptyMemory();
  for (const row of result.rows) {
    if (COLLECTIONS.includes(row.name) && Array.isArray(row.records)) db[row.name] = row.records;
  }
  lastPersistenceError = null;
  initSyncSeq();
}

function ensureLoaded() { if (!loaded) load(); }

/* Existing PostgreSQL workspaces do not have a row for a collection until its
 * first write. Keep new collections safe during rolling production updates. */
function collection(col) {
  ensureLoaded();
  if (!COLLECTIONS.includes(col)) throw new Error(`Unknown collection: ${col}`);
  if (!Array.isArray(db[col])) db[col] = [];
  return db[col];
}

function scheduleFlush() {
  if (timer) return;
  timer = setTimeout(() => {
    timer = null;
    flush().catch(error => console.error('[storage] Persistence failed:', error.message));
  }, 40);
}

function save(...cols) {
  ensureLoaded();
  for (const col of cols) {
    if (!COLLECTIONS.includes(col)) throw new Error(`Unknown collection: ${col}`);
    dirty.add(col);
  }
  scheduleFlush();
}

function writeJsonCollections(list, snapshots) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  for (const col of list) {
    const file = filePath(col);
    fs.writeFileSync(file + '.tmp', JSON.stringify(snapshots[col]));
    fs.renameSync(file + '.tmp', file);
  }
}

async function writePostgresCollections(list, snapshots) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    for (const col of list) {
      await client.query(
        `INSERT INTO td_collections (name, records, updated_at)
         VALUES ($1, $2::jsonb, NOW())
         ON CONFLICT (name) DO UPDATE
         SET records = EXCLUDED.records, updated_at = NOW()`,
        [col, JSON.stringify(snapshots[col])]
      );
      await client.query('DELETE FROM td_records WHERE collection = $1', [col]);
      await client.query(
        `INSERT INTO td_records (collection, id, org_id, record, updated_at)
         SELECT $1, item->>'id', NULLIF(item->>'orgId', ''), item, NOW()
         FROM jsonb_array_elements($2::jsonb) item
         WHERE item ? 'id'`,
        [col, JSON.stringify(snapshots[col])]
      );
    }
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

async function flush() {
  ensureLoaded();
  if (timer) { clearTimeout(timer); timer = null; }
  if (!dirty.size) return writeChain;

  const list = [...dirty];
  dirty.clear();
  const snapshots = Object.fromEntries(list.map(col => [col, structuredClone(db[col])]));
  writeChain = writeChain.catch(() => {}).then(async () => {
    try {
      if (mode === 'postgres') await writePostgresCollections(list, snapshots);
      else writeJsonCollections(list, snapshots);
      lastPersistenceError = null;
    } catch (error) {
      lastPersistenceError = error;
      for (const col of list) dirty.add(col);
      throw error;
    }
  });
  await writeChain;
  if (dirty.size) return flush();
}

function flushSync() {
  ensureLoaded();
  if (mode === 'postgres') {
    void flush().catch(error => console.error('[storage] Persistence failed:', error.message));
    return;
  }
  if (timer) { clearTimeout(timer); timer = null; }
  const list = [...dirty];
  dirty.clear();
  writeJsonCollections(list, Object.fromEntries(list.map(col => [col, db[col]])));
}

function id() { return crypto.randomUUID(); }
function now() { return new Date().toISOString(); }

/* Central change log for incremental mobile sync. Every mutation made through
 * this store (web UI, mobile replay, background jobs) appends a sequenced
 * entry so both platforms observe the same central database. */
const SYNC_LOG_EXCLUDED = new Set([
  'syncChanges', 'syncOperations', 'syncConflicts', 'idempotencyKeys',
  'authSessions', 'authChallenges', 'securityEvents', 'auditEvents',
  'providerWebhooks', 'apiRequestLogs', 'mobileCrashReports', 'notifications',
  'backgroundJobs', 'messageDeliveries', 'emailQueue',
]);
const SYNC_LOG_MAX = 20000;
let syncSeq = 0;

function initSyncSeq() {
  syncSeq = 0;
  const entries = Array.isArray(db.syncChanges) ? db.syncChanges : [];
  for (const entry of entries) {
    if (entry && Number(entry.seq) > syncSeq) syncSeq = Number(entry.seq);
  }
}
function logSyncChange(col, rec, op) {
  if (SYNC_LOG_EXCLUDED.has(col) || !rec || !rec.id) return;
  const changes = collection('syncChanges');
  syncSeq += 1;
  changes.push({
    id: id(),
    seq: syncSeq,
    orgId: rec.orgId || null,
    collection: col,
    recordId: rec.id,
    op,
    updatedAt: now(),
    version: rec.updatedAt || rec.createdAt || now(),
  });
  if (changes.length > SYNC_LOG_MAX) changes.splice(0, changes.length - SYNC_LOG_MAX);
  save('syncChanges');
}
function insert(col, obj) {
  const rec = Object.assign({ id: id(), createdAt: now() }, obj);
  collection(col).push(rec); save(col); logSyncChange(col, rec, 'insert'); return rec;
}
function insertMany(col, arr) {
  const records = collection(col);
  const added = [];
  for (const obj of arr) {
    const rec = Object.assign({ id: id(), createdAt: now() }, obj);
    records.push(rec);
    added.push(rec);
  }
  save(col);
  for (const rec of added) logSyncChange(col, rec, 'insert');
}
function update(col, recId, patch) {
  const rec = collection(col).find(item => item.id === recId);
  if (!rec) return null;
  Object.assign(rec, patch, { updatedAt: now() }); save(col); logSyncChange(col, rec, 'update'); return rec;
}
function remove(col, recId) {
  const records = collection(col);
  const index = records.findIndex(item => item.id === recId);
  if (index === -1) return false;
  const [removed] = records.splice(index, 1); save(col); logSyncChange(col, removed, 'delete'); return true;
}
function find(col, pred) { const records = collection(col); return pred ? records.filter(pred) : records.slice(); }
function findOne(col, pred) { return collection(col).find(pred) || null; }
function byId(col, recId) { return collection(col).find(item => item.id === recId) || null; }
function isEmpty() { ensureLoaded(); return db.users.length === 0; }

function reset() {
  if (timer) { clearTimeout(timer); timer = null; }
  dirty.clear(); emptyMemory(); loaded = true; syncSeq = 0;
  for (const col of COLLECTIONS) dirty.add(col);
  scheduleFlush();
}

function backupSync() {
  flushSync();
  const root = process.env.BACKUP_DIR
    ? path.resolve(process.env.BACKUP_DIR)
    : path.join(path.dirname(DATA_DIR), 'backups');
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const target = path.join(root, stamp);
  fs.mkdirSync(target, { recursive: true });
  for (const collection of COLLECTIONS) {
    fs.writeFileSync(path.join(target, collection + '.json'), JSON.stringify(db[collection] || []));
  }
  fs.writeFileSync(path.join(target, 'backup-manifest.json'), JSON.stringify({ createdAt: now(), mode, collections: COLLECTIONS }, null, 2));
  return target;
}

function status() {
  return { mode, durable: mode === 'postgres', ready: loaded && !lastPersistenceError,
    pendingCollections: dirty.size, schemaVersion,
    normalizedRecords: mode === 'postgres' && schemaVersion >= 2,
    error: lastPersistenceError ? 'persistence_error' : null };
}

async function query(sql, params = []) {
  if (mode !== 'postgres' || !pool) throw new Error('PostgreSQL query is unavailable in local storage mode');
  return pool.query(sql, params);
}

async function close() {
  await flush();
  if (pool && typeof pool.end === 'function') await pool.end();
  pool = null;
}

function _resetForTests() {
  if (timer) { clearTimeout(timer); timer = null; }
  dirty.clear(); loaded = false; mode = 'json'; pool = null; schemaVersion = 0;
  writeChain = Promise.resolve(); lastPersistenceError = null; syncSeq = 0;
  for (const col of COLLECTIONS) delete db[col];
}

module.exports = {
  db, COLLECTIONS, DATA_DIR, initialize, reload, load, save, flush, flushSync, reset,
  backupSync, status, close, id, now, insert, insertMany, update, remove, find,
  findOne, byId, isEmpty, query, _resetForTests
};
