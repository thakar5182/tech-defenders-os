'use strict';
/**
 * Centralized ISO 4217 Currency Engine.
 * - Uses Node's Intl.NumberFormat & Intl.supportedValuesOf('currency')
 * - Supports 0-decimal (JPY, KRW, VND), 2-decimal (INR, USD, GBP, EUR, AED, ...),
 *   and 3-decimal (KWD, BHD, OMR, JOD, TND) currencies.
 * - Stores / calculates financial values using integer minor units to prevent
 *   floating-point drift.
 */
const { getCountry } = require('./countries');

const SUPPORTED_CURRENCIES = typeof Intl.supportedValuesOf === 'function'
  ? Intl.supportedValuesOf('currency')
  : ['INR', 'USD', 'GBP', 'EUR', 'AED', 'CAD', 'AUD', 'JPY', 'CHF', 'SGD'];

const CURRENCY_SET = new Set(SUPPORTED_CURRENCIES);
const DISPLAY_NAMES = typeof Intl.DisplayNames === 'function'
  ? new Intl.DisplayNames(['en'], { type: 'currency' })
  : null;

const LOCALE_DEFAULTS = {
  INR: 'en-IN', USD: 'en-US', GBP: 'en-GB', EUR: 'de-DE', AED: 'en-AE',
  CAD: 'en-CA', AUD: 'en-AU', JPY: 'ja-JP', CHF: 'de-CH', SGD: 'en-SG',
  CNY: 'zh-CN', KRW: 'ko-KR', KWD: 'en-KW', BHD: 'en-BH', OMR: 'en-OM',
  SAR: 'en-SA', QAR: 'en-QA', BRL: 'pt-BR', MXN: 'es-MX', ZAR: 'en-ZA',
  NZD: 'en-NZ'
};

function isValidCurrency(code) {
  return CURRENCY_SET.has(String(code || '').trim().toUpperCase());
}

function getMinorUnitDigits(currencyCode) {
  const code = String(currencyCode || 'USD').trim().toUpperCase();
  if (!CURRENCY_SET.has(code)) return 2;
  try {
    const resolved = new Intl.NumberFormat('en', { style: 'currency', currency: code }).resolvedOptions();
    return Number.isInteger(resolved.maximumFractionDigits) ? resolved.maximumFractionDigits : 2;
  } catch (_) {
    return 2;
  }
}

function getCurrencySymbol(currencyCode, locale) {
  const code = String(currencyCode || 'USD').trim().toUpperCase();
  const loc = locale || LOCALE_DEFAULTS[code] || 'en';
  try {
    const parts = new Intl.NumberFormat(loc, { style: 'currency', currency: code }).formatToParts(0);
    return parts.find(p => p.type === 'currency')?.value || code;
  } catch (_) {
    return code;
  }
}

function getCurrencyMeta(currencyCode, locale) {
  const code = String(currencyCode || '').trim().toUpperCase();
  if (!CURRENCY_SET.has(code)) return null;
  const minorUnits = getMinorUnitDigits(code);
  const loc = locale || LOCALE_DEFAULTS[code] || 'en';
  let name = code;
  try { name = DISPLAY_NAMES ? DISPLAY_NAMES.of(code) : code; } catch (_) {}
  return {
    code,
    name,
    symbol: getCurrencySymbol(code, loc),
    minorUnits,
    defaultLocale: loc,
    sample: formatMoney(minorUnits === 0 ? 12500 : (minorUnits === 3 ? 1234.567 : 1234.56), code, loc)
  };
}

function listCurrencies(query) {
  const q = String(query || '').trim().toLowerCase();
  return SUPPORTED_CURRENCIES
    .map(code => getCurrencyMeta(code))
    .filter(c => c && (!q || c.code.toLowerCase().includes(q) || c.name.toLowerCase().includes(q) || c.symbol.toLowerCase().includes(q)));
}

