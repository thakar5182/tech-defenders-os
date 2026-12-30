/**
 * Authentication routes:
 * POST /api/auth/register/request-otp - email a signup verification code
 * POST /api/auth/register/verify-otp  - verify code + create workspace
 * POST /api/auth/login     - email/password sign-in
 * POST /api/auth/login/request-otp    - email a passwordless sign-in code
 * POST /api/auth/login/verify-otp     - verify code + sign in
 * POST /api/auth/forgot    - email a single-use password reset link
 * POST /api/auth/reset     - consume reset token
 * GET  /api/auth/me        - current user + org + permissions
 * POST /api/auth/logout
 */
'use strict';
const express = require('express');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const store = require('../../db/store');
const {
  signToken, safeUser, requireAuth, loginLimiter, rateLimit,
  sessionCookieOptions, clearSessionCookieOptions
} = require('../middleware');
const { audit, effectiveAccess } = require('../util');
const policy = require('../super-admin-policy');
const { sendSystemEmail, ProviderError } = require('../services/integrations');
const googleIdentity = require('../services/google-identity');

const router = express.Router();

function sessionResponse(req, payload, token) {
  const mobileClient = req.get('X-TD-Client') === 'mobile' || req.body?.client === 'mobile';
  return mobileClient ? { ...payload, token } : payload;
}
function publicUser(u) {
  return safeUser(u);
}

function createLoginSession(req, user, method) {
  const now = new Date();
  const expiresAt = new Date(now.getTime() + (Number(process.env.SESSION_DAYS) || 7) * 86400000).toISOString();
  const forwarded = String(req.get('X-Forwarded-For') || '').split(',')[0].trim();
  return store.insert('authSessions', {
    orgId: user.orgId, userId: user.id, method, ip: forwarded || req.ip || req.socket.remoteAddress || '',
    userAgent: String(req.get('User-Agent') || '').slice(0, 300), createdAt: now.toISOString(), lastSeenAt: now.toISOString(),
    expiresAt, revokedAt: null, mfaVerified: !user.mfaEnabled
  });
}

function issueLogin(req, res, user, payload, method, activeOrgId) {
  const session = createLoginSession(req, user, method);
  const token = signToken(user, activeOrgId, session.id);
  res.cookie('td_token', token, sessionCookieOptions());
  return res.json(sessionResponse(req, { ...payload, mfaRequired: !!user.mfaEnabled }, token));
}

function recordSecurityEvent(req, details) {
  return store.insert('securityEvents', { orgId: details.orgId || null, userId: details.userId || null, type: details.type, severity: details.severity || 'info', email: normEmail(details.email), ip: String(req.get('X-Forwarded-For') || req.ip || '').split(',')[0].trim(), userAgent: String(req.get('User-Agent') || '').slice(0, 300), createdAt: new Date().toISOString(), details: details.details || '' });
}

