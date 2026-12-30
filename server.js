/**
 * Tech Defenders Business OS - Application Server
 * -----------------------------------------------
 * Express app that:
 *  - applies security headers
 *  - serves the black/gold/white SPA from /public
 *  - mounts all API routes under /api with JWT auth + RBAC
 *  - initializes a clean workspace and login accounts on first boot
 *
 * Start:  node server.js      (or: npm start)
 */
'use strict';
require('./src/load-env')();
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const cookieParser = require('cookie-parser');

const store = require('./db/store');
const { attachUser, enforceAppAccess } = require('./src/middleware');
const { idempotencyMiddleware } = require('./src/middleware-idempotency');
const monitoring = require('./src/services/monitoring');
const jobQueue = require('./src/services/job-queue');
const packageInfo = require('./package.json');

/* Load durable storage before serving requests. JSON remains available for
 * local development/tests; production can require PostgreSQL explicitly. */
async function initializeData() {
  let lastError;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      await store.initialize();
      if (process.env.NODE_ENV === 'production' && process.env.REQUIRE_PERSISTENT_STORAGE === 'true' && !store.status().durable) {
        throw new Error('Persistent storage is required. Configure DATABASE_URL before starting production.');
      }
      if ((process.env.AUTO_SEED || 'true') === 'true') {
        if (store.isEmpty()) console.log('[boot] Empty database detected - initializing a clean Tech Defenders One workspace...');
        await require('./db/seed').run(false);
      }
      return store.status();
    } catch (error) {
      lastError = error;
      if (attempt < 3) await new Promise(resolve => setTimeout(resolve, attempt * 600));
    }
  }
  throw lastError;
}

let bootReady;
if (process.env.DATABASE_URL) {
  bootReady = initializeData();
} else {
  // Keep local/test startup synchronous for the existing test harness.
  store.load();
  bootReady = (process.env.AUTO_SEED || 'true') === 'true'
    ? require('./db/seed').run(false).then(() => store.status())
    : Promise.resolve(store.status());
}

const app = express();
app.disable('x-powered-by');
if (process.env.TRUST_PROXY === 'true' || process.env.NODE_ENV === 'production') app.set('trust proxy', 1);
app.use(express.json({
  limit: '2mb',
  verify: (req, res, buffer) => { req.rawBody = Buffer.from(buffer); }
}));
app.use(cookieParser());
app.use(monitoring.middleware);

/* No API or static response is served before PostgreSQL hydration completes. */
app.use(async (_req, res, next) => {
  try {
    await bootReady;
    if (process.env.VERCEL && process.env.DATABASE_URL) await store.reload();
    next();
  } catch (error) { res.status(503).json({ error: 'Service initialization failed', code: 'STORAGE_NOT_READY' }); }
});

/* Serverless functions may freeze as soon as the response ends, so pending
 * PostgreSQL flushes must finish before the response is closed. */
if (process.env.VERCEL) {
  app.use((req, res, next) => {
    const end = res.end.bind(res);
    let finishing = false;
    res.end = function (...args) {
      if (finishing) return end(...args);
      finishing = true;
      store.flush().catch(error => console.error('[storage] Persistence failed:', error.message)).finally(() => end(...args));
      return res;
    };
    next();
  });
}

/* request identity + same-origin guard for cookie-authenticated writes */
app.use((req, res, next) => {
  const requestId = req.get('X-Request-ID') || crypto.randomUUID();
  req.requestId = requestId;
  res.setHeader('X-Request-ID', requestId);
  if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    const origin = req.get('Origin');
    if (origin) {
      try {
        if (new URL(origin).host !== req.get('host')) return res.status(403).json({ error: 'Cross-origin request blocked' });
      } catch (_) { return res.status(403).json({ error: 'Invalid request origin' }); }
    }
  }
  next();
});

/* basic security headers */
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('Permissions-Policy', 'camera=(self), microphone=(self), geolocation=(self)');
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self' 'unsafe-inline' https://accounts.google.com; style-src 'self' 'unsafe-inline' https://accounts.google.com https://fonts.googleapis.com; img-src 'self' data: blob: https://*.googleusercontent.com; media-src 'self' blob:; font-src 'self' data: https://fonts.gstatic.com; frame-src https://accounts.google.com; connect-src 'self' https://accounts.google.com"
  );
  next();
});

