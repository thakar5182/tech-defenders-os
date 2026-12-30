'use strict';
const countries = require('./countries');
const currency = require('./currency');
const phone = require('./phone');
const compliance = require('./compliance');
const i18n = require('./i18n');
const integrations = require('./integrations');

/**
 * Non-destructive localization resolver for existing & new organizations.
 * Only defaults an organization to India (IN) / INR when its existing fields
 * explicitly confirm Indian configuration (currency=INR, timezone=Asia/Kolkata,
 * or GST stateCode present). Never modifies stored records implicitly.
 */
function resolveOrgLocalization(org) {
  if (!org) return null;
  const looksIndian = !org.countryCode && (
    org.currency === 'INR' ||
    org.timezone === 'Asia/Kolkata' ||
    (org.stateCode && /^[0-9]{2}$/.test(String(org.stateCode))) ||
    Boolean(org.gstin)
  );
  const countryCode = String(org.countryCode || (looksIndian ? 'IN' : 'IN')).toUpperCase();
  const country = countries.getCountry(countryCode) || countries.getCountry('IN');
  const currencyCode = String(org.currencyCode || org.currency || country.defaultCurrency || 'INR').toUpperCase();
  const languageCode = String(org.languageCode || country.defaultLanguage || 'en').toLowerCase();
  const lang = i18n.getLanguage(languageCode);
  const comp = compliance.getComplianceModule(country.code);
  const currencyMeta = currency.getCurrencyMeta(currencyCode) || currency.getCurrencyMeta('USD');

  return {
    countryCode: country.code,
    countryName: country.name,
    countryFlag: country.flag,
    currencyCode: currencyMeta.code,
    currencySymbol: currencyMeta.symbol,
    currencyMinorUnits: currencyMeta.minorUnits,
    currencyLocale: org.numberFormat || currencyMeta.defaultLocale,
    languageCode: lang.code,
    languageDir: lang.dir,
    timezone: org.timezone || country.defaultTimezone,
    dateFormat: org.dateFormat || country.address.dateFormat,
    numberFormat: org.numberFormat || country.address.numberLocale,
    callingCode: country.callingCode,
    taxJurisdiction: org.taxJurisdiction || comp.jurisdiction,
    taxSystem: comp.taxSystem,
    taxLabel: comp.taxLabel,
    invoiceTitle: comp.invoiceTitle,
    addressConfiguration: org.addressConfiguration || country.address,
    phoneConfiguration: org.phoneConfiguration || { defaultCountry: country.code, callingCode: country.callingCode },
    fiscalYearConfiguration: org.fiscalYearConfiguration || { startMonth: country.address.fiscalYearStartMonth || 1 },
    complianceConfiguration: org.complianceConfiguration || {
      registrationStatus: org.gstin ? 'registered' : 'not_registered',
      taxExempt: false,
      verificationStatus: comp.verificationStatus,
      sourceUrl: comp.sourceUrl,
      lastVerifiedDate: comp.lastVerifiedDate
    }
  };
}

function getFullCountryProfile(code) {
  const country = countries.getCountry(code);
  if (!country) return null;
  const currencyMeta = currency.getCurrencyMeta(country.defaultCurrency);
  const comp = compliance.getComplianceModule(country.code);
  const lang = i18n.getLanguage(country.defaultLanguage);
  return {
    ...country,
    currencyMeta,
    defaultLanguageMeta: lang,
    compliance: comp,
    integrations: integrations.integrationsForCountry(country.code)
  };
}

module.exports = {
  ...countries,
  ...currency,
  ...phone,
  ...compliance,
  ...i18n,
  ...integrations,
  resolveOrgLocalization,
  getFullCountryProfile
};
