/**
 * Tech Defenders OS — Comprehensive Live Demo Data Seeder
 *
 * Populates realistic, interconnected Indian B2B cybersecurity & IT systems
 * integration demo data across EVERY module and submodule without disturbing
 * existing base setup (organizations, users, chart of accounts, sequences).
 *
 * Usage:
 *   node db/demo-seed.js            # seed only if no demo tag present
 *   node db/demo-seed.js --reset    # remove all prior demo-tagged records & re-seed
 */
'use strict';

try { require('dotenv').config(); } catch (_) {}
const crypto = require('crypto');
const store = require('./store');
const { r2, computeDoc, nextNumber } = require('../src/util');

const DEMO_TAG = 'td1_demo_v1';

const sha = str => crypto.createHash('sha256').update(String(str)).digest('hex');

function isoDateOffset(daysDelta = 0) {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + daysDelta);
  return d.toISOString().slice(0, 10);
}

function isoTimeOffset(daysDelta = 0, hour = 10, min = 30) {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + daysDelta);
  d.setUTCHours(hour, min, 0, 0);
  return d.toISOString();
}

function monthKeyOffset(monthsDelta = 0) {
  const d = new Date();
  d.setUTCMonth(d.getUTCMonth() + monthsDelta);
  return d.toISOString().slice(0, 7);
}

// Preserve core system configuration; purge all other demo records across every collection.
const PROTECTED_COLLECTIONS = new Set([
  'organizations', 'users', 'accounts', 'sequences', 'subscriptions',
  'authSessions', 'authChallenges', 'securityEvents'
]);

const DEMO_COLLECTIONS = store.COLLECTIONS.filter(c => !PROTECTED_COLLECTIONS.has(c));