const OTP_TTL_MS = Math.max(5, Math.min(Number(process.env.EMAIL_OTP_TTL_MINUTES) || 10, 30)) * 60_000;
const OTP_MAX_ATTEMPTS = 5;
const normEmail = value => String(value || '').trim().toLowerCase();
const validEmail = value => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normEmail(value));
const htmlEsc = value => String(value || '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));

function otpHash(salt, otp) {
  return crypto.createHash('sha256').update(`${salt}:${String(otp)}`).digest('hex');
}

function otpMatches(challenge, otp) {
  if (!challenge || !challenge.otpHash || !challenge.salt) return false;
  const left = Buffer.from(challenge.otpHash, 'hex');
  const right = Buffer.from(otpHash(challenge.salt, otp), 'hex');
  return left.length === right.length && crypto.timingSafeEqual(left, right);
}

function expireOldChallenges() {
  const cutoff = Date.now() - 24 * 60 * 60_000;
  for (const challenge of store.find('authChallenges', item => Number(item.expiresAt || 0) < cutoff)) {
    store.remove('authChallenges', challenge.id);
  }
}

function invalidateActiveChallenges(email, purpose) {
  for (const item of store.find('authChallenges', challenge =>
    challenge.email === email && challenge.purpose === purpose && !challenge.consumedAt
  )) store.update('authChallenges', item.id, { consumedAt: new Date().toISOString(), outcome: 'superseded' });
}

function createChallenge({ purpose, email, userId, registration }) {
  invalidateActiveChallenges(email, purpose);
  const otp = String(crypto.randomInt(100000, 1000000));
  const salt = crypto.randomBytes(18).toString('hex');
  const challenge = store.insert('authChallenges', {
    purpose, email, userId: userId || null, registration: registration || null,
    salt, otpHash: otpHash(salt, otp), expiresAt: Date.now() + OTP_TTL_MS,
    attempts: 0, maxAttempts: OTP_MAX_ATTEMPTS, consumedAt: null
  });
  return { challenge, otp };
}

function challengeResponse(challenge, otp, message) {
  const response = { challengeId: challenge.id, expiresInSeconds: Math.round(OTP_TTL_MS / 1000), message };
  if (process.env.NODE_ENV === 'test' && process.env.AUTH_TEST_OTP_DELIVERY === 'capture') response.testOtp = otp;
  return response;
}

async function deliverOtp({ challenge, otp, name, heading }) {
  if (process.env.NODE_ENV === 'test' && process.env.AUTH_TEST_OTP_DELIVERY === 'capture') return;
  await sendSystemEmail({
    to: challenge.email,
    name,
    subject: `${otp} is your Tech Defenders OS verification code`,
    text: `${heading}\n\nYour verification code is ${otp}. It expires in ${Math.round(OTP_TTL_MS / 60_000)} minutes. Do not share this code.`,
    html: `<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;padding:28px;border:1px solid #e6e4dd;border-radius:12px"><div style="font-size:12px;letter-spacing:.18em;color:#9a7721;font-weight:700">TECH DEFENDERS OS</div><h2 style="color:#151515">${htmlEsc(heading)}</h2><p style="color:#555">Use this one-time verification code:</p><div style="font-size:32px;letter-spacing:.24em;font-weight:800;color:#151515;background:#f7f2df;border:1px solid #d4af37;border-radius:10px;padding:16px;text-align:center">${otp}</div><p style="color:#666">It expires in ${Math.round(OTP_TTL_MS / 60_000)} minutes. Do not share this code with anyone.</p></div>`
  });
}

function validateChallenge(challengeId, otp, purpose) {
  const challenge = store.byId('authChallenges', String(challengeId || ''));
  if (!challenge || challenge.purpose !== purpose || challenge.consumedAt) return { error: 'Verification code is invalid or already used' };
  if (Date.now() > Number(challenge.expiresAt || 0)) {
    store.update('authChallenges', challenge.id, { consumedAt: new Date().toISOString(), outcome: 'expired' });
    return { error: 'Verification code has expired. Request a new code.' };
  }
  const attempts = Number(challenge.attempts || 0) + 1;
  if (!otpMatches(challenge, otp)) {
    store.update('authChallenges', challenge.id, {
      attempts,
      ...(attempts >= OTP_MAX_ATTEMPTS ? { consumedAt: new Date().toISOString(), outcome: 'attempts_exhausted' } : {})
    });
    return { error: attempts >= OTP_MAX_ATTEMPTS ? 'Too many incorrect attempts. Request a new code.' : 'Verification code is incorrect' };
  }
  store.update('authChallenges', challenge.id, { attempts, consumedAt: new Date().toISOString(), outcome: 'verified' });
  return { challenge };
}

function otpRequestAllowed(req, email, purpose) {
  const ip = req.ip || req.socket.remoteAddress || 'unknown';
  const key = crypto.createHash('sha256').update(`${purpose}:${ip}:${email}`).digest('hex');
  return rateLimit('email-otp:' + key, 3, 10 * 60_000);
}

/* default chart of accounts for a new organization */
function seedChartOfAccounts(orgId) {
  const coa = [
    ['1000', 'Cash in Hand', 'asset'], ['1010', 'Bank Account', 'asset'],
    ['1100', 'Accounts Receivable', 'asset'], ['1200', 'Inventory', 'asset'],
    ['1300', 'GST Input Credit', 'asset'],
    ['2000', 'Accounts Payable', 'liability'], ['2100', 'GST Output Payable', 'liability'],
    ['3000', 'Owner Capital', 'equity'], ['3100', 'Retained Earnings', 'equity'],
    ['4000', 'Sales Revenue', 'income'], ['4100', 'Service Revenue', 'income'],
    ['4200', 'AMC Revenue', 'income'],
    ['5000', 'Cost of Goods Sold', 'expense'], ['5100', 'Salaries', 'expense'],
    ['5200', 'Rent', 'expense'], ['5300', 'Utilities', 'expense'],
    ['5400', 'Marketing', 'expense'], ['5500', 'Travel', 'expense'],
    ['5600', 'Office Supplies', 'expense']
  ];
  for (const [code, name, type] of coa) {
    store.insert('accounts', { orgId, code, name, type });
  }
}

function validateRegistration(body) {
  const { name, email, password, company, phone, stateCode } = body || {};
  const emailValue = normEmail(email);
  if (!name || !email || !password || !company) {
    return { error: 'Name, email, password and company are required' };
  }
  if (!validEmail(emailValue)) return { error: 'A valid work email is required' };
  if (String(password).length < 8) return { error: 'Password must be at least 8 characters' };
  if (String(name).trim().length > 120 || String(company).trim().length > 180) return { error: 'Name or company is too long' };
  return { registration: {
    name: String(name).trim(), email: emailValue, company: String(company).trim(),
    phone: String(phone || '').trim().slice(0, 30), stateCode: String(stateCode || process.env.DEFAULT_STATE_CODE || '27').slice(0, 2),
    passwordHash: bcrypt.hashSync(String(password), 10)
  } };
}

function createOrganization(registration) {
  const { name, email, company, phone, stateCode, passwordHash } = registration;
  const org = store.insert('organizations', {
    name: company,
    legalName: company,
    gstin: '',
    pan: '',
    email,
    phone: phone || '',
    address: { line1: '', city: '', state: '', pincode: '' },
    stateCode,
    currency: 'INR',
    financialYearStart: new Date().getMonth() >= 3
      ? `${new Date().getFullYear()}-04-01`
      : `${new Date().getFullYear() - 1}-04-01`,
    timezone: 'Asia/Kolkata',
    taxMode: 'exclusive'
  });
  const user = store.insert('users', {
    orgId: org.id,
    name,
    email,
    passwordHash,
    role: 'admin',
    phone: phone || '',
    active: true,
    tokenVersion: 0,
    mustChangePassword: false,
    moduleAccess: {},
    dashboardWidgets: {}
  });
  // default numbering sequences
  for (const t of ['quotation', 'salesOrder', 'invoice', 'receipt', 'creditNote', 'requisition', 'rfq', 'purchaseOrder', 'grn', 'jobOrder', 'ticket', 'amc', 'journal', 'expense']) {
    store.insert('sequences', { orgId: org.id, type: t, nextNumber: 1 });
  }
  seedChartOfAccounts(org.id);
  store.insert('warehouses', { orgId: org.id, name: 'Main Warehouse', location: '' });
  audit(org.id, user.id, 'register', 'organization', org.id, { company });
  return { org, user };
}

// Public registration is disabled. Accounts are provisioned by Super Admin.

router.post('/login', loginLimiter, (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password) return res.status(400).json({ error: 'Email and password are required' });
  const user = store.findOne('users', u => u.email === String(email).trim().toLowerCase());
  if (!user || typeof user.passwordHash !== 'string' || !bcrypt.compareSync(String(password), user.passwordHash)) {
    const failed = recordSecurityEvent(req, { type: 'login_failed', severity: 'warning', email });
    const recent = store.find('securityEvents', row => row.type === 'login_failed' && row.email === normEmail(email) && Date.now() - new Date(row.createdAt).getTime() < 15 * 60_000);
    if (recent.length >= 5 && user) { recordSecurityEvent(req, { orgId: user.orgId, userId: user.id, type: 'suspicious_login', severity: 'danger', email, details: `${recent.length} failed attempts in 15 minutes` }); audit(user.orgId, null, 'suspicious_login', 'user', user.id, { ip: failed.ip, attempts: recent.length }); }
    return res.status(401).json({ error: 'Invalid email or password' });
  }
  if (!user.active) return res.status(403).json({ error: 'Account deactivated. Contact your administrator.' });
  store.update('users', user.id, { lastLoginAt: new Date().toISOString() });
  recordSecurityEvent(req, { orgId: user.orgId, userId: user.id, type: 'login_success', email: user.email });
  audit(user.orgId, user.id, 'login', 'user', user.id);
  return issueLogin(req, res, user, { user: publicUser(user) }, 'password');
});

