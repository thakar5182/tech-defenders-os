# Tech Defenders One - Existing Module Map

## Overview

This map documents all existing applications and modules in the Tech Defenders OS v4.6.0 codebase, identifying what is implemented, what framework exists, and what needs to be built for Tech Defenders One.

### Core Platform Modules (Already Implemented)

### 1. Dashboard
- **Route**: `/api/dashboard`
- **Files**: `src/routes/dashboard.js`, `src/util.js`
- **Status**: Fully implemented with KPIs, global search, notification centre
- **Dependencies**: crm, sales, purchase, inventory, service, finance, hr, projects, operations, reports, communication, automation, dataImport, admin
- **Widget Allowlist**: ROLE_WIDGET_ALLOWLIST in util.js
- **Database Collections**: leads, deals, invoices, products, tickets, activities


### 2. CRM
- **Route**: `/api/crm`
- **Files**: `src/routes/crm.js`, `src/util.js`
- **Status**: Partially implemented (leads, customers, contacts, deals, tasks, meetings)
- **Submodules**: crm/leads, crm/customers, crm/contacts, crm/deals, crm/tasks, crm/meetings, crm/daily-work, crm/late-payments
- **Database Collections**: leads, customers, customerContacts, customerAddresses, deals, tasks, activities, meetings, notes
- **Features**: Lead scoring, assignment rules, territory management, custom fields/layouts

### 3. Sales
- **Route**: `/api/sales`
- **Files**: `src/routes/sales.js`
- **Status**: Implemented (quotations, orders, invoices, receipts, credit notes)

### 4. Purchase/Procurement
- **Route**: `/api/purchase`
- **Files**: `src/routes/purchase.js`, `src/routes/purchase-controls.js`
- **Status**: Implemented (requisitions, RFQs, POs, GRNs, suppliers)

### 5. Inventory
- **Route**: `/api/inventory`
- **Files**: `src/routes/inventory.js`, `src/routes/inventory-controls.js`
- **Status**: Implemented (products, stock ledger, variants, warehouses)

### 6. Finance/Books
- **Route**: `/api/finance`
- **Files**: `src/routes/finance.js`, `src/routes/finance-controls.js`, `src/routes/finance-production.js`
- **Status**: Implemented (chart of accounts, journals, expenses, banking, P&L)

### 7. Invoice
- **Route**: Part of `/api/sales`
- **Status**: Implemented (estimates, invoices, recurring invoices, credit/debit notes, PDF generation)
- **Features**: GST-compliant PDF generation, payment tracking, overdue reminders, partial payments

### 9. Projects
- **Route**: `/api/projects`
- **Files**: `src/routes/projects.js`
- **Status**: Implemented (project board, task integration)

### 11. Admin Center
- **Route**: `/api/admin`
- **Files**: `src/routes/admin.js`, `src/routes/enterprise-controls.js`
- **Status**: Implemented (users, roles, permissions, organization management)

### 13. Communications
- **Files**: `src/services/communications.js`, `src/services/email-service.js`
- **Status**: Implemented (email sending, WhatsApp, notifications, templates)
- **Integration**: Brevo API key configured, email templates, campaign management

### 14. Automation
- **Route**: `/api/advanced` (v3), `src/services/automation-engine.js`
- **Files**: `src/services/automation-engine.js`
- **Status**: Implemented (workflow execution, job queue, scheduled automations)
- **Features**: Job queue system, scheduled automations, system maintenance workflows

### 15. Data Import
- **Files**: `src/services/imports.js`
- **Route**: Integrated throughout
- **Status**: Implemented (secure import with mapping and validation)
- **Features**: Data mapping, validation, error handling, GST-compliant imports

- **Features**: User management, role management, permission assignment, app access, subscription entitlements, audit logs, system configuration

### 12. Reports
- **Route**: `/api/reports`
- **Files**: `src/routes/reports.js`, `src/routes/report-controls.js`
- **Status**: Implemented (sales, receivables, stock, service reports)
- **Submodules**: reports/builder, reports/command, reports/sales, reports/receivables, reports/stock, reports/funnel, reports/service

- **Features**: Project portfolio, tasks, milestones, time tracking, budgets, expenses, client collaboration

### 10. Mail
- **Route**: `/api/mail`
- **Status**: Partially implemented (email accounts, inbox, Brevo integration)
- **Features**: Email accounts, inbox, sent, drafts, folders, search, templates, shared mailboxes
- **Integration**: Brevo API configured


### 8. HR/People
- **Route**: `/api/hr` (partial), `src/routes/p0-operations.js` (attendance/shifts)
- **Status**: Partially implemented (employees, attendance, leave requests, salary structures)
- **Submodules**: employees, leaveRequests, shifts, salaryComponents, payrollRuns, payslips, departments, designations, holidays
- **Database Collections**: employees, leaveRequests, departments, designations, holidays, attendanceRecords, salaryStructures, salaryComponents, payrollRuns, payslips

- **Submodules**: finance/accounts, finance/journals, finance/expenses, finance/banking, finance/petty-cash, finance/cost-centers, finance/gst-dashboard, finance/pnl, finance/ledgers
- **Database Collections**: accounts, journals, expenses, bankAccounts, bankTransactions, bankReconciliations, costCenters, pettyCashTransactions, chequeRegisters
- **Features**: GST calculations (intra/inter state), bank reconciliation, financial reports, multi-currency support

- **Submodules**: inventory/products, inventory/summary, inventory/ledger, inventory/reservations, inventory/price-lists, inventory/assets, inventory/damage-loss, inventory/warehouse-operations
- **Database Collections**: products, productCategories, warehouses, stockLedger, stockReservations, stockIncidents, inventoryLots, inventorySerials, qualityInspections, ncrRecords, stockHolds, reorderRecommendations
- **Features**: Batch tracking, serial numbers, barcode, stock valuation, reorder rules

- **Submodules**: purchase/requisitions, purchase/rfqs, purchase/orders, purchase/grns, purchase/suppliers, purchase/billing, purchase/matching
- **Database Collections**: purchaseRequests, purchaseOrders, grns, vendorInvoices, purchaseReturns, supplierComparisons
- **Features**: 3-way match (PO → GRN → Invoice), vendor comparison, landed cost allocation

- **Submodules**: sales/quotations, sales/orders, sales/invoices, sales/receipts, sales/credit-notes, sales/visits, sales/dispatches, sales/collections, sales/b2b-commerce
- **Database Collections**: quotations, salesOrders, invoices, receipts, creditNotes, payments
- **Features**: Price books, product catalog, discount rules, delivery tracking, sales performance

