'use strict';
/**
 * Honest Global Integration Compatibility Matrix.
 * Never claims global delivery support where sender registration, licensing,
 * or country restrictions apply.
 */
const INTEGRATIONS_MATRIX = [
  {
    id: 'email-brevo-smtp',
    category: 'Email',
    provider: 'Brevo / Generic SMTP',
    supportedCountries: ['GLOBAL'],
    currencyLimitations: 'Not applicable',
    requiredCredentials: ['BREVO_API_KEY', 'BREVO_SENDER_EMAIL'],
    registrationRequirements: 'Domain SPF/DKIM/DMARC verification required; comply with CAN-SPAM, GDPR, DPDP, or local anti-spam law.',
    restrictions: 'Subject to provider daily quota and recipient-country privacy laws.'
  },
  {
    id: 'sms-msg91',
    category: 'SMS',
    provider: 'MSG91 Flow (current adapter)',
    supportedCountries: ['IN'],
    currencyLimitations: 'Billing per destination country',
    requiredCredentials: ['MSG91_AUTH_KEY', 'MSG91_DEFAULT_TEMPLATE_ID'],
    registrationRequirements: 'TRAI DLT entity, header, and template approval mandatory in India.',
    restrictions: 'Current adapter normalizes for India (+91). For US/CA/UK/EU/UAE configure a global SMS adapter (e.g., Twilio/Vonage) with A2P 10DLC or sender ID registration.'
  },
  {
    id: 'whatsapp-meta',
    category: 'WhatsApp',
    provider: 'Meta WhatsApp Cloud API',
    supportedCountries: ['GLOBAL_EXCEPT_SANCTIONED'],
    currencyLimitations: 'Meta conversation pricing varies by recipient country',
    requiredCredentials: ['META_WHATSAPP_TOKEN', 'META_PHONE_NUMBER_ID'],
    registrationRequirements: 'Meta Business Verification, approved message templates outside 24h window, explicit user opt-in.',
    restrictions: 'Unavailable in Meta-restricted/sanctioned jurisdictions.'
  },
  {
    id: 'gst-sandbox-in',
    category: 'Tax / E-Invoice',
    provider: 'Sandbox.co.in GSP',
    supportedCountries: ['IN'],
    currencyLimitations: 'INR only',
    requiredCredentials: ['SANDBOX_API_KEY', 'SANDBOX_API_SECRET', 'SANDBOX_EINVOICE_USERNAME', 'SANDBOX_EINVOICE_PASSWORD'],
    registrationRequirements: 'GST portal e-Invoice API user mapped to selected GSP.',
    restrictions: 'India GST only. Do not use for UK VAT, EU USt, UAE VAT, US Sales Tax, or Japan Qualified Invoices.'
  },
  {
    id: 'payments-adapter',
    category: 'Payments',
    provider: 'Configurable Regional Payment Adapter (not yet connected)',
    supportedCountries: ['MANUAL_CONFIGURATION_REQUIRED'],
    currencyLimitations: 'Depends on merchant acquiring country (e.g., Razorpay for IN, Stripe for supported regions).',
    requiredCredentials: ['PAYMENT_API_KEY'],
    registrationRequirements: 'Merchant KYC, PCI-DSS compliance, local tax settlement requirements.',
    restrictions: 'No live payment gateway is active in this local workspace.'
  },
  {
    id: 'ai-ollama',
    category: 'AI Services',
    provider: 'Ollama (Local Loopback)',
    supportedCountries: ['GLOBAL_SELF_HOSTED'],
    currencyLimitations: 'None (local compute)',
    requiredCredentials: ['OLLAMA_ENABLED', 'OLLAMA_URL', 'OLLAMA_MODEL'],
    registrationRequirements: 'Ensure customer/PII data residency policies permit processing in the host jurisdiction.',
    restrictions: 'Optional; disabled locally when Ollama is not installed.'
  },
  {
    id: 'auth-google',
    category: 'Authentication',
    provider: 'Google Identity Services',
    supportedCountries: ['GLOBAL_EXCEPT_RESTRICTED'],
    currencyLimitations: 'None',
    requiredCredentials: ['GOOGLE_CLIENT_ID'],
    registrationRequirements: 'OAuth consent screen and authorized origins configured in Google Cloud Console.',
    restrictions: 'Currently disabled by workspace policy.'
  },
  {
    id: 'fx-rates',
    category: 'Exchange Rates',
    provider: 'Manual Snapshot Store (pluggable FX feed)',
    supportedCountries: ['GLOBAL'],
    currencyLimitations: 'All 162 ISO 4217 currencies via Intl',
    requiredCredentials: [],
    registrationRequirements: 'Record rate date and source; historical transactions remain immutable.',
    restrictions: 'No external FX feed configured — manual rate snapshots are active.'
  }
];

function integrationsForCountry(countryCode) {
  const code = String(countryCode || '').trim().toUpperCase();
  return INTEGRATIONS_MATRIX.map(item => {
    let availability = 'requires_configuration';
    if (item.supportedCountries.includes(code)) availability = 'adapter_available';
    else if (item.supportedCountries.includes('GLOBAL') || item.supportedCountries.includes('GLOBAL_SELF_HOSTED')) availability = 'adapter_available';
    else if (item.supportedCountries.includes('GLOBAL_EXCEPT_SANCTIONED') || item.supportedCountries.includes('GLOBAL_EXCEPT_RESTRICTED')) availability = 'subject_to_region_rules';
    else availability = 'country_not_supported_by_current_adapter';
    return { ...item, countryCode: code || null, availability };
  });
}

module.exports = { INTEGRATIONS_MATRIX, integrationsForCountry };