// Google OAuth, OTP login, and public password reset are disabled. Accounts are provisioned by Super Admin.
router.get('/google/config', (req, res) => res.json({ enabled: false }));
router.post('/google', (req, res) => res.status(403).json({ error: 'Google sign-in is disabled. Use your assigned email and password.' }));
router.post('/forgot', (req, res) => {
  res.json({ message: 'Password resets are managed by your administrator. Contact your Super Admin to restore access.' });
});
router.post('/reset', (req, res) => {
  res.status(403).json({ error: 'Self-service password reset is disabled. Contact your administrator.' });
});
router.post('/register/request-otp', (req, res) => res.status(403).json({ error: 'Public signup is disabled. Accounts are created by your Super Admin.' }));
router.post('/register/verify-otp', (req, res) => res.status(403).json({ error: 'Public signup is disabled. Accounts are created by your Super Admin.' }));
router.post('/login/request-otp', (req, res) => res.status(403).json({ error: 'Email OTP sign-in is disabled. Use your email and password.' }));
router.post('/login/verify-otp', (req, res) => res.status(403).json({ error: 'Email OTP sign-in is disabled. Use your email and password.' }));

router.get('/session', (req, res) => {
  res.json({ authenticated: Boolean(req.user && req.org) });
});

router.get('/me', requireAuth, (req, res) => {
  const { permsForRole, effectiveAppAccess, effectiveDashboardWidgets } = require('../util');
  const loc = require('../localization');
  res.json({
    user: req.user,
    org: req.org,
    localization: loc.resolveOrgLocalization(req.org),
    permissions: permsForRole(req.user.role),
    moduleAccess: effectiveAccess(req.user),
    appAccess: effectiveAppAccess(req.user),
    dashboardWidgets: effectiveDashboardWidgets(req.user),
    mfaSetupRequired: false,
    mfaVerificationRequired: false,
    isSuperAdmin: req.user.role === 'super_admin'
  });
});

