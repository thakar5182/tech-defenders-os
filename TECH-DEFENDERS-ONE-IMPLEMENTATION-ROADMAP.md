# Tech Defenders One - Implementation Roadmap

## Release 1 — PRODUCT FOUNDATION

### Branding migration to Tech Defenders One.
- Complete branding audit across entire project
- Replace old product titles (Tech Defenders OS, TD OS, TD Operating System, TD OS) with "Tech Defenders One"
- Update browser tab titles, favicon, application icons
- Update login page, dashboard, sidebar, top navigation
- Update loading screens, error screens
- Update PDF invoices, reports, exported documents
- Update notification templates, user onboarding
- Update customer portal, super admin panel
- Update public website, SEO metadata
- Update documentation, PWA manifest
- Update mobile application branding, print layouts

### Central application registry.
- Build centralized application registry with unique IDs
- Each app must have: Unique ID, Display name, Icon, Description, Category, Version, Routes, Required permissions, Subscription entitlement, Dependencies, Status, Configuration
- Registry must power: App launcher, Navigation, Search, Super Admin app management, Subscription entitlements, Role permissions, Organization workspaces
- Only installed and authorized applications should appear for the user
- An app must not be marked active merely because its icon exists
- Use real implementation status: Available, Beta, Coming Soon, Disabled, Maintenance

### Duplicate application detection.
- Zero duplicate application policy enforcement
- Never create two applications that perform the same primary business function
- If a feature overlaps with an existing application, extend the existing application or make it a shared service
- Maintain centralized application registry with unique IDs

### Shared design system.
- Modern enterprise interface
- Consistent design language across all applications
- Light mode and Dark mode
- Responsive desktop and mobile
- Accessible forms, interactive charts, advanced data tables
- Professional icons, consistent typography
- Keyboard navigation support

### Unified app launcher.
- App launcher powered by central application registry
- Favorites, Recent apps, Pinned apps
- Department workspaces, Organization switcher
- Universal command palette, Quick-create actions

### Organization management.
- Organization creation, rename, restructure
- User management per organization
### Release 2 — COMPLETE CRM AND SALES

- TD CRM (full features: pipelines, modules, fields, layouts, views, scoring, assignment rules, territory management)
- TD Sales (quotations, estimates, sales orders, order approvals, price books, product catalog, discount rules, sales commissions, sales returns, delivery tracking)
- TD CPQ (configure, price, quote: product configuration, pricing rules, bundles, discounts, quote generation, approval workflows, contract-to-order)
- TD Bookings (appointment scheduling, staff availability, service calendars, booking pages, customer reservations, automated reminders, rescheduling, cancellation rules, calendar synchronization)
- TD Customer Portal (customer login, profile, quotes, orders, invoices, payments, support tickets, projects, shared documents, service history)
- Sales analytics (pipeline value, weighted forecast, receivables, customer exposure, low stock, service load, POs, collections due, sales trend, lead funnel)
- Groups and department structures
- Role-based access to organizations
### Release 3 — COMPLETE ERP AND FINANCE

- TD Books (complete accounting: chart of accounts, general ledger, journal entries, AR, AP, bank accounts, reconciliation, financial periods, trial balance, P&L, balance sheet, cash flow, financial statements, audit trail, multi-currency)
- TD Invoice (estimates, invoices, recurring invoices, credit notes, debit notes, templates, PDF generation, payment tracking, overdue reminders)
- TD Billing (subscription plans, billing cycles, trials, renewals, upgrades, downgrades, cancellation, proration, usage-based billing, customer subscriptions, dunning workflows)
- TD Expense (expense claims, receipt uploads, expense categories, approval workflows, reimbursements, travel expenses, corporate expenses, expense reports)
- TD Payments (payment collection, payment records, payment reconciliation, refund tracking, payment gateway integrations, webhook management, payment reports)
- TD Tax (tax configuration, tax rates, tax categories, tax calculations, tax reports, regional tax rules, tax audit history)
- TD Procurement (purchase requests, approvals, purchase orders, vendor quotations, vendor comparison, goods received, vendor invoices, purchase returns, procurement reports)
- TD Inventory (product catalog, variants, categories, stock levels, stock movements, stock adjustments, reorder rules, batch tracking, serial numbers, barcode, inventory valuation, stock reports)
### Release 4 — MARKETING AND COMMERCE

