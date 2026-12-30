'use strict';
/**
 * Centralized ISO 3166-1 Country & Territory Master Database.
 * Backed by the maintained `world-countries` dataset (all 250 ISO 3166-1 entries)
 * and Node's IANA time-zone catalog via Intl.supportedValuesOf('timeZone').
 * Never invents government-approved registration metadata.
 */
const worldCountries = require('world-countries');

/* Curated authoritative administrative subdivisions for primary supported markets.
 * Other countries accept free-text state/province/region input. */
const SUBDIVISIONS = {
  IN: [
    { code: '01', name: 'Jammu & Kashmir' }, { code: '02', name: 'Himachal Pradesh' },
    { code: '03', name: 'Punjab' }, { code: '04', name: 'Chandigarh' },
    { code: '05', name: 'Uttarakhand' }, { code: '06', name: 'Haryana' },
    { code: '07', name: 'Delhi' }, { code: '08', name: 'Rajasthan' },
    { code: '09', name: 'Uttar Pradesh' }, { code: '10', name: 'Bihar' },
    { code: '11', name: 'Sikkim' }, { code: '12', name: 'Arunachal Pradesh' },
    { code: '13', name: 'Nagaland' }, { code: '14', name: 'Manipur' },
    { code: '15', name: 'Mizoram' }, { code: '16', name: 'Tripura' },
    { code: '17', name: 'Meghalaya' }, { code: '18', name: 'Assam' },
    { code: '19', name: 'West Bengal' }, { code: '20', name: 'Jharkhand' },
    { code: '21', name: 'Odisha' }, { code: '22', name: 'Chhattisgarh' },
    { code: '23', name: 'Madhya Pradesh' }, { code: '24', name: 'Gujarat' },
    { code: '26', name: 'Dadra & Nagar Haveli and Daman & Diu' }, { code: '27', name: 'Maharashtra' },
    { code: '29', name: 'Karnataka' }, { code: '30', name: 'Goa' },
    { code: '31', name: 'Lakshadweep' }, { code: '32', name: 'Kerala' },
    { code: '33', name: 'Tamil Nadu' }, { code: '34', name: 'Puducherry' },
    { code: '35', name: 'Andaman & Nicobar Islands' }, { code: '36', name: 'Telangana' },
    { code: '37', name: 'Andhra Pradesh' }, { code: '38', name: 'Ladakh' }
  ],
  US: [
    'AL:Alabama','AK:Alaska','AZ:Arizona','AR:Arkansas','CA:California','CO:Colorado','CT:Connecticut',
    'DE:Delaware','DC:District of Columbia','FL:Florida','GA:Georgia','HI:Hawaii','ID:Idaho','IL:Illinois',
    'IN:Indiana','IA:Iowa','KS:Kansas','KY:Kentucky','LA:Louisiana','ME:Maine','MD:Maryland',
    'MA:Massachusetts','MI:Michigan','MN:Minnesota','MS:Mississippi','MO:Missouri','MT:Montana',
    'NE:Nebraska','NV:Nevada','NH:New Hampshire','NJ:New Jersey','NM:New Mexico','NY:New York',
    'NC:North Carolina','ND:North Dakota','OH:Ohio','OK:Oklahoma','OR:Oregon','PA:Pennsylvania',
    'RI:Rhode Island','SC:South Carolina','SD:South Dakota','TN:Tennessee','TX:Texas','UT:Utah',
    'VT:Vermont','VA:Virginia','WA:Washington','WV:West Virginia','WI:Wisconsin','WY:Wyoming'
  ].map(s => { const [code, name] = s.split(':'); return { code, name }; }),
  CA: [
    'AB:Alberta','BC:British Columbia','MB:Manitoba','NB:New Brunswick','NL:Newfoundland and Labrador',
    'NS:Nova Scotia','NT:Northwest Territories','NU:Nunavut','ON:Ontario','PE:Prince Edward Island',
    'QC:Quebec','SK:Saskatchewan','YT:Yukon'
  ].map(s => { const [code, name] = s.split(':'); return { code, name }; }),
  GB: [
    { code: 'ENG', name: 'England' }, { code: 'SCT', name: 'Scotland' },
    { code: 'WLS', name: 'Wales' }, { code: 'NIR', name: 'Northern Ireland' }
  ],
  AE: [
    { code: 'AZ', name: 'Abu Dhabi' }, { code: 'DU', name: 'Dubai' }, { code: 'SH', name: 'Sharjah' },
    { code: 'AJ', name: 'Ajman' }, { code: 'UQ', name: 'Umm Al Quwain' },
    { code: 'RK', name: 'Ras Al Khaimah' }, { code: 'FU', name: 'Fujairah' }
  ],
  AU: [
    { code: 'ACT', name: 'Australian Capital Territory' }, { code: 'NSW', name: 'New South Wales' },
    { code: 'NT', name: 'Northern Territory' }, { code: 'QLD', name: 'Queensland' },
    { code: 'SA', name: 'South Australia' }, { code: 'TAS', name: 'Tasmania' },
    { code: 'VIC', name: 'Victoria' }, { code: 'WA', name: 'Western Australia' }
  ],
  DE: [
    'BW:Baden-Württemberg','BY:Bavaria','BE:Berlin','BB:Brandenburg','HB:Bremen','HH:Hamburg',
    'HE:Hesse','MV:Mecklenburg-Vorpommern','NI:Lower Saxony','NW:North Rhine-Westphalia',
    'RP:Rhineland-Palatinate','SL:Saarland','SN:Saxony','ST:Saxony-Anhalt','SH:Schleswig-Holstein','TH:Thuringia'
  ].map(s => { const [code, name] = s.split(':'); return { code, name }; }),
  JP: [
    '01:Hokkaido','02:Aomori','03:Iwate','04:Miyagi','05:Akita','06:Yamagata','07:Fukushima','08:Ibaraki',
    '09:Tochigi','10:Gunma','11:Saitama','12:Chiba','13:Tokyo','14:Kanagawa','15:Niigata','16:Toyama',
    '17:Ishikawa','18:Fukui','19:Yamanashi','20:Nagano','21:Gifu','22:Shizuoka','23:Aichi','24:Mie',
    '25:Shiga','26:Kyoto','27:Osaka','28:Hyogo','29:Nara','30:Wakayama','31:Tottori','32:Shimane',
    '33:Okayama','34:Hiroshima','35:Yamaguchi','36:Tokushima','37:Kagawa','38:Ehime','39:Kochi',
    '40:Fukuoka','41:Saga','42:Nagasaki','43:Kumamoto','44:Oita','45:Miyazaki','46:Kagoshima','47:Okinawa'
  ].map(s => { const [code, name] = s.split(':'); return { code, name }; })
};