router.post('/change-password', policy.auditPasswordAttempt, requireAuth, (req, res) => {
  const { currentPassword, newPassword } = req.body || {};
  if (!currentPassword || !newPassword) return res.status(400).json({ error: 'Current and new password are required' });
  if (String(newPassword).length < 8) return res.status(400).json({ error: 'New password must be at least 8 characters' });
  const stored = store.byId('users', req.user.id);
  if (policy.isPrimarySuperAdmin(stored)) {
    policy.auditBlocked(req, req.user, stored, 'auth_change_password_blocked', 'Primary Super Admin password is protected; use the authorized security operation');
    return res.status(403).json({ error: 'The primary Super Admin password is protected. Use the authorized Super Admin security operation.' });
  }
  if (!stored || !bcrypt.compareSync(String(currentPassword), stored.passwordHash)) {
    return res.status(400).json({ error: 'Current password is incorrect' });
  }
  const updated = store.update('users', stored.id, {
    passwordHash: bcrypt.hashSync(String(newPassword), 10),
    mustChangePassword: false,
    tempPassword: undefined,
    resetToken: null,
    resetTokenHash: null,
    resetTokenAt: null,
    tokenVersion: (stored.tokenVersion || 0) + 1
  });
  delete updated.tempPassword;
  audit(stored.orgId, stored.id, 'password_changed', 'user', stored.id);
  const session = createLoginSession(req, updated, 'password_change');
  res.cookie('td_token', signToken(updated, req.org.id, session.id), sessionCookieOptions());
  res.json({ message: 'Password changed successfully', user: publicUser(updated) });
});

router.post('/logout', (req, res) => {
  if (req.authSession) store.update('authSessions', req.authSession.id, { revokedAt: new Date().toISOString(), revokedBy: req.user?.id || null });
  res.clearCookie('td_token', clearSessionCookieOptions());
  res.json({ message: 'Signed out' });
});

module.exports = router;