- TD Campaigns (email campaigns, campaign templates, audience segmentation, campaign scheduling, campaign analytics, unsubscribe management, consent tracking)
- TD Marketing Automation (visual journey builder, lead nurturing, conditional workflows, campaign triggers, customer segmentation, lead scoring, conversion tracking)
- TD Social (social media content calendar, post scheduling, campaign planning, content approvals, performance analytics, platform integrations)
- TD Forms (form builder, custom fields, conditional logic, file uploads, validation, submission management, public forms, CRM integration)
- TD Surveys (survey builder, question types, conditional questions, feedback collection, survey analytics, customer satisfaction scores)
- TD Website Studio (website management, landing pages, CMS, page builder, SEO controls, form integration, media library, publishing workflow)
- TD Commerce (product storefront, product catalog, cart, checkout, orders, coupons, shipping, inventory synchronization, customer accounts, e-commerce analytics)
- TD Visitor Intelligence (website visitor tracking, live chat, visitor activity, lead identification, chat assignment, chatbot integration, CRM conversion)
### Release 5 — HR AND WORKFORCE

- TD People (unified HR: employee directory, profiles, departments, designations, organization chart, attendance, leave management, shift management, employee documents, HR policies, self-service)
- TD Recruit (job openings, applicant tracking, candidate pipeline, interview scheduling, recruitment stages, candidate communication, hiring approvals)
- TD Payroll (salary structures, salary components, payroll runs, deductions, payslips, reimbursements, payroll approvals, payroll reports, jurisdiction-configurable calculations, tested payroll)
- TD Performance (performance reviews, KPIs, OKRs, employee feedback, appraisals, performance reports)
- TD Learning (training programs, learning paths, courses, assessments, certificates, training progress, employee development)
- TD Events (event management, registrations, tickets, attendee management, check-in, event schedules, event analytics)
- TD Warehouse (multiple warehouses, storage locations, bin management, warehouse transfers, receiving, picking, packing, dispatch, cycle counts, warehouse operations)
- TD Supply Chain (supplier management, procurement planning, purchase forecasting, supplier performance, supply chain visibility, delivery tracking, replenishment planning)
### Release 6 — PRODUCTIVITY AND COLLABORATION

- TD Projects (project portfolio, projects, tasks, subtasks, milestones, dependencies, Gantt charts, Kanban, workload management, time tracking, budgets, expenses, client collaboration)
- TD Sprints (agile boards, backlogs, sprint planning, story points, burndown charts, velocity, release planning, scrum reports)
- TD Tasks (personal tasks, team tasks, recurring tasks, reminders, priorities, assignments, due dates, task dependencies)
- TD Calendar (personal calendar, team calendar, events, meetings, bookings, reminders, calendar sharing, external calendar integrations)
- TD Notes (personal notes, shared notes, notebooks, tags, search, attachments, version history)
- TD WorkDrive (cloud file storage, shared folders, team folders, file previews, versioning, access permissions, sharing links, storage quotas, file audit history)
- TD Writer (rich text documents, templates, comments, collaborative editing, version history, document export, approval workflows)
- TD Sheet (spreadsheets, formulas, data tables, charts, import/export, collaborative editing)
- TD Show (presentations, slide templates, charts, media, presentations, export)
- TD Sign (document signing workflows, signature requests, signer verification, document status, signed document archive, audit trail)
- TD Cliq (one-to-one messaging, group conversations, team channels, file sharing, mentions, message search, notifications, presence status)
- TD Meeting (meeting scheduling, video conferencing integration, meeting links, attendance, calendar synchronization, meeting notes)
- TD TeamInbox (shared email inboxes, team assignment, conversation ownership, internal comments, collision detection, response tracking)
- TD Connect (organization announcements, team communities, discussions, internal posts, knowledge sharing, department spaces)
- TD Manufacturing (BOMs, work orders, production planning, raw materials, finished goods, production stages, quality checks, manufacturing costs, production reports)
- Organization switcher in UI

### Existing authentication preservation.
### Release 7 — SUPPORT AND IT