/* Primary multi-timezone mappings for major multi-zone countries */
const TIMEZONES = {
  IN: ['Asia/Kolkata'],
  US: ['America/New_York', 'America/Chicago', 'America/Denver', 'America/Los_Angeles', 'America/Anchorage', 'Pacific/Honolulu', 'America/Phoenix'],
  CA: ['America/St_Johns', 'America/Halifax', 'America/Toronto', 'America/Winnipeg', 'America/Edmonton', 'America/Vancouver'],
  GB: ['Europe/London'],
  AE: ['Asia/Dubai'],
  AU: ['Australia/Sydney', 'Australia/Melbourne', 'Australia/Brisbane', 'Australia/Adelaide', 'Australia/Perth', 'Australia/Darwin', 'Australia/Hobart'],
  DE: ['Europe/Berlin'],
  FR: ['Europe/Paris'],
  ES: ['Europe/Madrid', 'Atlantic/Canary'],
  PT: ['Europe/Lisbon', 'Atlantic/Azores'],
  JP: ['Asia/Tokyo'],
  CN: ['Asia/Shanghai', 'Asia/Urumqi'],
  SG: ['Asia/Singapore'],
  CH: ['Europe/Zurich'],
  BR: ['America/Sao_Paulo', 'America/Manaus', 'America/Belem', 'America/Fortaleza', 'America/Recife'],
  MX: ['America/Mexico_City', 'America/Monterrey', 'America/Tijuana', 'America/Cancun'],
  RU: ['Europe/Moscow', 'Asia/Yekaterinburg', 'Asia/Novosibirsk', 'Asia/Vladivostok'],
  ID: ['Asia/Jakarta', 'Asia/Makassar', 'Asia/Jayapura'],
  ZA: ['Africa/Johannesburg'],
  SA: ['Asia/Riyadh'],
  NZ: ['Pacific/Auckland', 'Pacific/Chatham'],
  KW: ['Asia/Kuwait'],
  BH: ['Asia/Bahrain'],
  OM: ['Asia/Muscat'],
  QA: ['Asia/Qatar'],
  KR: ['Asia/Seoul'],
  IT: ['Europe/Rome'],
  NL: ['Europe/Amsterdam']
};

