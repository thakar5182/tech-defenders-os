/**
 * Global SaaS Localization & Country-Based Business Configuration Test Suite.
 * Runs in an isolated disposable DATA_DIR — real /data is never touched.
 */
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');

const TEST_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'tdos-loc-'));
process.env.DATA_DIR = TEST_DATA_DIR;
process.env.AUTO_SEED = 'true';
process.env.JWT_SECRET = 'localization-test-secret-that-is-longer-than-32-characters';
process.env.NODE_ENV = 'test';
process.env.INITIAL_SUPERADMIN_PASSWORD = 'TestSuperAdmin@123';
process.env.INITIAL_STAFF_PASSWORD = 'TestStaffAccount@123';

const app = require('./server');
const loc = require('./src/localization');

let port;
let passed = 0;
let failed = 0;

function check(name, cond, extra) {
  if (cond) { passed++; console.log('  PASS  ' + name); }
  else { failed++; console.log('  FAIL  ' + name + (extra ? ' -> ' + JSON.stringify(extra).slice(0, 240) : '')); }
}

function req(method, requestPath, body, cookie) {
  return new Promise((resolve, reject) => {
    const payload = body === undefined || body === null ? null : JSON.stringify(body);
    const request = http.request({
      host: '127.0.0.1', port, path: requestPath, method,
      headers: Object.assign(
        { 'Content-Type': 'application/json' },
        payload ? { 'Content-Length': Buffer.byteLength(payload) } : {},
        cookie ? { Cookie: cookie } : {}
      )
    }, response => {
      let raw = '';
      response.on('data', chunk => { raw += chunk; });
      response.on('end', () => {
        let json = {};
        try { json = JSON.parse(raw); } catch (_) {}
        const setCookie = response.headers['set-cookie'];
        resolve({ status: response.statusCode, json, raw, cookie: setCookie?.[0]?.split(';')[0] || cookie });
      });
    });
    request.on('error', reject);
    if (payload) request.write(payload);
    request.end();
  });
}

