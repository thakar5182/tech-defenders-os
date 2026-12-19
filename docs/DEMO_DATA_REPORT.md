# TECH DEFENDERS ONE — Demo Data Report

**Seeder Script:** `db/demo-seed.js`  
**Tag:** `td1_demo_v1` (`isDemo: true`)

## Seeded Collections
- **Customers:** 15 Indian B2B enterprises with valid-format GSTINs, cities, states, and state codes.
- **Leads:** 22 enterprise leads across multiple statuses (`new`, `contacted`, `qualified`, `proposal`, `won`, `lost`) and sources.
- **Products:** 20 cybersecurity, networking, cloud, and AMC products in INR with 18% GST.
- **Warehouses & Suppliers:** 2 warehouses (`Ahmedabad Central Hub`, `Mumbai West Depot`) and 5 Indian IT distributors.
- **Sales & Finance:** 15 quotations, 12 sales orders, 15 invoices (`paid`, `pending`, `overdue`).

## Safe Reset
Run `node db/demo-seed.js --reset` to clear only `demoTag: 'td1_demo_v1'` records and re-seed without touching real user data.
