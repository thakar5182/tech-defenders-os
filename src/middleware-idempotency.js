'use strict';
/**
 * Idempotency-Key middleware for write requests.
 *
 * Additive and opt-in: only requests that send an `Idempotency-Key` header are
 * affected, so existing web application clients behave exactly as before.
 * Used by mobile sync outbox replay and available to any API client that needs
 * safe retries (duplicate invoices/payments/customers are prevented).
 */
const crypto = require('crypto');
const store = require('../db/store');
const { rateLimit } = require('./middleware');

const TTL_MS = 24 * 60 * 60 * 1000;

function fingerprintOf(req) {
  const body = req.body === undefined ? '' : JSON.stringify(req.body);
  return crypto.createHash('sha256').update(`${req.method}:${req.originalUrl}:${body}`).digest('hex');
}

function idempotencyMiddleware(req, res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  const key = req.get('Idempotency-Key');
  if (!key) return next();
  if (!req.user || !req.org) return res.status(401).json({ error: 'Authentication required' });
  if (typeof key !== 'string' || key.length < 8 || key.length > 200) {
    return res.status(400).json({ error: 'Idempotency-Key must be between 8 and 200 characters', code: 'INVALID_IDEMPOTENCY_KEY' });
  }
  if (!rateLimit(`idem:${req.org.id}:${req.user.id}`, 600, 60_000)) {
    return res.status(429).json({ error: 'Too many requests. Please slow down.' });
  }

  const fp = fingerprintOf(req);
  const existing = store.findOne(
    'idempotencyKeys',
    (r) => r.orgId === req.org.id && r.userId === req.user.id && r.key === key
  );
  if (existing) {
    const age = Date.now() - new Date(existing.createdAt).getTime();
    if (age > TTL_MS) {
      store.remove('idempotencyKeys', existing.id);
    } else if (existing.status === 'pending') {
      return res.status(409).json({ error: 'A request with this idempotency key is already in progress', code: 'IDEMPOTENCY_IN_PROGRESS' });
    } else {
      if (existing.fingerprint !== fp) {
        return res.status(409).json({ error: 'Idempotency key was already used for a different request', code: 'IDEMPOTENCY_KEY_REUSED' });
      }
      res.setHeader('Idempotent-Replayed', 'true');
      return res.status(existing.statusCode || 200).json(existing.responseBody ?? {});
    }
  }

  const rec = store.insert('idempotencyKeys', {
    orgId: req.org.id,
    userId: req.user.id,
    key,
    fingerprint: fp,
    method: req.method,
    path: req.originalUrl,
    status: 'pending',
    statusCode: null,
    responseBody: null,
  });

  let finished = false;
  const finish = (statusCode, body) => {
    if (finished) return;
    finished = true;
    const current = store.byId('idempotencyKeys', rec.id);
    if (!current) return;
    // Transient server failures must be retryable with the same key.
    if (statusCode >= 500) {
      store.remove('idempotencyKeys', rec.id);
      return;
    }
    store.update('idempotencyKeys', rec.id, {
      status: 'completed',
      statusCode,
      responseBody: body === undefined ? null : body,
    });
  };

  const originalJson = res.json.bind(res);
  res.json = (body) => {
    finish(res.statusCode, body);
    return originalJson(body);
  };
  const originalEnd = res.end.bind(res);
  res.end = (...args) => {
    if (!finished && res.statusCode >= 200) finish(res.statusCode, null);
    return originalEnd(...args);
  };
  next();
}

module.exports = { idempotencyMiddleware };