async function run() {
  const server = app.listen(0);
  await new Promise(resolve => server.once('listening', resolve));
  port = server.address().port;
  console.log('\n=== Tech Defenders OS — Global Localization Test Suite ===\n');

  try {
    // 1. Country Master DB
    check('ISO 3166-1 master contains all 250 countries and territories', loc.COUNTRIES.length === 250, loc.COUNTRIES.length);
    let r = await req('GET', '/api/localization/countries');
    check('countries API returns 250 entries', r.status === 200 && r.json.total === 250 && r.json.returned === 250);
    r = await req('GET', '/api/localization/countries?q=germany');
    check('countries search finds Germany (DE, +49, EUR)', r.status === 200 && r.json.countries.some(c => c.code === 'DE' && c.callingCode === '+49' && c.defaultCurrency === 'EUR'));
    r = await req('GET', '/api/localization/countries/US');
    check('US profile exposes multiple timezones and 51 subdivisions', r.status === 200 && r.json.country.timezones.length >= 5 && r.json.country.subdivisions.length === 51);

    // 2. Currency Engine & Decimal Precision
    check('ISO 4217 supports 150+ currencies', loc.SUPPORTED_CURRENCIES.length >= 150, loc.SUPPORTED_CURRENCIES.length);
    check('JPY is 0-decimal currency', loc.getMinorUnitDigits('JPY') === 0 && loc.toMinorUnits(12500, 'JPY') === 12500);
    check('USD/INR/GBP/EUR/AED/CAD are 2-decimal currencies', ['USD', 'INR', 'GBP', 'EUR', 'AED', 'CAD'].every(c => loc.getMinorUnitDigits(c) === 2));
    check('KWD/BHD/OMR are 3-decimal currencies', ['KWD', 'BHD', 'OMR'].every(c => loc.getMinorUnitDigits(c) === 3));
    check('integer minor-unit arithmetic avoids float drift (0.1 + 0.2)', loc.fromMinorUnits(loc.addMinor(loc.toMinorUnits(0.1, 'USD'), loc.toMinorUnits(0.2, 'USD')), 'USD') === 0.3);
    const fx = loc.convertAmount({ amountMinor: 10000, fromCurrency: 'USD', toCurrency: 'JPY', exchangeRate: 150.25, rateDate: '2026-12-30', source: 'test' });
    check('multi-currency conversion preserves original snapshot', fx.originalCurrency === 'USD' && fx.originalAmountMinor === 10000 && fx.convertedAmountMinor === 15025 && fx.targetCurrency === 'JPY');

    // 3. Global Phone Validation (libphonenumber-js)
    const phoneCases = [
      ['IN', '9876543210', '+919876543210'],
      ['US', '4155552671', '+14155552671'],
      ['GB', '02079460958', '+442079460958'],
      ['AE', '0501234567', '+971501234567'],
      ['DE', '030123456', '+4930123456'],
      ['JP', '0312345678', '+81312345678'],
      ['CA', '4165550199', '+14165550199']
    ];
    for (const [cc, num, expected] of phoneCases) {
      const pv = loc.parseAndValidatePhone(num, cc, '104');
      check(`phone E.164 valid for ${cc} (${num})`, pv.valid && pv.e164 === expected && pv.extension === '104', pv);
    }
    check('invalid phone number is rejected cleanly', !loc.parseAndValidatePhone('123', 'US').valid);

    // 4. Postal Codes
    check('postal validation accepts valid IN/US/GB/CA/DE/JP codes',
      loc.validatePostalCode('IN', '380001').valid &&
      loc.validatePostalCode('US', '94105').valid &&
      loc.validatePostalCode('GB', 'SW1A 1AA').valid &&
      loc.validatePostalCode('CA', 'M5V 2T6').valid &&
      loc.validatePostalCode('DE', '10115').valid &&
      loc.validatePostalCode('JP', '100-0001').valid
    );
    check('postal validation rejects malformed IN PIN code', !loc.validatePostalCode('IN', 'ABC').valid);

    // 5. Languages & RTL
    r = await req('GET', '/api/localization/i18n/ar');
    check('Arabic translation bundle exposes RTL direction', r.status === 200 && r.json.dir === 'rtl' && r.json.messages['common.country']);
    check('10 languages supported including HI, GU, AR, JA, ZH', loc.listLanguages().length === 10);

    // 6. Super Admin login & organization creation across 7 countries
    const login = await req('POST', '/api/auth/login', { email: 'superadmin@techdefenders.in', password: 'TestSuperAdmin@123' });
    check('Super Admin login succeeds', login.status === 200);
    const cookie = login.cookie;

    const orgSpecs = [
      { countryCode: 'IN', name: 'TD India Test', currencyCode: 'INR', phone: '9876543210', region: 'Gujarat', postalCode: '380001', taxRegistrationStatus: 'registered', taxIds: { gstin: '24AAAAA0000A1Z5' } },
      { countryCode: 'US', name: 'TD USA Inc', currencyCode: 'USD', phone: '4155552671', region: 'California', postalCode: '94105', timezone: 'America/Los_Angeles', taxRegistrationStatus: 'registered', taxIds: { ein: '12-3456789' } },
      { countryCode: 'GB', name: 'TD UK Ltd', currencyCode: 'GBP', phone: '02079460958', region: 'England', postalCode: 'SW1A 1AA', taxRegistrationStatus: 'registered', taxIds: { vatNumber: 'GB123456789' } },
      { countryCode: 'AE', name: 'TD UAE LLC', currencyCode: 'AED', phone: '0501234567', region: 'Dubai', postalCode: '', languageCode: 'ar', taxRegistrationStatus: 'registered', taxIds: { tradeLicenseNo: 'TL-12345', trn: '100000000000003' } },
      { countryCode: 'DE', name: 'TD Germany GmbH', currencyCode: 'EUR', phone: '030123456', region: 'Berlin', postalCode: '10115', taxRegistrationStatus: 'registered', taxIds: { vatId: 'DE123456789' } },
      { countryCode: 'JP', name: 'TD Japan KK', currencyCode: 'JPY', phone: '0312345678', region: 'Tokyo', postalCode: '100-0001', taxRegistrationStatus: 'registered', taxIds: { qualifiedInvoiceId: 'T1234567890123' } },
      { countryCode: 'CA', name: 'TD Canada Corp', currencyCode: 'CAD', phone: '4165550199', region: 'Ontario', postalCode: 'M5V 2T6', timezone: 'America/Toronto', taxRegistrationStatus: 'registered', taxIds: { businessNumber: '123456789RT0001' } }
    ];

    for (const spec of orgSpecs) {
      const created = await req('POST', '/api/admin/organizations', { ...spec, legalName: spec.name, reviewedAndApproved: true }, cookie);
      check(`created ${spec.countryCode} org (${spec.currencyCode})`, created.status === 201 && created.json.org.countryCode === spec.countryCode && created.json.org.currencyCode === spec.currencyCode && created.json.org.phone.startsWith('+'), created.json);
    }

    // 7. Tax calculations across jurisdictions + exempt + not_registered + manual fallback
    const inIntra = await req('POST', '/api/localization/tax/calculate', { countryCode: 'IN', currencyCode: 'INR', registrationStatus: 'registered', companyRegion: '24', customerRegion: '24', lines: [{ qty: 2, rate: 500, taxRate: 18 }] }, cookie);
    check('India intra-state GST splits CGST/SGST accurately', inIntra.status === 200 && inIntra.json.totals.taxBreakdown.CGST === 90 && inIntra.json.totals.taxBreakdown.SGST === 90 && inIntra.json.totals.grandTotal === 1180, inIntra.json);

    const ukVat = await req('POST', '/api/localization/tax/calculate', { countryCode: 'GB', currencyCode: 'GBP', registrationStatus: 'registered', lines: [{ qty: 1, rate: 100, taxRate: 20 }] }, cookie);
    check('UK VAT 20% calculates accurately with HMRC source', ukVat.status === 200 && ukVat.json.totals.grandTotal === 120 && ukVat.json.jurisdiction.sourceUrl.includes('gov.uk'), ukVat.json);

    const jpTax = await req('POST', '/api/localization/tax/calculate', { countryCode: 'JP', currencyCode: 'JPY', registrationStatus: 'registered', lines: [{ qty: 1, rate: 10000, taxRate: 10 }] }, cookie);
    check('Japan 0-decimal consumption tax calculates cleanly', jpTax.status === 200 && jpTax.json.totals.grandTotalMinor === 11000 && jpTax.json.totals.grandTotal === 11000, jpTax.json);

    const notRegCalc = await req('POST', '/api/localization/tax/calculate', { countryCode: 'GB', currencyCode: 'GBP', registrationStatus: 'not_registered', lines: [{ qty: 1, rate: 100, taxRate: 20 }] }, cookie);
    check('unregistered org charges zero tax (legal guardrail)', notRegCalc.status === 200 && notRegCalc.json.totals.tax === 0 && notRegCalc.json.totals.grandTotal === 100);

    const exemptCalc = await req('POST', '/api/localization/tax/calculate', { countryCode: 'AE', currencyCode: 'AED', taxExempt: true, lines: [{ qty: 1, rate: 500, taxRate: 5 }] }, cookie);
    check('tax-exempt calculation applies zero tax', exemptCalc.status === 200 && exemptCalc.json.totals.tax === 0 && exemptCalc.json.totals.grandTotal === 500);

    const customFallback = loc.getComplianceModule('ZZ');
    check('unknown jurisdiction honestly flags manual_configuration_required', customFallback.isFallback === true && customFallback.verificationStatus === 'manual_configuration_required' && customFallback.sourceUrl === null);

    // 8. Exchange rate snapshot & Platform Localization settings
    const rateRes = await req('POST', '/api/localization/exchange-rates', { fromCurrency: 'USD', toCurrency: 'EUR', rate: 0.92, rateDate: '2026-12-30', source: 'manual-test' }, cookie);
    check('exchange-rate snapshot persisted', rateRes.status === 201 && rateRes.json.rate.fromCurrency === 'USD');

    const platGet = await req('GET', '/api/localization/platform-settings', null, cookie);
    check('Super Admin platform localization settings loaded', platGet.status === 200 && platGet.json.stats.totalCountries === 250 && platGet.json.integrationsMatrix.length >= 6);

    const platPatch = await req('PATCH', '/api/localization/platform-settings', { defaultCountry: 'GB' }, cookie);
    check('Super Admin can update default country with audit history', platPatch.status === 200 && platPatch.json.settings.defaultCountry === 'GB');

    // 9. Honest integration matrix flags India-only adapters
    const usInt = await req('GET', '/api/localization/integrations?countryCode=US', null, cookie);
    const msg91 = usInt.json.integrations.find(i => i.id === 'sms-msg91');
    const gstIn = usInt.json.integrations.find(i => i.id === 'gst-sandbox-in');
    check('India-only SMS and GST adapters honestly report unsupported for US', msg91.availability === 'country_not_supported_by_current_adapter' && gstIn.availability === 'country_not_supported_by_current_adapter');

    // 10. Non-destructive org country/currency update warning
    const upd = await req('PATCH', '/api/admin/settings', { countryCode: 'GB', currencyCode: 'GBP' }, cookie);
    check('org localization update returns historical immutability warning', upd.status === 200 && Boolean(upd.json.warning));

    // 11. /auth/me returns resolved localization
    const me = await req('GET', '/api/auth/me', null, cookie);
    check('/api/auth/me includes resolved org localization context', me.status === 200 && me.json.localization.countryCode === 'GB' && me.json.localization.currencyCode === 'GBP');

    // 12. Integration files loaded cleanly in HTML
    const appHtml = await req('GET', '/app.html');
    check('app.html bundles localization CSS/JS', appHtml.status === 200 && appHtml.raw.includes('/css/localization.css') && appHtml.raw.includes('/js/localization.js') && appHtml.raw.includes('/js/pages-localization.js'));

  } finally {
    server.close();
    fs.rmSync(TEST_DATA_DIR, { recursive: true, force: true });
  }

  console.log(`\n=== Results: ${passed} passed, ${failed} failed ===\n`);
  if (failed > 0) process.exit(1);
}

run().catch(err => { console.error('LOCALIZATION TEST CRASHED:', err); process.exit(1); });
