'use strict';
/**
 * Centralized Global Phone Number Engine backed by `libphonenumber-js`.
 * - Normalizes numbers to E.164
 * - Supports mobile & landline validation where applicable
 * - Supports optional extensions
 * - Never assumes +91 or mobile-only
 */
const {
  parsePhoneNumberFromString,
  getCountries,
  getCountryCallingCode
} = require('libphonenumber-js');

const SUPPORTED_PHONE_COUNTRIES = new Set(getCountries());

function listPhoneCountries() {
  return getCountries().map(code => ({
    countryCode: code,
    callingCode: '+' + getCountryCallingCode(code)
  }));
}

function callingCodeFor(countryCode) {
  const code = String(countryCode || '').trim().toUpperCase();
  if (!SUPPORTED_PHONE_COUNTRIES.has(code)) return '';
  return '+' + getCountryCallingCode(code);
}

function parseAndValidatePhone(rawInput, defaultCountry, extension) {
  const raw = String(rawInput || '').trim();
  const ext = String(extension || '').trim().replace(/[^\d]/g, '').slice(0, 12);
  const countryHint = String(defaultCountry || '').trim().toUpperCase();
  if (!raw) {
    return { valid: false, error: 'Phone number is required' };
  }
  const parsed = raw.startsWith('+')
    ? parsePhoneNumberFromString(raw)
    : parsePhoneNumberFromString(raw, SUPPORTED_PHONE_COUNTRIES.has(countryHint) ? countryHint : undefined);

  if (!parsed) {
    return { valid: false, error: 'Phone number could not be parsed. Include country calling code (e.g. +1, +44, +91).' };
  }
  if (!parsed.isValid()) {
    return {
      valid: false,
      possible: parsed.isPossible(),
      country: parsed.country || countryHint || null,
      error: `Invalid phone number for ${parsed.country || countryHint || 'selected country'}`
    };
  }
  const e164 = parsed.number;
  const numberType = typeof parsed.getType === 'function' ? (parsed.getType() || 'UNKNOWN') : 'UNKNOWN';
  return {
    valid: true,
    country: parsed.country || countryHint || null,
    callingCode: '+' + parsed.countryCallingCode,
    nationalNumber: parsed.nationalNumber,
    e164,
    international: parsed.formatInternational(),
    national: parsed.formatNational(),
    whatsappDigits: e164.replace(/^\+/, ''),
    extension: ext || parsed.ext || null,
    type: numberType,
    display: ext || parsed.ext
      ? `${parsed.formatInternational()} ext. ${ext || parsed.ext}`
      : parsed.formatInternational()
  };
}

function formatPhone(rawInput, defaultCountry, style = 'international') {
  const result = parseAndValidatePhone(rawInput, defaultCountry);
  if (!result.valid) return String(rawInput || '');
  if (style === 'national') return result.national;
  if (style === 'e164') return result.e164;
  return result.display;
}

module.exports = {
  listPhoneCountries,
  callingCodeFor,
  parseAndValidatePhone,
  formatPhone
};