async function runDemoSeed(options = {}) {
  const reset = Boolean(options.reset);
  if (process.env.DATABASE_URL) {
    await store.initialize();
  } else {
    store.load();
  }

  const org = store.findOne('organizations', () => true);
  if (!org) throw new Error('No organization found. Run db/seed.js or start server once first.');
  const users = store.find('users', u => u.orgId === org.id && u.active !== false);
  if (!users.length) throw new Error('No users found for organization.');

  const existingDemo = store.findOne('customers', x => x.orgId === org.id && x.demoTag === DEMO_TAG);
  const hasNewModules = store.findOne('vaptAssessments', x => x.orgId === org.id && x.demoTag === DEMO_TAG);
  if (existingDemo && hasNewModules && !reset) {
    return { skipped: true, reason: 'already_seeded' };
  }

  if (reset || existingDemo) {
    for (const col of DEMO_COLLECTIONS) {
      const rows = store.find(col, x => x.orgId === org.id && (x.isDemo === true || x.demoTag === DEMO_TAG));
      for (const r of rows) store.remove(col, r.id);
    }
  }

  const pickUser = (role, fallbackIdx = 0) =>
    users.find(u => u.role === role) || users[fallbackIdx % users.length] || users[0];

  const saPrimary = users.find(u => u.email === 'superadmin@techdefenderss.com') || pickUser('super_admin', 0);
  const saBackup = pickUser('super_admin', 0);
  const adminUser = pickUser('admin', 1);
  const salesUser = pickUser('sales_manager', 2);
  const accountsUser = pickUser('accountant', 3);
  const purchaseUser = pickUser('purchase_manager', 4);
  const storeUser = pickUser('store_manager', 5);
  const prodUser = pickUser('production_manager', 6);
  const serviceUser = pickUser('service_manager', 7);
  const engUser = pickUser('engineer', 8);

  const orgStateCode = String(org.stateCode || '24');
  const acct = code => store.findOne('accounts', a => a.orgId === org.id && a.code === String(code));
  const counts = {};

  function add(col, payload, daysCreated = -1) {
    const doc = store.insert(col, {
      orgId: org.id,
      createdAt: isoTimeOffset(daysCreated, 10, 0),
      ...payload,
      isDemo: true,
      demoTag: DEMO_TAG
    });
    counts[col] = (counts[col] || 0) + 1;
    return doc;
  }

  /* =========================================================================
   * 1. BRANCHES, WAREHOUSES & BINS
   * ========================================================================= */
  const branches = [
    add('branches', { code: 'AMD-HQ', name: 'Ahmedabad HQ & SOC Center', city: 'Ahmedabad', state: 'Gujarat', stateCode: '24', gstin: org.gstin || '24AABCT9901K1Z5', phone: '+91 79 4001 2200', email: 'hq@techdefenders.in', isDefault: true, active: true }, -120),
    add('branches', { code: 'MUM-WEST', name: 'Mumbai West Enterprise Office', city: 'Mumbai', state: 'Maharashtra', stateCode: '27', gstin: '27AABCT9901K1Z1', phone: '+91 22 6120 4400', email: 'mumbai@techdefenders.in', isDefault: false, active: true }, -115),
    add('branches', { code: 'BLR-TECH', name: 'Bengaluru Cloud & VAPT Lab', city: 'Bengaluru', state: 'Karnataka', stateCode: '29', gstin: '29AABCT9901K1Z8', phone: '+91 80 4890 1100', email: 'blr@techdefenders.in', isDefault: false, active: true }, -110)
  ];

  const existingDefaultWh = store.findOne('warehouses', w => w.orgId === org.id && !w.isDemo);
  const warehouses = [];
  if (existingDefaultWh) {
    warehouses.push(existingDefaultWh);
  } else {
    warehouses.push(add('warehouses', { code: 'WH-AMD', name: 'Ahmedabad Central Depot', address: 'SG Highway, Ahmedabad, Gujarat 380054', location: 'Ahmedabad', active: true, isDefault: true }, -120));
  }
  warehouses.push(
    add('warehouses', { code: 'WH-MUM', name: 'Mumbai Western Hub', address: 'Andheri East MIDC, Mumbai 400093', location: 'Mumbai', active: true, isDefault: false }, -110),
    add('warehouses', { code: 'WH-BLR', name: 'Bengaluru Electronics Depot', address: 'Whitefield ITPL, Bengaluru 560066', location: 'Bengaluru', active: true, isDefault: false }, -105)
  );
  const whMain = warehouses[0];
  const whMum = warehouses[1];
  const whBlr = warehouses[2];

  const bins = [
    add('warehouseBins', { warehouseId: whMain.id, code: 'A-01-FW', name: 'Rack A1 · Firewall Appliances', zone: 'Zone A', active: true }, -90),
    add('warehouseBins', { warehouseId: whMain.id, code: 'A-02-SW', name: 'Rack A2 · Core Switches', zone: 'Zone A', active: true }, -90),
    add('warehouseBins', { warehouseId: whMain.id, code: 'B-01-RAW', name: 'Bay B1 · Assembly Kits', zone: 'Zone B', active: true }, -90),
    add('warehouseBins', { warehouseId: whMum.id, code: 'M-01-DSP', name: 'Mumbai Dispatch Bay 1', zone: 'West Hub', active: true }, -85),
    add('warehouseBins', { warehouseId: whBlr.id, code: 'K-01-IOT', name: 'Bengaluru Sensor Vault', zone: 'South Hub', active: true }, -80)
  ];

  /* =========================================================================
   * 2. PRODUCT CATEGORIES, CATALOG & STOCK LEDGER
   * ========================================================================= */
  const categories = [
    add('productCategories', { name: 'Cyber Security Appliances', code: 'SEC-HW', active: true }, -100),
    add('productCategories', { name: 'Endpoint & Cloud Licenses', code: 'SEC-SW', active: true }, -100),
    add('productCategories', { name: 'Managed Networking Gear', code: 'NET-HW', active: true }, -100),
    add('productCategories', { name: 'Rack & Assembly Components', code: 'RAW-CMP', active: true }, -100),
    add('productCategories', { name: 'Managed SOC & VAPT Services', code: 'SRV-OPS', active: true }, -100)
  ];

  const PRODUCT_DEFS = [
    { sku: 'TD-FW-300', name: 'DefenderGate 300E NGFW Appliance', category: 'Cyber Security Appliances', type: 'finished', hsn: '85176290', uom: 'Nos', gstRate: 18, purchasePrice: 48000, salePrice: 74500, minStock: 5, opening: 18, amcEligible: true, amcMonths: 12 },
    { sku: 'TD-FW-600', name: 'DefenderGate 600F Enterprise UTM', category: 'Cyber Security Appliances', type: 'finished', hsn: '85176290', uom: 'Nos', gstRate: 18, purchasePrice: 92000, salePrice: 142000, minStock: 3, opening: 11, amcEligible: true, amcMonths: 12 },
    { sku: 'TD-EDR-1Y', name: 'SentinelGuard EDR 100-Endpoint Pack (1 Yr)', category: 'Endpoint & Cloud Licenses', type: 'service', hsn: '998314', uom: 'Pack', gstRate: 18, purchasePrice: 42000, salePrice: 68000, minStock: 0, opening: 0, amcEligible: false, amcMonths: 0 },
    { sku: 'TD-SIEM-NODE', name: 'SIEM Log Collector Sensor Appliance', category: 'Cyber Security Appliances', type: 'finished', hsn: '84715000', uom: 'Nos', gstRate: 18, purchasePrice: 61000, salePrice: 95000, minStock: 4, opening: 2, amcEligible: true, amcMonths: 24 }, // Low stock!
    { sku: 'TD-SW-24P', name: 'L3 Managed 24-Port PoE+ Core Switch', category: 'Managed Networking Gear', type: 'goods', hsn: '85176290', uom: 'Nos', gstRate: 18, purchasePrice: 24500, salePrice: 38500, minStock: 6, opening: 22, amcEligible: true, amcMonths: 12 },
    { sku: 'TD-AP-WIFI7', name: 'Enterprise Zero-Trust Wi-Fi 7 Access Point', category: 'Managed Networking Gear', type: 'goods', hsn: '85176290', uom: 'Nos', gstRate: 18, purchasePrice: 13800, salePrice: 21500, minStock: 10, opening: 48, amcEligible: false, amcMonths: 0 },
    { sku: 'TD-PAM-VLT', name: 'Privileged Access Vault Hardware Module', category: 'Cyber Security Appliances', type: 'goods', hsn: '85176290', uom: 'Nos', gstRate: 18, purchasePrice: 78000, salePrice: 118000, minStock: 3, opening: 4, amcEligible: true, amcMonths: 12 }, // Low stock!
    { sku: 'TD-VPN-TOK', name: 'FIDO2 Hardware MFA Security Key (Box of 25)', category: 'Cyber Security Appliances', type: 'goods', hsn: '85235220', uom: 'Box', gstRate: 18, purchasePrice: 36000, salePrice: 54000, minStock: 5, opening: 14, amcEligible: false, amcMonths: 0 },
    { sku: 'TD-RAW-CHS', name: '1U Rackmount Dual-PSU Chassis Kit', category: 'Rack & Assembly Components', type: 'raw', hsn: '84733099', uom: 'Nos', gstRate: 18, purchasePrice: 11500, salePrice: 16500, minStock: 8, opening: 28, amcEligible: false, amcMonths: 0 },
    { sku: 'TD-RAW-CPU', name: 'Octa-Core Crypto Offload Board', category: 'Rack & Assembly Components', type: 'raw', hsn: '84733010', uom: 'Nos', gstRate: 18, purchasePrice: 19500, salePrice: 27000, minStock: 8, opening: 24, amcEligible: false, amcMonths: 0 },
    { sku: 'TD-RAW-NIC', name: 'Quad 10G SFP+ Network Bypass Card', category: 'Rack & Assembly Components', type: 'raw', hsn: '85177090', uom: 'Nos', gstRate: 18, purchasePrice: 9200, salePrice: 14000, minStock: 10, opening: 6, amcEligible: false, amcMonths: 0 }, // Low stock!
    { sku: 'TD-RAW-NVME', name: 'Enterprise 2TB Industrial NVMe Module', category: 'Rack & Assembly Components', type: 'raw', hsn: '84717020', uom: 'Nos', gstRate: 18, purchasePrice: 8400, salePrice: 12500, minStock: 10, opening: 30, amcEligible: false, amcMonths: 0 },
    { sku: 'TD-UPS-3K', name: '3kVA Online Double-Conversion Rack UPS', category: 'Managed Networking Gear', type: 'goods', hsn: '85044090', uom: 'Nos', gstRate: 18, purchasePrice: 28000, salePrice: 41000, minStock: 4, opening: 9, amcEligible: true, amcMonths: 12 },
    { sku: 'TD-RACK-42U', name: '42U Perforated Smart Server Cabinet', category: 'Managed Networking Gear', type: 'goods', hsn: '94032090', uom: 'Nos', gstRate: 18, purchasePrice: 34000, salePrice: 52000, minStock: 2, opening: 6, amcEligible: false, amcMonths: 0 },
    { sku: 'TD-SFP-10G', name: '10GBASE-LR Single-Mode Fiber Transceiver', category: 'Managed Networking Gear', type: 'goods', hsn: '85176290', uom: 'Nos', gstRate: 18, purchasePrice: 3100, salePrice: 5400, minStock: 20, opening: 55, amcEligible: false, amcMonths: 0 },
    { sku: 'TD-SRV-VAPT', name: 'Comprehensive Web & Network VAPT Audit', category: 'Managed SOC & VAPT Services', type: 'service', hsn: '998313', uom: 'Engagement', gstRate: 18, purchasePrice: 45000, salePrice: 125000, minStock: 0, opening: 0, amcEligible: false, amcMonths: 0 },
    { sku: 'TD-SRV-SOC', name: '24x7 Managed SOC Monitoring (Monthly)', category: 'Managed SOC & VAPT Services', type: 'service', hsn: '998313', uom: 'Month', gstRate: 18, purchasePrice: 32000, salePrice: 75000, minStock: 0, opening: 0, amcEligible: false, amcMonths: 0 },
    { sku: 'TD-SRV-IMP', name: 'Zero-Trust Firewall Deployment & Migration', category: 'Managed SOC & VAPT Services', type: 'service', hsn: '998313', uom: 'Project', gstRate: 18, purchasePrice: 18000, salePrice: 48000, minStock: 0, opening: 0, amcEligible: false, amcMonths: 0 },
    { sku: 'TD-SRV-AMC', name: 'Annual Preventive Hardware & Firmware AMC', category: 'Managed SOC & VAPT Services', type: 'service', hsn: '998713', uom: 'Year', gstRate: 18, purchasePrice: 12000, salePrice: 36000, minStock: 0, opening: 0, amcEligible: true, amcMonths: 12 },
    { sku: 'TD-CLD-BKP', name: 'Immutable Sovereign Cloud Backup 5TB Vault', category: 'Endpoint & Cloud Licenses', type: 'service', hsn: '998315', uom: 'Year', gstRate: 18, purchasePrice: 28000, salePrice: 58000, minStock: 0, opening: 0, amcEligible: false, amcMonths: 0 }
  ];

  const products = PRODUCT_DEFS.map((p, i) => add('products', {
    serialNo: `PRD-${String(i + 1).padStart(5, '0')}`,
    sku: p.sku,
    name: p.name,
    category: p.category,
    type: p.type,
    hsn: p.hsn,
    uom: p.uom,
    gstRate: p.gstRate,
    purchasePrice: p.purchasePrice,
    salePrice: p.salePrice,
    minStock: p.minStock,
    warehouseId: i % 3 === 1 ? whMum.id : whMain.id,
    amcEligible: p.amcEligible,
    amcMonths: p.amcMonths,
    active: true
  }, -95 + i));

  const prodBySku = sku => products.find(p => p.sku === sku);

  // Stock opening entries + warehouse spread
  products.forEach((p, idx) => {
    const def = PRODUCT_DEFS[idx];
    if (p.type === 'service' || def.opening <= 0) return;
    const primaryQty = def.opening > 4 ? Math.ceil(def.opening * 0.7) : def.opening;
    const secondaryQty = def.opening - primaryQty;
    add('stockLedger', {
      productId: p.id, warehouseId: whMain.id, date: isoDateOffset(-85),
      type: 'opening', qty: primaryQty, rate: p.purchasePrice,
      refType: 'opening', refNumber: `OPN-${p.sku}`, note: 'Initial warehouse inventory balance'
    }, -85);
    if (secondaryQty > 0) {
      add('stockLedger', {
        productId: p.id, warehouseId: idx % 2 === 0 ? whMum.id : whBlr.id, date: isoDateOffset(-80),
        type: 'opening', qty: secondaryQty, rate: p.purchasePrice,
        refType: 'opening', refNumber: `OPN-${p.sku}-2`, note: 'Regional hub allocation'
      }, -80);
    }
  });

  /* =========================================================================
   * 3. CUSTOMERS, CONTACTS, ADDRESSES, LEADS, DEALS, SEGMENTS, SEQUENCES
   * ========================================================================= */
  const CUSTOMER_DEFS = [
    { name: 'Aarav Technologies Pvt Ltd', city: 'Ahmedabad', state: 'Gujarat', stateCode: '24', gstin: '24AABCA1234F1Z5', contact: 'Rohan Mehta', designation: 'VP Engineering', email: 'rohan@aaravtech.in', phone: '+91 98250 11223', creditLimit: 1200000, terms: 30, health: 'good' },
    { name: 'Kaveri Infra & Logistics', city: 'Mumbai', state: 'Maharashtra', stateCode: '27', gstin: '27AABCK5678G1Z2', contact: 'Sneha Kulkarni', designation: 'Head of IT', email: 'sneha@kaveriinfra.in', phone: '+91 98201 33445', creditLimit: 1500000, terms: 30, health: 'good' },
    { name: 'Narmada Precision Engineering', city: 'Vadodara', state: 'Gujarat', stateCode: '24', gstin: '24AABCN9012H1Z8', contact: 'Vikram Patel', designation: 'Director Operations', email: 'vikram@narmadaprecision.in', phone: '+91 98795 55667', creditLimit: 900000, terms: 15, health: 'attention' },
    { name: 'Deccan Cloud Systems', city: 'Hyderabad', state: 'Telangana', stateCode: '36', gstin: '36AABCD3456J1Z1', contact: 'Ananya Reddy', designation: 'CISO', email: 'ananya@deccancloud.in', phone: '+91 98490 77889', creditLimit: 2000000, terms: 30, health: 'good' },
    { name: 'Indus FinServe Solutions', city: 'New Delhi', state: 'Delhi', stateCode: '07', gstin: '07AABCI7890K1Z4', contact: 'Karan Malhotra', designation: 'IT Compliance Lead', email: 'karan@indusfinserve.in', phone: '+91 98111 22334', creditLimit: 1800000, terms: 30, health: 'risk' },
    { name: 'Sahyadri Agro Exports', city: 'Pune', state: 'Maharashtra', stateCode: '27', gstin: '27AABCS2345L1Z9', contact: 'Priya Deshmukh', designation: 'Procurement Head', email: 'priya@sahyadriagro.in', phone: '+91 98220 44556', creditLimit: 750000, terms: 30, health: 'good' },
    { name: 'Vindhya Pharma Labs', city: 'Indore', state: 'Madhya Pradesh', stateCode: '23', gstin: '23AABCV6789M1Z3', contact: 'Siddharth Joshi', designation: 'Plant IT Manager', email: 'siddharth@vindhyapharma.in', phone: '+91 98260 66778', creditLimit: 1100000, terms: 45, health: 'good' },
    { name: 'Malabar Retail Ventures', city: 'Kochi', state: 'Kerala', stateCode: '32', gstin: '32AABCM1122N1Z7', contact: 'Meera Nair', designation: 'CTO', email: 'meera@malabarretail.in', phone: '+91 98470 88990', creditLimit: 850000, terms: 30, health: 'attention' },
    { name: 'Rajputana Textiles Ltd', city: 'Jaipur', state: 'Rajasthan', stateCode: '08', gstin: '08AABCR3344P1Z6', contact: 'Devendra Rathore', designation: 'GM Systems', email: 'devendra@rajputanatex.in', phone: '+91 98290 12345', creditLimit: 950000, terms: 30, health: 'good' },
    { name: 'Bengaluru Robotics Hub', city: 'Bengaluru', state: 'Karnataka', stateCode: '29', gstin: '29AABCB5566Q1Z0', contact: 'Nikhil Rao', designation: 'Infra Architect', email: 'nikhil@blrrobotics.in', phone: '+91 98450 23456', creditLimit: 1600000, terms: 30, health: 'good' },
    { name: 'Coromandel Marine Services', city: 'Chennai', state: 'Tamil Nadu', stateCode: '33', gstin: '33AABCC7788R1Z2', contact: 'Karthik Subramanian', designation: 'Security Officer', email: 'karthik@coromandelmarine.in', phone: '+91 98400 34567', creditLimit: 1000000, terms: 30, health: 'good' },
    { name: 'Sabarmati Healthcare', city: 'Surat', state: 'Gujarat', stateCode: '24', gstin: '24AABCS4455T1Z1', contact: 'Dr. Kavita Shah', designation: 'CIO', email: 'kavita@sabarmatihealth.in', phone: '+91 98251 56789', creditLimit: 1400000, terms: 30, health: 'good' }
  ];

  const customers = CUSTOMER_DEFS.map((c, i) => add('customers', {
    name: c.name,
    company: c.name,
    gstin: c.gstin,
    email: c.email,
    phone: c.phone,
    address: `Plot ${12 + i * 3}, Industrial Estate, ${c.city}`,
    city: c.city,
    state: c.state,
    stateCode: c.stateCode,
    country: 'India',
    paymentTermsDays: c.terms,
    creditLimit: c.creditLimit,
    health: c.health,
    status: 'active'
  }, -90 + i * 2));

  customers.forEach((c, i) => {
    const def = CUSTOMER_DEFS[i];
    add('customerContacts', {
      customerId: c.id, name: def.contact, designation: def.designation,
      phone: def.phone, whatsapp: def.phone, email: def.email, primary: true
    }, -85 + i);
    if (i < 6) {
      add('customerContacts', {
        customerId: c.id, name: `Accounts Desk (${def.city})`, designation: 'Finance Payable',
        phone: def.phone.replace(/\d{2}$/, '99'), whatsapp: def.phone.replace(/\d{2}$/, '99'),
        email: `ap@${def.email.split('@')[1]}`, primary: false
      }, -80 + i);
    }
    add('customerAddresses', {
      customerId: c.id, label: 'Headquarters', line1: c.address,
      city: c.city, state: c.state, stateCode: c.stateCode, country: 'India', isDefault: true
    }, -85 + i);
  });

  const LEAD_DEFS = [
    { name: 'Pranav Trivedi', company: 'Saurashtra Ceramic Exports', source: 'website', status: 'new', value: 420000, priority: 'high', materialCode: 'TD-FW-300', desc: 'Needs dual NGFW appliances for factory + HQ VPN tunnel' },
    { name: 'Neha Agarwal', company: 'Meridian Wealth Advisors', source: 'referral', status: 'contacted', value: 685000, priority: 'high', materialCode: 'TD-SRV-VAPT', desc: 'SEBI CSCRF compliance VAPT & SOC onboarding' },
    { name: 'Arjun Sengupta', company: 'Hooghly Logistics Corp', source: 'linkedin', status: 'qualified', value: 940000, priority: 'high', materialCode: 'TD-FW-600', desc: 'Multi-branch SD-WAN + 24x7 SOC across 4 warehouses' },
    { name: 'Divya Iyer', company: 'Cauvery BioMed Research', source: 'event', status: 'qualified', value: 510000, priority: 'medium', materialCode: 'TD-PAM-VLT', desc: 'Privileged access vault + immutable cloud backup' },
    { name: 'Farhan Qureshi', company: 'Deccan Auto Components', source: 'partner', status: 'converted', value: 780000, priority: 'medium', materialCode: 'TD-SW-24P', desc: 'Converted to Deccan / factory switching upgrade' },
    { name: 'Shruti Kulkarni', company: 'Konkan Port Terminals', source: 'website', status: 'new', value: 1250000, priority: 'high', materialCode: 'TD-SIEM-NODE', desc: 'OT/IT network segmentation and SIEM sensor deployment' },
    { name: 'Manish Tiwari', company: 'Awadh Spinning Mills', source: 'cold_call', status: 'contacted', value: 295000, priority: 'low', materialCode: 'TD-EDR-1Y', desc: 'Endpoint protection for 250 factory workstations' },
    { name: 'Ritika Chawla', company: 'Noida FinTech Hub', source: 'referral', status: 'qualified', value: 860000, priority: 'high', materialCode: 'TD-SRV-SOC', desc: 'Annual managed SOC + quarterly external pen-testing' },
    { name: 'Gaurav Bansal', company: 'Shivalik Steel Rolling', source: 'trade_show', status: 'lost', value: 340000, priority: 'low', materialCode: 'TD-UPS-3K', desc: 'Opted for local electrical contractor for UPS supply' },
    { name: 'Pallavi Deshpande', company: 'Pune Smart Mobility', source: 'linkedin', status: 'new', value: 615000, priority: 'medium', materialCode: 'TD-AP-WIFI7', desc: 'Zero-trust Wi-Fi 7 campus rollout across 3 buildings' },
    { name: 'Harshvardhan Goel', company: 'Yamuna Agri Coldchain', source: 'website', status: 'contacted', value: 475000, priority: 'medium', materialCode: 'TD-CLD-BKP', desc: 'ERP & cold-room telemetry sovereign backup vault' },
    { name: 'Zoya Khan', company: 'Charminar Diagnostics', source: 'partner', status: 'converted', value: 540000, priority: 'high', materialCode: 'TD-SRV-AMC', desc: 'Signed healthcare compliance AMC package' }
  ];

  const leads = LEAD_DEFS.map((l, i) => add('leads', {
    serialNo: `LEAD-${String(i + 1).padStart(5, '0')}`,
    name: l.name, company: l.company,
    email: `${l.name.toLowerCase().replace(/[^a-z]/g, '.')}@${l.company.toLowerCase().replace(/[^a-z]/g, '').slice(0, 12)}.in`,
    phone: `+91 98${String(11000000 + i * 135791).slice(0, 8)}`,
    address: 'Corporate Business Park, India',
    source: l.source, materialCode: l.materialCode, description: l.desc,
    value: l.value, priority: l.priority, status: l.status,
    owner: i % 2 === 0 ? salesUser.id : saPrimary.id,
    nextFollowUp: isoDateOffset((i % 5) - 2), notes: []
  }, -40 + i * 3));

  const DEAL_DEFS = [
    { title: 'Aarav Tech — Multi-Site DefenderGate NGFW Refresh', custIdx: 0, value: 845000, stage: 'negotiation', prob: 75, closeDelta: 10 },
    { title: 'Deccan Cloud — SOC 24x7 & SIEM Cluster Expansion', custIdx: 3, value: 1420000, stage: 'proposal', prob: 60, closeDelta: 18 },
    { title: 'Indus FinServe — RBI Audit VAPT + PAM Vault', custIdx: 4, value: 980000, stage: 'negotiation', prob: 80, closeDelta: 6 },
    { title: 'Bengaluru Robotics — Zero-Trust Wi-Fi 7 Campus', custIdx: 9, value: 640000, stage: 'qualified', prob: 40, closeDelta: 25 },
    { title: 'Sabarmati Healthcare — Hospital Network Micro-Segmentation', custIdx: 11, value: 1150000, stage: 'won', prob: 100, closeDelta: -8 },
    { title: 'Kaveri Infra — Mumbai HQ Core Switch Replacement', custIdx: 1, value: 590000, stage: 'won', prob: 100, closeDelta: -14 },
    { title: 'Vindhya Pharma — GxP Endpoint EDR Rollout', custIdx: 6, value: 495000, stage: 'new', prob: 15, closeDelta: 35 },
    { title: 'Coromandel Marine — Vessel Port Firewall Security', custIdx: 10, value: 730000, stage: 'proposal', prob: 60, closeDelta: 20 },
    { title: 'Malabar Retail — POS Store UTM Rollout (18 Stores)', custIdx: 7, value: 1620000, stage: 'qualified', prob: 40, closeDelta: 30 },
    { title: 'Rajputana Textiles — Sovereign ERP Backup Vault', custIdx: 8, value: 380000, stage: 'lost', prob: 0, closeDelta: -5 }
  ];

  const deals = DEAL_DEFS.map((d, i) => add('deals', {
    title: d.title,
    customerId: customers[d.custIdx].id,
    leadId: leads[i % leads.length].id,
    value: d.value,
    stage: d.stage,
    probability: d.prob,
    expectedClose: isoDateOffset(d.closeDelta),
    owner: salesUser.id
  }, -25 + i * 2));

  // Tasks & Meetings (ensure some tasks due <= today and meetings today for Daily Work!)
  const TASK_DEFS = [
    { title: 'Follow up with Indus FinServe CISO on PAM PO', dueDelta: 0, priority: 'high', status: 'open', type: 'followup', relType: 'customer', relIdx: 4 },
    { title: 'Send revised BOQ for Aarav Tech 300E HA cluster', dueDelta: 0, priority: 'high', status: 'open', type: 'proposal', relType: 'deal', relIdx: 0 },
    { title: 'Collect overdue payment INV-1004 from Narmada Precision', dueDelta: -1, priority: 'urgent', status: 'open', type: 'collection', relType: 'customer', relIdx: 2 },
    { title: 'Confirm SEBI VAPT kick-off scope with Meridian Wealth', dueDelta: 1, priority: 'medium', status: 'open', type: 'followup', relType: 'lead', relIdx: 1 },
    { title: 'Schedule preventive maintenance for Sabarmati Healthcare', dueDelta: 2, priority: 'medium', status: 'open', type: 'service', relType: 'customer', relIdx: 11 },
    { title: 'Review Hooghly Logistics SD-WAN branch topology', dueDelta: 3, priority: 'high', status: 'open', type: 'technical', relType: 'lead', relIdx: 2 },
    { title: 'Close Kaveri Infra switch installation sign-off sheet', dueDelta: -3, priority: 'low', status: 'completed', type: 'delivery', relType: 'customer', relIdx: 1 },
    { title: 'Verify Malabar Retail GSTIN & billing address update', dueDelta: 4, priority: 'medium', status: 'open', type: 'admin', relType: 'customer', relIdx: 7 }
  ];
  TASK_DEFS.forEach((t, i) => {
    const assignee = i % 3 === 0 ? saPrimary.id : (i % 3 === 1 ? salesUser.id : engUser.id);
    add('tasks', {
      title: t.title,
      type: t.type,
      description: `Action item tracked in Tech Defenders CRM (${t.type}).`,
      relatedType: t.relType,
      relatedId: t.relType === 'customer' ? customers[t.relIdx].id : t.relType === 'deal' ? deals[t.relIdx].id : leads[t.relIdx].id,
      assignee,
      assignedTo: assignee,
      dueDate: isoDateOffset(t.dueDelta),
      priority: t.priority,
      reminderBeforeDays: 1,
      status: t.status,
      comments: [],
      completedAt: t.status === 'completed' ? isoTimeOffset(-2, 16, 0) : null,
      createdBy: salesUser.id
    }, -10 + i);
  });

  const MEETING_DEFS = [
    { custIdx: 0, title: 'Aarav Technologies HA Firewall Architecture Sign-off', dayDelta: 0, hour: 11, mode: 'online', dur: 45, status: 'scheduled' },
    { custIdx: 4, title: 'Indus FinServe Quarterly Security & SLA Review', dayDelta: 0, hour: 15, mode: 'office', dur: 60, status: 'scheduled' },
    { custIdx: 3, title: 'Deccan Cloud SIEM Log Ingestion Workshop', dayDelta: 1, hour: 10, mode: 'online', dur: 90, status: 'scheduled' },
    { custIdx: 9, title: 'Bengaluru Robotics Campus Wi-Fi 7 Site Survey', dayDelta: 2, hour: 14, mode: 'visit', dur: 120, status: 'scheduled' },
    { custIdx: 11, title: 'Sabarmati Healthcare Micro-Segmentation Handover', dayDelta: -4, hour: 16, mode: 'visit', dur: 60, status: 'completed' }
  ];
  MEETING_DEFS.forEach((m, i) => add('meetings', {
    customerId: customers[m.custIdx].id,
    title: m.title,
    scheduledAt: isoTimeOffset(m.dayDelta, m.hour, 0),
    durationMinutes: m.dur,
    mode: m.mode,
    notes: 'Agenda shared with customer IT & security leads.',
    status: m.status,
    ownerId: salesUser.id
  }, -7 + i));

  add('customerSegments', { name: 'Enterprise BFSI & Healthcare', minSales: 500000, maxOutstanding: null, health: 'good', active: true }, -60);
  add('customerSegments', { name: 'At-Risk Renewal Accounts', minSales: 100000, maxOutstanding: 500000, health: 'risk', active: true }, -55);
  add('customerSegments', { name: 'Gujarat Manufacturing Corridor', minSales: 200000, maxOutstanding: null, health: 'any', active: true }, -50);

  add('assignmentRules', { name: 'Gujarat High-Value Leads -> Super Admin', source: 'website', stateCode: '24', assigneeId: saPrimary.id, priority: 10, active: true }, -45);
  add('assignmentRules', { name: 'Partner & Referral Enterprise Leads -> Sales Manager', source: 'referral', stateCode: 'any', assigneeId: salesUser.id, priority: 20, active: true }, -45);

  const seq1 = add('followUpSequences', {
    name: 'Enterprise Firewall & SOC 7-Day Cadence',
    steps: [
      { order: 1, delayDays: 0, channel: 'email', title: 'Send Tech Defenders Capability Deck & Case Study' },
      { order: 2, delayDays: 2, channel: 'call', title: 'Discovery call for network & endpoint count' },
      { order: 3, delayDays: 5, channel: 'task', title: 'Prepare tailored NGFW + SOC commercial quotation' }
    ],
    active: true, createdBy: salesUser.id
  }, -40);
  add('followUpEnrollments', {
    sequenceId: seq1.id, sequenceName: seq1.name, leadId: leads[0].id, customerId: null,
    partyName: leads[0].name, currentStep: 2, status: 'active', nextRunAt: isoTimeOffset(1, 10, 0), ownerId: salesUser.id
  }, -3);
  add('followUpEnrollments', {
    sequenceId: seq1.id, sequenceName: seq1.name, leadId: leads[2].id, customerId: null,
    partyName: leads[2].name, currentStep: 3, status: 'active', nextRunAt: isoTimeOffset(2, 11, 0), ownerId: salesUser.id
  }, -5);

  /* =========================================================================
   * 4. FINANCE BASE: OPENING BALANCES, FINANCIAL PERIODS & COST CENTERS
   * ========================================================================= */
  const accCash = acct('1000');
  const accBank = acct('1010');
  const accAr = acct('1100');
  const accInv = acct('1200');
  const accGstIn = acct('1300');
  const accAp = acct('2000');
  const accGstOut = acct('2100');
  const accCap = acct('3000');
  const accSales = acct('4000');
  const accServiceRev = acct('4100');
  const accAmcRev = acct('4200');
  const accSalaries = acct('5100');
  const accRent = acct('5200');
  const accUtils = acct('5300');
  const accMkt = acct('5400');
  const accTravel = acct('5500');
  const accOffice = acct('5600');
  const accPurchases = acct('5700');

  // Ensure a Liability account for Salaries Payable exists in journals (fallback AP if no 2200)
  const costCenters = [
    add('costCenters', { code: 'CC-SOC', name: 'Managed SOC & Cybersecurity Ops', active: true }, -120),
    add('costCenters', { code: 'CC-ENT', name: 'Enterprise Sales & Presales', active: true }, -120),
    add('costCenters', { code: 'CC-INF', name: 'Hardware Assembly & Logistics', active: true }, -120),
    add('costCenters', { code: 'CC-ADM', name: 'Corporate HQ & Administration', active: true }, -120)
  ];

  // Financial periods covering FY 2026-27 up to far future so assertOpen always allows entries
  const yearStart = `${new Date().getFullYear()}-04-01`;
  const fyEnd = `${new Date().getFullYear() + 1}-03-31`;
  const prevMonthStart = `${monthKeyOffset(-2)}-01`;
  const prevMonthEnd = `${monthKeyOffset(-2)}-28`;
  add('financialPeriods', { name: `Monthly Books (${monthKeyOffset(-2)})`, startDate: prevMonthStart, endDate: prevMonthEnd, status: 'closed', closedAt: isoTimeOffset(-35, 18, 0), closedBy: accountsUser.id }, -60);
  add('financialPeriods', { name: 'FY 2026-27 Active Books', startDate: '2026-04-01', endDate: fyEnd, status: 'open', createdBy: accountsUser.id }, -90);

  const openInventoryVal = r2(PRODUCT_DEFS.reduce((s, p) => s + (p.type !== 'service' ? p.opening * p.purchasePrice : 0), 0));
  if (accBank && accCash && accInv && accCap) {
    const opDate = isoDateOffset(-90);
    const totalOpenCap = r2(4800000 + 250000 + openInventoryVal);
    const opJv = add('journals', {
      number: nextNumber(org.id, 'journal'), date: opDate,
      narration: 'Opening capital, bank, cash & inventory balances',
      posted: true, refType: 'opening_balance', refId: null,
      lines: [
        { accountId: accBank.id, debit: 4800000, credit: 0 },
        { accountId: accCash.id, debit: 250000, credit: 0 },
        { accountId: accInv.id, debit: openInventoryVal, credit: 0 },
        { accountId: accCap.id, debit: 0, credit: totalOpenCap }
      ]
    }, -90);
    add('openingBalances', { date: opDate, journalId: opJv.id, total: totalOpenCap, createdBy: accountsUser.id }, -90);
  }

  /* =========================================================================
   * 5. SALES MODULE: QUOTATIONS, ORDERS, INVOICES, RECEIPTS, CREDIT/DEBIT NOTES
   * ========================================================================= */
  const buildLines = (items) => items.map(({ sku, qty, disc = 0 }) => {
    const p = prodBySku(sku);
    return {
      productId: p.id, name: p.name, hsn: p.hsn, uom: p.uom,
      gstRate: p.gstRate, qty, rate: p.salePrice, discountPct: disc
    };
  });

  // Quotations (8 across sent, draft, accepted, converted, rejected)
  const QUOTE_DEFS = [
    { custIdx: 0, day: -45, status: 'converted', items: [{ sku: 'TD-FW-300', qty: 3 }, { sku: 'TD-SW-24P', qty: 4 }, { sku: 'TD-SRV-IMP', qty: 1 }] },
    { custIdx: 1, day: -32, status: 'converted', items: [{ sku: 'TD-FW-600', qty: 2 }, { sku: 'TD-AP-WIFI7', qty: 12 }, { sku: 'TD-SRV-AMC', qty: 2 }] },
    { custIdx: 3, day: -18, status: 'accepted', items: [{ sku: 'TD-SRV-SOC', qty: 6 }, { sku: 'TD-EDR-1Y', qty: 3 }, { sku: 'TD-CLD-BKP', qty: 2 }] },
    { custIdx: 4, day: -12, status: 'sent', items: [{ sku: 'TD-PAM-VLT', qty: 2 }, { sku: 'TD-SRV-VAPT', qty: 1 }] },
    { custIdx: 9, day: -8, status: 'sent', items: [{ sku: 'TD-AP-WIFI7', qty: 20 }, { sku: 'TD-SW-24P', qty: 6 }] },
    { custIdx: 11, day: -5, status: 'draft', items: [{ sku: 'TD-FW-300', qty: 2 }, { sku: 'TD-UPS-3K', qty: 2 }, { sku: 'TD-RACK-42U', qty: 1 }] },
    { custIdx: 7, day: -25, status: 'rejected', items: [{ sku: 'TD-FW-600', qty: 4, disc: 5 }] }
  ];

  const quotations = QUOTE_DEFS.map((q, idx) => {
    const c = customers[q.custIdx];
    const doc = computeDoc(buildLines(q.items), orgStateCode, c.stateCode);
    const createdQ = add('quotations', {
      number: nextNumber(org.id, 'quotation'),
      customerId: c.id,
      customerNumber: `CUS-${String(q.custIdx + 1).padStart(4, '0')}`,
      date: isoDateOffset(q.day),
      validUntil: isoDateOffset(q.day + 30),
      placeOfSupply: c.stateCode,
      status: q.status,
      lines: doc.lines,
      totals: doc.totals,
      terms: '100% against delivery or Net 30 as per MSA. Warranty 12 months standard.',
      notes: 'Prepared by Enterprise Solutions Team'
    }, q.day);
    if (idx === 0 || idx === 3) {
      add('quotationVersions', {
        quotationId: createdQ.id, quotationNumber: createdQ.number, versionNo: 1,
        snapshot: { totals: createdQ.totals, status: createdQ.status },
        reason: 'Initial technical commercial offer locked before discount review',
        createdBy: salesUser.id
      }, q.day);
    }
    return createdQ;
  });

  // Sales Orders (6 across confirmed, partial, completed)
  const SO_DEFS = [
    { custIdx: 0, day: -40, status: 'completed', qIdx: 0, items: [{ sku: 'TD-FW-300', qty: 3 }, { sku: 'TD-SW-24P', qty: 4 }] },
    { custIdx: 1, day: -28, status: 'completed', qIdx: 1, items: [{ sku: 'TD-FW-600', qty: 2 }, { sku: 'TD-AP-WIFI7', qty: 12 }] },
    { custIdx: 3, day: -14, status: 'partial', qIdx: 2, items: [{ sku: 'TD-SRV-SOC', qty: 6 }, { sku: 'TD-CLD-BKP', qty: 2 }] },
    { custIdx: 5, day: -9, status: 'confirmed', qIdx: null, items: [{ sku: 'TD-EDR-1Y', qty: 4 }, { sku: 'TD-VPN-TOK', qty: 2 }] },
    { custIdx: 6, day: -5, status: 'confirmed', qIdx: null, items: [{ sku: 'TD-UPS-3K', qty: 3 }, { sku: 'TD-SFP-10G', qty: 10 }] },
    { custIdx: 10, day: -2, status: 'confirmed', qIdx: null, items: [{ sku: 'TD-FW-300', qty: 2 }, { sku: 'TD-SRV-IMP', qty: 1 }] }
  ];

  const salesOrders = SO_DEFS.map(s => {
    const c = customers[s.custIdx];
    const doc = computeDoc(buildLines(s.items), orgStateCode, c.stateCode);
    const lines = doc.lines.map(l => ({ ...l, invoicedQty: s.status === 'completed' ? l.qty : (s.status === 'partial' ? Math.ceil(l.qty / 2) : 0) }));
    return add('salesOrders', {
      number: nextNumber(org.id, 'salesOrder'),
      customerId: c.id,
      customerPo: `PO/${c.name.slice(0, 4).toUpperCase()}/26-${101 + s.custIdx}`,
      date: isoDateOffset(s.day),
      deliveryDate: isoDateOffset(s.day + 10),
      placeOfSupply: c.stateCode,
      status: s.status,
      sourceType: s.qIdx != null ? 'quotation' : 'direct',
      sourceId: s.qIdx != null ? quotations[s.qIdx].id : null,
      lines,
      totals: doc.totals,
      notes: 'Standard priority dispatch with serial activation'
    }, s.day);
  });

  // Delivery Challans (4)
  [0, 1, 3, 4].forEach((soIdx, idx) => {
    const so = salesOrders[soIdx];
    add('deliveryChallans', {
      number: nextNumber(org.id, 'deliveryChallan'),
      customerId: so.customerId,
      date: isoDateOffset(-35 + idx * 9),
      status: 'issued',
      lines: so.lines,
      vehicleNo: `GJ-01-TD-${4401 + idx}`,
      transporter: idx % 2 === 0 ? 'BlueDart Surface Cargo' : 'Safexpress Logistics',
      ewayBillNo: `EWB34100982${idx}12`,
      notes: `Dispatched against ${so.number}`,
      sourceType: 'sales_order', sourceId: so.id
    }, -35 + idx * 9);
  });

  // Invoices across last 5 months + Receipts + Credit Notes + Debit Notes + Balanced Journals!
  const INV_DEFS = [
    { custIdx: 0, day: -135, dueDelta: -105, payRatio: 1, items: [{ sku: 'TD-FW-300', qty: 2 }, { sku: 'TD-SRV-VAPT', qty: 1 }] },
    { custIdx: 3, day: -118, dueDelta: -88, payRatio: 1, items: [{ sku: 'TD-SRV-SOC', qty: 4 }, { sku: 'TD-EDR-1Y', qty: 2 }] },
    { custIdx: 1, day: -96, dueDelta: -66, payRatio: 1, items: [{ sku: 'TD-FW-600', qty: 1 }, { sku: 'TD-SW-24P', qty: 6 }] },
    { custIdx: 2, day: -82, dueDelta: -52, payRatio: 0, items: [{ sku: 'TD-UPS-3K', qty: 3 }, { sku: 'TD-RACK-42U', qty: 1 }] }, // Overdue 52d
    { custIdx: 4, day: -74, dueDelta: -44, payRatio: 0.4, items: [{ sku: 'TD-PAM-VLT', qty: 2 }, { sku: 'TD-SRV-VAPT', qty: 1 }] }, // Partial Overdue 44d
    { custIdx: 6, day: -58, dueDelta: -28, payRatio: 1, items: [{ sku: 'TD-EDR-1Y', qty: 4 }, { sku: 'TD-CLD-BKP', qty: 2 }] },
    { custIdx: 9, day: -49, dueDelta: -19, payRatio: 0, items: [{ sku: 'TD-AP-WIFI7', qty: 15 }, { sku: 'TD-SFP-10G', qty: 20 }] }, // Overdue 19d
    { custIdx: 0, day: -38, dueDelta: -8, payRatio: 1, soIdx: 0, items: [{ sku: 'TD-FW-300', qty: 3 }, { sku: 'TD-SW-24P', qty: 4 }] },
    { custIdx: 1, day: -26, dueDelta: 4, payRatio: 1, soIdx: 1, items: [{ sku: 'TD-FW-600', qty: 2 }, { sku: 'TD-AP-WIFI7', qty: 12 }] },
    { custIdx: 7, day: -21, dueDelta: -6, payRatio: 0, items: [{ sku: 'TD-FW-300', qty: 2 }, { sku: 'TD-VPN-TOK', qty: 2 }] }, // Overdue 6d
    { custIdx: 11, day: -14, dueDelta: 16, payRatio: 1, items: [{ sku: 'TD-FW-600', qty: 2 }, { sku: 'TD-SRV-SOC', qty: 3 }, { sku: 'TD-SRV-AMC', qty: 2 }] },
    { custIdx: 3, day: -10, dueDelta: 20, payRatio: 0.5, soIdx: 2, items: [{ sku: 'TD-SRV-SOC', qty: 3 }, { sku: 'TD-CLD-BKP', qty: 1 }] },
    { custIdx: 5, day: -5, dueDelta: 25, payRatio: 0, items: [{ sku: 'TD-EDR-1Y', qty: 3 }, { sku: 'TD-SRV-IMP', qty: 1 }] },
    { custIdx: 8, day: -2, dueDelta: 28, payRatio: 0, items: [{ sku: 'TD-CLD-BKP', qty: 2 }, { sku: 'TD-UPS-3K', qty: 2 }] }
  ];

  const invoices = [];
  const receipts = [];

  INV_DEFS.forEach((d, idx) => {
    const c = customers[d.custIdx];
    const doc = computeDoc(buildLines(d.items), orgStateCode, c.stateCode);
    const invDate = isoDateOffset(d.day);
    const dueDate = isoDateOffset(d.dueDelta);
    const grand = doc.totals.grandTotal;
    const paidAmount = d.payRatio >= 1 ? grand : (d.payRatio > 0 ? r2(grand * d.payRatio) : 0);
    const status = paidAmount >= grand ? 'paid' : (paidAmount > 0 ? 'partial' : 'unpaid');

    const inv = add('invoices', {
      number: nextNumber(org.id, 'invoice'),
      customerId: c.id,
      branchId: branches[idx % branches.length].id,
      date: invDate,
      dueDate,
      placeOfSupply: c.stateCode,
      status,
      paidAmount,
      lines: doc.lines,
      totals: doc.totals,
      sourceType: d.soIdx != null ? 'sales_order' : 'direct',
      sourceId: d.soIdx != null ? salesOrders[d.soIdx].id : null,
      notes: 'E-Invoice compliant tax invoice · Tech Defenders Systems',
      warehouseId: whMain.id
    }, d.day);
    invoices.push(inv);

    // Issue stock ledger deduction for goods/finished products
    for (const ln of doc.lines) {
      const prod = store.byId('products', ln.productId);
      if (prod && prod.type !== 'service') {
        add('stockLedger', {
          productId: prod.id, warehouseId: whMain.id, date: invDate,
          type: 'sale', qty: -ln.qty, rate: prod.purchasePrice,
          refType: 'invoice', refId: inv.id, refNumber: inv.number,
          note: `Issued to ${c.name} (${inv.number})`
        }, d.day);
      }
    }

    // Balanced Sales Journal
    const gstTotal = r2(doc.totals.cgst + doc.totals.sgst + doc.totals.igst);
    const hasServiceOnly = d.items.every(it => prodBySku(it.sku).type === 'service');
    const revAccount = hasServiceOnly ? (accServiceRev || accSales) : accSales;
    if (accAr && revAccount && accGstOut) {
      add('journals', {
        number: nextNumber(org.id, 'journal'), date: invDate,
        narration: `Sales Invoice ${inv.number} - ${c.name}`,
        posted: true, refType: 'invoice', refId: inv.id,
        lines: [
          { accountId: accAr.id, debit: grand, credit: 0 },
          { accountId: revAccount.id, debit: 0, credit: doc.totals.taxable },
          { accountId: accGstOut.id, debit: 0, credit: gstTotal }
        ]
      }, d.day);
    }

    // Create Receipt + Balanced Collection Journal if paid/partial
    if (paidAmount > 0) {
      const recDate = isoDateOffset(Math.min(-1, d.day + 6));
      const mode = idx % 3 === 0 ? 'neft' : (idx % 3 === 1 ? 'rtgs' : 'upi');
      const rcp = add('receipts', {
        number: nextNumber(org.id, 'receipt'),
        customerId: c.id,
        date: recDate,
        amount: paidAmount,
        mode,
        reference: `UTR${202600000 + idx * 1723}`,
        allocations: [{ invoiceId: inv.id, amount: paidAmount }],
        notes: `Settlement against ${inv.number}`
      }, Math.min(-1, d.day + 6));
      receipts.push(rcp);

      if (accBank && accAr) {
        add('journals', {
          number: nextNumber(org.id, 'journal'), date: recDate,
          narration: `Customer Receipt ${rcp.number} (${c.name})`,
          posted: true, refType: 'receipt', refId: rcp.id,
          lines: [
            { accountId: accBank.id, debit: paidAmount, credit: 0 },
            { accountId: accAr.id, debit: 0, credit: paidAmount }
          ]
        }, Math.min(-1, d.day + 6));
      }
    }
  });

  // Credit Note & Debit Note + Balanced Journals
  const cnCust = customers[1];
  const cnDoc = computeDoc(buildLines([{ sku: 'TD-AP-WIFI7', qty: 2 }]), orgStateCode, cnCust.stateCode);
  const creditNote1 = add('creditNotes', {
    number: nextNumber(org.id, 'creditNote'),
    customerId: cnCust.id,
    invoiceId: invoices[2].id,
    date: isoDateOffset(-15),
    reason: 'Returned 2 excess Wi-Fi 7 Access Points (unopened seal)',
    status: 'posted',
    lines: cnDoc.lines,
    totals: cnDoc.totals
  }, -15);
  if (accSales && accGstOut && accAr) {
    const cnGst = r2(cnDoc.totals.cgst + cnDoc.totals.sgst + cnDoc.totals.igst);
    add('journals', {
      number: nextNumber(org.id, 'journal'), date: isoDateOffset(-15),
      narration: `Credit Note ${creditNote1.number} - ${cnCust.name}`,
      posted: true, refType: 'credit_note', refId: creditNote1.id,
      lines: [
        { accountId: accSales.id, debit: cnDoc.totals.taxable, credit: 0 },
        { accountId: accGstOut.id, debit: cnGst, credit: 0 },
        { accountId: accAr.id, debit: 0, credit: cnDoc.totals.grandTotal }
      ]
    }, -15);
  }

  const dnCust = customers[2];
  const dnDoc = computeDoc(buildLines([{ sku: 'TD-SFP-10G', qty: 4 }]), orgStateCode, dnCust.stateCode);
  const debitNote1 = add('debitNotes', {
    number: nextNumber(org.id, 'debitNote'),
    customerId: dnCust.id,
    invoiceId: invoices[3].id,
    date: isoDateOffset(-11),
    reason: 'Additional fiber transceivers installed during rack commissioning',
    status: 'posted',
    lines: dnDoc.lines,
    totals: dnDoc.totals
  }, -11);
  if (accAr && accSales && accGstOut) {
    const dnGst = r2(dnDoc.totals.cgst + dnDoc.totals.sgst + dnDoc.totals.igst);
    add('journals', {
      number: nextNumber(org.id, 'journal'), date: isoDateOffset(-11),
      narration: `Debit Note ${debitNote1.number} - ${dnCust.name}`,
      posted: true, refType: 'debit_note', refId: debitNote1.id,
      lines: [
        { accountId: accAr.id, debit: dnDoc.totals.grandTotal, credit: 0 },
        { accountId: accSales.id, debit: 0, credit: dnDoc.totals.taxable },
        { accountId: accGstOut.id, debit: 0, credit: dnGst }
      ]
    }, -11);
  }

  // Sales Documents, Recurring Profiles, Payment Links, Field Visits, Dispatches, Gate Passes, Targets, Commissions, RMAs, B2B Commerce
  add('salesDocuments', { number: nextNumber(org.id, 'proforma'), type: 'proforma', customerId: customers[4].id, date: isoDateOffset(-7), status: 'issued', totals: quotations[3].totals, lines: quotations[3].lines }, -7);
  add('salesDocuments', { number: nextNumber(org.id, 'proforma'), type: 'proforma', customerId: customers[9].id, date: isoDateOffset(-3), status: 'issued', totals: quotations[4].totals, lines: quotations[4].lines }, -3);

  add('recurringInvoiceProfiles', { customerId: customers[3].id, customerName: customers[3].name, description: '24x7 Managed SOC Monitoring Retainer', amount: 75000, taxPct: 18, frequency: 'monthly', nextRunDate: isoDateOffset(5), lastRunDate: isoDateOffset(-25), status: 'active', createdBy: salesUser.id }, -60);
  add('recurringInvoiceProfiles', { customerId: customers[11].id, customerName: customers[11].name, description: 'Hospital SIEM & Immutable Vault Retainer', amount: 118000, taxPct: 18, frequency: 'monthly', nextRunDate: isoDateOffset(12), lastRunDate: isoDateOffset(-18), status: 'active', createdBy: salesUser.id }, -45);
  add('customerRecurring', { customerId: customers[3].id, frequency: 'monthly', nextDate: isoDateOffset(5), lines: buildLines([{ sku: 'TD-SRV-SOC', qty: 1 }]), active: true }, -60);

  add('paymentLinks', { invoiceId: invoices[3].id, customerId: customers[2].id, amount: invoices[3].totals.grandTotal, tokenHash: sha('paydemo1'), status: 'awaiting_provider', expiresAt: isoTimeOffset(7, 23, 59), createdBy: salesUser.id }, -2);
  add('paymentLinks', { invoiceId: invoices[4].id, customerId: customers[4].id, amount: r2(invoices[4].totals.grandTotal - invoices[4].paidAmount), tokenHash: sha('paydemo2'), status: 'awaiting_provider', expiresAt: isoTimeOffset(5, 23, 59), createdBy: salesUser.id }, -1);

  add('salesVisits', { number: 'SV-0001', customerId: customers[0].id, date: isoDateOffset(-3), purpose: 'Firewall HA failover walk-through', outcome: 'Client approved Q1 branch rollout', status: 'completed', ownerId: salesUser.id }, -3);
  add('salesVisits', { number: 'SV-0002', customerId: customers[9].id, date: isoDateOffset(1), purpose: 'Campus Wi-Fi 7 heat-map verification', outcome: '', status: 'planned', ownerId: salesUser.id }, 0);

  add('dispatchRecords', { number: 'DSP-0001', customerId: customers[0].id, reference: salesOrders[0].number, transporter: 'BlueDart Express', vehicleNo: 'GJ-01-BX-8821', dispatchDate: isoDateOffset(-36), status: 'delivered' }, -36);
  add('dispatchRecords', { number: 'DSP-0002', customerId: customers[3].id, reference: salesOrders[2].number, transporter: 'Delhivery Air Cargo', vehicleNo: 'TS-09-DL-4410', dispatchDate: isoDateOffset(-4), status: 'dispatched' }, -4);

  add('gatePasses', { number: 'GP-0001', party: 'BlueDart Courier Hub', purpose: 'Outward shipment · DefenderGate 300E x3', vehicleNo: 'GJ-01-BX-8821', direction: 'out', date: isoDateOffset(-36), status: 'closed' }, -36);
  add('gatePasses', { number: 'GP-0002', party: 'Redington Distribution Pickup', purpose: 'Inward PoE Switch Consignment Verification', vehicleNo: 'GJ-18-TR-2204', direction: 'in', date: isoDateOffset(-2), status: 'open' }, -2);

  const curPeriod = monthKeyOffset(0);
  add('salesTargets', { userId: salesUser.id, userName: salesUser.name, period: curPeriod, amount: 2500000, commissionRate: 2.5, createdBy: saPrimary.id }, -20);
  add('salesTargets', { userId: saPrimary.id, userName: saPrimary.name, period: curPeriod, amount: 1500000, commissionRate: 1.5, createdBy: saPrimary.id }, -20);
  add('salesCommissions', { userId: salesUser.id, userName: salesUser.name, period: curPeriod, sales: 1480000, rate: 2.5, amount: 37000, status: 'calculated' }, -2);

  add('rmaRequests', { number: 'RMA-0001', invoiceId: invoices[8].id, invoiceNumber: invoices[8].number, customerId: customers[1].id, lines: [{ productId: prodBySku('TD-AP-WIFI7').id, name: 'Zero-Trust Wi-Fi 7 Access Point', qty: 1 }], reason: 'Intermittent PoE negotiation fault — DOA replacement', status: 'pending_approval', createdBy: serviceUser.id }, -4);

  const catEnt = add('commerceCatalogs', { name: 'Enterprise Cyber Hardware Catalogue 2026', productIds: products.slice(0, 8).map(p => p.id), status: 'active', createdBy: salesUser.id }, -30);
  add('commercePrices', { customerId: customers[0].id, customerName: customers[0].name, productId: prodBySku('TD-FW-300').id, productName: prodBySku('TD-FW-300').name, price: 69500, validUntil: isoDateOffset(180) }, -25);
  add('commercePrices', { customerId: customers[3].id, customerName: customers[3].name, productId: prodBySku('TD-SRV-SOC').id, productName: prodBySku('TD-SRV-SOC').name, price: 68000, validUntil: isoDateOffset(180) }, -25);
  add('commerceOrders', {
    number: 'B2B-2627-0001', customerId: customers[0].id, customerName: customers[0].name,
    lines: [{ productId: prodBySku('TD-FW-300').id, name: prodBySku('TD-FW-300').name, qty: 2, rate: 69500, lineTotal: 139000 }],
    total: 139000, status: 'confirmed', createdBy: salesUser.id
  }, -3);
  add('commerceOrders', {
    number: 'B2B-2627-0002', customerId: customers[9].id, customerName: customers[9].name,
    lines: [{ productId: prodBySku('TD-AP-WIFI7').id, name: prodBySku('TD-AP-WIFI7').name, qty: 8, rate: 21500, lineTotal: 172000 }],
    total: 172000, status: 'pending_approval', createdBy: salesUser.id
  }, -1);

  /* =========================================================================
   * 6. PURCHASE MODULE: SUPPLIERS, PR, RFQ, PO, GRN, BILLS, PAYMENTS
   * ========================================================================= */
  const SUPPLIER_DEFS = [
    { name: 'Ingram Micro India Pvt Ltd', contactPerson: 'Rajesh Sharma', email: 'orders@ingrammicro-demo.in', phone: '+91 22 6704 1100', gstin: '27AAACI1234D1Z5', stateCode: '27', address: 'LBS Marg, Vikhroli West, Mumbai 400083' },
    { name: 'Redington Enterprise Distribution', contactPerson: 'Deepa Krishnan', email: 'enterprise@redington-demo.in', phone: '+91 44 4224 3300', gstin: '33AAACR5678E1Z9', stateCode: '33', address: 'Guindy Industrial Estate, Chennai 600032' },
    { name: 'Savex Cyber Technologies', contactPerson: 'Amitabh Shah', email: 'channel@savex-demo.in', phone: '+91 79 2640 8822', gstin: '24AAACS9012F1Z4', stateCode: '24', address: 'CG Road, Navrangpura, Ahmedabad 380009' },
    { name: 'Supermicro India Component Supply', contactPerson: 'Vivek Verma', email: 'components@supermicro-demo.in', phone: '+91 80 4112 7788', gstin: '29AAACS3344G1Z2', stateCode: '29', address: 'Outer Ring Road, Bellandur, Bengaluru 560103' },
    { name: 'D-Link & Fiber Optic India Depot', contactPerson: 'Sonal Jain', email: 'supply@dlink-demo.in', phone: '+91 22 4912 9000', gstin: '27AAACD7788H1Z1', stateCode: '27', address: 'Andheri East, Mumbai 400069' }
  ];

  const suppliers = SUPPLIER_DEFS.map((s, i) => add('suppliers', s, -90 + i));

  const requisitions = [
    add('requisitions', { number: nextNumber(org.id, 'requisition'), title: 'Q4 Security Appliance Assembly Raw Material Replenishment', priority: 'high', neededBy: isoDateOffset(10), requiredBy: isoDateOffset(10), status: 'rfq_created', requestedBy: prodUser.id, department: 'Manufacturing', approvals: [], lines: [{ productId: prodBySku('TD-RAW-CHS').id, description: prodBySku('TD-RAW-CHS').name, qty: 20, estRate: 11500, unit: 'Nos' }, { productId: prodBySku('TD-RAW-NIC').id, description: prodBySku('TD-RAW-NIC').name, qty: 25, estRate: 9200, unit: 'Nos' }] }, -22),
    add('requisitions', { number: nextNumber(org.id, 'requisition'), title: 'SIEM Sensor & PAM Vault Emergency Restock', priority: 'urgent', neededBy: isoDateOffset(5), requiredBy: isoDateOffset(5), status: 'open', requestedBy: storeUser.id, department: 'Inventory', approvals: [], lines: [{ productId: prodBySku('TD-SIEM-NODE').id, description: prodBySku('TD-SIEM-NODE').name, qty: 5, estRate: 61000, unit: 'Nos' }, { productId: prodBySku('TD-PAM-VLT').id, description: prodBySku('TD-PAM-VLT').name, qty: 4, estRate: 78000, unit: 'Nos' }] }, -4),
    add('requisitions', { number: nextNumber(org.id, 'requisition'), title: 'Campus Wi-Fi 7 & Core Switch Stock', priority: 'medium', neededBy: isoDateOffset(14), requiredBy: isoDateOffset(14), status: 'fulfilled', requestedBy: purchaseUser.id, department: 'Procurement', approvals: [], lines: [{ productId: prodBySku('TD-AP-WIFI7').id, description: prodBySku('TD-AP-WIFI7').name, qty: 20, estRate: 13800, unit: 'Nos' }] }, -45)
  ];

  const rfq1 = add('rfqs', {
    number: nextNumber(org.id, 'rfq'),
    requisitionId: requisitions[0].id,
    title: 'RFQ · 1U Chassis & 10G Bypass Cards Batch 26-B',
    dueDate: isoDateOffset(5),
    status: 'awarded',
    vendorIds: [suppliers[0].id, suppliers[3].id],
    lines: requisitions[0].lines.map(it => ({ productId: it.productId, description: it.description, qty: it.qty })),
    quotes: [
      { vendorId: suppliers[3].id, vendorName: suppliers[3].name, freight: 3500, lines: [{ rate: 11200, taxPct: 18 }, { rate: 8900, taxPct: 18 }] },
      { vendorId: suppliers[0].id, vendorName: suppliers[0].name, freight: 5000, lines: [{ rate: 11800, taxPct: 18 }, { rate: 9400, taxPct: 18 }] }
    ]
  }, -20);

  const rfq2 = add('rfqs', {
    number: nextNumber(org.id, 'rfq'),
    requisitionId: requisitions[1].id,
    title: 'RFQ · SIEM Log Sensors & PAM Appliances',
    dueDate: isoDateOffset(4),
    status: 'sent',
    vendorIds: [suppliers[0].id, suppliers[1].id],
    lines: requisitions[1].lines.map(it => ({ productId: it.productId, description: it.description, qty: it.qty })),
    quotes: []
  }, -3);

  const po1Lines = [
    { productId: prodBySku('TD-RAW-CHS').id, description: prodBySku('TD-RAW-CHS').name, qty: 20, rate: 11200, taxPct: 18, receivedQty: 20 },
    { productId: prodBySku('TD-RAW-NIC').id, description: prodBySku('TD-RAW-NIC').name, qty: 25, rate: 8900, taxPct: 18, receivedQty: 25 }
  ];
  const po1Total = r2(po1Lines.reduce((s, l) => s + l.qty * l.rate * 1.18, 0) + 3500);

  const po2Lines = [
    { productId: prodBySku('TD-AP-WIFI7').id, description: prodBySku('TD-AP-WIFI7').name, qty: 20, rate: 13800, taxPct: 18, receivedQty: 20 },
    { productId: prodBySku('TD-SW-24P').id, description: prodBySku('TD-SW-24P').name, qty: 10, rate: 24500, taxPct: 18, receivedQty: 10 }
  ];
  const po2Total = r2(po2Lines.reduce((s, l) => s + l.qty * l.rate * 1.18, 0));

  const po3Lines = [
    { productId: prodBySku('TD-SIEM-NODE').id, description: prodBySku('TD-SIEM-NODE').name, qty: 6, rate: 61000, taxPct: 18, receivedQty: 0 },
    { productId: prodBySku('TD-PAM-VLT').id, description: prodBySku('TD-PAM-VLT').name, qty: 3, rate: 78000, taxPct: 18, receivedQty: 0 }
  ];
  const po3Total = r2(po3Lines.reduce((s, l) => s + l.qty * l.rate * 1.18, 0));

  const purchaseOrders = [
    add('purchaseOrders', { number: nextNumber(org.id, 'purchaseOrder'), supplierId: suppliers[3].id, rfqId: rfq1.id, date: isoDateOffset(-18), expectedDate: isoDateOffset(-12), status: 'received', lines: po1Lines, freight: 3500, total: po1Total, notes: `Awarded from ${rfq1.number}` }, -18),
    add('purchaseOrders', { number: nextNumber(org.id, 'purchaseOrder'), supplierId: suppliers[4].id, rfqId: null, date: isoDateOffset(-34), expectedDate: isoDateOffset(-27), status: 'received', lines: po2Lines, freight: 0, total: po2Total, notes: 'Networking stock replenishment' }, -34),
    add('purchaseOrders', { number: nextNumber(org.id, 'purchaseOrder'), supplierId: suppliers[0].id, rfqId: null, date: isoDateOffset(-4), expectedDate: isoDateOffset(5), status: 'sent', lines: po3Lines, freight: 0, total: po3Total, notes: 'Awaiting inward dispatch from Mumbai hub' }, -4),
    add('purchaseOrders', { number: nextNumber(org.id, 'purchaseOrder'), supplierId: suppliers[2].id, rfqId: null, date: isoDateOffset(-1), expectedDate: isoDateOffset(8), status: 'draft', lines: [{ productId: prodBySku('TD-UPS-3K').id, description: prodBySku('TD-UPS-3K').name, qty: 6, rate: 28000, taxPct: 18, receivedQty: 0 }], freight: 0, total: r2(6 * 28000 * 1.18), notes: 'Draft PO pending CFO sign-off' }, -1)
  ];

  const grn1 = add('grns', {
    number: nextNumber(org.id, 'grn'), poId: purchaseOrders[0].id, supplierId: suppliers[3].id, warehouseId: whMain.id,
    date: isoDateOffset(-12), status: 'completed', qcStatus: 'pass', invoiceNo: 'SMCI/26-27/8841',
    lines: po1Lines.map(l => ({ productId: l.productId, description: l.description, orderedQty: l.qty, receivedQty: l.qty, acceptedQty: l.qty, rejectedQty: 0, batchNo: 'BATCH-2611', taxPct: l.taxPct || 18, rate: l.rate })),
    note: 'All 45 component units passed burn-in inspection'
  }, -12);

  const grn2 = add('grns', {
    number: nextNumber(org.id, 'grn'), poId: purchaseOrders[1].id, supplierId: suppliers[4].id, warehouseId: whMum.id,
    date: isoDateOffset(-27), status: 'completed', qcStatus: 'pass', invoiceNo: 'DLK/MUM/26/4920',
    lines: po2Lines.map(l => ({ productId: l.productId, description: l.description, orderedQty: l.qty, receivedQty: l.qty, acceptedQty: l.qty, rejectedQty: 0, batchNo: 'BATCH-2610', taxPct: l.taxPct || 18, rate: l.rate })),
    note: 'Received cleanly at Mumbai Hub'
  }, -27);

  // Purchase Invoices + Supplier Payments + Match Reviews + Landed Cost + Balanced Journals
  const buildPinvLines = poLines => poLines.map(l => {
    const taxable = r2(l.qty * l.rate);
    const tax = r2(taxable * l.taxPct / 100);
    return { productId: l.productId, description: l.description, qty: l.qty, rate: l.rate, taxPct: l.taxPct, taxable, tax, total: r2(taxable + tax) };
  });

  const pinv1Lines = buildPinvLines(po1Lines);
  const pinv1Sub = r2(pinv1Lines.reduce((s, x) => s + x.taxable, 0));
  const pinv1Tax = r2(pinv1Lines.reduce((s, x) => s + x.tax, 0));
  const pinv1Grand = r2(pinv1Sub + pinv1Tax);
  const pinv1 = add('purchaseInvoices', {
    number: nextNumber(org.id, 'purchaseInvoice'), supplierId: suppliers[3].id,
    supplierInvoiceNo: 'SMCI/26-27/8841', date: isoDateOffset(-11), dueDate: isoDateOffset(19),
    poId: purchaseOrders[0].id, grnId: grn1.id, status: 'paid', paidAmount: pinv1Grand,
    lines: pinv1Lines, totals: { taxable: pinv1Sub, tax: pinv1Tax, grandTotal: pinv1Grand }, notes: 'Paid via NEFT batch'
  }, -11);

  const pinv2Lines = buildPinvLines(po2Lines);
  const pinv2Sub = r2(pinv2Lines.reduce((s, x) => s + x.taxable, 0));
  const pinv2Tax = r2(pinv2Lines.reduce((s, x) => s + x.tax, 0));
  const pinv2Grand = r2(pinv2Sub + pinv2Tax);
  const pinv2 = add('purchaseInvoices', {
    number: nextNumber(org.id, 'purchaseInvoice'), supplierId: suppliers[4].id,
    supplierInvoiceNo: 'DLK/MUM/26/4920', date: isoDateOffset(-26), dueDate: isoDateOffset(4),
    poId: purchaseOrders[1].id, grnId: grn2.id, status: 'partial', paidAmount: 300000,
    lines: pinv2Lines, totals: { taxable: pinv2Sub, tax: pinv2Tax, grandTotal: pinv2Grand }, notes: 'Balance INR balance scheduled Friday'
  }, -26);

  if (accPurchases && accGstIn && accAp) {
    [[pinv1, suppliers[3].name, -11], [pinv2, suppliers[4].name, -26]].forEach(([pi, sName, dOff]) => {
      add('journals', {
        number: nextNumber(org.id, 'journal'), date: pi.date,
        narration: `Purchase Bill ${pi.number} - ${sName}`,
        posted: true, refType: 'purchase_invoice', refId: pi.id,
        lines: [
          { accountId: accPurchases.id, debit: pi.totals.taxable, credit: 0 },
          { accountId: accGstIn.id, debit: pi.totals.tax, credit: 0 },
          { accountId: accAp.id, debit: 0, credit: pi.totals.grandTotal }
        ]
      }, dOff);
    });
  }

  const spay1 = add('supplierPayments', { number: nextNumber(org.id, 'supplierPayment'), supplierId: suppliers[3].id, date: isoDateOffset(-8), amount: pinv1Grand, mode: 'bank', reference: 'NEFT261198812', allocations: [{ invoiceId: pinv1.id, amount: pinv1Grand }], notes: 'Full settlement against SMCI/26-27/8841' }, -8);
  const spay2 = add('supplierPayments', { number: nextNumber(org.id, 'supplierPayment'), supplierId: suppliers[4].id, date: isoDateOffset(-14), amount: 300000, mode: 'bank', reference: 'RTGS261144109', allocations: [{ invoiceId: pinv2.id, amount: 300000 }], notes: 'Part advance cleared' }, -14);
  if (accAp && accBank) {
    [[spay1, -8], [spay2, -14]].forEach(([sp, dOff]) => {
      add('journals', {
        number: nextNumber(org.id, 'journal'), date: sp.date,
        narration: `Supplier Payment ${sp.number}`,
        posted: true, refType: 'supplier_payment', refId: sp.id,
        lines: [
          { accountId: accAp.id, debit: sp.amount, credit: 0 },
          { accountId: accBank.id, debit: 0, credit: sp.amount }
        ]
      }, dOff);
    });
  }

  add('purchaseMatchReviews', { poId: purchaseOrders[0].id, grnId: grn1.id, invoiceId: pinv1.id, poTotal: pinv1Grand, invoiceTotal: pinv1Grand, variance: 0, orderedQty: 45, receivedQty: 45, status: 'matched', reviewedBy: accountsUser.id }, -11);
  add('purchaseMatchReviews', { poId: purchaseOrders[1].id, grnId: grn2.id, invoiceId: pinv2.id, poTotal: po2Total, invoiceTotal: pinv2Grand, variance: 0, orderedQty: 30, receivedQty: 30, status: 'matched', reviewedBy: accountsUser.id }, -26);
  add('landedCostAllocations', { grnId: grn1.id, type: 'freight', cost: 3500, allocations: [{ lineIndex: 0, productId: prodBySku('TD-RAW-CHS').id, amount: 1750 }, { lineIndex: 1, productId: prodBySku('TD-RAW-NIC').id, amount: 1750 }], note: 'Insured road freight Mumbai -> Ahmedabad', createdBy: purchaseUser.id }, -11);

  /* =========================================================================
   * 7. INVENTORY QUALITY, LOTS, SERIALS, ASSETS, CYCLE COUNTS, TRANSFERS
   * ========================================================================= */
  add('priceLists', { productId: prodBySku('TD-FW-300').id, price: 69500, label: 'Partner Tier A', customerGroup: 'Managed Partners', active: true }, -30);
  add('priceLists', { productId: prodBySku('TD-FW-600').id, price: 132000, label: 'Enterprise Volume (>5)', customerGroup: 'Enterprise BFSI', active: true }, -30);
  add('priceLists', { productId: prodBySku('TD-SW-24P').id, price: 35500, label: 'SI Bundle Price', customerGroup: 'All customers', active: true }, -25);
  add('priceLists', { productId: prodBySku('TD-SRV-SOC').id, price: 68000, label: 'Annual Commitment Rate', customerGroup: 'Healthcare & FinTech', active: true }, -20);

  add('assetRegister', { assetTag: 'TD-AST-101', name: 'Aarav HQ Primary DefenderGate 300E', productId: prodBySku('TD-FW-300').id, serialNo: 'DG300E-26-0091', location: 'Ahmedabad DC', customerId: customers[0].id, status: 'deployed', purchaseDate: isoDateOffset(-90), warrantyEnd: isoDateOffset(275) }, -35);
  add('assetRegister', { assetTag: 'TD-AST-102', name: 'Kaveri Edge Firewall 600F', productId: prodBySku('TD-FW-600').id, serialNo: 'DG600F-26-0142', location: 'Mumbai Andheri NOC', customerId: customers[1].id, status: 'deployed', purchaseDate: isoDateOffset(-60), warrantyEnd: isoDateOffset(305) }, -25);
  add('assetRegister', { assetTag: 'TD-AST-103', name: 'Lab Penetration Testing Rig #2', productId: prodBySku('TD-SIEM-NODE').id, serialNo: 'LAB-SIEM-02', location: 'Bengaluru VAPT Lab', customerId: null, status: 'available', purchaseDate: isoDateOffset(-120), warrantyEnd: isoDateOffset(245) }, -20);

  const lot1 = add('inventoryLots', { productId: prodBySku('TD-RAW-CHS').id, lotNo: 'LOT-CHS-2611', barcode: 'LOT-CHS-2611', qty: 20, manufacturedAt: isoDateOffset(-45), expiresAt: null, warehouseId: whMain.id, status: 'released', createdBy: storeUser.id }, -12);
  const lot2 = add('inventoryLots', { productId: prodBySku('TD-RAW-NIC').id, lotNo: 'LOT-NIC-2611', barcode: 'LOT-NIC-2611', qty: 25, manufacturedAt: isoDateOffset(-40), expiresAt: null, warehouseId: whMain.id, status: 'released', createdBy: storeUser.id }, -12);
  const lot3 = add('inventoryLots', { productId: prodBySku('TD-FW-300').id, lotNo: 'LOT-FW3-2610', barcode: 'LOT-FW3-2610', qty: 12, manufacturedAt: isoDateOffset(-60), expiresAt: null, warehouseId: whMain.id, status: 'released', createdBy: storeUser.id }, -18);

  add('inventorySerials', { productId: prodBySku('TD-FW-300').id, lotId: lot3.id, serialNo: 'SN-DG300E-8801', barcode: 'SER-DG300E-8801', status: 'available', location: 'Rack A1 · Bin A-01-FW', createdBy: storeUser.id }, -15);
  add('inventorySerials', { productId: prodBySku('TD-FW-300').id, lotId: lot3.id, serialNo: 'SN-DG300E-8802', barcode: 'SER-DG300E-8802', status: 'allocated', location: 'Aarav Technologies', createdBy: storeUser.id }, -15);
  add('inventorySerials', { productId: prodBySku('TD-FW-600').id, lotId: null, serialNo: 'SN-DG600F-5504', barcode: 'SER-DG600F-5504', status: 'available', location: 'Mumbai Dispatch Bay 1', createdBy: storeUser.id }, -10);

  const qi1 = add('qualityInspections', { productId: prodBySku('TD-RAW-CHS').id, lotId: lot1.id, type: 'incoming', reference: grn1.number, qty: 20, status: 'completed', result: 'passed', passedQty: 20, failedQty: 0, checks: 'Dual PSU redundant failover + fan thermal test', note: 'Passed 100%', inspectorId: storeUser.id, completedAt: isoTimeOffset(-11, 15, 0), completedBy: storeUser.id }, -11);
  const qi2 = add('qualityInspections', { productId: prodBySku('TD-RAW-NIC').id, lotId: lot2.id, type: 'incoming', reference: grn1.number, qty: 25, status: 'completed', result: 'conditional', passedQty: 23, failedQty: 2, checks: '10G SFP+ optical loopback link & bypass relay test', note: '2 NIC cards failed bypass relay check', inspectorId: prodUser.id, completedAt: isoTimeOffset(-11, 16, 30), completedBy: prodUser.id }, -11);
  add('qualityInspections', { productId: prodBySku('TD-FW-300').id, lotId: lot3.id, type: 'dispatch', reference: salesOrders[0].number, qty: 3, status: 'pending', checks: 'Pre-dispatch firmware v7.4 signature check', inspectorId: engUser.id }, -2);

  add('stockHolds', { productId: prodBySku('TD-RAW-NIC').id, lotId: lot2.id, inspectionId: qi2.id, qty: 2, reason: 'Bypass relay fault isolated during incoming QC', status: 'held', heldBy: prodUser.id }, -11);
  add('ncrRecords', { productId: prodBySku('TD-RAW-NIC').id, lotId: lot2.id, inspectionId: qi2.id, title: 'SFP+ Optical Bypass Relay Sticking on 2 Units', severity: 'major', description: 'Cards failed auto-failover within 15ms threshold during lab bench soak.', rootCause: 'Sub-batch relay coil tolerance drift', correctiveAction: 'Vendor RMA replacement requested from Supermicro India', status: 'open', ownerId: purchaseUser.id }, -10);

  add('stockIncidents', { productId: prodBySku('TD-AP-WIFI7').id, qty: 1, type: 'damaged', date: isoDateOffset(-9), note: 'Mounting bracket cracked during transit unloading at Mumbai hub', status: 'open' }, -9);
  add('cycleCounts', { number: 'CC-2627-0001', productId: prodBySku('TD-SFP-10G').id, productName: prodBySku('TD-SFP-10G').name, warehouseId: whMain.id, warehouseName: whMain.name, binId: bins[1].id, systemQty: 25, countedQty: 24, variance: -1, status: 'pending_approval', note: '1 SFP module missing from open tray', countedBy: storeUser.id }, -4);
  add('stockTransferRequests', { number: 'STR-2627-0001', productId: prodBySku('TD-FW-300').id, productName: prodBySku('TD-FW-300').name, fromWarehouseId: whMain.id, fromWarehouseName: whMain.name, toWarehouseId: whBlr.id, toWarehouseName: whBlr.name, qty: 2, status: 'pending_approval', requestedBy: engUser.id, note: 'Needed for Bengaluru Robotics POC next week' }, -2);
  add('stockReservations', { number: nextNumber(org.id, 'reservation'), productId: prodBySku('TD-SW-24P').id, warehouseId: whMain.id, qty: 4, referenceType: 'sales_order', referenceId: salesOrders[4].id, expiresAt: isoDateOffset(7), status: 'active' }, -3);

  // Reorder recommendations for low-stock SKUs
  ['TD-SIEM-NODE', 'TD-PAM-VLT', 'TD-RAW-NIC'].forEach(sku => {
    const p = prodBySku(sku);
    const bal = store.find('stockLedger', x => x.orgId === org.id && x.productId === p.id).reduce((s, x) => s + Number(x.qty || 0), 0);
    add('reorderRecommendations', { productId: p.id, productName: p.name, onHand: bal, minimum: p.minStock, suggestedQty: Math.max(p.minStock * 2 - bal, 2), status: 'open', generatedAt: isoTimeOffset(-1, 8, 0) }, -1);
  });

  /* =========================================================================
   * 8. MANUFACTURING MODULE: WORK CENTERS, BOMS, ROUTINGS, JOB ORDERS, MRP
   * ========================================================================= */
  const wcAsm = add('workCenters', { name: 'Appliance Chassis Assembly Line', code: 'WC-ASM', capacityHours: 8, hourlyRate: 950, active: true }, -80);
  const wcBurn = add('workCenters', { name: '72-Hour Crypto Burn-in & QA Bench', code: 'WC-QAB', capacityHours: 16, hourlyRate: 1100, active: true }, -80);

  const bomFw300 = add('boms', {
    code: 'BOM-DG300E-REV2', outputProductId: prodBySku('TD-FW-300').id, outputQty: 1, revision: 'B', status: 'active',
    lines: [
      { productId: prodBySku('TD-RAW-CHS').id, qty: 1, scrapPct: 2 },
      { productId: prodBySku('TD-RAW-CPU').id, qty: 1, scrapPct: 0 },
      { productId: prodBySku('TD-RAW-NIC').id, qty: 1, scrapPct: 1 },
      { productId: prodBySku('TD-RAW-NVME').id, qty: 1, scrapPct: 0 }
    ],
    laborCostPerUnit: 2400, overheadPerUnit: 1800
  }, -70);

  const bomSiem = add('boms', {
    code: 'BOM-SIEM-SENSOR', outputProductId: prodBySku('TD-SIEM-NODE').id, outputQty: 1, revision: 'A', status: 'active',
    lines: [
      { productId: prodBySku('TD-RAW-CHS').id, qty: 1, scrapPct: 0 },
      { productId: prodBySku('TD-RAW-CPU').id, qty: 1, scrapPct: 0 },
      { productId: prodBySku('TD-RAW-NVME').id, qty: 2, scrapPct: 1 }
    ],
    laborCostPerUnit: 3200, overheadPerUnit: 2100
  }, -65);

  add('manufacturingRoutings', {
    productId: prodBySku('TD-FW-300').id, productName: prodBySku('TD-FW-300').name,
    name: 'DefenderGate 300E Standard Assembly & Hardening',
    steps: [
      { sequence: 1, name: 'Board & Dual-PSU Mounting', workCenterId: wcAsm.id, minutes: 45 },
      { sequence: 2, name: 'OS Image Flash & Throughput Soak', workCenterId: wcBurn.id, minutes: 120 }
    ],
    active: true
  }, -60);

  add('jobOrders', { number: nextNumber(org.id, 'jobOrder'), bomId: bomFw300.id, plannedQty: 5, producedQty: 5, dueDate: isoDateOffset(-10), priority: 'high', status: 'completed', releasedAt: isoTimeOffset(-19, 9, 0), completedAt: isoTimeOffset(-10, 17, 0), issues: [], outputs: [], salesOrderId: salesOrders[0].id }, -20);
  add('jobOrders', { number: nextNumber(org.id, 'jobOrder'), bomId: bomSiem.id, plannedQty: 4, producedQty: 0, dueDate: isoDateOffset(4), priority: 'urgent', status: 'released', releasedAt: isoTimeOffset(-3, 9, 0), issues: [], outputs: [], salesOrderId: null }, -3);
  add('jobOrders', { number: nextNumber(org.id, 'jobOrder'), bomId: bomFw300.id, plannedQty: 6, producedQty: 0, dueDate: isoDateOffset(9), priority: 'normal', status: 'planned', issues: [], outputs: [], salesOrderId: null }, -1);

  add('mrpRuns', {
    number: 'MRP-2627-0001', runDate: isoDateOffset(-2), horizonDays: 30, status: 'completed', createdBy: prodUser.id,
    recommendations: [
      { productId: prodBySku('TD-SIEM-NODE').id, sku: 'TD-SIEM-NODE', name: prodBySku('TD-SIEM-NODE').name, onHand: 2, minimum: 4, suggestedQty: 6, action: 'manufacture' },
      { productId: prodBySku('TD-RAW-NIC').id, sku: 'TD-RAW-NIC', name: prodBySku('TD-RAW-NIC').name, onHand: 6, minimum: 10, suggestedQty: 14, action: 'purchase' },
      { productId: prodBySku('TD-PAM-VLT').id, sku: 'TD-PAM-VLT', name: prodBySku('TD-PAM-VLT').name, onHand: 1, minimum: 3, suggestedQty: 5, action: 'purchase' }
    ]
  }, -2);

  /* =========================================================================
   * 9. SERVICE, AMC, PREVENTIVE MAINTENANCE, DISPATCH & VAPT
   * ========================================================================= */
  [
    { priority: 'low', responseHours: 24, resolutionHours: 72 },
    { priority: 'medium', responseHours: 8, resolutionHours: 48 },
    { priority: 'high', responseHours: 4, resolutionHours: 24 },
    { priority: 'urgent', responseHours: 1, resolutionHours: 8 }
  ].forEach(p => add('serviceSlaPolicies', { priority: p.priority, responseHours: p.responseHours, resolutionHours: p.resolutionHours, active: true }, -90));

  const amcContracts = [
    add('amcContracts', { number: nextNumber(org.id, 'amc'), customerId: customers[0].id, assetDesc: '3x DefenderGate 300E HA Cluster + Core Switches', startDate: isoDateOffset(-180), endDate: isoDateOffset(185), value: 185000, visitsAllowed: 8, visitsUsed: 3, status: 'active', reminderDays: [90, 60, 30, 7], invoiceId: invoices[0].id }, -180),
    add('amcContracts', { number: nextNumber(org.id, 'amc'), customerId: customers[1].id, assetDesc: 'Mumbai NOC DefenderGate 600F Dual Firewall', startDate: isoDateOffset(-345), endDate: isoDateOffset(20), value: 240000, visitsAllowed: 6, visitsUsed: 5, status: 'active', reminderDays: [90, 60, 30, 7], invoiceId: invoices[2].id }, -345), // Expiring in 20 days!
    add('amcContracts', { number: nextNumber(org.id, 'amc'), customerId: customers[3].id, assetDesc: 'Hyderabad SOC SIEM Cluster & Cloud Vault SLA', startDate: isoDateOffset(-120), endDate: isoDateOffset(245), value: 420000, visitsAllowed: 12, visitsUsed: 4, status: 'active', reminderDays: [90, 60, 30, 7], invoiceId: invoices[1].id }, -120),
    add('amcContracts', { number: nextNumber(org.id, 'amc'), customerId: customers[11].id, assetDesc: 'Sabarmati Hospital Micro-Segmented Core & UPS', startDate: isoDateOffset(-15), endDate: isoDateOffset(350), value: 165000, visitsAllowed: 6, visitsUsed: 1, status: 'active', reminderDays: [90, 60, 30, 7], invoiceId: invoices[10].id }, -15),
    add('amcContracts', { number: nextNumber(org.id, 'amc'), customerId: customers[6].id, assetDesc: 'Indore Pharma Cleanroom Switching & EDR SLA', startDate: isoDateOffset(-338), endDate: isoDateOffset(27), value: 112000, visitsAllowed: 4, visitsUsed: 3, status: 'active', reminderDays: [90, 60, 30, 7], invoiceId: null }, -338)
  ];

  const amcAssets = [
    add('amcAssets', { amcId: amcContracts[0].id, customerId: customers[0].id, name: 'Primary Perimeter Firewall 300E-A', make: 'Tech Defenders', model: 'DefenderGate 300E', serialNumber: 'DG300E-AAR-001', installedAt: isoDateOffset(-180), warrantyUntil: isoDateOffset(550), location: 'Ahmedabad Server Room 1', status: 'active', createdBy: serviceUser.id }, -180),
    add('amcAssets', { amcId: amcContracts[1].id, customerId: customers[1].id, name: 'Mumbai NOC Core UTM 600F', make: 'Tech Defenders', model: 'DefenderGate 600F', serialNumber: 'DG600F-KAV-011', installedAt: isoDateOffset(-345), warrantyUntil: isoDateOffset(20), location: 'Andheri East Data Closet', status: 'active', createdBy: serviceUser.id }, -345),
    add('amcAssets', { amcId: amcContracts[2].id, customerId: customers[3].id, name: 'Hyderabad SIEM Aggregator Node #1', make: 'Tech Defenders', model: 'SIEM-Sensor-X1', serialNumber: 'SIEM-DEC-204', installedAt: isoDateOffset(-120), warrantyUntil: isoDateOffset(245), location: 'HITEC City Cage B4', status: 'active', createdBy: serviceUser.id }, -120)
  ];

  const ms1 = add('maintenanceSchedules', { assetId: amcAssets[0].id, amcId: amcContracts[0].id, customerId: customers[0].id, title: 'Quarterly Firmware Hardening & HA Failover Drill', frequencyDays: 90, nextDueDate: isoDateOffset(5), checklistItems: ['Verify HA heartbeat latency', 'Backup running config to vault', 'Apply CVE security patch'], status: 'scheduled', createdBy: serviceUser.id }, -90);
  const ms2 = add('maintenanceSchedules', { assetId: amcAssets[1].id, amcId: amcContracts[1].id, customerId: customers[1].id, title: 'Annual Optical Fiber & Dual PSU Health Inspection', frequencyDays: 90, nextDueDate: isoDateOffset(-2), checklistItems: ['Check SFP RX power levels', 'Test redundant PSU switchover', 'Clean intake dust filters'], status: 'scheduled', createdBy: serviceUser.id }, -90);
  add('serviceChecklists', { scheduleId: ms1.id, assetId: amcAssets[0].id, amcId: amcContracts[0].id, items: [{ item: 'Verify HA heartbeat latency', passed: true }, { item: 'Backup running config', passed: true }], notes: 'HA state healthy (<2ms failover)', completedAt: isoTimeOffset(-30, 14, 0), completedBy: engUser.id }, -30);

  const TICKET_DEFS = [
    { custIdx: 1, amcIdx: 1, subject: 'Secondary ISP BGP flap causing IPsec tunnel renegotiation', category: 'network', priority: 'urgent', status: 'in_progress', eng: true, daysOld: -1 },
    { custIdx: 4, amcIdx: null, subject: 'PAM Vault hardware token sync delay with ADFS', category: 'security', priority: 'high', status: 'assigned', eng: true, daysOld: -2 },
    { custIdx: 0, amcIdx: 0, subject: 'Schedule Q4 SSL VPN certificate renewal on DefenderGate 300E', category: 'maintenance', priority: 'medium', status: 'open', eng: false, daysOld: 0 },
    { custIdx: 3, amcIdx: 2, subject: 'Enable custom syslog parser for AWS CloudTrail logs', category: 'soc', priority: 'medium', status: 'waiting_customer', eng: true, daysOld: -4 },
    { custIdx: 6, amcIdx: 4, subject: 'False-positive EDR quarantine on ERP barcode print spooler', category: 'endpoint', priority: 'high', status: 'resolved', eng: true, daysOld: -6 },
    { custIdx: 11, amcIdx: 3, subject: 'Radiology VLAN QoS priority & firewall policy audit', category: 'security', priority: 'low', status: 'closed', eng: true, daysOld: -14 }
  ];

  const tickets = TICKET_DEFS.map((t, i) => add('tickets', {
    number: nextNumber(org.id, 'ticket'),
    customerId: customers[t.custIdx].id,
    subject: t.subject,
    category: t.category,
    priority: t.priority,
    status: t.status,
    assignedTo: t.eng ? engUser.id : null,
    assignedAt: t.eng ? isoTimeOffset(t.daysOld, 11, 0) : null,
    slaHours: t.priority === 'urgent' ? 8 : (t.priority === 'high' ? 24 : 48),
    responseSlaHours: t.priority === 'urgent' ? 1 : (t.priority === 'high' ? 4 : 8),
    resolutionSlaHours: t.priority === 'urgent' ? 8 : (t.priority === 'high' ? 24 : 48),
    assetDesc: t.amcIdx != null ? amcContracts[t.amcIdx].assetDesc : '',
    amcId: t.amcIdx != null ? amcContracts[t.amcIdx].id : null,
    workLog: [{ at: isoTimeOffset(t.daysOld, 11, 15), by: engUser.name, text: 'Initial diagnostics & telemetry capture started.' }],
    partsUsed: [],
    channel: i % 2 === 0 ? 'portal' : 'internal'
  }, t.daysOld));

  add('ticketMessages', { ticketId: tickets[0].id, customerId: customers[1].id, authorName: 'Sneha Kulkarni', authorSide: 'customer', message: 'Secondary Airtel lease line dropped twice between 09:00 and 10:15 IST.', attachment: null }, -1);
  add('ticketMessages', { ticketId: tickets[0].id, customerId: customers[1].id, authorName: engUser.name, authorSide: 'staff', message: 'Enabled BFD fast-failover timers and monitoring backup tunnel stability.', attachment: null }, -1);

  const disp1 = add('serviceDispatches', { ticketId: tickets[0].id, ticketNumber: tickets[0].number, technicianId: engUser.id, technicianName: engUser.name, scheduledAt: isoTimeOffset(0, 14, 0), status: 'in_progress', location: 'Mumbai Andheri East NOC', note: 'Carry spare SFP+ optical patch cable' }, -1);
  const disp2 = add('serviceDispatches', { ticketId: tickets[4].id, ticketNumber: tickets[4].number, technicianId: engUser.id, technicianName: engUser.name, scheduledAt: isoTimeOffset(-5, 11, 0), status: 'completed', completedAt: isoTimeOffset(-5, 13, 30), location: 'Indore Pithampur Plant', note: 'Whitelisted signed print driver hash' }, -6);
  add('technicianTimeLogs', { dispatchId: disp2.id, ticketId: tickets[4].id, technicianId: engUser.id, workDate: isoDateOffset(-5), minutes: 145, note: 'On-site EDR policy tuning & printer verification', createdBy: engUser.id }, -5);
  add('serviceVisits', { number: 'VIS-2627-0001', dispatchId: disp2.id, ticketId: tickets[4].id, technicianId: engUser.id, status: 'completed', checkInAt: isoTimeOffset(-5, 11, 0), checkOutAt: isoTimeOffset(-5, 13, 25), minutes: 145, resolution: 'Added hash exclusion for thermal label utility and verified zero CPU spike.', customerFeedback: 'Resolved promptly with clear RCA report.', completedBy: engUser.id }, -5);
  add('serviceEscalations', { ticketId: tickets[0].id, ticketNumber: tickets[0].number, priority: 'urgent', status: 'open', dueAt: isoTimeOffset(-1, 18, 0), escalatedAt: isoTimeOffset(0, 9, 0) }, 0);
  add('serviceFeedback', { ticketId: tickets[4].id, customerId: customers[6].id, rating: 5, comment: 'Engineer identified the print spooler signature block within 20 minutes.', submittedBy: 'Siddharth Joshi' }, -4);

  add('knowledgeArticles', { title: 'Configuring BFD Sub-Second Failover on DefenderGate NGFW', category: 'Networking & HA', body: 'Enable Bidirectional Forwarding Detection on dual-WAN SD-WAN members with 300ms interval and multiplier 3 to cut BGP failover under 1 second.', tags: ['ngfw', 'bgp', 'failover', 'sdwan'], status: 'published', authorId: engUser.id }, -40);
  add('knowledgeArticles', { title: 'SEBI CSCRF & RBI Cyber Audit Evidence Checklist', category: 'Compliance & VAPT', body: 'Standard documentation pack: quarterly external VAPT attestation, firewall rule review logs, privileged access session recordings, and backup restore drill logs.', tags: ['vapt', 'sebi', 'rbi', 'compliance'], status: 'published', authorId: serviceUser.id }, -30);
  add('knowledgeArticles', { title: 'Troubleshooting PoE+ Power Budget on 24-Port L3 Switches', category: 'Hardware Support', body: 'Verify LLDP-MED negotiation and reserve 30W class-4 budget per Wi-Fi 7 AP port before connecting cascading optics.', tags: ['poe', 'switch', 'wifi7'], status: 'published', authorId: engUser.id }, -20);

  // VAPT Assessments & Findings
  const vapt1 = add('vaptAssessments', { name: 'Indus FinServe Core Banking Web & API VAPT', customerId: customers[4].id, type: 'Web & API VAPT', scope: 'ibanking.indusfinserve.in, /api/v2/* payment endpoints, mobile OAuth gateway', status: 'in_progress', startDate: isoDateOffset(-7), endDate: isoDateOffset(7), leadAuditorId: engUser.id, notes: 'OWASP ASVS Level 2 & API Security Top 10 scope', createdBy: serviceUser.id }, -7);
  const vapt2 = add('vaptAssessments', { name: 'Deccan Cloud Multi-Tenant Kubernetes & IAM Audit', customerId: customers[3].id, type: 'Cloud & Network VAPT', scope: 'AWS EKS prod clusters, S3 bucket policies, perimeter VPN endpoints', status: 'retesting', startDate: isoDateOffset(-21), endDate: isoDateOffset(-3), leadAuditorId: serviceUser.id, notes: 'Initial remediation patches submitted by customer DevOps', createdBy: serviceUser.id }, -21);
  const vapt3 = add('vaptAssessments', { name: 'Sabarmati Healthcare HIS & DICOM Perimeter Scan', customerId: customers[11].id, type: 'Network VAPT', scope: 'Hospital gateway, PACS radiology VLAN, staff VPN portal', status: 'completed', startDate: isoDateOffset(-45), endDate: isoDateOffset(-30), leadAuditorId: engUser.id, notes: 'Clean attestation certificate issued', createdBy: serviceUser.id }, -45);

  add('vaptFindings', { assessmentId: vapt1.id, title: 'IDOR on Statement Export Endpoint (/api/v2/accounts/{id}/export)', severity: 'critical', status: 'open', description: 'Authenticated session can query sibling account statement PDFs by incrementing numeric account reference.', recommendation: 'Enforce strict tenant ownership authorization guard against JWT subject claim.', affectedAsset: 'https://ibanking.indusfinserve.in/api/v2/accounts', cvss: '9.1', remediationDueDate: isoDateOffset(3), createdBy: engUser.id, history: [{ action: 'created', at: isoTimeOffset(-5, 12, 0), by: engUser.id }] }, -5);
  add('vaptFindings', { assessmentId: vapt1.id, title: 'Missing Rate Limiting on OTP Verification Endpoint', severity: 'high', status: 'in_progress', description: 'OTP endpoint permits >500 verification attempts per minute from single IP.', recommendation: 'Enforce exponential backoff + 5 attempt lockouts via Redis limiter.', affectedAsset: 'https://ibanking.indusfinserve.in/auth/otp', cvss: '7.5', remediationDueDate: isoDateOffset(5), createdBy: engUser.id, history: [{ action: 'created', at: isoTimeOffset(-4, 15, 0), by: engUser.id }] }, -4);
  add('vaptFindings', { assessmentId: vapt2.id, title: 'Over-Permissive IAM Role Policy on Staging Worker Nodes', severity: 'high', status: 'resolved', description: 'EC2 instance profile granted s3:* across production backup prefixes.', recommendation: 'Scope IAM policy to least-privilege staging bucket ARN only.', affectedAsset: 'arn:aws:iam::prod:role/eks-worker-staging', cvss: '8.2', remediationDueDate: isoDateOffset(-5), createdBy: serviceUser.id, history: [{ action: 'created', at: isoTimeOffset(-18, 10, 0), by: serviceUser.id }] }, -18);
  add('vaptFindings', { assessmentId: vapt2.id, title: 'TLS 1.1 Still Accepted on Legacy Bastion Ingress', severity: 'medium', status: 'open', description: 'Legacy ingress listener negotiates deprecated TLS 1.1 cipher suites.', recommendation: 'Restrict ingress SecurityPolicy to TLS 1.2+ AEAD ciphers.', affectedAsset: 'bastion.deccancloud.in:443', cvss: '5.3', remediationDueDate: isoDateOffset(10), createdBy: serviceUser.id, history: [{ action: 'created', at: isoTimeOffset(-16, 14, 0), by: serviceUser.id }] }, -16);
  add('vaptFindings', { assessmentId: vapt3.id, title: 'HSTS Max-Age Header Missing on Staff Webmail', severity: 'low', status: 'closed', description: 'Strict-Transport-Security header omitted on legacy redirect host.', recommendation: 'Add Strict-Transport-Security max-age=31536000; includeSubDomains.', affectedAsset: 'mail.sabarmatihealth.in', cvss: '3.1', remediationDueDate: isoDateOffset(-32), createdBy: engUser.id, history: [{ action: 'created', at: isoTimeOffset(-40, 11, 0), by: engUser.id }] }, -40);

  /* =========================================================================
   * 10. FINANCE & ACCOUNTING: EXPENSES, BANKING, PETTY CASH, CHEQUES, TDS, GST
   * ========================================================================= */
  const EXPENSE_DEFS = [
    { acc: accRent, cat: 'Office & SOC Floor Rent', amt: 145000, tax: 26100, paidTo: 'SG Highway Commercial Trust', mode: 'bank', status: 'approved', day: -28 },
    { acc: accUtils, cat: 'Dual Leased-Line Fiber & Power', amt: 42500, tax: 7650, paidTo: 'Tata Teleservices Business', mode: 'bank', status: 'approved', day: -20 },
    { acc: accMkt, cat: 'BFSI Security Summit Sponsorship', amt: 85000, tax: 15300, paidTo: 'FinSec Conclave India', mode: 'bank', status: 'approved', day: -14 },
    { acc: accTravel, cat: 'Bengaluru & Mumbai Client Site Visits', amt: 24800, tax: 1240, paidTo: 'Corporate Travel Desk', mode: 'bank', status: 'approved', day: -8 },
    { acc: accOffice, cat: 'Lab Hardware Test Cables & Tools', amt: 14200, tax: 2556, paidTo: 'ElectroMart Ahmedabad', mode: 'cash', status: 'pending', day: -2 }
  ];

  EXPENSE_DEFS.forEach((e, i) => {
    if (!e.acc) return;
    const exp = add('expenses', {
      number: nextNumber(org.id, 'expense'), date: isoDateOffset(e.day),
      category: e.cat, accountHeadId: e.acc.id, amount: e.amt, taxAmount: e.tax,
      paidTo: e.paidTo, paymentMode: e.mode, status: e.status,
      requestedBy: accountsUser.id, approvedBy: e.status === 'approved' ? saPrimary.id : null,
      note: `${e.cat} operational expense`
    }, e.day);
    if (e.status === 'approved') {
      const payAcc = e.mode === 'cash' ? accCash : accBank;
      if (payAcc && accGstIn) {
        add('journals', {
          number: nextNumber(org.id, 'journal'), date: exp.date,
          narration: `Expense ${exp.number} - ${exp.category}`,
          posted: true, refType: 'expense', refId: exp.id,
          lines: [
            { accountId: e.acc.id, debit: e.amt, credit: 0 },
            { accountId: accGstIn.id, debit: e.tax, credit: 0 },
            { accountId: payAcc.id, debit: 0, credit: r2(e.amt + e.tax) }
          ]
        }, e.day);
      }
    }
  });

  const bank1 = add('bankAccounts', { name: 'HDFC Corporate Current A/c', bankName: 'HDFC Bank', accountNumber: '50200049182711', ifsc: 'HDFC0000142', openingBalance: 3800000, active: true, createdBy: accountsUser.id }, -90);
  const bank2 = add('bankAccounts', { name: 'ICICI Enterprise Escrow A/c', bankName: 'ICICI Bank', accountNumber: '002405019284', ifsc: 'ICIC0000024', openingBalance: 1000000, active: true, createdBy: accountsUser.id }, -90);

  const btx1 = add('bankTransactions', { bankAccountId: bank1.id, date: isoDateOffset(-32), reference: receipts[0]?.reference || 'UTR202600000', description: 'NEFT Aarav Technologies Receipt', debit: 0, credit: receipts[0]?.amount || 200000, balance: 4000000, fingerprint: sha('btx1'), status: 'matched', matchedType: 'receipt', matchedId: receipts[0]?.id || null, matchConfidence: 100 }, -32);
  add('bankTransactions', { bankAccountId: bank1.id, date: isoDateOffset(-14), reference: spay2.reference, description: 'RTGS Outward D-Link Depot', debit: spay2.amount, credit: 0, balance: 3700000, fingerprint: sha('btx2'), status: 'matched', matchedType: 'supplier_payment', matchedId: spay2.id, matchConfidence: 100 }, -14);
  add('bankTransactions', { bankAccountId: bank1.id, date: isoDateOffset(-3), reference: 'CHQ-88412', description: 'Unreconciled Vendor AMC Deposit Check', debit: 0, credit: 54000, balance: 3754000, fingerprint: sha('btx3'), status: 'unmatched', matchedType: null, matchedId: null, matchConfidence: 0 }, -3);
  add('bankTransactions', { bankAccountId: bank2.id, date: isoDateOffset(-2), reference: 'POS-RAZOR-991', description: 'Portal Gateway Settlement #991', debit: 0, credit: 89500, balance: 1089500, fingerprint: sha('btx4'), status: 'unmatched', matchedType: null, matchedId: null, matchConfidence: 0 }, -2);
  add('bankStatementImports', { bankAccountId: bank1.id, fileName: 'hdfc-december-statement.csv', imported: 3, duplicates: 0, autoMatched: 2, errors: [], importedBy: accountsUser.id }, -3);
  add('bankReconciliations', { bankAccountId: bank1.id, periodEnd: isoDateOffset(-1), statementBalance: 3754000, matchedCount: 2, unmatchedCount: 1, status: 'closed_with_exceptions', closedBy: accountsUser.id, closedAt: isoTimeOffset(-1, 17, 0) }, -1);

  add('pettyCashTransactions', { date: isoDateOffset(-20), type: 'in', amount: 25000, description: 'Monthly HQ Petty Cash Imprest Replenishment', costCenterId: costCenters[3].id, reference: 'PC-IMPREST-12', createdBy: accountsUser.id }, -20);
  add('pettyCashTransactions', { date: isoDateOffset(-12), type: 'out', amount: 3450, description: 'Courier charges & rack cage nuts urgent local buy', costCenterId: costCenters[2].id, reference: 'VOU-401', createdBy: storeUser.id }, -12);
  add('pettyCashTransactions', { date: isoDateOffset(-6), type: 'out', amount: 2150, description: 'Client audit hospitality & team working lunch', costCenterId: costCenters[0].id, reference: 'VOU-402', createdBy: accountsUser.id }, -6);

  add('chequeRegisters', { number: '410821', party: 'Narmada Precision Engineering', amount: 145000, dueDate: isoDateOffset(4), direction: 'received', status: 'pending', bank: 'SBI Vadodara Industrial' }, -5);
  add('chequeRegisters', { number: '904215', party: 'Savex Cyber Technologies', amount: 88000, dueDate: isoDateOffset(-4), direction: 'issued', status: 'cleared', bank: 'HDFC Bank' }, -10);

  if (accSalaries && accBank) {
    const adj1 = add('accountingAdjustments', { number: 'ADJ-2627-0001', date: isoDateOffset(-16), kind: 'journal', amount: 18500, reason: 'Reclassify cloud server SSL expenses to SOC utilities', status: 'posted', createdBy: accountsUser.id }, -16);
    add('journals', { number: nextNumber(org.id, 'journal'), date: adj1.date, narration: `${adj1.number} - ${adj1.reason}`, posted: true, refType: 'accounting_adjustment', refId: adj1.id, lines: [{ accountId: accUtils.id, debit: 18500, credit: 0 }, { accountId: accOffice.id, debit: 0, credit: 18500 }] }, -16);
  }

  add('tdsRecords', { number: 'TDS-2627-0001', date: isoDateOffset(-14), partyType: 'supplier', partyId: suppliers[3].id, partyName: suppliers[3].name, pan: 'AAACS3344G', section: '194C', amount: 120000, rate: 2, tdsAmount: 2400, status: 'pending', createdBy: accountsUser.id }, -14);
  add('taxDeductions', { number: 'TDS-2627-0002', date: isoDateOffset(-8), partyId: suppliers[0].id, partyName: suppliers[0].name, pan: 'AAACI1234D', section: '194J', taxableAmount: 185000, taxable: 185000, rate: 10, total: 18500, status: 'deposited', createdBy: accountsUser.id }, -8);
  add('gstSubmissions', { period: monthKeyOffset(-1), formType: 'GSTR-1', status: 'filed', arn: 'AA241226998124K', filedAt: isoTimeOffset(-6, 16, 0), taxableTotal: 1480000, taxTotal: 266400 }, -6);
  add('gstPortalReturns', { period: monthKeyOffset(-1), outward: { taxable: 1480000, cgst: 64000, sgst: 64000, igst: 138400 }, source: 'GSTN Sandbox Sync', importedBy: accountsUser.id, importedAt: isoTimeOffset(-5, 11, 0) }, -5);

  /* =========================================================================
   * 11. HR, PAYROLL, WORKFORCE LIFECYCLE & SELF-SERVICE
   * ========================================================================= */
  const depts = [
    add('departments', { name: 'Cybersecurity & VAPT Engineering', code: 'SEC', active: true }, -120),
    add('departments', { name: 'Enterprise Sales & Growth', code: 'SLS', active: true }, -120),
    add('departments', { name: 'Hardware Assembly & Supply Chain', code: 'OPS', active: true }, -120),
    add('departments', { name: 'Finance, Legal & Compliance', code: 'FIN', active: true }, -120)
  ];

  const designations = [
    add('designations', { name: 'Principal Security Architect', departmentId: depts[0].id, grade: 'L6', active: true }, -120),
    add('designations', { name: 'Senior Penetration Tester', departmentId: depts[0].id, grade: 'L4', active: true }, -120),
    add('designations', { name: 'Enterprise Account Director', departmentId: depts[1].id, grade: 'L5', active: true }, -120),
    add('designations', { name: 'Supply Chain & Production Lead', departmentId: depts[2].id, grade: 'L4', active: true }, -120),
    add('designations', { name: 'Chartered Finance Controller', departmentId: depts[3].id, grade: 'L5', active: true }, -120)
  ];

  [
    { name: 'Republic Day', date: `${new Date().getFullYear()}-01-26`, optional: false },
    { name: 'Independence Day', date: `${new Date().getFullYear()}-08-15`, optional: false },
    { name: 'Gandhi Jayanti', date: `${new Date().getFullYear()}-10-02`, optional: false },
    { name: 'Diwali Corporate Holiday', date: `${new Date().getFullYear()}-11-08`, optional: false },
    { name: 'Year-End Maintenance Closure', date: `${new Date().getFullYear()}-12-25`, optional: true }
  ].forEach(h => add('holidays', { ...h, branchId: branches[0].id }, -120));

  const EMPLOYEE_DEFS = [
    { empCode: 'EMP-001', name: saPrimary.name, department: depts[0].name, designation: 'Principal Security Architect', email: saPrimary.email, userId: saPrimary.id, phone: '+91 98250 10001', basicSalary: 95000, tdsMonthly: 12500 },
    { empCode: 'EMP-002', name: 'Aarohi Verma', department: depts[1].name, designation: 'Enterprise Account Director', email: salesUser.email, userId: salesUser.id, phone: '+91 98250 10002', basicSalary: 68000, tdsMonthly: 5200 },
    { empCode: 'EMP-003', name: 'Kabir Deshmukh', department: depts[3].name, designation: 'Chartered Finance Controller', email: accountsUser.email, userId: accountsUser.id, phone: '+91 98250 10003', basicSalary: 62000, tdsMonthly: 4100 },
    { empCode: 'EMP-004', name: 'Riya Chatterjee', department: depts[0].name, designation: 'Senior Penetration Tester', email: engUser.email, userId: engUser.id, phone: '+91 98250 10004', basicSalary: 54000, tdsMonthly: 2800 },
    { empCode: 'EMP-005', name: 'Pratik Solanki', department: depts[2].name, designation: 'Supply Chain & Production Lead', email: prodUser.email, userId: prodUser.id, phone: '+91 98250 10005', basicSalary: 48000, tdsMonthly: 1800 },
    { empCode: 'EMP-006', name: 'Nandini Menon', department: depts[0].name, designation: 'SOC Tier-2 Incident Analyst', email: serviceUser.email, userId: serviceUser.id, phone: '+91 98250 10006', basicSalary: 46000, tdsMonthly: 1500 },
    { empCode: 'EMP-007', name: 'Harshil Dave', department: depts[2].name, designation: 'Warehouse Logistics Coordinator', email: storeUser.email, userId: storeUser.id, phone: '+91 98250 10007', basicSalary: 32000, tdsMonthly: 0 },
    { empCode: 'EMP-008', name: 'Tanvi Kapoor', department: depts[2].name, designation: 'Vendor Procurement Specialist', email: purchaseUser.email, userId: purchaseUser.id, phone: '+91 98250 10008', basicSalary: 42000, tdsMonthly: 1100 }
  ];

  const employeesList = EMPLOYEE_DEFS.map((e, i) => add('employees', {
    empCode: e.empCode, name: e.name, department: e.department, designation: e.designation,
    email: e.email, userId: e.userId, phone: e.phone,
    joinDate: isoDateOffset(-300 + i * 25), status: 'active',
    basicSalary: e.basicSalary, monthlySalary: e.basicSalary, annualCtc: e.basicSalary * 18,
    bankAccount: `HDFC004192${10 + i}`, ifsc: 'HDFC0000142',
    professionalTax: 200, tdsMonthly: e.tdsMonthly
  }, -200));

  add('shifts', { name: 'Standard Day Shift (IST)', startTime: '09:30', endTime: '18:30', graceMinutes: 15, active: true }, -120);
  add('shifts', { name: 'SOC Rotational Evening Shift', startTime: '14:00', endTime: '23:00', graceMinutes: 10, active: true }, -120);

  // Attendance logs for last 5 days across staff
  [-3, -2, -1, 0].forEach(dOff => {
    employeesList.slice(0, 6).forEach((emp, idx) => {
      add('attendanceRecords', {
        employeeId: emp.id, userId: emp.userId, workDate: isoDateOffset(dOff),
        status: 'present', clockInAt: isoTimeOffset(dOff, 9, 25 + idx * 3),
        clockOutAt: dOff < 0 ? isoTimeOffset(dOff, 18, 35) : null,
        workedMinutes: dOff < 0 ? 540 : 0, source: 'web', note: 'Regular shift check-in'
      }, dOff);
    });
  });

  add('leaveRequests', { employeeId: employeesList[3].id, type: 'casual', fromDate: isoDateOffset(4), toDate: isoDateOffset(5), days: 2, reason: 'Family travel to Pune', status: 'pending' }, -1);
  add('leaveRequests', { employeeId: employeesList[5].id, type: 'earned', fromDate: isoDateOffset(10), toDate: isoDateOffset(12), days: 3, reason: 'Annual vacation leave', status: 'pending' }, -2);
  add('leaveRequests', { employeeId: employeesList[1].id, type: 'sick', fromDate: isoDateOffset(-14), toDate: isoDateOffset(-13), days: 2, reason: 'Seasonal viral recovery', status: 'approved', decidedBy: saPrimary.id }, -15);
  add('leaveRequests', { employeeId: employeesList[6].id, type: 'casual', fromDate: isoDateOffset(-22), toDate: isoDateOffset(-22), days: 1, reason: 'Personal documentation work', status: 'rejected', decidedBy: saPrimary.id }, -23);

  const policy = add('payrollPolicies', { enablePf: true, pfEmployeeRate: 12, pfEmployerRate: 12, pfWageCeiling: 15000, enableEsi: true, esiEmployeeRate: 0.75, esiEmployerRate: 3.25, esiEligibility: 21000, enableProfessionalTax: true, defaultProfessionalTax: 200 }, -120);
  const compHra = add('salaryComponents', { name: 'House Rent Allowance (HRA)', kind: 'earning', calculation: 'percent', basis: 'basic', value: 40, statutory: false, active: true }, -120);
  const compSpc = add('salaryComponents', { name: 'Special Cyber Ops Allowance', kind: 'earning', calculation: 'percent', basis: 'basic', value: 20, statutory: false, active: true }, -120);
  const compConv = add('salaryComponents', { name: 'Conveyance & Telecom Allowance', kind: 'earning', calculation: 'fixed', basis: 'basic', value: 3200, statutory: false, active: true }, -120);
  add('salaryStructures', { name: 'Standard Tech Defenders Compensation Structure', componentIds: [compHra.id, compSpc.id, compConv.id], active: true, createdBy: accountsUser.id }, -120);

  const prevMonth = monthKeyOffset(-1);
  add('payrollAdjustments', { employeeId: employeesList[3].id, period: curPeriod, label: 'Weekend VAPT Cutover Overtime', kind: 'overtime', amount: 6500, status: 'pending', createdBy: serviceUser.id }, -3);

  // Published prior month payroll run + payslips
  const prevRun = add('payrollRuns', {
    number: 'PAY-2627-0001', period: prevMonth, status: 'published', locked: true, createdBy: accountsUser.id,
    employeeCount: employeesList.length, policySnapshot: policy,
    totals: { gross: 737600, deductions: 45300, netPay: 692300, employerCost: 752000 },
    approvedAt: isoTimeOffset(-20, 14, 0), approvedBy: saPrimary.id,
    publishedAt: isoTimeOffset(-19, 17, 0), publishedBy: accountsUser.id, accountingStatus: 'posted'
  }, -21);

  employeesList.forEach((emp, idx) => {
    const basic = emp.basicSalary;
    const hra = r2(basic * 0.4);
    const spec = r2(basic * 0.2);
    const conv = 3200;
    const gross = r2(basic + hra + spec + conv);
    const pf = 1800;
    const pt = 200;
    const tds = emp.tdsMonthly || 0;
    const totalDed = r2(pf + pt + tds);
    const net = r2(gross - totalDed);
    add('payslips', {
      payrollRunId: prevRun.id, number: `PS-${prevMonth.replace('-', '')}-${String(idx + 1).padStart(3, '0')}`,
      employeeId: emp.id, employeeName: emp.name, employeeEmail: emp.email,
      bankAccount: emp.bankAccount, ifsc: emp.ifsc, period: prevMonth, status: 'published',
      basic, gross,
      earnings: [{ name: 'Basic salary', amount: basic }, { name: 'HRA (40%)', amount: hra }, { name: 'Special Allowance', amount: spec }, { name: 'Conveyance & Telecom', amount: conv }],
      deductions: [{ name: 'Provident Fund', amount: pf, statutory: true }, { name: 'Professional Tax', amount: pt, statutory: true }, ...(tds ? [{ name: 'TDS', amount: tds, statutory: true }] : [])],
      totalDeductions: totalDed, netPay: net, payableDays: 30, calendarDays: 30,
      employerContributions: [{ name: 'Employer PF', amount: 1800 }], totalEmployerCost: r2(gross + 1800),
      publishedAt: isoTimeOffset(-19, 17, 0)
    }, -19);
  });

  if (accSalaries && accBank) {
    add('journals', {
      number: nextNumber(org.id, 'journal'), date: `${prevMonth}-28`,
      narration: `Monthly Payroll Settlement (${prevMonth})`,
      posted: true, refType: 'payroll', refId: prevRun.id,
      lines: [
        { accountId: accSalaries.id, debit: 692300, credit: 0 },
        { accountId: accBank.id, debit: 0, credit: 692300 }
      ]
    }, -19);
  }

  // Workforce Hiring, Reviews, Trainings
  const jo1 = add('jobOpenings', { title: 'Lead Cloud Security & DevSecOps Engineer', departmentId: depts[0].id, location: 'Ahmedabad / Hybrid', openings: 2, status: 'open', description: 'Own AWS/Azure security baselines, Kubernetes hardening, and client VAPT remediation guidance.', createdBy: saPrimary.id }, -24);
  const jo2 = add('jobOpenings', { title: 'Enterprise Account Executive — BFSI West', departmentId: depts[1].id, location: 'Mumbai', openings: 1, status: 'open', description: 'Drive DefenderGate firewall, SOC, and compliance audit sales in Western India.', createdBy: salesUser.id }, -18);
  add('candidates', { jobOpeningId: jo1.id, name: 'Siddhant Kulkarni', email: 'siddhant.k@example.in', phone: '+91 98230 99812', source: 'LinkedIn', stage: 'interview', rating: 4.5, notes: 'Cleared technical labs on Kubernetes RBAC hardening', createdBy: saPrimary.id }, -12);
  add('candidates', { jobOpeningId: jo1.id, name: 'Meghna Parekh', email: 'meghna.p@example.in', phone: '+91 98980 44120', source: 'Referral', stage: 'offered', rating: 4.8, notes: 'Strong AWS SCP & Terraform security portfolio', createdBy: saPrimary.id }, -8);
  add('candidates', { jobOpeningId: jo2.id, name: 'Kunal Bhatia', email: 'kunal.b@example.in', phone: '+91 98200 77310', source: 'Direct', stage: 'screening', rating: 4.0, notes: '7 yrs enterprise cybersecurity sales at MSSP', createdBy: salesUser.id }, -5);

  add('performanceReviews', { employeeId: employeesList[3].id, period: 'Q3 2026', reviewDate: isoDateOffset(-15), score: 4.6, goals: 'Zero missed P1 VAPT delivery milestones', achievements: 'Led Indus FinServe & Deccan Cloud multi-cloud pentests ahead of SLA', developmentPlan: 'Cloud Native Security Specialist certification', status: 'completed', reviewerId: saPrimary.id }, -15);
  add('performanceReviews', { employeeId: employeesList[1].id, period: 'Q3 2026', reviewDate: isoDateOffset(-14), score: 4.4, goals: 'Expand BFSI recurring SOC pipeline', achievements: 'Closed 2 major enterprise NGFW + AMC mandates', developmentPlan: 'Strategic enterprise executive negotiation program', status: 'completed', reviewerId: saPrimary.id }, -14);

  const tr1 = add('trainingCourses', { title: 'SEBI CSCRF & ISO 27001:2022 Lead Auditor Workshop', provider: 'BSI Training Academy', mode: 'hybrid', durationHours: 16, mandatory: true, active: true }, -45);
  const tr2 = add('trainingCourses', { title: 'DefenderGate v7 Zero-Trust Architecture', provider: 'Tech Defenders Internal Lab', mode: 'online', durationHours: 8, mandatory: false, active: true }, -35);
  add('trainingEnrollments', { employeeId: employeesList[3].id, courseId: tr1.id, status: 'completed', dueDate: isoDateOffset(-5), assignedBy: saPrimary.id }, -30);
  add('trainingEnrollments', { employeeId: employeesList[5].id, courseId: tr2.id, status: 'assigned', dueDate: isoDateOffset(14), assignedBy: serviceUser.id }, -10);

  /* =========================================================================
   * 12. PROJECTS, MILESTONES, WORK ORDERS, TIMESHEETS & EXPENSES
   * ========================================================================= */
  add('projectTemplates', {
    name: 'Enterprise NGFW & Zero-Trust Campus Rollout',
    description: 'Standard 4-phase firewall HA, switching, and SOC telemetry onboarding template.',
    defaultBudget: 650000,
    milestones: [
      { title: 'Architecture LLD Sign-off', offsetDays: 5, amount: 150000 },
      { title: 'Hardware Staging & Cutover', offsetDays: 18, amount: 350000 },
      { title: 'SOC Log Verification & UAT', offsetDays: 28, amount: 150000 }
    ],
    tasks: [
      { title: 'Capture current BGP & VLAN routing table', offsetDays: 3, plannedHours: 8, plannedCost: 12000, priority: 'high' },
      { title: 'Pre-stage HA DefenderGate appliances in lab', offsetDays: 10, plannedHours: 16, plannedCost: 24000, priority: 'high' },
      { title: 'Execute weekend firewall failover cutover', offsetDays: 18, plannedHours: 12, plannedCost: 28000, priority: 'urgent' }
    ],
    active: true, createdBy: prodUser.id
  }, -60);

  const proj1 = add('projects', { number: 'PRJ-2627-0001', name: 'Sabarmati Healthcare Zero-Trust Core Upgrade', customerId: customers[11].id, customerName: customers[11].name, status: 'active', budget: 1150000, startDate: isoDateOffset(-25), endDate: isoDateOffset(20), ownerId: saPrimary.id, salesOrderId: null, invoiceId: invoices[10].id, createdBy: saPrimary.id }, -25);
  const proj2 = add('projects', { number: 'PRJ-2627-0002', name: 'Deccan Cloud 24x7 SIEM & Vault Integration', customerId: customers[3].id, customerName: customers[3].name, status: 'active', budget: 890000, startDate: isoDateOffset(-14), endDate: isoDateOffset(30), ownerId: engUser.id, salesOrderId: salesOrders[2].id, invoiceId: invoices[11].id, createdBy: serviceUser.id }, -14);
  const proj3 = add('projects', { number: 'PRJ-2627-0003', name: 'Aarav Technologies Multi-Site NGFW Refresh', customerId: customers[0].id, customerName: customers[0].name, status: 'completed', budget: 540000, startDate: isoDateOffset(-60), endDate: isoDateOffset(-15), ownerId: engUser.id, salesOrderId: salesOrders[0].id, invoiceId: invoices[7].id, createdBy: salesUser.id }, -60);

  add('projectMilestones', { projectId: proj1.id, title: 'Hospital Radiology & ICU VLAN Isolation', dueDate: isoDateOffset(-5), amount: 450000, status: 'completed', ownerId: engUser.id }, -25);
  add('projectMilestones', { projectId: proj1.id, title: 'Core HA Firewall Cutover & UAT', dueDate: isoDateOffset(10), amount: 700000, status: 'in_progress', ownerId: saPrimary.id }, -25);
  add('projectMilestones', { projectId: proj2.id, title: 'Kubernetes Audit Log Forwarder Deployment', dueDate: isoDateOffset(8), amount: 420000, status: 'in_progress', ownerId: engUser.id }, -14);

  const wo1 = add('workOrders', { projectId: proj1.id, number: 'WO-2627-0001', title: 'Migrate core PACS switches to isolated security zone', status: 'completed', assignedTo: engUser.id, parentWorkOrderId: null, dependencyIds: [], priority: 'high', dueDate: isoDateOffset(-6), plannedHours: 18, plannedCost: 32000, createdBy: saPrimary.id }, -20);
  const wo2 = add('workOrders', { projectId: proj1.id, number: 'WO-2627-0002', title: 'Configure DefenderGate 600F IPS signatures & SSL inspection', status: 'in_progress', assignedTo: engUser.id, parentWorkOrderId: null, dependencyIds: [wo1.id], priority: 'urgent', dueDate: isoDateOffset(4), plannedHours: 14, plannedCost: 25000, createdBy: saPrimary.id }, -10);
  add('workOrders', { projectId: proj2.id, number: 'WO-2627-0003', title: 'Tune SIEM correlation alerts for IAM privilege escalation', status: 'open', assignedTo: serviceUser.id, parentWorkOrderId: null, dependencyIds: [], priority: 'high', dueDate: isoDateOffset(7), plannedHours: 12, plannedCost: 19500, createdBy: serviceUser.id }, -5);

  add('projectExpenses', { projectId: proj1.id, description: 'Armored OM4 fiber patch cords & transit travel (Surat)', amount: 18400, category: 'materials', expenseDate: isoDateOffset(-8), billable: true, createdBy: engUser.id }, -8);
  add('timesheets', { projectId: proj1.id, workOrderId: wo1.id, userId: engUser.id, workDate: isoDateOffset(-7), hours: 6.5, rate: 1800, note: 'On-site VLAN policy cutover in Surat', status: 'approved' }, -7);
  add('timesheets', { projectId: proj1.id, workOrderId: wo2.id, userId: engUser.id, workDate: isoDateOffset(-1), hours: 4.5, rate: 1800, note: 'IPS rule baseline & latency profiling', status: 'submitted' }, -1);
  add('timesheets', { projectId: proj2.id, workOrderId: null, userId: serviceUser.id, workDate: isoDateOffset(-2), hours: 5.0, rate: 2200, note: 'SIEM dashboard correlation workshop', status: 'submitted' }, -2);
  add('mentions', { userId: saPrimary.id, authorId: engUser.id, entityType: 'project', entityId: proj1.id, message: 'Ready for weekend firewall failover window review at Sabarmati Healthcare.', status: 'unread' }, -1);

  /* =========================================================================
   * 13. REPORTS, COMMUNICATION, AUTOMATION, DATA IMPORT, GOVERNANCE, AI, BACKUPS
   * ========================================================================= */
  add('customReports', { name: 'Monthly GST Outward & Overdue Aging', dataset: 'invoices', columns: ['number', 'customerName', 'date', 'dueDate', 'status', 'grandTotal'], filters: [], groupBy: 'status', schedule: 'monthly', createdBy: accountsUser.id }, -15);
  add('customReports', { name: 'Enterprise Deal Pipeline by Stage', dataset: 'deals', columns: ['title', 'customerName', 'stage', 'value', 'probability'], filters: [], groupBy: 'stage', schedule: 'weekly', createdBy: salesUser.id }, -12);
  add('savedReports', { name: 'Q4 Executive Revenue & AMC Snapshot', type: 'executive', parameters: { period: curPeriod }, generatedByAutomation: false }, -5);
  const rs1 = add('reportSchedules', { name: 'Weekly Collections & Overdue Summary', reportType: 'receivables', frequency: 'weekly', recipient: accountsUser.email, format: 'pdf', active: true, lastRunAt: isoTimeOffset(-3, 8, 0), createdBy: accountsUser.id }, -30);
  add('reportRuns', { scheduleId: rs1.id, name: rs1.name, status: 'generated', recipient: rs1.recipient, format: 'pdf', generatedAt: isoTimeOffset(-3, 8, 0) }, -3);

  const tplInv = add('emailTemplates', { name: 'GST Invoice Dispatch Notice', type: 'transactional', subject: 'Tax Invoice {{invoice_number}} from Tech Defenders', body: 'Hello {{customer_name}},\n\nPlease find attached Tax Invoice {{invoice_number}} dated {{invoice_date}} for {{invoice_total}}.\n\nWarm regards,\nTech Defenders Billing Desk', active: true, approvalStatus: 'approved', createdBy: saPrimary.id }, -45);
  const tplAmc = add('emailTemplates', { name: 'AMC Contract Renewal Reminder (30 Days)', type: 'marketing', subject: 'Upcoming SLA & AMC Renewal for {{customer_name}}', body: 'Dear Team,\n\nYour annual hardware and security support contract renews on {{renewal_date}}. Reply to confirm seamless continuity.', active: true, approvalStatus: 'approved', createdBy: salesUser.id }, -40);
  add('templateApprovals', { templateId: tplAmc.id, decision: 'approved', note: 'Approved for Q4 enterprise renewals', decidedBy: saPrimary.id, decidedAt: isoTimeOffset(-39, 12, 0) }, -39);

  add('communicationSegments', { name: 'Gujarat & Maharashtra Enterprise Clients', channel: 'email', criteria: { stateCode: '24', customerHealth: 'good' }, active: true }, -30);
  add('communicationConsents', { customerId: customers[0].id, customerName: customers[0].name, channel: 'email', status: 'opted_in', source: 'msa_onboarding', recordedAt: isoTimeOffset(-60, 10, 0), recordedBy: salesUser.id }, -60);
  add('communicationConsents', { customerId: customers[3].id, customerName: customers[3].name, channel: 'whatsapp', status: 'opted_in', source: 'portal', recordedAt: isoTimeOffset(-45, 11, 0), recordedBy: serviceUser.id }, -45);

  const cmp1 = add('emailCampaigns', { number: 'EMC-2627-0001', name: 'Q4 Zero-Trust & SEBI Compliance Briefing', type: 'marketing', templateId: tplAmc.id, subject: 'CSCRF Compliance & Zero-Trust Checklist 2026', total: 12, queued: 12, sent: 12, failed: 0, skipped: 0, status: 'completed', scheduledAt: isoTimeOffset(-10, 10, 0), sentAt: isoTimeOffset(-10, 10, 5), requestedBy: salesUser.id }, -10);
  add('emailQueue', { campaignId: cmp1.id, customerId: customers[0].id, to: customers[0].email, recipientName: customers[0].name, status: 'sent', attempts: 1, maxAttempts: 3, sentAt: isoTimeOffset(-10, 10, 1), idempotencyKey: 'cmp1-cust0' }, -10);
  add('emailQueue', { campaignId: cmp1.id, customerId: customers[3].id, to: customers[3].email, recipientName: customers[3].name, status: 'sent', attempts: 1, maxAttempts: 3, sentAt: isoTimeOffset(-10, 10, 2), idempotencyKey: 'cmp1-cust3' }, -10);
  add('messageDeliveries', { channel: 'email', idempotencyKey: 'demo-msg-1', recipient: customers[0].email, reference: invoices[7].number, status: 'delivered', provider: 'smtp', providerId: 'msg-td-881', requestedBy: accountsUser.id, attemptCount: 1, acceptedAt: isoTimeOffset(-10, 10, 1) }, -10);
  add('messageDeliveries', { channel: 'whatsapp', idempotencyKey: 'demo-msg-2', recipient: customers[1].phone, reference: invoices[8].number, status: 'read', provider: 'meta_cloud', providerId: 'wamid-td-442', requestedBy: salesUser.id, attemptCount: 1, acceptedAt: isoTimeOffset(-6, 14, 0) }, -6);
  add('communicationLogs', { customerId: customers[0].id, channel: 'email', messageType: 'invoice', relatedInvoiceId: invoices[7].id, status: 'delivered', initiatedBy: accountsUser.id, campaignId: cmp1.id, mode: 'smtp', subject: `Tax Invoice ${invoices[7].number}` }, -10);
  add('communicationLogs', { customerId: customers[1].id, channel: 'whatsapp', messageType: 'payment_reminder', relatedInvoiceId: invoices[2].id, status: 'read', initiatedBy: accountsUser.id, mode: 'official_api', subject: 'Invoice confirmation' }, -6);

  // Automation Rules (v2 for Automation Builder + legacy rules for Admin/Ops)
  const autoRule1 = add('automationRules', {
    name: 'Overdue Invoice Automated Follow-Up Reminder',
    description: 'Queues a collection task and notifies Finance when an invoice passes due date.',
    trigger: 'invoice_overdue', triggerConfig: {},
    conditions: [{ field: 'balanceDue', operator: 'gt', value: '10000' }],
    actions: [{ type: 'create_task', taskType: 'followup', title: 'Collect overdue balance on {{invoice_number}}', message: 'Follow up with {{customer_name}} on overdue invoice {{invoice_number}}.', priority: 'high', dueInDays: 1, userId: accountsUser.id }],
    delayMinutes: 0, schedule: 'every_15_minutes', enabled: true, engineVersion: 2,
    lastEvaluatedAt: isoTimeOffset(-1, 9, 0), lastMatched: 3, lastQueued: 1, createdBy: saPrimary.id
  }, -30);

  const autoRule2 = add('automationRules', {
    name: 'Low Stock Replenishment Escalation',
    description: 'Alerts Store & Purchase managers immediately when hardware stock drops below minStock.',
    trigger: 'low_stock', triggerConfig: {},
    conditions: [],
    actions: [{ type: 'notify_user', title: 'Low Stock Replenishment Needed', message: 'Product reached below minimum safety stock.', tone: 'warning', userId: purchaseUser.id }],
    delayMinutes: 0, schedule: 'every_15_minutes', enabled: true, engineVersion: 2,
    lastEvaluatedAt: isoTimeOffset(-1, 9, 0), lastMatched: 3, lastQueued: 1, createdBy: saPrimary.id
  }, -25);

  add('automationRules', { name: 'Daily Overdue Invoice Digest', type: 'overdue_invoice_alert', active: true, schedule: 'daily', config: { minDaysOverdue: 7 }, lastRunAt: isoTimeOffset(-1, 8, 0) }, -30);
  add('automationExecutions', { ruleId: autoRule1.id, trigger: 'invoice_overdue', recordId: invoices[3].id, idempotencyKey: 'exec-demo-1', status: 'completed', scheduledAt: isoTimeOffset(-1, 9, 0), startedAt: isoTimeOffset(-1, 9, 1), completedAt: isoTimeOffset(-1, 9, 2), attempts: 1, maxAttempts: 3, results: [{ type: 'create_task', status: 'completed' }], initiatedBy: saPrimary.id }, -1);
  add('automationExecutions', { ruleId: autoRule2.id, trigger: 'low_stock', recordId: prodBySku('TD-SIEM-NODE').id, idempotencyKey: 'exec-demo-2', status: 'completed', scheduledAt: isoTimeOffset(-1, 9, 0), startedAt: isoTimeOffset(-1, 9, 1), completedAt: isoTimeOffset(-1, 9, 2), attempts: 1, maxAttempts: 3, results: [{ type: 'notify_user', status: 'completed' }], initiatedBy: saPrimary.id }, -1);

  add('automationRules', {
    name: '90-Day Pre-Expiry AMC Renewal Sequence',
    description: 'Creates a follow-up task and notifies Sales when an AMC contract nears renewal.',
    trigger: 'amc_expiring', triggerConfig: { daysBefore: 30 },
    conditions: [],
    actions: [{ type: 'create_task', taskType: 'followup', title: 'Prepare AMC Renewal Proposal for {{customer_name}}', priority: 'high', dueInDays: 3, userId: salesUser.id }],
    delayMinutes: 0, schedule: 'daily', enabled: true, engineVersion: 2,
    lastEvaluatedAt: isoTimeOffset(-1, 9, 0), lastMatched: 1, lastQueued: 1, createdBy: serviceUser.id
  }, -18);

  // Data Imports & Document Governance
  add('importJobs', {
    number: nextNumber(org.id, 'importJob'), userId: saPrimary.id, filename: 'legacy-enterprise-customers-2026.csv',
    fileSize: 48290, mimeType: 'text/csv', status: 'completed', sourceHash: sha('imp1'),
    confirmedAt: isoTimeOffset(-18, 15, 0),
    summary: { files: 1, documents: 0, records: 42, valid: 42, warnings: 1, errors: 0, duplicates: 0, categories: [{ entity: 'customers', label: 'Customers', detected: 42, valid: 42, warnings: 1, errors: 0, duplicates: 0 }] }
  }, -18);
  add('importJobs', {
    number: nextNumber(org.id, 'importJob'), userId: purchaseUser.id, filename: 'vendor-sku-price-update-dec.xlsx',
    fileSize: 21450, mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', status: 'ready', sourceHash: sha('imp2'),
    summary: { files: 1, documents: 0, records: 18, valid: 18, warnings: 0, errors: 0, duplicates: 2, categories: [{ entity: 'products', label: 'Products', detected: 18, valid: 18, warnings: 0, errors: 0, duplicates: 2 }] }
  }, -2);

  const fldMSA = add('documentFolders', { name: 'Master Service Agreements (MSA)', parentId: null, createdBy: saPrimary.id }, -50);
  const fldVapt = add('documentFolders', { name: 'Signed VAPT Attestations & Certificates', parentId: null, createdBy: serviceUser.id }, -45);
  const cd1 = add('clientDocuments', { title: 'Aarav Technologies — Signed Annual MSA & NDA.pdf', filename: 'Aarav_MSA_2026.pdf', category: 'contracts', clientName: customers[0].name, customerId: customers[0].id, mimeType: 'application/pdf', sizeBytes: 425100, uploadedBy: saPrimary.id }, -30);
  const cd2 = add('clientDocuments', { title: 'Sabarmati Healthcare — ISO/Network Audit Certificate.pdf', filename: 'Sabarmati_Audit_Cert.pdf', category: 'compliance', clientName: customers[11].name, customerId: customers[11].id, mimeType: 'application/pdf', sizeBytes: 312400, uploadedBy: serviceUser.id }, -12);
  add('documentGovernance', { scope: 'client', documentId: cd1.id, folderId: fldMSA.id, tags: ['msa', 'nda', 'signed'], expiryDate: isoDateOffset(25), approvalStatus: 'approved', version: 2, updatedBy: saPrimary.id }, -30);
  add('documentGovernance', { scope: 'client', documentId: cd2.id, folderId: fldVapt.id, tags: ['vapt', 'healthcare', 'certificate'], expiryDate: isoDateOffset(320), approvalStatus: 'pending', version: 1, updatedBy: serviceUser.id }, -12);

  add('attachments', { module: 'customers', recordId: customers[0].id, recordLabel: customers[0].name, safeName: 'Aarav_MSA_2026.pdf', originalName: 'Aarav_MSA_2026.pdf', mimeType: 'application/pdf', sizeBytes: 425100, uploadedBy: saPrimary.id, uploadedByName: saPrimary.name, description: 'Signed Annual MSA & NDA' }, -12);
  add('attachments', { module: 'invoices', recordId: invoices[10].id, recordLabel: invoices[10].number, safeName: 'Sabarmati_PO_Signoff.pdf', originalName: 'Sabarmati_PO_Signoff.pdf', mimeType: 'application/pdf', sizeBytes: 312400, uploadedBy: serviceUser.id, uploadedByName: serviceUser.name, description: 'Customer acceptance & ISO attestation' }, -5);

  add('activities', { entityType: 'deal', entityId: deals[0].id, type: 'stage', text: 'Advanced Aarav HA Firewall deal to Negotiation after POC validation.', userId: salesUser.id }, -3);
  add('activities', { entityType: 'invoice', entityId: invoices[10].id, type: 'payment', text: `Collected full settlement on ${invoices[10].number} from Sabarmati Healthcare.`, userId: accountsUser.id }, -4);
  add('activities', { entityType: 'ticket', entityId: tickets[0].id, type: 'status', text: 'Dispatched Mumbai engineer with spare SFP+ optics.', userId: serviceUser.id }, -1);

  // Approvals, Hosting, API Keys, Webhooks, AI Command, Backups, Notifications
  const wfPo = add('approvalWorkflows', { name: 'High-Value Purchase Order Approval (> INR 1,00,000)', entityType: 'purchase_order', approverRole: 'admin', minimumAmount: 100000, active: true, timeoutHours: 24, steps: [{ order: 1, approverRole: 'admin', minimumAmount: 100000 }] }, -60);
  add('approvalWorkflows', { name: 'Special B2B Credit Limit Override', entityType: 'sales_order', approverRole: 'super_admin', minimumAmount: 500000, active: true, timeoutHours: 12, steps: [{ order: 1, approverRole: 'super_admin', minimumAmount: 500000 }] }, -50);
  add('approvalRequests', { number: nextNumber(org.id, 'approval'), workflowId: wfPo.id, entityType: 'purchase_order', entityId: purchaseOrders[3].id, entityNumber: purchaseOrders[3].number, amount: purchaseOrders[3].total, requestedBy: purchaseUser.id, approverRole: 'admin', currentStep: 1, totalSteps: 1, status: 'pending', decisions: [], comments: [], attachments: [], dueAt: isoTimeOffset(1, 18, 0) }, -1);

  add('hostingRecords', { name: 'techdefenders.in', type: 'domain', provider: 'Cloudflare Registrar', registrar: 'Cloudflare', customerId: null, startDate: isoDateOffset(-340), expiryDate: isoDateOffset(25), autoRenew: true, cost: 2400, currency: 'INR', status: 'expiring', notes: 'Primary corporate & customer portal root domain', createdBy: saPrimary.id }, -60);
  add('hostingRecords', { name: 'Wildcard SSL *.deccancloud.in', type: 'ssl', provider: 'DigiCert Enterprise CA', registrar: 'DigiCert', customerId: customers[3].id, startDate: isoDateOffset(-120), expiryDate: isoDateOffset(245), autoRenew: true, cost: 28500, currency: 'INR', status: 'active', notes: 'Managed EV/OV wildcard cert under SOC retainer', createdBy: serviceUser.id }, -45);
  add('hostingRecords', { name: 'soc-mumbai-cluster.techdefenders.in', type: 'hosting', provider: 'AWS ap-south-1 (Mumbai)', registrar: 'AWS India', customerId: customers[1].id, startDate: isoDateOffset(-90), expiryDate: isoDateOffset(275), autoRenew: true, cost: 192000, currency: 'INR', status: 'active', notes: 'Dedicated SIEM & log archival node cluster', createdBy: saPrimary.id }, -30);

  add('apiKeys', { name: 'SIEM Telemetry Connector (Read/Webhook)', prefix: 'tdos_siem01', keyHash: sha('demo-key-siem-placeholder'), scopes: ['read', 'webhook'], status: 'active', lastUsedAt: isoTimeOffset(0, 6, 30), createdBy: saPrimary.id }, -40);
  add('apiWebhooks', { name: 'SOC Incident Slack/PagerDuty Bridge', url: 'https://hooks.techdefenders.in/v1/soc-events', events: ['ticket.created', 'ticket.escalated', 'vapt.finding.critical'], secretHash: sha('demo-hook-secret'), status: 'active', successCount: 142, failureCount: 1, createdBy: saPrimary.id }, -40);

  add('aiConversations', { userId: saPrimary.id, question: 'Summarize overdue receivables and urgent inventory risks this week', answer: 'Revenue stands active across 14 enterprise invoices with 4 overdue accounts led by Narmada Precision and Bengaluru Robotics; 3 critical appliances (SIEM Sensor, PAM Vault, 10G Bypass Card) are below reorder threshold.', modules: ['sales', 'inventory', 'service'], mode: 'deterministic_business_summary' }, -1);
  add('aiActionRequests', { requestedBy: saPrimary.id, module: 'inventory', title: 'Generate Purchase Order for 6 SIEM Log Collector Sensors', detail: 'Stock dropped to 2 units against minimum threshold of 4.', status: 'pending_approval' }, -1);
  add('aiActionRequests', { requestedBy: saPrimary.id, module: 'sales', title: 'Escalate Overdue Follow-up on Narmada Precision (52 Days)', detail: 'Create high-priority collection task for Account Owner.', status: 'approved', decisionNote: 'Approved for Friday settlement call', decidedBy: saPrimary.id, decidedAt: isoTimeOffset(-1, 14, 0) }, -2);

  add('backupPolicies', { enabled: true, frequency: 'daily', time: '23:00', keepDaily: 14, keepWeekly: 4, keepMonthly: 12, updatedBy: saPrimary.id, updatedAt: isoTimeOffset(-15, 10, 0) }, -30);
  const snap1 = add('backupSnapshots', { filename: `tdos-encrypted-${isoDateOffset(-1)}.enc.zip`, sha256: sha('snap1').slice(0, 64), sizeBytes: 8421500, status: 'verified', storage: 'local_encrypted', lastVerifiedAt: isoTimeOffset(0, 2, 15), createdBy: saPrimary.id }, -1);
  const snap2 = add('backupSnapshots', { filename: `tdos-encrypted-${isoDateOffset(-2)}.enc.zip`, sha256: sha('snap2').slice(0, 64), sizeBytes: 8394200, status: 'verified', storage: 'local_encrypted', lastVerifiedAt: isoTimeOffset(-1, 2, 15), createdBy: saPrimary.id }, -2);
  add('backupAgentHeartbeats', { status: 'success', fileName: snap1.filename, sizeBytes: snap1.sizeBytes, error: '' }, 0);
  add('disasterRecoveryLogs', { snapshotId: snap1.id, type: 'sandbox_restore_test', status: 'passed', result: { collectionsVerified: 48, integrity: 'SHA-256 OK' }, testedBy: saPrimary.id }, 0);

  // Notifications across all active users
  const notifItems = [
    { title: 'Critical VAPT finding logged', body: 'IDOR on Indus FinServe /api/v2/accounts export requires immediate patch verification.', type: 'danger', category: 'general', link: '#/service/vapt', userId: saPrimary.id },
    { title: 'Approval awaiting decision', body: `${purchaseOrders[3].number} for Savex Cyber Technologies requires admin review.`, type: 'warning', category: 'general', link: '#/admin/approvals', userId: saPrimary.id },
    { title: 'Low stock alert · 3 SKUs', body: 'SIEM Sensor, PAM Vault & 10G Bypass Card fell below minimum stock threshold.', type: 'warning', category: 'lowStock', link: '#/inventory/summary', userId: null },
    { title: 'AMC expiring within 30 days', body: 'Kaveri Infra & Logistics NOC contract expires in 20 days. Renewal quote ready.', type: 'info', category: 'amcExpiring', link: '#/service/amc', userId: null },
    { title: 'Overdue customer payment', body: `Narmada Precision (${invoices[3].number}) is 52 days past due date.`, type: 'danger', category: 'overdueInvoice', link: '#/crm/late-payments', userId: null }
  ];
  notifItems.forEach((n, i) => add('notifications', { ...n, read: i >= 4, readBy: i >= 4 ? [saPrimary.id] : [] }, -i));

  await store.flush();
  return { seeded: true, demoTag: DEMO_TAG, counts, totalInserted: Object.values(counts).reduce((a, b) => a + b, 0) };
}

if (require.main === module) {
  const reset = process.argv.includes('--reset');
  runDemoSeed({ reset })
    .then(res => {
      console.log(JSON.stringify(res, null, 2));
      process.exit(0);
    })
    .catch(err => {
      console.error('Demo seed failed:', err);
      process.exit(1);
    });
}

module.exports = { runDemoSeed };
