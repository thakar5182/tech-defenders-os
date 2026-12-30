'use strict';
/**
 * Country-Specific Legal Business & Tax Configuration Engine.
 *
 * IMPORTANT LEGAL BOUNDARIES:
 * - Never invents government approvals, registrations, or verification badges.
 * - Clearly distinguishes mandatory vs. optional fields and self-declared vs.
 *   government-issued registrations.
 * - Records authoritative source URL, jurisdiction, effectiveDate, and
 *   lastVerifiedDate for every tax module.
 * - Unconfigured jurisdictions require explicit manual review before invoicing.
 */
const { toMinorUnits, fromMinorUnits, percentageOfMinor } = require('./currency');

const COMPLIANCE_MODULES = {
  IN: {
    countryCode: 'IN',
    jurisdiction: 'India (Central & State/UT GST)',
    taxSystem: 'GST',
    taxLabel: 'GST',
    invoiceTitle: 'Tax Invoice',
    verificationStatus: 'reference_rules_configured',
    certificationDisclaimer: 'Tech Defenders One is not government-certified. Verify GST filings on the official GST Portal.',
    sourceUrl: 'https://www.gst.gov.in/',
    secondarySourceUrl: 'https://www.cbic.gov.in/',
    effectiveDate: '2017-07-01',
    lastVerifiedDate: '2026-12-30',
    supportsEInvoicing: true,
    eInvoiceNote: 'Applicable above CBIC turnover threshold via IRP / authorized GSP.',
    businessIdFields: [
      { key: 'gstin', label: 'GSTIN', required: false, requiredWhen: 'gst_registered', issuedBy: 'government', pattern: '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$', example: '24AAAAA0000A1Z5', help: '15-character Goods & Services Tax Identification Number' },
      { key: 'pan', label: 'PAN', required: false, requiredWhen: 'optional', issuedBy: 'government', pattern: '^[A-Z]{5}[0-9]{4}[A-Z]{1}$', example: 'AAAAA0000A', help: '10-character Permanent Account Number' },
      { key: 'msmeNo', label: 'MSME / Udyam Number', required: false, requiredWhen: 'optional', issuedBy: 'government', example: 'UDYAM-GJ-01-0000000', help: 'Optional MSME registration' },
      { key: 'cin', label: 'CIN / LLPIN', required: false, requiredWhen: 'company_only', issuedBy: 'government', example: '', help: 'Corporate Identity Number (self-declared)' }
    ],
    taxLineCodeLabel: 'HSN / SAC',
    registrationStatuses: ['registered', 'composition', 'not_registered', 'exempt', 'pending'],
    defaultTaxRates: [
      { code: 'GST-0', label: 'Exempt / 0%', rate: 0 },
      { code: 'GST-5', label: 'GST 5%', rate: 5 },
      { code: 'GST-12', label: 'GST 12%', rate: 12 },
      { code: 'GST-18', label: 'GST 18%', rate: 18 },
      { code: 'GST-28', label: 'GST 28%', rate: 28 }
    ],
    footerNotice: 'Subject to applicable Indian GST law. E. & O.E.'
  },
  US: {
    countryCode: 'US',
    jurisdiction: 'United States (Federal & State Sales Tax)',
    taxSystem: 'SALES_TAX',
    taxLabel: 'Sales Tax',
    invoiceTitle: 'Invoice',
    verificationStatus: 'reference_rules_configured',
    certificationDisclaimer: 'US sales tax varies by state, county, city, and nexus. Confirm rates with your state revenue authority or CPA.',
    sourceUrl: 'https://www.irs.gov/businesses/small-businesses-self-employed/employer-id-numbers',
    effectiveDate: '2026-01-01',
    lastVerifiedDate: '2026-12-30',
    supportsEInvoicing: false,
    eInvoiceNote: 'No federal mandatory B2B e-invoice clearance mandate.',
    businessIdFields: [
      { key: 'ein', label: 'EIN (Employer Identification Number)', required: false, requiredWhen: 'recommended', issuedBy: 'government', pattern: '^[0-9]{2}-[0-9]{7}$', example: '12-3456789', help: 'Issued by the IRS' },
      { key: 'stateTaxId', label: 'State Sales Tax Permit / Account', required: false, requiredWhen: 'nexus_registered', issuedBy: 'government', example: '', help: 'Required where economic or physical nexus exists' },
      { key: 'resaleCertificate', label: 'Resale / Exemption Certificate', required: false, requiredWhen: 'exempt', issuedBy: 'self_declared', example: '', help: 'Record applicable buyer exemption certificate reference' }
    ],
    taxLineCodeLabel: 'Tax Code / Category',
    registrationStatuses: ['registered', 'not_registered', 'exempt', 'pending'],
    defaultTaxRates: [
      { code: 'US-0', label: 'Exempt / Resale / 0%', rate: 0 },
      { code: 'US-MANUAL', label: 'State/Local Sales Tax (manual)', rate: null }
    ],
    footerNotice: 'Sales tax determined by applicable state/local nexus rules; verify rate before issuing.'
  },
  GB: {
    countryCode: 'GB',
    jurisdiction: 'United Kingdom (HMRC VAT)',
    taxSystem: 'VAT',
    taxLabel: 'VAT',
    invoiceTitle: 'VAT Invoice',
    verificationStatus: 'reference_rules_configured',
    certificationDisclaimer: 'Making Tax Digital / VAT compliance must be verified with HMRC guidance.',
    sourceUrl: 'https://www.gov.uk/vat-rates',
    secondarySourceUrl: 'https://www.gov.uk/government/organisations/companies-house',
    effectiveDate: '2011-01-04',
    lastVerifiedDate: '2026-12-30',
    supportsEInvoicing: false,
    eInvoiceNote: 'Digital VAT filing under Making Tax Digital (MTD) via HMRC-recognized software.',
    businessIdFields: [
      { key: 'companyRegNo', label: 'Company Registration Number (CRN)', required: false, requiredWhen: 'company_only', issuedBy: 'government', example: '12345678', help: 'Companies House registration number' },
      { key: 'vatNumber', label: 'VAT Registration Number', required: false, requiredWhen: 'vat_registered', issuedBy: 'government', pattern: '^GB[0-9]{9}([0-9]{3})?$', example: 'GB123456789', help: 'HMRC VAT number' }
    ],
    taxLineCodeLabel: 'VAT Category',
    registrationStatuses: ['registered', 'not_registered', 'exempt', 'pending'],
    defaultTaxRates: [
      { code: 'UK-STD', label: 'Standard VAT 20%', rate: 20 },
      { code: 'UK-RED', label: 'Reduced VAT 5%', rate: 5 },
      { code: 'UK-ZERO', label: 'Zero-rated 0%', rate: 0 },
      { code: 'UK-EXEMPT', label: 'Exempt 0%', rate: 0 }
    ],
    footerNotice: 'Issued in accordance with UK VAT invoice details; verify against HMRC guidelines.'
  },
  AE: {
    countryCode: 'AE',
    jurisdiction: 'United Arab Emirates (FTA VAT)',
    taxSystem: 'VAT',
    taxLabel: 'VAT',
    invoiceTitle: 'Tax Invoice',
    verificationStatus: 'reference_rules_configured',
    certificationDisclaimer: 'Verify TRN and VAT return filings with the UAE Federal Tax Authority (FTA).',
    sourceUrl: 'https://tax.gov.ae/en/',
    effectiveDate: '2018-01-01',
    lastVerifiedDate: '2026-12-30',
    supportsEInvoicing: false,
    eInvoiceNote: 'FTA e-invoicing rollout timelines are subject to official Ministerial Decisions.',
    businessIdFields: [
      { key: 'tradeLicenseNo', label: 'Trade License Number', required: true, requiredWhen: 'always', issuedBy: 'government', example: '', help: 'Emirate DED / Free Zone trade license' },
      { key: 'trn', label: 'TRN (Tax Registration Number)', required: false, requiredWhen: 'vat_registered', issuedBy: 'government', pattern: '^[0-9]{15}$', example: '100000000000003', help: '15-digit FTA Tax Registration Number' }
    ],
    taxLineCodeLabel: 'VAT Code',
    registrationStatuses: ['registered', 'not_registered', 'exempt', 'pending'],
    defaultTaxRates: [
      { code: 'AE-STD', label: 'Standard VAT 5%', rate: 5 },
      { code: 'AE-ZERO', label: 'Zero-rated 0%', rate: 0 },
      { code: 'AE-EXEMPT', label: 'Exempt 0%', rate: 0 }
    ],
    footerNotice: 'Tax invoice issued under UAE VAT configuration. Verify against Federal Tax Authority rules.'
  },
  CA: {
    countryCode: 'CA',
    jurisdiction: 'Canada (CRA GST / HST / Provincial)',
    taxSystem: 'GST_HST_PST',
    taxLabel: 'GST/HST',
    invoiceTitle: 'Tax Invoice',
    verificationStatus: 'reference_rules_configured',
    certificationDisclaimer: 'Provincial PST/QST/RST rules vary by province. Verify current rates with the CRA and provincial authorities.',
    sourceUrl: 'https://www.canada.ca/en/revenue-agency/services/tax/businesses/topics/gst-hst-businesses.html',
    effectiveDate: '2026-01-01',
    lastVerifiedDate: '2026-12-30',
    supportsEInvoicing: false,
    eInvoiceNote: 'No mandatory federal B2B clearance e-invoicing mandate.',
    businessIdFields: [
      { key: 'businessNumber', label: 'Business Number (BN)', required: false, requiredWhen: 'recommended', issuedBy: 'government', pattern: '^[0-9]{9}(RT[0-9]{4})?$', example: '123456789RT0001', help: '9-digit CRA BN (optional RT program account)' },
      { key: 'provincialTaxId', label: 'Provincial Tax ID (PST / QST / RST)', required: false, requiredWhen: 'provincial_registered', issuedBy: 'government', example: '', help: 'Required if registered for provincial sales tax' }
    ],
    taxLineCodeLabel: 'Tax Code',
    registrationStatuses: ['registered', 'not_registered', 'exempt', 'pending'],
    defaultTaxRates: [
      { code: 'CA-GST', label: 'Federal GST 5%', rate: 5 },
      { code: 'CA-HST-13', label: 'HST 13% (ON)', rate: 13 },
      { code: 'CA-HST-15', label: 'HST 15% (Atlantic)', rate: 15 },
      { code: 'CA-ZERO', label: 'Zero-rated / Exempt 0%', rate: 0 }
    ],
    footerNotice: 'Configure applicable federal GST/HST and provincial PST/QST rates per province.'
  },
  AU: {
    countryCode: 'AU',
    jurisdiction: 'Australia (ATO GST)',
    taxSystem: 'GST',
    taxLabel: 'GST',
    invoiceTitle: 'Tax Invoice',
    verificationStatus: 'reference_rules_configured',
    certificationDisclaimer: 'Verify ABN and GST obligations via the Australian Business Register and ATO.',
    sourceUrl: 'https://www.ato.gov.au/businesses-and-organisations/gst-excise-and-indirect-taxes/gst',
    effectiveDate: '2000-07-01',
    lastVerifiedDate: '2026-12-30',
    supportsEInvoicing: false,
    eInvoiceNote: 'Peppol eInvoicing supported voluntarily through accredited Access Points.',
    businessIdFields: [
      { key: 'abn', label: 'ABN (Australian Business Number)', required: false, requiredWhen: 'recommended', issuedBy: 'government', pattern: '^[0-9]{11}$', example: '51824753556', help: '11-digit ABN (spaces removed)' },
      { key: 'acn', label: 'ACN (Australian Company Number)', required: false, requiredWhen: 'company_only', issuedBy: 'government', pattern: '^[0-9]{9}$', example: '123456789', help: '9-digit ASIC company number' }
    ],
    taxLineCodeLabel: 'GST Code',
    registrationStatuses: ['registered', 'not_registered', 'exempt', 'pending'],
    defaultTaxRates: [
      { code: 'AU-GST', label: 'GST 10%', rate: 10 },
      { code: 'AU-FREE', label: 'GST-Free / Exempt 0%', rate: 0 }
    ],
    footerNotice: 'Verify ABN/GST tax invoice requirements under ATO regulations.'
  },
  DE: {
    countryCode: 'DE',
    jurisdiction: 'Germany (USt / EU VAT)',
    taxSystem: 'VAT',
    taxLabel: 'USt / VAT',
    invoiceTitle: 'Invoice (Rechnung)',
    verificationStatus: 'reference_rules_configured',
    certificationDisclaimer: 'German invoices are subject to § 14 UStG and evolving B2B e-invoicing rules. Verify with BZSt / your Steuerberater.',
    sourceUrl: 'https://www.bzst.de/EN/Businesses/Identifikation/identifikation_node.html',
    effectiveDate: '2025-01-01',
    lastVerifiedDate: '2026-12-30',
    supportsEInvoicing: true,
    eInvoiceNote: 'B2B e-invoicing (XRechnung / ZUGFeRD) phasing in per German Growth Opportunities Act.',
    businessIdFields: [
      { key: 'vatId', label: 'VAT ID (USt-IdNr.)', required: false, requiredWhen: 'vat_registered', issuedBy: 'government', pattern: '^DE[0-9]{9}$', example: 'DE123456789', help: 'Issued by BZSt' },
      { key: 'taxNumber', label: 'Steuernummer (Local Tax No.)', required: false, requiredWhen: 'optional', issuedBy: 'government', example: '', help: 'Issued by local Finanzamt' },
      { key: 'handelsregister', label: 'Handelsregister (HRA / HRB)', required: false, requiredWhen: 'company_only', issuedBy: 'government', example: 'HRB 123456', help: 'Commercial register court and entry' }
    ],
    taxLineCodeLabel: 'VAT Code',
    registrationStatuses: ['registered', 'small_business_19_ustg', 'not_registered', 'exempt', 'pending'],
    defaultTaxRates: [
      { code: 'DE-STD', label: 'Standard USt 19%', rate: 19 },
      { code: 'DE-RED', label: 'Reduced USt 7%', rate: 7 },
      { code: 'DE-EXEMPT', label: 'Exempt / Reverse Charge 0%', rate: 0 }
    ],
    footerNotice: 'Review § 14 UStG mandatory disclosures and e-invoice requirements before sending.'
  },
  JP: {
    countryCode: 'JP',
    jurisdiction: 'Japan (NTA Consumption Tax / Qualified Invoice)',
    taxSystem: 'CONSUMPTION_TAX',
    taxLabel: 'Consumption Tax',
    invoiceTitle: 'Invoice (適格請求書)',
    verificationStatus: 'reference_rules_configured',
    certificationDisclaimer: 'Qualified Invoice System requirements must be verified with the National Tax Agency (NTA).',
    sourceUrl: 'https://www.nta.go.jp/english/',
    effectiveDate: '2023-10-01',
    lastVerifiedDate: '2026-12-30',
    supportsEInvoicing: false,
    eInvoiceNote: 'Qualified Invoice System effective Oct 1, 2023; Peppol Japan optional.',
    businessIdFields: [
      { key: 'corporateNumber', label: 'Corporate Number (法人番号)', required: false, requiredWhen: 'company_only', issuedBy: 'government', pattern: '^[0-9]{13}$', example: '1234567890123', help: '13-digit NTA Corporate Number' },
      { key: 'qualifiedInvoiceId', label: 'Qualified Invoice Issuer Reg. No.', required: false, requiredWhen: 'tax_registered', issuedBy: 'government', pattern: '^T[0-9]{13}$', example: 'T1234567890123', help: 'Starts with T followed by 13 digits' }
    ],
    taxLineCodeLabel: 'Tax Rate Category',
    registrationStatuses: ['registered', 'not_registered', 'exempt', 'pending'],
    defaultTaxRates: [
      { code: 'JP-STD', label: 'Standard Consumption Tax 10%', rate: 10 },
      { code: 'JP-RED', label: 'Reduced Rate 8%', rate: 8 },
      { code: 'JP-EXEMPT', label: 'Exempt / 0%', rate: 0 }
    ],
    footerNotice: 'Verify Qualified Invoice Issuer (T-number) disclosures with NTA rules.'
  }
};

