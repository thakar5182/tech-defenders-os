'use strict';
/**
 * Permanent protection for the primary Super Admin account.
 *
 * The primary is identified by an explicit `primarySuperAdmin` flag when present,
 * falling back to the stable platform email. Password changes are only allowed
 * through the dedicated authorized security operation in src/routes/admin.js.
 * Normal self-service, admin resets and seed/deployment sync paths are blocked.
 */
const store = require('../db/store');
const { audit } = require('./util');

const PRIMARY_EMAIL = String(process.env.PRIMARY_SUPERADMIN_EMAIL || 'superadmin@techdefenderss.com')
  .trim()
  .toLowerCase();

function findPrimaryInRecords(users) {
  if (!Array.isArray(users)) return null;
  const flagged = users.find(u => u && u.role === 'super_admin' && u.primarySuperAdmin === true);
  if (flagged) return flagged;
  return users.find(u => u && u.role === 'super_admin' && String(u.email || '').toLowerCase() === PRIMARY_EMAIL) || null;
}

function findPrimarySuperAdmin() {
  return findPrimaryInRecords(store.find('users', () => true));
}

function isPrimarySuperAdmin(user) {
  if (!user) return false;
  if (user.primarySuperAdmin === true) return true;
  const primary = findPrimarySuperAdmin();
  return !!primary && primary.id === user.id;
}

function assertPrimaryActor(user) {
  if (!user) return { ok: false, status: 401, reason: 'Authentication required' };
  if (user.role !== 'super_admin') return { ok: false, status: 403, reason: 'Super Admin access required' };
  if (!isPrimarySuperAdmin(user)) return { ok: false, status: 403, reason: 'Only the primary Super Admin may perform this operation' };
  return { ok: true, status: 200, reason: null };
}

function validateNewPassword(currentPassword, newPassword) {
  const next = String(newPassword || '');
  if (next.length < 10) return 'New password must be at least 10 characters';
  if (next === String(currentPassword || '')) return 'New password must be different from the current password';
  return null;
}

function requestMeta(req, actor, target, action, phase, reason) {
  return {
    action,
    phase,
    reason: reason || null,
    actorUserId: actor?.id || null,
    actorEmail: actor?.email || null,
    actorRole: actor?.role || null,
    targetUserId: target?.id || null,
    targetEmail: target?.email || null,
    targetRole: target?.role || null,
    ip: String(req.get('X-Forwarded-For') || req.ip || '').split(',')[0].trim(),
    userAgent: String(req.get('User-Agent') || '').slice(0, 300),
    route: req.originalUrl,
    at: new Date().toISOString()
  };
}

function auditFor(req, actor, target, action, phase, reason, extraMeta) {
  const primary = findPrimarySuperAdmin();
  const orgId = primary?.orgId || actor?.orgId || null;
  if (!orgId) return null;
  const meta = requestMeta(req, actor, target, action, phase, reason);
  if (extraMeta) Object.assign(meta, extraMeta);
  audit(orgId, actor?.id || null, action, 'user', target?.id || null, meta);
  return true;
}

function auditAttempt(req, actor, target, action = 'super_admin_password_attempt') {
  return auditFor(req, actor || null, target || null, action, 'attempt', null);
}

function auditBlocked(req, actor, target, action, reason) {
  return auditFor(req, actor || null, target || null, action, 'blocked', reason);
}

function auditSuccess(req, actor, target, action, meta = {}) {
  return auditFor(req, actor || null, target || null, action, 'success', null, meta);
}

function auditPasswordAttempt(req, _res, next) {
  const target = req.params?.id ? store.byId('users', req.params.id) : req.user || null;
  auditAttempt(req, req.user || null, target);
  next();
}

module.exports = {
  PRIMARY_EMAIL,
  findPrimaryInRecords,
  findPrimarySuperAdmin,
  isPrimarySuperAdmin,
  assertPrimaryActor,
  validateNewPassword,
  auditAttempt,
  auditBlocked,
  auditSuccess,
  auditPasswordAttempt
};