/* Convert decimal amount into integer minor units (e.g., 12.34 USD -> 1234 cents, 1250 JPY -> 1250 yen, 1.234 KWD -> 1234 fils) */
function toMinorUnits(amount, currencyCode) {
  const digits = getMinorUnitDigits(currencyCode);
  const factor = Math.pow(10, digits);
  const num = Number(amount);
  if (!Number.isFinite(num)) return 0;
  return Math.round((num + Number.EPSILON * Math.sign(num)) * factor);
}

/* Convert integer minor units back to precise fixed-scale numeric value */
function fromMinorUnits(minorUnits, currencyCode) {
  const digits = getMinorUnitDigits(currencyCode);
  const factor = Math.pow(10, digits);
  const intVal = Math.round(Number(minorUnits) || 0);
  return Number((intVal / factor).toFixed(digits));
}

function addMinor(a, b) {
  return Math.round(Number(a) || 0) + Math.round(Number(b) || 0);
}

function multiplyMinor(minorUnits, quantity) {
  return Math.round((Number(minorUnits) || 0) * (Number(quantity) || 0));
}

/* Safe percentage math in integer minor units (e.g., tax calculation) */
function percentageOfMinor(minorUnits, pct) {
  return Math.round(((Number(minorUnits) || 0) * (Number(pct) || 0)) / 100);
}

function formatMoney(amount, currencyCode = 'INR', locale) {
  const code = String(currencyCode || 'INR').trim().toUpperCase();
  const safeCode = CURRENCY_SET.has(code) ? code : 'USD';
  const loc = locale || LOCALE_DEFAULTS[safeCode] || 'en';
  const digits = getMinorUnitDigits(safeCode);
  try {
    return new Intl.NumberFormat(loc, {
      style: 'currency',
      currency: safeCode,
      minimumFractionDigits: digits,
      maximumFractionDigits: digits
    }).format(Number(amount) || 0);
  } catch (_) {
    return `${safeCode} ${(Number(amount) || 0).toFixed(digits)}`;
  }
}

function formatMinorUnits(minorUnits, currencyCode = 'INR', locale) {
  return formatMoney(fromMinorUnits(minorUnits, currencyCode), currencyCode, locale);
}

/* Immutable conversion helper: returns original snapshot alongside converted minor units */
function convertAmount({ amountMinor, fromCurrency, toCurrency, exchangeRate, rateDate, source }) {
  const from = String(fromCurrency || '').toUpperCase();
  const to = String(toCurrency || '').toUpperCase();
  if (!isValidCurrency(from) || !isValidCurrency(to)) throw new Error('Invalid ISO 4217 currency code');
  const rate = Number(exchangeRate);
  if (!Number.isFinite(rate) || rate <= 0) throw new Error('Exchange rate must be a positive number');
  const decimalFrom = fromMinorUnits(amountMinor, from);
  const convertedDecimal = decimalFrom * rate;
  const convertedMinor = toMinorUnits(convertedDecimal, to);
  return {
    originalCurrency: from,
    originalAmountMinor: Math.round(Number(amountMinor) || 0),
    originalAmount: decimalFrom,
    targetCurrency: to,
    convertedAmountMinor: convertedMinor,
    convertedAmount: fromMinorUnits(convertedMinor, to),
    exchangeRate: rate,
    rateDate: rateDate || new Date().toISOString().slice(0, 10),
    source: source || 'manual'
  };
}

function currencyForCountry(countryCode) {
  const country = getCountry(countryCode);
  return country ? country.defaultCurrency : 'USD';
}

module.exports = {
  SUPPORTED_CURRENCIES,
  isValidCurrency,
  getMinorUnitDigits,
  getCurrencySymbol,
  getCurrencyMeta,
  listCurrencies,
  toMinorUnits,
  fromMinorUnits,
  addMinor,
  multiplyMinor,
  percentageOfMinor,
  formatMoney,
  formatMinorUnits,
  convertAmount,
  currencyForCountry
};
