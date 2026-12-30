'use strict';
/**
 * Global Localization & Country-Based Business Configuration API.
 * Mounted at /api/localization
 */
const express = require('express');
const store = require('../../db/store');
const { requireAuth, requireSuperAdmin } = require('../middleware');
const { audit } = require('../util');
const loc = require('../localization');

const router = express.Router();

function getPlatformSettings() {
  const existing = store.findOne('platformLocalization', r => r.key === 'global');
  if (existing) return existing;
  return {
    key: 'global',
    defaultCountry: 'IN',
    enabledCountries: [], // empty = all 250 ISO 3166-1 countries enabled
    enabledCurrencies: [], // empty = all 162 ISO 4217 currencies enabled
    enabledLanguages: loc.listLanguages().map(l => l.code),
    phoneProviders: {
      IN: { provider: 'msg91', note: 'TRAI DLT registration required' },
      DEFAULT: { provider: 'unconfigured', note: 'Configure an international SMS provider before enabling global OTP/SMS' }
    },
    updatedAt: null
  };
}

/* Public read endpoints for dropdowns / login / country metadata (no secrets) */
router.get('/countries', (req, res) => {
  const settings = getPlatformSettings();
  const q = req.query.q || '';
  const all = req.query.all === 'true';
  const list = loc.listCountries({
    query: q,
    enabledCodes: all ? [] : settings.enabledCountries
  });
  res.json({
    total: loc.COUNTRIES.length,
    returned: list.length,
    defaultCountry: settings.defaultCountry || 'IN',
    countries: list
  });
});

router.get('/countries/:code', (req, res) => {
  const profile = loc.getFullCountryProfile(req.params.code);
  if (!profile) return res.status(404).json({ error: 'Country not found' });
  res.json({ country: profile });
});

router.get('/currencies', (req, res) => {
  const currencies = loc.listCurrencies(req.query.q || '');
  res.json({ total: loc.SUPPORTED_CURRENCIES.length, returned: currencies.length, currencies });
});

router.get('/languages', (_req, res) => {
  res.json({ languages: loc.listLanguages() });
});

router.get('/i18n/:lang', (req, res) => {
  res.json(loc.getBundle(req.params.lang));
});

router.get('/timezones', (_req, res) => {
  res.json({ timezones: loc.listAllTimezones() });
});

router.post('/phone/validate', (req, res) => {
  const { phone, countryCode, extension } = req.body || {};
  res.json(loc.parseAndValidatePhone(phone, countryCode, extension));
});

router.post('/postal/validate', (req, res) => {
  const { countryCode, postalCode } = req.body || {};
  res.json(loc.validatePostalCode(countryCode, postalCode));
});

router.get('/currency/format', (req, res) => {
  const amount = Number(req.query.amount) || 0;
  const currencyCode = String(req.query.currency || 'USD').toUpperCase();
  const locale = req.query.locale ? String(req.query.locale) : undefined;
  const minorUnits = loc.toMinorUnits(amount, currencyCode);
  res.json({
    currencyCode,
    minorUnits,
    decimalPrecision: loc.getMinorUnitDigits(currencyCode),
    formatted: loc.formatMoney(amount, currencyCode, locale)
  });
});

/* Authenticated endpoints */
router.use(requireAuth);

router.get('/org-context', (req, res) => {
  const resolved = loc.resolveOrgLocalization(req.org);
  const country = loc.getFullCountryProfile(resolved.countryCode);
  res.json({ localization: resolved, country });
});

router.post('/tax/calculate', (req, res) => {
  const body = req.body || {};
  const orgLoc = loc.resolveOrgLocalization(req.org);
  const result = loc.computeTax({
    countryCode: body.countryCode || orgLoc.countryCode,
    currencyCode: body.currencyCode || orgLoc.currencyCode,
    lines: Array.isArray(body.lines) ? body.lines : [],
    companyRegion: body.companyRegion || req.org.stateCode || req.org.address?.region || '',
    customerRegion: body.customerRegion || '',
    registrationStatus: body.registrationStatus || orgLoc.complianceConfiguration?.registrationStatus || 'registered',
    taxExempt: body.taxExempt === true,
    effectiveDate: body.effectiveDate
  });
  res.json(result);
});

router.get('/integrations', (req, res) => {
  const code = String(req.query.countryCode || loc.resolveOrgLocalization(req.org).countryCode).toUpperCase();
  res.json({ countryCode: code, integrations: loc.integrationsForCountry(code) });
});