/* Postal code format metadata & address field ordering */
const ADDRESS_CONFIGS = {
  IN: { regionLabel: 'State / Union Territory', postalLabel: 'PIN Code', postalExample: '380001', postalPattern: '^[1-9][0-9]{5}$', order: ['line1', 'line2', 'city', 'region', 'postalCode', 'country'], dateFormat: 'DD/MM/YYYY', numberLocale: 'en-IN', fiscalYearStartMonth: 4 },
  US: { regionLabel: 'State', postalLabel: 'ZIP Code', postalExample: '94105', postalPattern: '^[0-9]{5}(-[0-9]{4})?$', order: ['line1', 'line2', 'city', 'region', 'postalCode', 'country'], dateFormat: 'MM/DD/YYYY', numberLocale: 'en-US', fiscalYearStartMonth: 1 },
  CA: { regionLabel: 'Province / Territory', postalLabel: 'Postal Code', postalExample: 'M5V 2T6', postalPattern: '^[A-Za-z][0-9][A-Za-z][ -]?[0-9][A-Za-z][0-9]$', order: ['line1', 'line2', 'city', 'region', 'postalCode', 'country'], dateFormat: 'YYYY-MM-DD', numberLocale: 'en-CA', fiscalYearStartMonth: 1 },
  GB: { regionLabel: 'Country / County', postalLabel: 'Postcode', postalExample: 'SW1A 1AA', postalPattern: '^[A-Za-z]{1,2}[0-9][A-Za-z0-9]?[ ]?[0-9][A-Za-z]{2}$', order: ['line1', 'line2', 'city', 'region', 'postalCode', 'country'], dateFormat: 'DD/MM/YYYY', numberLocale: 'en-GB', fiscalYearStartMonth: 4 },
  AE: { regionLabel: 'Emirate', postalLabel: 'P.O. Box (optional)', postalExample: '00000', postalPattern: '', order: ['line1', 'line2', 'city', 'region', 'country'], dateFormat: 'DD/MM/YYYY', numberLocale: 'en-AE', fiscalYearStartMonth: 1 },
  DE: { regionLabel: 'State (Bundesland)', postalLabel: 'Postal Code (PLZ)', postalExample: '10115', postalPattern: '^[0-9]{5}$', order: ['line1', 'line2', 'postalCode', 'city', 'region', 'country'], dateFormat: 'DD.MM.YYYY', numberLocale: 'de-DE', fiscalYearStartMonth: 1 },
  FR: { regionLabel: 'Region', postalLabel: 'Code Postal', postalExample: '75001', postalPattern: '^[0-9]{5}$', order: ['line1', 'line2', 'postalCode', 'city', 'country'], dateFormat: 'DD/MM/YYYY', numberLocale: 'fr-FR', fiscalYearStartMonth: 1 },
  JP: { regionLabel: 'Prefecture', postalLabel: 'Postal Code', postalExample: '100-0001', postalPattern: '^[0-9]{3}-?[0-9]{4}$', order: ['postalCode', 'region', 'city', 'line1', 'line2', 'country'], dateFormat: 'YYYY/MM/DD', numberLocale: 'ja-JP', fiscalYearStartMonth: 4 },
  AU: { regionLabel: 'State / Territory', postalLabel: 'Postcode', postalExample: '2000', postalPattern: '^[0-9]{4}$', order: ['line1', 'line2', 'city', 'region', 'postalCode', 'country'], dateFormat: 'DD/MM/YYYY', numberLocale: 'en-AU', fiscalYearStartMonth: 7 },
  SG: { regionLabel: 'District / Region', postalLabel: 'Postal Code', postalExample: '048619', postalPattern: '^[0-9]{6}$', order: ['line1', 'line2', 'city', 'postalCode', 'country'], dateFormat: 'DD/MM/YYYY', numberLocale: 'en-SG', fiscalYearStartMonth: 1 }
};

const DEFAULT_ADDRESS = {
  regionLabel: 'State / Province / Region',
  postalLabel: 'Postal / ZIP Code',
  postalExample: '',
  postalPattern: '',
  order: ['line1', 'line2', 'city', 'region', 'postalCode', 'country'],
  dateFormat: 'YYYY-MM-DD',
  numberLocale: 'en',
  fiscalYearStartMonth: 1
};

const DEFAULT_LANGUAGE_BY_COUNTRY = {
  IN: 'en', US: 'en', GB: 'en', CA: 'en', AU: 'en', SG: 'en', NZ: 'en', IE: 'en',
  AE: 'ar', SA: 'ar', KW: 'ar', BH: 'ar', OM: 'ar', QA: 'ar', EG: 'ar', JO: 'ar',
  DE: 'de', AT: 'de', CH: 'de',
  FR: 'fr', BE: 'fr', LU: 'fr',
  ES: 'es', MX: 'es', AR: 'es', CO: 'es', CL: 'es', PE: 'es',
  PT: 'pt', BR: 'pt',
  JP: 'ja',
  CN: 'zh', TW: 'zh', HK: 'zh'
};

function buildCallingCodes(idd) {
  if (!idd || !idd.root) return { primary: '', all: [] };
  const root = String(idd.root);
  const suffixes = Array.isArray(idd.suffixes) ? idd.suffixes : [];
  if (suffixes.length === 0) return { primary: root, all: [root] };
  if (suffixes.length === 1) return { primary: root + suffixes[0], all: [root + suffixes[0]] };
  // Shared root (e.g., +1 NANP) -> primary is root, full list preserves suffixes
  return {
    primary: root,
    all: suffixes.length <= 12 ? suffixes.map(s => root + s) : [root]
  };
}