/* attach authenticated user (if any) to every request */
app.use(attachUser);
app.use(enforceAppAccess);
app.use('/api', idempotencyMiddleware);

/* ---------------- API routes ---------------- */
app.get('/api/health', (req, res) => {
  const storage = store.status();
  res.status(storage.ready ? 200 : 503).json({
    ok: storage.ready,
    name: 'Tech Defenders One',
    version: packageInfo.version,
    mobileApi: true,
    storage: { mode: storage.mode, durable: storage.durable, ready: storage.ready, schemaVersion: storage.schemaVersion, normalizedRecords: storage.normalizedRecords },
    time: new Date().toISOString()
  });
});
app.use('/api/auth', require('./src/routes/auth'));
app.use('/api/security', require('./src/routes/security'));
app.use('/api/dashboard', require('./src/routes/dashboard'));
app.use('/api/crm', require('./src/routes/crm'));
app.use('/api/customer-tools', require('./src/routes/customer-tools'));
app.use('/api/sales', require('./src/routes/sales'));
app.use('/api/collections', require('./src/routes/collection-controls'));
app.use('/api/sales-operations', require('./src/routes/sales-operations'));
app.use('/api/purchase', require('./src/routes/purchase'));
app.use('/api/inventory', require('./src/routes/inventory'));
app.use('/api/inventory-controls', require('./src/routes/inventory-controls'));
app.use('/api/manufacturing', require('./src/routes/manufacturing'));
app.use('/api/service', require('./src/routes/service'));
app.use('/api/finance', require('./src/routes/finance'));
app.use('/api/finance-controls', require('./src/routes/finance-controls'));
app.use('/api/finance-production', require('./src/routes/finance-production'));
app.use('/api/phase2', require('./src/routes/phase2'));
app.use('/api/enterprise-controls', require('./src/routes/enterprise-controls'));
app.use('/api/business-hub', require('./src/routes/business-hub'));
app.use('/api/ai-command', require('./src/routes/ai-command'));
app.use('/api/reports', require('./src/routes/reports'));
app.use('/api/report-controls', require('./src/routes/report-controls'));
app.use('/api/admin', require('./src/routes/admin'));
app.use('/api/localization', require('./src/routes/localization'));
app.use('/api/workspace', require('./src/routes/document-self-service'));
app.use('/api/backups', require('./src/routes/backup-controls'));
app.use('/api/monitoring', require('./src/routes/monitoring'));
app.use('/api/subscription', require('./src/routes/subscriptions'));
app.use('/api/integrations', require('./src/routes/integrations'));
app.use('/api/whatsapp', require('./src/routes/whatsapp'));
app.use('/api/ops', require('./src/routes/operations'));
app.use('/api/marketing-automation', require('./src/routes/marketing-automation'));
app.use('/api/portal', require('./src/routes/portal'));
app.use('/api/mobile', require('./src/routes/mobile'));
app.use('/api/p0', require('./src/routes/p0-operations'));
const advancedRoutes = require('./src/routes/advanced');
app.use('/api/v3', advancedRoutes);
app.use('/api/attachments', require('./src/routes/attachments'));
app.use('/api/hub', require('./src/routes/hub'));
app.use('/api/vapt', require('./src/routes/vapt'));
app.use('/api/hosting', require('./src/routes/hosting'));
app.use('/api/sync', require('./src/routes/sync'));

/* Vercel Cron invokes this daily; CRON_SECRET is generated by the platform bearer header. */
app.get('/api/cron/maintenance', async (req, res) => {
  const secret = String(process.env.CRON_SECRET || '');
  if (!secret || req.get('authorization') !== `Bearer ${secret}`) return res.status(401).json({ error: 'Unauthorized' });
  if (typeof maintenanceHandler !== 'function') return res.status(503).json({ error: 'Maintenance worker unavailable' });
  try {
    const result = await maintenanceHandler();
    await store.flush();
    res.json({ ok: true, result });
  } catch (error) {
    console.error('[cron] maintenance failed:', error.message);
    res.status(500).json({ error: 'Maintenance failed' });
  }
});

/* API 404 */
app.use('/api', (req, res) => res.status(404).json({ error: 'API endpoint not found' }));