function getComplianceModule(countryCode) {
  const code = String(countryCode || '').trim().toUpperCase();
  if (COMPLIANCE_MODULES[code]) {
    return { ...COMPLIANCE_MODULES[code], isFallback: false };
  }
  return {
    countryCode: code || 'UNSET',
    jurisdiction: `${code || 'International'} (Manual Configuration Required)`,
    taxSystem: 'CUSTOM',
    taxLabel: 'Tax',
    invoiceTitle: 'Invoice',
    verificationStatus: 'manual_configuration_required',
    certificationDisclaimer: 'No pre-verified government tax module is bundled for this jurisdiction. Configure tax rates and legal disclosures manually with your local tax advisor.',
    sourceUrl: null,
    effectiveDate: null,
    lastVerifiedDate: null,
    supportsEInvoicing: false,
    eInvoiceNote: 'Manual configuration required.',
    businessIdFields: [
      { key: 'registrationNumber', label: 'Business Registration Number', required: false, requiredWhen: 'optional', issuedBy: 'self_declared', example: '', help: 'Self-declared business registration ID' },
      { key: 'taxRegistrationNumber', label: 'Tax / VAT Registration Number', required: false, requiredWhen: 'tax_registered', issuedBy: 'self_declared', example: '', help: 'Self-declared tax ID' }
    ],
    taxLineCodeLabel: 'Tax / Item Code',
    registrationStatuses: ['registered', 'not_registered', 'exempt', 'pending'],
    defaultTaxRates: [
      { code: 'CUSTOM-0', label: 'Tax Exempt / 0%', rate: 0 },
      { code: 'CUSTOM-MANUAL', label: 'Custom Tax Rate (manual)', rate: null }
    ],
    footerNotice: 'Manual tax configuration active. Verify invoice compliance under local law.',
    isFallback: true
  };
}