- TD Desk (advanced omnichannel helpdesk: tickets, departments, queues, assignment, SLA, escalations, customer history, customer satisfaction, ticket automation, support analytics)
- TD Knowledge (internal knowledge base, public help center, articles, categories, version history, search, feedback)
- TD Assist (remote support management: integrate with genuine secure remote support solution, no fake RDP)
- TD ITSM (incident management, problem management, change management, service requests, IT service catalog, SLA, IT workflows)
- TD Device Manager (device inventory, device assignment, device status, endpoint integrations, device compliance reporting)
- TD Security Center (access management, security events, audit logs, login history, session management, policy management, risk indicators, security incident tracking)
- TD Vault (secure team password vault: encrypted secrets, access policies, credential sharing, audit logs, secret rotation reminders)
- TD Asset Manager (fixed assets, asset assignment, depreciation configuration, maintenance, warranty tracking, asset disposal, asset lifecycle, asset audit)
- TD Field Service (service appointments, technician scheduling, work orders, customer locations, service history, parts consumption, field service reports)
- Email and password authentication preserved
- No Google login (configured as false in .env)
- No OTP login (for production)
- No public signup (OTP registration flow only)
- Super Admin-controlled user creation
- JWT tokens in httpOnly cookies

### Role and permission foundation.
- RBAC matrix with roles: super_admin, admin, sales_manager, sales_exec, purchase_manager, store_manager, production_manager, accountant, service_manager, engineer, employee, viewer
### Release 8 — ANALYTICS, DEVELOPER PLATFORM AND AI

- TD Analytics (custom dashboards, KPI builder, cross-application analytics, reports, scheduled reports, drill-down, data visualization, role-specific dashboards)
- TD DataPrep (data import, data cleaning, transformation, mapping, validation, duplicate detection, data quality reports)
- TD Data Warehouse (historical business data, reporting datasets, data pipelines, aggregation, analytics-ready storage, retention policies)
- TD Flow (visual workflow builder, application integrations, event triggers, conditions, actions, execution history, retry handling)
- TD Creator (low-code application builder: custom data models, custom forms, workflow rules, custom dashboards, app publishing, role permissions)
- TD RPA (process automation, scheduled jobs, browser automation, task orchestration, execution history, failure handling)
- TD Developer Hub (API documentation, API key management, OAuth integration, Webhooks, API logs, Rate limits, App integrations, Developer sandbox)
- TD App Marketplace (internal application marketplace: available apps, installed apps, app configuration, version information, approved third-party connectors, custom app installation)
- TD Admin Center (one centralized administration: organization management, user management, groups, roles, permissions, app access, subscription entitlements, usage limits, security policies, audit logs, system configuration)
- TD AI (unified AI assistant: business data questions, CRM summaries, sales insights, financial summaries, project summaries, task prioritization, report drafting, document summarization, search assistance, suggested actions)
- TD AI Studio (AI provider configuration, model selection, prompt management, AI workflows, tool configuration, usage monitoring, token limits, cost evaluation)
- TD Automate (centralized business automation: automation templates, trigger configuration, conditions, scheduled execution, cross-app actions, approval steps, execution logs, retry policies)
- Module-level permissions (crm:view, crm:create, etc.)
- Action-level permissions (create, edit, delete, approve, export)
- Record-level authorization
- App-level permissions (canUseApp function)

### Shared services.
- Identity service (users, organizations, authSessions)
### Release 9 — ENTERPRISE TESTING AND RELEASE READINESS

- End-to-end testing
- Integration testing
- Security audit
- Tenant isolation testing
- Performance testing
- Backup and restore verification
- Documentation
- Release candidate
- Production readiness review
- Organization service (branches, groups)
- User service (profiles, moduleAccess, dashboardWidgets)
- Permission service (can, canUseApp, effectiveAccess, canSeeDashboardWidget)
- Numbering sequences (QTN, SO, INV, etc.)
- Chart of accounts (GST engine)
- Audit logging (auditEvents with hash chain)
- Notification system (notifications collection)
- Global search foundation (permission-aware search)

### Application navigation.
- Route-based navigation per application
- Breadcrumbs, breadcrumb trail
- Sidebar navigation, top navigation
- Breadcrumb component, link component
- Protected routes, role-based route access

### Global search foundation.
- Three-character minimum search trigger
- Permission-aware search (canUseApp check)
- Organization-specific results (orgId filtering)
- Category grouping (Customer, Lead, Product, Quotation, Invoice, Vendor, Ticket)
- Filters by module/type
- Recent records, search history
- Keyboard shortcuts (/) focus

### Audit logging.
- Audit trail for all sensitive actions
- SHA-256 hash-chained audit events
- Entity type, entity ID, action, meta data
- Previous hash tracking