/* ---------------- static frontend ---------------- */
const PUBLIC_DIR = path.join(__dirname, 'public');
app.use(express.static(PUBLIC_DIR, {
  index: false,
  setHeaders: (res, filePath) => {
    if (/\.(js|css|html)$/i.test(filePath)) res.setHeader('Cache-Control', 'no-cache');
  }
}));
app.get('/', (req, res) => res.sendFile(path.join(PUBLIC_DIR, 'landing-v3.html')));
app.get('/login', (req, res) => res.sendFile(path.join(PUBLIC_DIR, 'login.html')));
app.get('/index.html', (req, res) => res.redirect(302, '/login'));
app.get('/app', (req, res) => res.sendFile(path.join(PUBLIC_DIR, 'app.html')));
app.get('/app/*', (req, res) => res.sendFile(path.join(PUBLIC_DIR, 'app.html')));
app.get('/portal', (req, res) => res.sendFile(path.join(PUBLIC_DIR, 'portal.html')));

/* global error handler - never leak stack traces */
app.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
  console.error('[error]', err.message);
  res.status(err.status || 500).json({ error: err.expose ? err.message : 'Internal server error' });
});

/* ---------------- boot ---------------- */
if (require.main === module) {
  const PORT = Number(process.env.PORT) || 4173;
  let server;
  bootReady.then(() => {
    server = app.listen(PORT, () => {
    console.log('');
    console.log('  ================================================');
    console.log(`   TECH DEFENDERS ONE v${packageInfo.version} · FOUNDATION`);
    console.log(`   Running at  http://localhost:${PORT}`);
    console.log(`   Storage: ${store.status().mode}`);
    console.log('  ================================================');
    console.log('');
    });
  }).catch(error => { console.error('[boot]', error.message); process.exit(1); });

  const shutdown = async signal => {
    console.log(`\n[shutdown] ${signal} received - flushing data...`);
    try { await store.flush(); } catch (error) { console.error('[shutdown]', error.message); }
    if (!server) return process.exit(0);
    server.close(async () => { await store.close().catch(() => {}); process.exit(0); });
    setTimeout(() => process.exit(1), 5000).unref();
  };
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}
if ((process.env.AUTO_BACKUP || 'true') === 'true' && process.env.NODE_ENV !== 'test' && !process.env.VERCEL) {
  bootReady.then(() => {
    console.log('[backup] Startup snapshot:', store.backupSync());
    setInterval(() => {
      try { console.log('[backup] Daily snapshot:', store.backupSync()); }
      catch (error) { console.error('[backup] Snapshot failed:', error.message); }
    }, 24 * 60 * 60 * 1000).unref();
  }).catch(() => {});
}

let maintenanceHandler = null;
if (process.env.NODE_ENV !== 'test') {
  const communications = require('./src/services/communications');
  const automations = require('./src/services/automation-engine');
  const backups = require('./src/services/backup-service');
  maintenanceHandler = async () => {
    const result = {};
    if ((process.env.AUTO_BACKUP || 'true') === 'true') result.backups = await backups.runDuePolicies();
    result.email = await communications.runEmailWorker();
    result.automation = await automations.runAutomationWorker();
    if ((process.env.AUTO_AUTOMATION || 'true') === 'true') result.scheduled = await advancedRoutes.runScheduledAutomations();
    try {
      const { runRemindersForOrg } = require('./src/services/reminders');
      let created = 0;
      for (const org of store.find('organizations')) created += runRemindersForOrg(org.id).created;
      result.reminders = created;
    } catch (error) { result.remindersError = error.message; }
    try {
      const waReminders = require('./src/services/whatsapp-reminders');
      let waCount = 0;
      for (const org of store.find('organizations')) {
        const out = await waReminders.runWhatsAppRemindersForOrg(org.id);
        waCount += out.triggered;
      }
      result.whatsappReminders = waCount;
    } catch (error) { result.whatsappRemindersError = error.message; }
    return result;
  };
  jobQueue.register('system.maintenance', maintenanceHandler);
  if (!process.env.VERCEL) {
    bootReady.then(() => {
      const scheduleMaintenance = () => jobQueue.enqueue('system.maintenance', {}, { idempotencyKey: 'maintenance:' + new Date().toISOString().slice(0, 16), maxAttempts: 3 });
      scheduleMaintenance();
      setInterval(scheduleMaintenance, 60_000).unref();
      jobQueue.start();
    }).catch(() => {});
  }
}

app.ready = bootReady;
module.exports = app;