router.get('/exchange-rates', (req, res) => {
  const rates = store.find('exchangeRates', r => r.orgId === req.org.id)
    .sort((a, b) => String(b.rateDate).localeCompare(String(a.rateDate)));
  res.json({ rates });
});

router.post('/exchange-rates', (req, res) => {
  if (!['super_admin', 'admin', 'accountant'].includes(req.user.role)) {
    return res.status(403).json({ error: 'Only administrators or accountants can add exchange rates' });
  }
  const { fromCurrency, toCurrency, rate, rateDate, source } = req.body || {};
  const from = String(fromCurrency || '').toUpperCase();
  const to = String(toCurrency || '').toUpperCase();
  const numRate = Number(rate);
  if (!loc.isValidCurrency(from) || !loc.isValidCurrency(to)) {
    return res.status(400).json({ error: 'Valid ISO 4217 currency codes are required' });
  }
  if (!Number.isFinite(numRate) || numRate <= 0) {
    return res.status(400).json({ error: 'Exchange rate must be a positive number' });
  }
  const record = store.insert('exchangeRates', {
    orgId: req.org.id,
    fromCurrency: from,
    toCurrency: to,
    rate: numRate,
    rateDate: /^\d{4}-\d{2}-\d{2}$/.test(String(rateDate || '')) ? String(rateDate) : new Date().toISOString().slice(0, 10),
    source: String(source || 'manual').slice(0, 120),
    createdBy: req.user.id
  });
  audit(req.org.id, req.user.id, 'create', 'exchange_rate', record.id, { from, to, rate: numRate, rateDate: record.rateDate });
  res.status(201).json({ rate: record });
});

/* Super Admin platform-level global localization & compliance controls */
router.get('/platform-settings', requireSuperAdmin, (_req, res) => {
  const settings = getPlatformSettings();
  const history = store.find('countryConfigHistory', () => true)
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
    .slice(0, 100);
  res.json({
    settings,
    stats: {
      totalCountries: loc.COUNTRIES.length,
      totalCurrencies: loc.SUPPORTED_CURRENCIES.length,
      totalLanguages: loc.listLanguages().length,
      preconfiguredComplianceModules: loc.listComplianceModules().length,
      phoneCountries: loc.listPhoneCountries().length
    },
    complianceModules: loc.listComplianceModules(),
    languages: loc.listLanguages(),
    integrationsMatrix: loc.INTEGRATIONS_MATRIX,
    history
  });
});

router.patch('/platform-settings', requireSuperAdmin, (req, res) => {
  const body = req.body || {};
  const current = getPlatformSettings();
  const patch = { key: 'global', updatedAt: new Date().toISOString(), updatedBy: req.user.id };

  if (body.defaultCountry) {
    const c = loc.getCountry(body.defaultCountry);
    if (!c) return res.status(400).json({ error: 'Invalid default ISO 3166-1 country code' });
    patch.defaultCountry = c.code;
  }
  if (Array.isArray(body.enabledCountries)) {
    const valid = [...new Set(body.enabledCountries.map(x => String(x).toUpperCase()).filter(x => !!loc.getCountry(x)))];
    patch.enabledCountries = valid;
  }
  if (Array.isArray(body.enabledCurrencies)) {
    const valid = [...new Set(body.enabledCurrencies.map(x => String(x).toUpperCase()).filter(x => loc.isValidCurrency(x)))];
    patch.enabledCurrencies = valid;
  }
  if (Array.isArray(body.enabledLanguages)) {
    const allowed = new Set(loc.listLanguages().map(l => l.code));
    const valid = [...new Set(body.enabledLanguages.map(x => String(x).toLowerCase()).filter(x => allowed.has(x)))];
    if (valid.length) patch.enabledLanguages = valid;
  }
  if (body.phoneProviders && typeof body.phoneProviders === 'object' && !Array.isArray(body.phoneProviders)) {
    patch.phoneProviders = { ...(current.phoneProviders || {}), ...body.phoneProviders };
  }

  let saved;
  if (current.id) saved = store.update('platformLocalization', current.id, patch);
  else saved = store.insert('platformLocalization', { ...current, ...patch });

  store.insert('countryConfigHistory', {
    orgId: req.org.id,
    scope: 'platform',
    actorUserId: req.user.id,
    actorEmail: req.user.email,
    summary: 'Updated platform global localization settings',
    changes: patch
  });
  audit(req.org.id, req.user.id, 'update', 'platform_localization', saved.id, { defaultCountry: saved.defaultCountry });
  res.json({ settings: saved });
});

module.exports = router;