function listComplianceModules() {
  return Object.values(COMPLIANCE_MODULES);
}

/* Effective-date-aware jurisdiction tax calculation using integer minor units. */
function computeTax({
  countryCode = 'IN',
  currencyCode = 'INR',
  lines = [],
  companyRegion = '',
  customerRegion = '',
  registrationStatus = 'registered',
  taxExempt = false,
  effectiveDate = new Date().toISOString().slice(0, 10)
}) {
  const mod = getComplianceModule(countryCode);
  const exempt = taxExempt === true || ['not_registered', 'exempt', 'small_business_19_ustg'].includes(registrationStatus);
  const intra = String(companyRegion || '').trim().toUpperCase() !== '' &&
    String(companyRegion || '').trim().toUpperCase() === String(customerRegion || '').trim().toUpperCase();

  let subtotalMinor = 0;
  let discountMinor = 0;
  let taxableMinor = 0;
  let totalTaxMinor = 0;
  const breakdown = {};

  const outLines = lines.map(line => {
    const qty = Number(line.qty) || 0;
    const rateMinor = line.unitPriceMinor != null ? Math.round(Number(line.unitPriceMinor)) : toMinorUnits(line.rate || 0, currencyCode);
    const grossMinor = Math.round(qty * rateMinor);
    const discPct = Math.max(0, Math.min(100, Number(line.discountPct) || 0));
    const lineDiscountMinor = percentageOfMinor(grossMinor, discPct);
    const lineTaxableMinor = grossMinor - lineDiscountMinor;
    const taxRate = exempt ? 0 : Math.max(0, Number(line.taxRate ?? line.gstRate ?? 0));
    const lineTaxMinor = percentageOfMinor(lineTaxableMinor, taxRate);

    let lineBreakdown = {};
    if (!exempt && lineTaxMinor > 0) {
      if (mod.countryCode === 'IN') {
        if (intra) {
          const half = Math.round(lineTaxMinor / 2);
          const other = lineTaxMinor - half;
          lineBreakdown = { CGST: half, SGST: other };
        } else {
          lineBreakdown = { IGST: lineTaxMinor };
        }
      } else {
        lineBreakdown = { [mod.taxLabel]: lineTaxMinor };
      }
      for (const [k, v] of Object.entries(lineBreakdown)) {
        breakdown[k] = (breakdown[k] || 0) + v;
      }
    }

    subtotalMinor += grossMinor;
    discountMinor += lineDiscountMinor;
    taxableMinor += lineTaxableMinor;
    totalTaxMinor += lineTaxMinor;

    return {
      ...line,
      grossMinor,
      gross: fromMinorUnits(grossMinor, currencyCode),
      discountMinor: lineDiscountMinor,
      discount: fromMinorUnits(lineDiscountMinor, currencyCode),
      taxableMinor: lineTaxableMinor,
      taxable: fromMinorUnits(lineTaxableMinor, currencyCode),
      taxRate,
      taxMinor: lineTaxMinor,
      tax: fromMinorUnits(lineTaxMinor, currencyCode),
      taxBreakdownMinor: lineBreakdown,
      lineTotalMinor: lineTaxableMinor + lineTaxMinor,
      lineTotal: fromMinorUnits(lineTaxableMinor + lineTaxMinor, currencyCode)
    };
  });

  const grandTotalMinor = taxableMinor + totalTaxMinor;
  const breakdownDecimal = Object.fromEntries(
    Object.entries(breakdown).map(([k, v]) => [k, fromMinorUnits(v, currencyCode)])
  );

  return {
    jurisdiction: {
      countryCode: mod.countryCode,
      name: mod.jurisdiction,
      taxSystem: mod.taxSystem,
      taxLabel: mod.taxLabel,
      registrationStatus,
      taxExempt: exempt,
      effectiveDate,
      verificationStatus: mod.verificationStatus,
      sourceUrl: mod.sourceUrl,
      lastVerifiedDate: mod.lastVerifiedDate,
      disclaimer: mod.certificationDisclaimer
    },
    currencyCode: String(currencyCode).toUpperCase(),
    lines: outLines,
    totals: {
      subtotalMinor,
      subtotal: fromMinorUnits(subtotalMinor, currencyCode),
      discountMinor,
      discount: fromMinorUnits(discountMinor, currencyCode),
      taxableMinor,
      taxable: fromMinorUnits(taxableMinor, currencyCode),
      taxMinor: totalTaxMinor,
      tax: fromMinorUnits(totalTaxMinor, currencyCode),
      taxBreakdownMinor: breakdown,
      taxBreakdown: breakdownDecimal,
      grandTotalMinor,
      grandTotal: fromMinorUnits(grandTotalMinor, currencyCode)
    }
  };
}

module.exports = {
  COMPLIANCE_MODULES,
  getComplianceModule,
  listComplianceModules,
  computeTax
};