function defaultTimezoneFor(raw) {
  const code = raw.cca2;
  if (TIMEZONES[code]?.length) return TIMEZONES[code];
  // Fallback based on capital/region heuristic using Intl catalog
  const capital = Array.isArray(raw.capital) ? String(raw.capital[0] || '').replace(/\s+/g, '_') : '';
  const allZones = typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('timeZone') : ['UTC'];
  if (capital) {
    const exact = allZones.find(z => z.endsWith('/' + capital));
    if (exact) return [exact];
  }
  const regionMap = { Europe: 'Europe/London', Americas: 'America/New_York', Asia: 'Asia/Singapore', Africa: 'Africa/Johannesburg', Oceania: 'Pacific/Auckland' };
  return [regionMap[raw.region] || 'UTC'];
}

const COUNTRIES = worldCountries
  .map(raw => {
    const code = raw.cca2;
    const currencies = Object.keys(raw.currencies || {});
    const primaryCurrency = currencies[0] || 'USD';
    const calling = buildCallingCodes(raw.idd);
    const addr = { ...DEFAULT_ADDRESS, ...(ADDRESS_CONFIGS[code] || {}) };
    const tzs = defaultTimezoneFor(raw);
    return {
      code,
      alpha3: raw.cca3,
      numeric: raw.ccn3,
      name: raw.name.common,
      officialName: raw.name.official,
      flag: raw.flag || '',
      region: raw.region || '',
      subregion: raw.subregion || '',
      independent: raw.independent === true,
      unMember: raw.unMember === true,
      callingCode: calling.primary,
      callingCodes: calling.all,
      callingSuffixCount: Array.isArray(raw.idd?.suffixes) ? raw.idd.suffixes.length : 0,
      defaultCurrency: primaryCurrency,
      currencies,
      languages: raw.languages || {},
      defaultLanguage: DEFAULT_LANGUAGE_BY_COUNTRY[code] || 'en',
      timezones: tzs,
      defaultTimezone: tzs[0] || 'UTC',
      hasSubdivisions: Boolean(SUBDIVISIONS[code]),
      subdivisions: SUBDIVISIONS[code] || [],
      address: addr
    };
  })
  .sort((a, b) => a.name.localeCompare(b.name));

const COUNTRY_BY_CODE = new Map(COUNTRIES.map(c => [c.code, c]));
const COUNTRY_BY_ALPHA3 = new Map(COUNTRIES.map(c => [c.alpha3, c]));

function listCountries(options = {}) {
  const q = String(options.query || '').trim().toLowerCase();
  const enabledSet = Array.isArray(options.enabledCodes) && options.enabledCodes.length
    ? new Set(options.enabledCodes.map(c => String(c).toUpperCase()))
    : null;
  return COUNTRIES.filter(c => {
    if (enabledSet && !enabledSet.has(c.code)) return false;
    if (!q) return true;
    return c.name.toLowerCase().includes(q)
      || c.officialName.toLowerCase().includes(q)
      || c.code.toLowerCase().includes(q)
      || c.alpha3.toLowerCase().includes(q)
      || c.callingCode.includes(q)
      || c.defaultCurrency.toLowerCase().includes(q);
  }).map(({ subdivisions, ...summary }) => ({
    ...summary,
    subdivisionCount: subdivisions.length
  }));
}

function getCountry(codeOrAlpha3) {
  const key = String(codeOrAlpha3 || '').trim().toUpperCase();
  if (!key) return null;
  return COUNTRY_BY_CODE.get(key) || COUNTRY_BY_ALPHA3.get(key) || null;
}

function validatePostalCode(countryCode, postalCode) {
  const country = getCountry(countryCode);
  const value = String(postalCode || '').trim();
  if (!country) return { valid: false, reason: 'Unknown country code' };
  const pattern = country.address?.postalPattern;
  if (!pattern) return { valid: true, normalized: value, optional: countryCode === 'AE' };
  if (!value) return { valid: false, reason: `${country.address.postalLabel || 'Postal code'} is required for ${country.name}` };
  const ok = new RegExp(pattern).test(value);
  return {
    valid: ok,
    normalized: value,
    expectedExample: country.address.postalExample || '',
    reason: ok ? null : `Invalid ${country.address.postalLabel || 'postal code'} format for ${country.name} (e.g. ${country.address.postalExample})`
  };
}

function listAllTimezones() {
  return typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('timeZone') : ['UTC'];
}

module.exports = {
  COUNTRIES,
  SUBDIVISIONS,
  listCountries,
  getCountry,
  validatePostalCode,
  listAllTimezones
};
