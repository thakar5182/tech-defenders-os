/* ============================================================
   Pages: Dashboard + CRM (Leads, Customers, Deals, Tasks)
   ============================================================ */
'use strict';

const Pages = window.Pages || {};

/* ================= DASHBOARD ================= */
Core.route('crm', async () => {
  const [summary, leads, customers, deals] = await Promise.all([
    Core.get('/dashboard/summary'),
    Core.get('/crm/leads'),
    Core.get('/crm/customers'),
    Core.get('/crm/deals')
  ]);
  const k = summary.kpis || {};
  const tasks = summary.dueTasksList || [];
  const funnel = summary.leadFunnel || {};
  const apps = Core.workspaceConfig('crm').items;
  const openLeads = (leads.leads || []).length;
  const customerCount = (customers.customers || customers || []).length || 0;
  const dealList = deals.deals || deals || [];
  document.getElementById('content').innerHTML = `
    <div class="workspace-overview">
      <div class="workspace-kpis">
        <div class="workspace-kpi"><span>Open leads</span><strong>${openLeads}</strong><small>live pipeline entries</small></div>
        <div class="workspace-kpi"><span>Customers</span><strong>${customerCount}</strong><small>active accounts</small></div>
        <div class="workspace-kpi"><span>Active deals</span><strong>${dealList.length}</strong><small>${Core.moneyShort(k.pipelineValue || 0)} value</small></div>
        <div class="workspace-kpi"><span>Due follow-ups</span><strong>${tasks.length}</strong><small>${funnel.converted || 0} converted</small></div>
      </div>
      <div class="workspace-grid">
        ${apps.map(item => `<a class="workspace-app-card" href="${item.path}"><span>${Core.navIcon(item.path)}</span><div><b>${Core.esc(item.label)}</b><small>Open CRM module</small></div></a>`).join('')}
      </div>
    </div>
  `;
});

function dashboardMetric(label, value, sub, tone, link) {
  const tag = link ? 'a' : 'div';
  const href = link ? ` href="${link}"` : '';
  return `<${tag}${href} class="command-metric ${tone || ''}">
    <span>${Core.esc(label)}</span><strong>${value}</strong><small>${Core.esc(sub || '')}</small>
  </${tag}>`;
}

Core.route('dashboard', async () => {
  stopDashboardWorldClocks();
  const period = sessionStorage.getItem('td-dash-period') || 'month';
  const d = await Core.get('/dashboard/summary?period=' + encodeURIComponent(period));
  const k = d.kpis;
  const extra = d.extra || {};
  const periodLabels = { month: 'Collected · this month', quarter: 'Collected · this quarter', year: 'Collected · this year', custom: 'Collected · period' };
  const widgets = d.widgets || {};
  const trendRows = d.salesTrend.map(t => ({ ...t, fmt: Core.moneyShort(t.total) }));
  const maxFunnel = Math.max(...Object.values(d.leadFunnel), 1);
  const maxTrend = Math.max(...trendRows.map(row => Number(row.total) || 0), 1);
  const visibleWidgetCount = Object.values(widgets).filter(Boolean).length;
  const firstName = Core.state.user.name.split(' ')[0];
  const dateLabel = new Intl.DateTimeFormat('en-IN', { weekday: 'long', month: 'long', day: 'numeric' }).format(new Date());
  const totalTrend = trendRows.reduce((sum, r) => sum + (Number(r.total) || 0), 0);
  const totalFunnel = Object.values(d.leadFunnel || {}).reduce((s, v) => s + (Number(v) || 0), 0);
  const stockLow = Number(k.lowStockCount || 0);
  const activeBarIdx = Math.max(0, trendRows.length - 1);

  document.getElementById('content').innerHTML = `
    <div class="command-center mercio-dashboard">
      <section class="phead">
        <div class="phead-copy">
          <div class="phead__eyebrow">${dateLabel}</div>
          <h1>Good ${greeting()}, ${Core.esc(firstName)}</h1>
          <p>${k.openLeads ?? 0} open leads &middot; ${Core.moneyShort(k.pipelineValue || 0)} pipeline &middot; ${stockLow} low stock</p>
        </div>
        <div class="phead-actions">
          <select id="dash-period" class="input-sm" aria-label="Dashboard period" onchange="sessionStorage.setItem('td-dash-period',this.value);Core.render()">
            ${['month', 'quarter', 'year'].map(p => `<option value="${p}" ${period === p ? 'selected' : ''}>${p === 'month' ? 'This month' : p === 'quarter' ? 'This quarter' : 'This year'}</option>`).join('')}
          </select>
          ${Core.can('crm','create') ? '<a class="btn btn-outline btn-lg" href="#/crm/leads">+ Create lead</a>' : ''}
          ${Core.can('sales','create') ? '<a class="btn btn-primary btn-lg" href="#/sales/quotations/new">New quotation &#8599;</a>' : ''}
          ${(Core.can('whatsapp','view') || Core.can('communication','view')) ? '<a class="btn btn-wa btn-lg" href="#/whatsapp/inbox">WhatsApp &#8599;</a>' : ''}
        </div>
      </section>

      <section class="mercio-pulse-grid" aria-label="Business overview">
        <article class="mercio-kpi-card is-hero span-6" data-lift>
          <div class="mercio-kpi-top">
            <span class="mercio-kpi-label">Outstanding receivable</span>
            <a class="circle-go" href="${d.access.reports ? '#/reports/receivables' : '#/sales/invoices'}" title="View receivables" aria-label="View receivables">&#8599;</a>
          </div>
          <div class="mercio-kpi-val">${Core.moneyShort(k.outstandingReceivable || 0)}</div>
          <div class="mercio-kpi-sub">${k.overdueReceivable ? Core.moneyShort(k.overdueReceivable) + ' overdue' : 'Nothing overdue'} &middot; Pipeline ${Core.moneyShort(k.pipelineValue || 0)}</div>
          <div class="mercio-kpi-actions">
            <a class="btn btn-accent btn-sm" href="${Core.can('sales','view') ? '#/sales/collections' : '#/sales/invoices'}">Collect payments</a>
          </div>
        </article>

        <article class="mercio-kpi-card span-6" data-lift>
          <div class="mercio-kpi-top">
            <span class="mercio-kpi-label">${periodLabels[period] || periodLabels.month}</span>
            <a class="circle-go" href="#/sales/receipts" title="View receipts" aria-label="View receipts">&#8599;</a>
          </div>
          <div class="mercio-kpi-val">${Core.moneyShort(k.collectedThisMonth || 0)}</div>
          <div class="mercio-kpi-sub">Invoiced ${Core.moneyShort(k.invoicedThisMonth || 0)} &middot; ${Core.moneyShort(totalTrend)} 6-month total</div>
        </article>

        <article class="mercio-kpi-card span-6" data-lift>
          <div class="mercio-kpi-top">
            <span class="mercio-kpi-label">Open pipeline</span>
            <a class="circle-go" href="#/crm/deals" title="Open deals pipeline" aria-label="Open deals pipeline">&#8599;</a>
          </div>
          <div class="mercio-kpi-val">${Core.moneyShort(k.pipelineValue || 0)}</div>
          <div class="mercio-kpi-sub">${k.openLeads ?? 0} open leads &middot; Weighted ${Core.moneyShort(k.weightedForecast || 0)}</div>
        </article>

        <article class="mercio-kpi-card span-6" data-lift>
          <div class="mercio-kpi-top">
            <span class="mercio-kpi-label">Inventory &amp; service load</span>
            <a class="circle-go" href="#/inventory/summary" title="Stock summary" aria-label="Stock summary">&#8599;</a>
          </div>
          <div class="mercio-kpi-val">${stockLow} low stock</div>
          <div class="mercio-kpi-sub">${k.openTickets ?? 0} open ${(k.openTickets ?? 0) === 1 ? 'ticket' : 'tickets'} &middot; ${extra.pendingApprovals ?? 0} ${(extra.pendingApprovals ?? 0) === 1 ? 'approval' : 'approvals'} &middot; ${extra.activeProjects ?? 0} ${(extra.activeProjects ?? 0) === 1 ? 'project' : 'projects'}</div>
        </article>

        ${widgets.salesTrend ? `<article class="card span-8">
          <div class="chead">
            <div><h2>Sales momentum</h2><p>Invoiced value &middot; latest six months (${Core.moneyShort(totalTrend)})</p></div>
            <a class="btn btn-outline btn-sm" href="${d.access.reports ? '#/reports/sales' : '#/sales/invoices'}">Full report &#8599;</a>
          </div>
          <div class="mercio-bars" id="dash-sales-bars">
            ${trendRows.map((row, idx) => {
              const pct = Math.max(14, Math.round((Number(row.total) || 0) / maxTrend * 100));
              return `<div class="mercio-bar-col ${idx === activeBarIdx ? 'is-active' : ''}" data-bar-idx="${idx}" title="${Core.esc(row.month)}: ${Core.esc(row.fmt)}">
                <div class="mercio-bar-pill" style="height:${pct}%">
                  <span class="mercio-bar-callout">${Core.esc(row.fmt)}</span>
                </div>
                <span class="mercio-bar-lbl">${Core.esc(String(row.month).slice(5))}</span>
              </div>`;
            }).join('')}
          </div>
        </article>` : ''}

        ${widgets.leadFunnel ? `<article class="card span-4">
          <div class="chead">
            <div><h2>Lead funnel</h2><p>${totalFunnel} total pipeline leads</p></div>
            <span class="badge b-success">${d.leadFunnel.converted || 0} converted</span>
          </div>
          <div class="funnel-list">
            ${['new','contacted','qualified','converted','lost'].map(stage => `<div class="funnel-line"><span>${stage}</span><i><b style="width:${Math.round((d.leadFunnel[stage] || 0) / maxFunnel * 100)}%"></b></i><strong>${d.leadFunnel[stage] || 0}</strong></div>`).join('')}
          </div>
        </article>` : ''}

        ${widgets.followUps ? `<article class="card card-cream span-6">
          <div class="chead">
            <div><h2>Priority follow-ups</h2><p>Tasks due for action today</p></div>
            <a class="btn btn-outline btn-sm" href="#/crm/tasks">View all &#8599;</a>
          </div>
          <div style="padding:0 12px 16px">
            ${d.dueTasksList.length ? `<div class="command-list-items">${d.dueTasksList.slice(0,4).map(task => `<a href="#/crm/tasks"><span><b>${Core.esc(task.title)}</b><small>${Core.esc(task.assignee)} &middot; ${Core.fmtDate(task.dueDate)}</small></span>${Core.badge(task.priority)}</a>`).join('')}</div>` : '<div class="command-empty">All caught up — no follow-ups due today.</div>'}
          </div>
        </article>` : ''}

        ${(widgets.inventoryAlerts || widgets.recentActivity) ? `<article class="card span-6">
          <div class="chead">
            <div><h2>${widgets.inventoryAlerts ? 'Stock attention' : 'Recent movement'}</h2><p>${widgets.inventoryAlerts ? 'Items below minimum level' : 'Latest workspace activity'}</p></div>
            <a class="btn btn-outline btn-sm" href="${widgets.inventoryAlerts ? '#/inventory/summary' : '#/crm/leads'}">Open &#8599;</a>
          </div>
          <div style="padding:0 12px 16px">
            ${widgets.inventoryAlerts
              ? (d.lowStock.length ? `<div class="command-list-items">${d.lowStock.slice(0,4).map(product => `<a href="#/inventory/summary"><span><b>${Core.esc(product.name)}</b><small>${Core.esc(product.sku)}</small></span><strong>${product.balance} / ${product.minStock ?? product.reorderLevel ?? 0}</strong></a>`).join('')}</div>` : '<div class="command-empty">All stock levels are healthy.</div>')
              : (d.recentActivity.length ? `<div class="command-list-items">${d.recentActivity.slice(0,4).map(activity => `<a href="#/crm/${activity.entityType === 'deal' ? 'deals' : 'leads'}"><span><b>${Core.esc(activity.text)}</b><small>${Core.esc(activity.entityType)} &middot; ${Core.fmtDate(activity.createdAt)}</small></span></a>`).join('')}</div>` : '<div class="command-empty">Activity will appear as your team works.</div>')}
          </div>
        </article>` : ''}
      </section>

      ${Core.appLauncher()}

      ${(extra.upcomingDeadlines || extra.recentDocuments) ? `<section class="command-bottom-grid">
        ${extra.upcomingDeadlines ? `<article class="command-panel command-list">
          <div class="command-panel-head"><div><span>DEADLINES</span><h2>Upcoming deadlines</h2></div></div>
          ${extra.upcomingDeadlines.length ? `<div class="command-list-items">${extra.upcomingDeadlines.slice(0,5).map(item => `<a href="${Core.esc(item.link)}"><span><b>${Core.esc(item.label)}</b><small>${Core.esc(item.kind)} &middot; ${Core.fmtDate(item.date)}</small></span></a>`).join('')}</div>` : '<div class="command-empty">No deadlines in the next two weeks.</div>'}
        </article>` : ''}
        ${extra.recentDocuments ? `<article class="command-panel command-list">
          <div class="command-panel-head"><div><span>DOCUMENTS</span><h2>Recent documents</h2></div><a href="#/documents">Document Center &#8599;</a></div>
          ${extra.recentDocuments.length ? `<div class="command-list-items">${extra.recentDocuments.slice(0,5).map(doc => `<a href="#/documents"><span><b>${Core.esc(doc.filename)}</b><small>${Core.esc(doc.recordLabel || '')} &middot; ${Core.esc(doc.uploadedByName || '')} &middot; ${Core.fmtDate(doc.createdAt)}</small></span></a>`).join('')}</div>` : '<div class="command-empty">No documents uploaded yet.</div>'}
        </article>` : ''}
      </section>` : ''}

      ${dashboardWorldClocks()}

      ${visibleWidgetCount === 0 ? `<section class="command-panel command-empty">Your administrator has hidden optional dashboard widgets. Your permitted modules remain available from navigation.</section>` : ''}
    </div>
  `;

  const barsHost = document.getElementById('dash-sales-bars');
  if (barsHost) {
    barsHost.addEventListener('click', (e) => {
      const col = e.target.closest('.mercio-bar-col');
      if (!col) return;
      barsHost.querySelectorAll('.mercio-bar-col').forEach(el => el.classList.toggle('is-active', el === col));
    });
  }

  startDashboardWorldClocks();
});

const DASHBOARD_CLOCKS = [
  { city: 'Ahmedabad', zone: 'Asia/Kolkata', short: 'IST' },
  { city: 'Dubai', zone: 'Asia/Dubai', short: 'GST' },
  { city: 'London', zone: 'Europe/London', short: 'UK' },
  { city: 'New York', zone: 'America/New_York', short: 'ET' }
];
let dashboardClockTimer = null;

function dashboardWorldClocks() {
  return `<section class="world-clock-panel" aria-label="Live world clocks">
    <div class="world-clock-intro"><span class="world-clock-eyebrow">GLOBAL TIME</span><h2>Work across time zones</h2><p>Live local time for your key business regions.</p></div>
    <div class="world-clock-list" role="list">
      ${DASHBOARD_CLOCKS.map((clock, index) => `<button type="button" class="world-clock ${index === 0 ? 'is-primary' : ''}" data-world-clock="${clock.zone}" aria-label="${clock.city} analog clock">
        <span class="world-clock-copy"><b>${clock.city}</b><small>${clock.short} · Live</small></span>
        <strong class="world-clock-time" data-world-time>--:--</strong>
      </button>`).join('')}
    </div>
  </section>`;
}

function startDashboardWorldClocks() {
  const update = () => {
    if ((location.hash || '#/dashboard') !== '#/dashboard') {
      stopDashboardWorldClocks();
      return;
    }
    document.querySelectorAll('[data-world-clock]').forEach(clock => {
      const timeZone = clock.dataset.worldClock;
      const timeReadout = clock.querySelector('[data-world-time]');
      if (timeReadout) timeReadout.textContent = new Intl.DateTimeFormat('en-US', { timeZone, hour: 'numeric', minute: '2-digit', hour12: true }).format(new Date());
    });
  };
  update();
  dashboardClockTimer = window.setInterval(update, 1000);
  document.querySelectorAll('[data-world-clock]').forEach(clock => {
    clock.addEventListener('click', () => {
      document.querySelectorAll('[data-world-clock]').forEach(item => item.classList.toggle('is-primary', item === clock));
    });
  });
}

function stopDashboardWorldClocks() {
  if (dashboardClockTimer) window.clearInterval(dashboardClockTimer);
  dashboardClockTimer = null;
}

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? 'morning' : h < 17 ? 'afternoon' : 'evening';
}

/* ================= LEADS ================= */
Core.route('crm/leads', async () => {
  const d = await Core.get('/crm/leads');
  const canEdit = Core.can('crm', 'edit'), canCreate = Core.can('crm', 'create');
  let activeStatus = '';

  document.getElementById('content').innerHTML = `
    ${Core.pageHead('Leads', `${d.leads.length} leads in your pipeline`,
      canCreate ? '<button class="btn btn-primary btn-lg" onclick="Pages.openLeadForm()">+ New Lead</button>' : '')}
    <div class="card">
      <div class="toolbar">
        <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap" id="lead-chips">
          <button type="button" class="chip active" data-st="">All <span class="tab__count">${d.leads.length}</span></button>
          ${['new', 'contacted', 'qualified', 'converted', 'lost'].map(s => {
            const cnt = d.leads.filter(x => x.status === s).length;
            return `<button type="button" class="chip" data-st="${s}" style="text-transform:capitalize">${s} <span class="tab__count">${cnt}</span></button>`;
          }).join('')}
        </div>
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
          <input id="lead-q" type="search" placeholder="Search leads or companies..." style="width:240px;height:38px;border-radius:99px" oninput="Pages.filterLeadStatus()">
          <select id="lead-status" class="hidden" onchange="Pages.filterLeadStatus()">
            <option value="">All statuses</option>
            ${['new', 'contacted', 'qualified', 'converted', 'lost'].map(s => `<option>${s}</option>`).join('')}
          </select>
          ${Core.SavedViews ? Core.SavedViews.barHtml('crm/leads', 'leads') : ''}
        </div>
      </div>
      <div id="leads-table"></div>
    </div>`;

  if (Core.SavedViews) Core.SavedViews.mount(document.getElementById('lead-q').closest('.toolbar'), {
    module: 'crm/leads',
    getConfig: () => ({ q: document.getElementById('lead-q')?.value || '', status: activeStatus }),
    onApply: config => {
      const qInput = document.getElementById('lead-q'), sSel = document.getElementById('lead-status');
      if (qInput) qInput.value = config.q || '';
      activeStatus = config.status || '';
      if (sSel) sSel.value = activeStatus;
      document.querySelectorAll('#lead-chips .chip').forEach(c => c.classList.toggle('active', c.dataset.st === activeStatus));
      Pages.filterLeadStatus();
      toast('View applied', 'Saved filters applied to this list', 'success');
    }
  });

  const render = rows => {
    document.getElementById('leads-table').innerHTML = Core.table([
      { label: 'Lead', render: r => `<button type="button" class="person-cell" style="text-align:left" onclick="Pages.openLeadDrawer('${r.id}')">${Core.monogram(r.name)}<span><b style="color:var(--accent-text)">${Core.esc(r.name)}</b><br><small class="muted">${Core.esc(r.company || 'No company')}</small></span></button>` },
      { label: 'Contact', render: r => `${Core.esc(r.email || '-')}<br><small class="muted">${Core.esc(r.phone || '')}</small>` },
      { label: 'Source', key: 'source' },
      { label: 'Value', num: true, render: r => `<b>${Core.money(r.value)}</b>` },
      { label: 'Status', render: r => Core.badge(r.status) },
      { label: 'Next follow-up', render: r => Core.fmtDate(r.nextFollowUp) },
      { label: '', render: r => `<div class="actions-cell">
          ${canEdit && r.status !== 'converted' ? `<button class="btn btn-outline btn-sm" onclick="Pages.convertLead('${r.id}')">Convert</button>` : ''}
          ${canEdit ? `<button class="btn btn-ghost btn-sm" onclick="Pages.openLeadForm('${r.id}')">Edit</button>` : ''}
          <button class="btn btn-outline btn-sm" onclick="Core.WhatsAppShare.open({entity:'lead',id:'${r.id}'})">WhatsApp</button>
          <button class="btn btn-primary btn-sm" onclick="Pages.generateQuotationFromLead('${r.id}')">Quote</button>
        </div>` }
    ], rows, { emptyTitle: 'No leads yet', emptyText: 'Capture your first enquiry to start the Lead-to-Cash chain.' });
  };
  render(d.leads);
  Pages._leads = d.leads;
  Pages._renderLeads = render;

  document.querySelectorAll('#lead-chips .chip').forEach(btn => {
    btn.addEventListener('click', () => {
      activeStatus = btn.dataset.st || '';
      const sSel = document.getElementById('lead-status');
      if (sSel) sSel.value = activeStatus;
      document.querySelectorAll('#lead-chips .chip').forEach(c => c.classList.toggle('active', c === btn));
      Pages.filterLeadStatus();
    });
  });

  Pages.filterLeadStatus = () => {
    const s = activeStatus || document.getElementById('lead-status')?.value || '';
    const q = (document.getElementById('lead-q')?.value || '').toLowerCase();
    render(Pages._leads.filter(l =>
      (!s || l.status === s) &&
      (!q || (l.name + ' ' + (l.company || '') + ' ' + (l.email || '')).toLowerCase().includes(q))));
  };
});

Pages.openLeadDrawer = id => {
  const lead = (Pages._leads || []).find(l => l.id === id);
  if (!lead) return;
  const canEdit = Core.can('crm', 'edit');
  const drawer = Core.openDrawer({
    title: lead.name,
    subtitle: lead.company || 'Prospect lead',
    body: `
      <div class="drawer-profile">
        ${Core.monogram(lead.name)}
        <div style="flex:1;min-width:0">
          <b style="font-size:17px;display:block">${Core.esc(lead.name)}</b>
          <span class="muted" style="font-size:13px">${Core.esc(lead.company || 'Individual')} &middot; ${Core.esc(lead.source || 'manual')}</span>
        </div>
        ${Core.badge(lead.status)}
      </div>
      <div class="customer-actionbar">
        ${lead.email ? `<a class="btn btn-outline btn-sm" href="mailto:${encodeURIComponent(lead.email)}">Email</a>` : ''}
        ${lead.phone ? `<a class="btn btn-outline btn-sm" href="tel:${Core.esc(lead.phone)}">Call</a>` : ''}
        <button class="btn btn-primary btn-sm" onclick="Pages.generateQuotationFromLead('${lead.id}')">Generate Quotation</button>
      </div>
      <div class="drawer-kv-list">
        <div class="drawer-kv"><span>Email</span><b>${Core.esc(lead.email || '-')}</b></div>
        <div class="drawer-kv"><span>Phone</span><b>${Core.esc(lead.phone || '-')}</b></div>
        <div class="drawer-kv"><span>Expected value</span><b>${Core.money(lead.value || 0)}</b></div>
        <div class="drawer-kv"><span>Priority</span><b>${Core.esc(lead.priority || 'medium')}</b></div>
        <div class="drawer-kv"><span>Next follow-up</span><b>${Core.fmtDate(lead.nextFollowUp)}</b></div>
        <div class="drawer-kv"><span>Material code</span><b>${Core.esc(lead.materialCode || '-')}</b></div>
      </div>
      ${lead.description ? `<div class="callout"><b>Requirement / Notes</b><p>${Core.esc(lead.description)}</p></div>` : ''}
    `,
    footer: `
      ${canEdit && lead.status !== 'converted' ? `<button class="btn btn-outline" id="drw-del">Delete</button><button class="btn btn-outline" id="drw-conv">Convert</button>` : ''}
      ${canEdit ? `<button class="btn btn-primary" id="drw-edit">Edit lead</button>` : '<button class="btn btn-outline" data-close>Close</button>'}
    `
  });
  const ed = drawer.el.querySelector('#drw-edit');
  if (ed) ed.onclick = () => { drawer.close(); Pages.openLeadForm(lead.id); };
  const cv = drawer.el.querySelector('#drw-conv');
  if (cv) cv.onclick = () => { drawer.close(); Pages.convertLead(lead.id); };
  const dl = drawer.el.querySelector('#drw-del');
  if (dl) dl.onclick = () => { drawer.close(); Pages.deleteLead(lead.id); };
};

Pages.filterTable = (tbodyId, q) => { /* generic hook (status filter re-renders anyway) */ };

Pages.openLeadForm = async id => {
  const cap = s => s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
  let lead = null;
  if (id) lead = (await Core.get('/crm/leads')).leads.find(l => l.id === id);
  Core.formModal({
    title: lead ? 'Edit lead' : 'New lead',
    subtitle: 'Organised into Contact, Requirement & Follow-up sections',
    fields: [
      { type: 'section', label: '1. Contact' },
      { name: 'name', label: 'Contact name *', required: true, placeholder: 'e.g. Aarav Patel', value: lead?.name },
      { name: 'company', label: 'Company', half: true, placeholder: 'e.g. Patel Industries', value: lead?.company },
      { name: 'phone', label: 'Phone', type: 'tel', inputmode: 'numeric', autocomplete: 'tel', half: true, placeholder: 'e.g. +91 98765 43210', value: lead?.phone },
      { name: 'email', label: 'Email', type: 'email', autocomplete: 'email', placeholder: 'e.g. name@company.com', value: lead?.email },
      { name: 'address', label: 'Address', type: 'textarea', rows: 2, placeholder: 'City, state, or full billing address', value: lead?.address },

      { type: 'section', label: '2. Requirement' },
      { name: 'materialCode', label: 'Material code', half: true, placeholder: 'Optional SKU / code', value: lead?.materialCode },
      { name: 'gstDetails', label: 'GST details', half: true, placeholder: 'e.g. 24ABCDE1234F1Z5', value: lead?.gstDetails },
      { name: 'referenceDetails', label: 'Reference details', half: true, placeholder: 'RFQ, email, or referral ref', value: lead?.referenceDetails },
      { name: 'value', label: 'Expected value (INR)', type: 'number', step: '0.01', min: 0, half: true, placeholder: '0.00', value: lead?.value },
      { name: 'description', label: 'Description', type: 'textarea', rows: 3, placeholder: 'Briefly describe the customer requirement or scope', value: lead?.description },

      { type: 'collapsible-start', label: 'Additional reference details', open: Boolean(lead?.referenceDate) },
      { name: 'referenceDate', label: 'Reference date', type: 'date', half: true, value: lead?.referenceDate },
      { type: 'collapsible-end' },

      { type: 'section', label: '3. Follow-up' },
      { name: 'source', label: 'Source', type: 'select', half: true, options: ['manual', 'IndiaMART', 'Justdial', 'TradeIndia', 'Website', 'Referral', 'Campaign'].map(s => ({ value: s, label: cap(s) })), value: lead?.source || 'manual' },
      { name: 'priority', label: 'Priority', type: 'select', half: true, options: ['low', 'medium', 'high'].map(s => ({ value: s, label: cap(s) })), value: lead?.priority || 'medium' },
      { name: 'nextFollowUp', label: 'Next follow-up date', type: 'date', half: true, value: lead?.nextFollowUp },
      { name: 'status', label: 'Status', type: 'select', half: true, options: ['new', 'contacted', 'qualified', 'lost'].map(s => ({ value: s, label: cap(s) })), value: lead?.status || 'new' }
    ],
    submitLabel: lead ? 'Save changes' : 'Create lead',
    attachments: { module: 'crm-lead', recordId: lead?.id, title: 'Documents' },
    onSubmit: async v => {
      let saved;
      if (lead) saved = await Core.patch('/crm/leads/' + lead.id, v);
      else saved = await Core.post('/crm/leads', v);
      toast('Saved', lead ? 'Lead updated' : 'Lead created', 'success');
      Core.render();
      return saved.lead;
    }
  });
};

Pages.convertLead = async id => {
  const ok = await Core.confirm('Convert this lead into a customer and a deal? The lead will be marked converted.', 'Convert lead');
  if (!ok) return;
  try {
    const r = await Core.post('/crm/leads/' + id + '/convert');
    toast('Converted', `Customer "${r.customer.name}" and deal created`, 'success');
    Core.render();
  } catch (e) { toast('Conversion failed', e.message, 'error'); }
};

Pages.deleteLead = async id => {
  const ok = await Core.confirm('Delete this lead? This cannot be undone.', 'Delete lead');
  if (!ok) return;
  try { await Core.del('/crm/leads/' + id); toast('Deleted', 'Lead removed', 'success'); Core.render(); }
  catch (e) { toast('Delete failed', e.message, 'error'); }
};

Pages.generateQuotationFromLead = async id => {
  try {
    const res = await Core.post('/crm/leads/' + id + '/generate-quotation', {});
    toast('Quotation created', 'Redirecting to quotation edit page...', 'success');
    location.hash = '#/sales/quotations/' + res.quotation.id;
  } catch (e) {
    toast('Error', e.message, 'error');
  }
};

/* ================= CUSTOMERS ================= */
Core.route('crm/customers', async () => {
  const d = await Core.get('/crm/customers');
  const canCreate = Core.can('crm', 'create');
  document.getElementById('content').innerHTML = `
    ${Core.pageHead('Customers', `${d.customers.length} customers with full 360-degree history`,
      canCreate ? '<button class="btn btn-primary btn-lg" onclick="Pages.openCustomerForm()">+ New Customer</button>' : '')}
    <div class="card">
      <div class="toolbar">
        <span class="muted" style="font-size:13px;font-weight:600">${d.customers.length} accounts</span>
        <input id="cust-q" type="search" placeholder="Search customers, GSTIN, city..." style="width:260px;height:38px;border-radius:99px">
      </div>
      <div id="cust-table"></div>
    </div>`;
  const paint = rows => {
    document.getElementById('cust-table').innerHTML = Core.table([
      { label: 'Customer', render: c => `<a class="person-cell" href="#/crm/customers/${c.id}">${Core.monogram(c.name)}<span><b style="color:var(--accent-text)">${Core.esc(c.name)}</b><br><small class="muted">${Core.esc(c.contactPerson || 'Primary account')}</small></span></a>` },
      { label: 'Contact', render: c => `${Core.esc(c.email || '-')}<br><small class="muted">${Core.esc(c.phone || '')}</small>` },
      { label: 'GSTIN', key: 'gstin' },
      { label: 'State code', key: 'stateCode' },
      { label: 'Credit limit', num: true, render: c => Core.money(c.creditLimit) },
      { label: 'Terms', num: true, render: c => (c.paymentTermsDays ?? 30) + ' days' },
      { label: '', render: c => `<a class="btn btn-outline btn-sm" href="#/crm/customers/${c.id}">Open 360&deg;</a>` }
    ], rows, { emptyTitle: 'No customers yet', emptyText: 'Convert a lead or create a customer directly.' });
  };
  paint(d.customers);
  document.getElementById('cust-q').addEventListener('input', e => {
    const q = e.target.value.toLowerCase();
    paint(d.customers.filter(c => !q || `${c.name} ${c.contactPerson || ''} ${c.gstin || ''} ${c.email || ''}`.toLowerCase().includes(q)));
  });
});

Core.route('crm/customers/:id', async p => {
  const [d, comm] = await Promise.all([
    Core.get('/crm/customers/' + p.id),
    Core.can('communication', 'view') ? Core.get('/ops/communications?customerId=' + encodeURIComponent(p.id)) : Promise.resolve({ communications: [] })
  ]);
  const c = d.customer;
  const phoneDigits = String(c.phone || '').replace(/\D/g, '');
  const reminderText = `Hello ${c.contactPerson || c.name}, this is a friendly reminder from ${Core.state.org.name}. Your pending amount is ${Core.money(d.summary.outstanding)}. Please share the expected payment date. Thank you.`;
  const healthLabel = { healthy: 'Healthy', watch: 'Needs follow-up', attention: 'Action needed' }[d.summary.health] || 'Healthy';
  document.getElementById('content').innerHTML = `
    ${Core.pageHead(c.name, 'Customer 360-degree view',
      `<button class="btn btn-outline" onclick="history.back()">Back</button>
       ${Core.can('crm', 'edit') ? `<button class="btn btn-outline" onclick="Pages.openCustomerForm('${c.id}')">Edit customer</button>` : ''}
       ${Core.can('crm', 'delete') ? `<button class="btn btn-outline" onclick="Pages.deleteCustomer('${c.id}')">Delete customer</button>` : ''}
       ${Core.can('sales', 'create') ? `<button class="btn btn-gold" onclick="location.hash='#/sales/quotations/new'">New Quotation</button>` : ''}
       ${Core.can('crm', 'edit') ? `<button class="btn btn-outline" onclick="Pages.manageCustomerPortal('${c.id}')">Portal Access</button>` : ''}`)}
    <div class="customer-actionbar" aria-label="Customer quick actions">
      ${phoneDigits ? `<a class="btn btn-outline btn-sm" href="tel:${phoneDigits}">Call</a><button type="button" class="btn btn-wa btn-sm" onclick="Core.WhatsAppShare.open({entity:'customer',id:'${c.id}'})">Share WhatsApp</button>` : ''}
      ${c.email ? `<a class="btn btn-outline btn-sm" href="mailto:${encodeURIComponent(c.email)}">Email</a>` : ''}
      ${Core.can('sales', 'edit') ? `<button class="btn btn-gold btn-sm" onclick="Pages.openReceiptForm('${c.id}')">Receive Payment</button>` : ''}
      ${Core.can('service', 'create') ? `<button class="btn btn-outline btn-sm" onclick="Pages.openTicketForm('${c.id}')">New Ticket</button>` : ''}
      ${d.summary.outstanding > 0 && phoneDigits ? `<button type="button" class="btn btn-outline btn-sm" onclick="Core.WhatsAppShare.open({entity:'customer',id:'${c.id}',message:${JSON.stringify(reminderText)}})">Send Reminder</button>` : ''}
    </div>
    <div class="grid-kpi">
      ${Core.kpi('Total Billed', Core.moneyShort(d.summary.billed))}
      ${Core.kpi('Total Received', Core.moneyShort(d.summary.paid), '', 'k-success')}
      ${Core.kpi('Outstanding', Core.moneyShort(d.summary.outstanding), '', d.summary.outstanding > 0 ? 'k-danger' : '')}
      ${Core.kpi('Payment Terms', (c.paymentTermsDays ?? 30) + ' days', 'credit limit ' + Core.moneyShort(c.creditLimit))}
    </div>
    <div class="customer-health customer-health-${Core.esc(d.summary.health)}"><b>${healthLabel}</b><span>${d.summary.overdueInvoices ? `${d.summary.overdueInvoices} overdue invoice(s): ${Core.money(d.summary.overdueAmount)}` : 'No overdue invoice'} &middot; ${d.summary.openTickets} open ticket(s)${d.summary.amcDaysRemaining != null ? ` &middot; AMC ${d.summary.amcDaysRemaining < 0 ? 'expired' : `expires in ${d.summary.amcDaysRemaining} day(s)`}` : ''}</span></div>
    <div class="meta-grid" style="margin-bottom:16px">
      <div class="meta-item"><span>Contact person</span><b>${Core.esc(c.contactPerson || '-')}</b></div>
      <div class="meta-item"><span>Email</span><b>${Core.esc(c.email || '-')}</b></div>
      <div class="meta-item"><span>Phone</span><b>${Core.esc(c.phone || '-')}</b></div>
      <div class="meta-item"><span>GSTIN</span><b>${Core.esc(c.gstin || '-')}</b></div>
      <div class="meta-item"><span>Billing address</span><b>${Core.esc([c.billingAddress?.line1, c.billingAddress?.city, c.billingAddress?.state].filter(Boolean).join(', ') || '-')}</b></div>
      <div class="meta-item"><span>Godown / delivery address</span><b>${Core.esc([c.shippingAddress?.line1, c.shippingAddress?.city, c.shippingAddress?.state].filter(Boolean).join(', ') || '-')}</b></div>
      <div class="meta-item"><span>Place of supply</span><b>State code ${Core.esc(c.stateCode)}</b></div>
    </div>
    <div class="grid-even">
      <div class="card"><div class="card-head"><h3>Invoices (${d.invoices.length})</h3></div>
        ${d.invoices.length ? `<div class="table-wrap"><table class="tbl"><thead><tr><th>Number</th><th>Date</th><th>Total</th><th>Status</th></tr></thead>
        <tbody>${d.invoices.map(i => `<tr><td><a href="#/print/invoice/${i.id}">${Core.esc(i.number)}</a></td><td>${Core.fmtDate(i.date)}</td><td class="num">${Core.money(i.totals?.grandTotal)}</td><td>${Core.badge(i.status)}</td></tr>`).join('')}</tbody></table></div>`
        : '<div class="empty-state">No invoices yet.</div>'}
      </div>
      <div class="card"><div class="card-head"><h3>Tickets & AMC</h3></div>
        ${(d.tickets.length + d.amcContracts.length) ? `<ul class="timeline" style="padding:14px 20px">
          ${d.amcContracts.map(a => `<li><b>AMC ${Core.esc(a.number)} - ${Core.esc(a.assetDesc)}</b><small>till ${Core.fmtDate(a.endDate)} &middot; ${Core.badge(a.status)}</small></li>`).join('')}
          ${d.tickets.map(t => `<li><b>${Core.esc(t.subject)}</b><small>${Core.esc(t.number)} &middot; ${Core.badge(t.status)}</small></li>`).join('')}
        </ul>` : '<div class="empty-state">No service history.</div>'}
      </div>
    </div>
    <div class="card customer-documents" style="margin-top:16px"><div class="card-head"><div><h3>Customer Documents</h3><small class="muted">PO, agreement, GST certificate or approved quotation</small></div>${Core.can('crm', 'edit') ? `<button class="btn btn-outline btn-sm" onclick="Pages.openCustomerDocumentForm('${c.id}')">Upload document</button>` : ''}</div>
      ${d.documents.length ? `<div class="document-list">${d.documents.map(doc => `<div class="document-item"><span><b>${Core.esc(doc.title)}</b><small>${Core.esc((doc.mimeType || '').replace('application/', '').replace('image/', '').toUpperCase())} &middot; ${Core.fmtDate(doc.createdAt)}</small></span><span><a class="btn btn-outline btn-sm" href="/api/crm/customers/${c.id}/documents/${doc.id}/download">Download</a>${Core.can('crm', 'edit') ? `<button class="btn btn-ghost btn-sm" onclick="Pages.deleteCustomerDocument('${c.id}','${doc.id}')">Remove</button>` : ''}</span></div>`).join('')}</div>` : '<div class="empty-state">No documents uploaded yet.</div>'}
      <div id="cust-att-slot" style="margin-top:14px"></div>
    </div>
    <div class="card" style="margin-top:16px"><div class="card-head"><h3>Activity Timeline</h3></div><div style="padding:4px 20px 14px" id="cust-timeline"></div></div>
    ${Core.can('communication', 'view') ? `<div class="card" style="margin-top:16px"><div class="card-head"><h3>Communication Timeline</h3><a class="link" href="#/communication/history">View all</a></div>${comm.communications.length ? `<ul class="timeline" style="padding:16px 20px">${comm.communications.slice(0,20).map(item => `<li><b>${Core.esc(String(item.messageType || 'message').replace(/_/g,' '))} · ${Core.esc(item.channel)}</b><small>${Core.fmtDate(item.createdAt)} · ${Core.badge(item.status)}</small></li>`).join('')}</ul>` : '<div class="empty-state">No communication history for this customer.</div>'}</div>` : ''}`;
  const attSlot = document.getElementById('cust-att-slot');
  if (attSlot && window.Core.Attachments) {
    attSlot.innerHTML = Core.Attachments.sectionHtml({ module: 'crm-customer', recordId: c.id, title: 'Attachments (agreements, PO, certificates)' });
    Core.Attachments.mount(attSlot);
  }
  const timelineSlot = document.getElementById('cust-timeline');
  if (timelineSlot && window.Core.Attachments) Core.Attachments.mountTimeline(timelineSlot, { module: 'crm-customer', recordId: c.id });
});

Pages.openCustomerDocumentForm = function (customerId) {
  const modal = Core.openModal({ title: 'Upload customer document', wide: false,
    body: `<form id="customer-document-form"><label class="field"><span>Document title *</span><input name="title" required maxlength="120" placeholder="e.g. Purchase Order - Sep 2026"></label><label class="field"><span>File * (PDF, PNG, JPG or WEBP; max 1.5 MB)</span><input name="file" type="file" accept="application/pdf,image/png,image/jpeg,image/webp" required></label></form>`,
    footer: '<button class="btn btn-outline" data-cancel>Cancel</button><button class="btn btn-gold" type="submit" form="customer-document-form">Upload</button>' });
  modal.el.querySelector('[data-cancel]').onclick = modal.close;
  modal.el.querySelector('#customer-document-form').addEventListener('submit', async event => {
    event.preventDefault();
    const form = event.currentTarget, file = form.file.files[0];
    if (!file) return;
    if (file.size > 1536 * 1024) { toast('File too large', 'Choose a file smaller than 1.5 MB', 'error'); return; }
    const button = modal.el.querySelector('[type="submit"]'); button.disabled = true;
    try {
      const contentData = await new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(reader.result); reader.onerror = reject; reader.readAsDataURL(file); });
      await Core.post('/crm/customers/' + customerId + '/documents', { title: form.title.value, contentData });
      toast('Document uploaded', 'Customer document is available to your team', 'success'); modal.close(); Core.render();
    } catch (error) { toast('Upload failed', error.message || 'Please try again', 'error'); button.disabled = false; }
  });
};

Pages.deleteCustomerDocument = async function (customerId, documentId) {
  if (!await Core.confirm('Remove this document? This cannot be undone.', 'Remove document')) return;
  try { await Core.del('/crm/customers/' + customerId + '/documents/' + documentId); toast('Removed', 'Customer document removed', 'success'); Core.render(); }
  catch (error) { toast('Remove failed', error.message, 'error'); }
};

Pages.createPortalInvite = async id => { try { const r = await Core.post('/crm/customers/' + id + '/portal-invite', {}); const value = r.inviteUrl || r.token; if (value) await navigator.clipboard.writeText(value); toast('Portal invite ready', r.emailStatus === 'sent' ? 'Invitation emailed and secure link copied.' : 'Secure link copied. Email could not be sent automatically.', r.emailStatus === 'sent' ? 'success' : 'warning'); return r; } catch (e) { toast('Invite failed', e.message, 'error'); } };
Pages.manageCustomerPortal = async id => {
  try {
    const data = await Core.get('/crm/customers/' + id + '/portal-access');
    const active = data.invites.find(row => row.active);
    const modal = Core.openModal({ title: 'Customer portal access', wide: false,
      body: active ? `<p><b>Active invitation</b></p><p class="muted">Expires ${Core.fmtDate(active.expiresAt)} · ${Core.esc(active.email || '')}</p><p>Resend creates a fresh secure link and cancels the previous link.</p>` : '<div class="empty-state">No active invitation. Create one to email a secure access link.</div>',
      footer: `<button class="btn btn-outline" data-cancel>Close</button>${active ? '<button class="btn btn-outline" data-revoke>Revoke</button><button class="btn btn-gold" data-send>Resend invite</button>' : '<button class="btn btn-gold" data-send>Send invite</button>'}` });
    modal.el.querySelector('[data-cancel]').onclick = modal.close;
    modal.el.querySelector('[data-send]').onclick = async () => { await Pages.createPortalInvite(id); modal.close(); };
    if (active) modal.el.querySelector('[data-revoke]').onclick = async () => { await Core.post('/crm/customers/' + id + '/portal-revoke', {}); toast('Portal access revoked', 'The private link can no longer be used.', 'success'); modal.close(); };
  } catch (error) { toast('Portal access failed', error.message, 'error'); }
};
Pages.openCustomerForm = async function (id) {
  const existing = id ? (await Core.get('/crm/customers/' + id)).customer : null;
  Core.formModal({
    title: existing ? 'Edit customer' : 'New customer',
    fields: [
      { name: 'name', label: 'Company / customer name *', required: true, value: existing?.name },
      { name: 'contactPerson', label: 'Contact person', half: true, value: existing?.contactPerson },
      { name: 'phone', label: 'Phone', half: true, value: existing?.phone },
      { name: 'email', label: 'Email', type: 'email', value: existing?.email },
      { name: 'gstin', label: 'GSTIN', half: true, value: existing?.gstin },
      { name: 'stateCode', label: 'State code (place of supply)', type: 'select', half: true,
        options: [['27', 'Maharashtra (27)'], ['29', 'Karnataka (29)'], ['24', 'Gujarat (24)'], ['33', 'Tamil Nadu (33)'], ['36', 'Telangana (36)'], ['07', 'Delhi (07)']].map(([v, l]) => ({ value: v, label: l })), value: existing?.stateCode || '24' },
      { name: 'creditLimit', label: 'Credit limit (INR)', type: 'number', half: true, value: existing?.creditLimit },
      { name: 'paymentTermsDays', label: 'Payment terms (days)', type: 'number', half: true, value: existing?.paymentTermsDays ?? 30 }
      ,{ name: 'billingLine1', label: 'Billing address', type: 'textarea', value: existing?.billingAddress?.line1, placeholder: 'Office / billing address' }
      ,{ name: 'billingCity', label: 'Billing city', half: true, value: existing?.billingAddress?.city }
      ,{ name: 'billingState', label: 'Billing state', half: true, value: existing?.billingAddress?.state }
      ,{ name: 'billingPincode', label: 'Billing PIN code', half: true, value: existing?.billingAddress?.pincode }
      ,{ name: 'shippingLine1', label: 'Godown / delivery address', type: 'textarea', value: existing?.shippingAddress?.line1, placeholder: 'Optional warehouse or delivery address' }
      ,{ name: 'shippingCity', label: 'Godown / delivery city', half: true, value: existing?.shippingAddress?.city }
      ,{ name: 'shippingState', label: 'Godown / delivery state', half: true, value: existing?.shippingAddress?.state }
      ,{ name: 'shippingPincode', label: 'Godown / delivery PIN code', half: true, value: existing?.shippingAddress?.pincode }
    ],
    submitLabel: existing ? 'Save changes' : 'Create customer',
    attachments: { module: 'crm-customer', recordId: existing?.id, title: 'Customer documents & agreements' },
    onSubmit: async v => {
      v.billingAddress = { line1: v.billingLine1 || '', city: v.billingCity || '', state: v.billingState || '', pincode: v.billingPincode || '' };
      v.shippingAddress = { line1: v.shippingLine1 || '', city: v.shippingCity || '', state: v.shippingState || '', pincode: v.shippingPincode || '' };
      delete v.billingLine1; delete v.billingCity; delete v.billingState; delete v.billingPincode;
      delete v.shippingLine1; delete v.shippingCity; delete v.shippingState; delete v.shippingPincode;
      let saved;
      if (existing) saved = await Core.patch('/crm/customers/' + existing.id, v); else saved = await Core.post('/crm/customers', v);
      toast('Saved', existing ? 'Customer updated' : 'Customer added', 'success');
      Core.render();
      return saved.customer;
    }
  });
};

/* ================= DEALS (kanban + list) ================= */
Core.route('crm/deals', async () => {
  const d = await Core.get('/crm/deals');
  Pages._dealsData = d;
  const stages = d.stages;
  const canEdit = Core.can('crm', 'edit');
  let viewMode = sessionStorage.getItem('td-deals-view') || 'board';
  const openDeals = d.deals.filter(x => !['won', 'lost'].includes(x.stage));
  const weighted = openDeals.reduce((s, x) => s + (Number(x.value) || 0) * ((Number(x.probability) || 0) / 100), 0);

  const renderDealsView = () => {
    const host = document.getElementById('deals-host');
    if (!host) return;
    document.querySelectorAll('#deals-view-seg button').forEach(b => {
      const act = b.dataset.mode === viewMode;
      b.classList.toggle('active', act);
      b.classList.toggle('is-static-active', act);
    });

    if (viewMode === 'list') {
      host.innerHTML = `<div class="card">
        ${Core.table([
          { label: 'Deal', render: dl => `<button type="button" class="person-cell" style="text-align:left" onclick="Pages.openDealDrawer('${dl.id}')">${Core.monogram(dl.customerName || dl.title)}<span><b style="color:var(--accent-text)">${Core.esc(dl.customerName || 'Prospect')}</b><br><small class="muted">${Core.esc(dl.title)}</small></span></button>` },
          { label: 'Stage', render: dl => Core.badge(dl.stage) },
          { label: 'Probability', render: dl => `${dl.probability || 0}%` },
          { label: 'Expected close', render: dl => Core.fmtDate(dl.expectedClose) },
          { label: 'Value', num: true, render: dl => `<b>${Core.money(dl.value)}</b>` },
          { label: '', render: dl => canEdit ? `<button class="btn btn-ghost btn-sm" onclick="Pages.openDealForm('${dl.id}')">Edit</button>` : '' }
        ], d.deals, { emptyTitle: 'No deals yet', emptyText: 'Create a deal or convert a qualified lead.' })}
      </div>`;
      return;
    }

    host.innerHTML = `<div class="kanban" id="kanban">
      ${stages.map(st => {
        const deals = d.deals.filter(x => x.stage === st);
        const total = deals.reduce((s, x) => s + (Number(x.value) || 0), 0);
        return `<div class="kan-col" data-stage="${st}">
          <div class="kan-col-head">
            <span class="kan-col-title"><i class="kan-dot st-${st}"></i>${Core.esc(st)}</span>
            <span style="display:inline-flex;align-items:center;gap:4px">
              <span class="kan-count">${deals.length}</span>
              ${Core.can('crm', 'create') ? `<button type="button" class="btn btn-ghost btn-sm" style="height:24px;padding:0 6px" title="Add deal to ${st}" onclick="Pages.openDealForm(null,'${st}')">+</button>` : ''}
            </span>
          </div>
          <div class="kan-col-sub">${Core.moneyShort(total)}</div>
          ${deals.map(dl => `
            <div class="kan-card ${st === 'won' ? 'is-won' : ''}" draggable="${canEdit}" data-id="${dl.id}" onclick="Pages.openDealDrawer('${dl.id}')">
              <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:8px">
                <div>
                  <b>${Core.esc(dl.customerName || 'Prospect')}</b>
                  <div class="muted" style="font-size:12.5px">${Core.esc(dl.title)}</div>
                </div>
                ${canEdit ? `<button type="button" class="btn btn-ghost btn-sm" style="height:26px;padding:0 6px" onclick="event.stopPropagation();Pages.openDealForm('${dl.id}')">&#8942;</button>` : ''}
              </div>
              <div class="val">${Core.money(dl.value)}</div>
              <div class="kv"><span>${dl.probability}% odds</span><span>${Core.fmtDate(dl.expectedClose)}</span></div>
            </div>`).join('')}
        </div>`;
      }).join('')}
    </div>`;

    if (!canEdit) return;
    let dragId = null;
    host.querySelectorAll('.kan-card').forEach(card => {
      card.addEventListener('dragstart', () => { dragId = card.dataset.id; card.classList.add('dragging'); });
      card.addEventListener('dragend', () => card.classList.remove('dragging'));
    });
    host.querySelectorAll('.kan-col').forEach(col => {
      col.addEventListener('dragover', e => e.preventDefault());
      col.addEventListener('drop', async () => {
        if (!dragId) return;
        const deal = d.deals.find(x => x.id === dragId);
        const stage = col.dataset.stage;
        dragId = null;
        if (!deal || deal.stage === stage) return;
        try {
          await Core.patch('/crm/deals/' + deal.id, { stage });
          toast('Stage updated', `"${deal.title}" moved to ${stage}`, 'success');
          Core.render();
        } catch (e) { toast('Move failed', e.message, 'error'); }
      });
    });
  };

  document.getElementById('content').innerHTML = `
    ${Core.pageHead('Deals', `${openDeals.length} open deals \u00B7 ${Core.moneyShort(weighted)} weighted forecast`,
      `<div class="seg" id="deals-view-seg">
        <button type="button" data-mode="board">Board</button>
        <button type="button" data-mode="list">List</button>
      </div>
      ${Core.can('crm', 'create') ? '<button class="btn btn-primary btn-lg" onclick="Pages.openDealForm()">+ New Deal</button>' : ''}`)}
    <div id="deals-host"></div>`;

  document.querySelectorAll('#deals-view-seg button').forEach(btn => {
    btn.addEventListener('click', () => {
      viewMode = btn.dataset.mode;
      sessionStorage.setItem('td-deals-view', viewMode);
      renderDealsView();
    });
  });
  renderDealsView();
});

Pages.openDealDrawer = id => {
  const d = Pages._dealsData;
  const deal = (d?.deals || []).find(x => x.id === id);
  if (!deal) return;
  const canEdit = Core.can('crm', 'edit');
  const drawer = Core.openDrawer({
    title: deal.title,
    subtitle: deal.customerName || 'Pipeline deal',
    body: `
      <div class="drawer-profile">
        ${Core.monogram(deal.customerName || deal.title)}
        <div style="flex:1;min-width:0">
          <b style="font-size:17px;display:block">${Core.money(deal.value || 0)}</b>
          <span class="muted" style="font-size:13px">${deal.probability || 0}% probability &middot; Close ${Core.fmtDate(deal.expectedClose)}</span>
        </div>
        ${Core.badge(deal.stage)}
      </div>
      <div class="drawer-kv-list">
        <div class="drawer-kv"><span>Customer</span><b>${Core.esc(deal.customerName || '-')}</b></div>
        <div class="drawer-kv"><span>Stage</span><b>${Core.esc(deal.stage)}</b></div>
        <div class="drawer-kv"><span>Expected close</span><b>${Core.fmtDate(deal.expectedClose)}</b></div>
      </div>
      ${canEdit ? `<div>
        <div class="muted" style="font-size:12px;font-weight:600;margin-bottom:8px">MOVE STAGE</div>
        <div style="display:flex;gap:6px;flex-wrap:wrap">
          ${(d.stages || []).map(st => `<button type="button" class="chip ${deal.stage === st ? 'active' : ''}" data-move-stage="${st}" style="text-transform:capitalize">${st}</button>`).join('')}
        </div>
      </div>` : ''}
    `,
    footer: canEdit ? `<button class="btn btn-primary" id="drw-deal-edit">Edit deal</button>` : ''
  });
  const ed = drawer.el.querySelector('#drw-deal-edit');
  if (ed) ed.onclick = () => { drawer.close(); Pages.openDealForm(deal.id); };
  drawer.el.querySelectorAll('[data-move-stage]').forEach(btn => {
    btn.onclick = async () => {
      const stage = btn.dataset.moveStage;
      if (stage === deal.stage) return;
      await Core.patch('/crm/deals/' + deal.id, { stage });
      drawer.close();
      toast('Stage updated', `Moved to ${stage}`, 'success');
      Core.render();
    };
  });
};

Pages.openDealForm = async (id, defaultStage) => {
  const [dealsD, custD] = await Promise.all([Core.get('/crm/deals'), Core.get('/crm/customers')]);
  const deal = id ? dealsD.deals.find(x => x.id === id) : null;
  Core.formModal({
    title: deal ? 'Edit deal' : 'New deal',
    fields: [
      { name: 'title', label: 'Deal title *', required: true, value: deal?.title },
      { name: 'customerId', label: 'Customer', type: 'select',
        options: [{ value: '', label: '- none -' }, ...custD.customers.map(c => ({ value: c.id, label: c.name }))], value: deal?.customerId || '' },
      { name: 'value', label: 'Value (INR)', type: 'number', step: '0.01', half: true, value: deal?.value },
      { name: 'stage', label: 'Stage', type: 'select', half: true,
        options: dealsD.stages.map(s => ({ value: s, label: s })), value: deal?.stage || defaultStage || 'new' },
      { name: 'probability', label: 'Probability %', type: 'number', half: true, value: deal?.probability ?? 10 },
      { name: 'expectedClose', label: 'Expected close', type: 'date', half: true, value: deal?.expectedClose }
    ],
    submitLabel: deal ? 'Save changes' : 'Create deal',
    attachments: { module: 'crm-deal', recordId: deal?.id, title: 'Proposal & deal documents' },
    onSubmit: async v => {
      let saved;
      if (deal) saved = await Core.patch('/crm/deals/' + deal.id, v);
      else saved = await Core.post('/crm/deals', v);
      toast('Saved', 'Deal saved', 'success');
      Core.render();
      return saved.deal;
    }
  });
};

/* ================= TASKS ================= */
Core.route('crm/tasks', async () => {
  const d = await Core.get('/crm/tasks');
  const today = new Date().toISOString().slice(0, 10);
  const canEdit = Core.can('crm', 'edit');

  document.getElementById('content').innerHTML = `
    ${Core.pageHead('Tasks & Follow-ups', 'Calls, visits and reminders across the team',
      Core.can('crm', 'create') ? '<button class="btn btn-gold" onclick="Pages.openTaskForm()">+ New Task</button>' : '')}
    ${Core.table([
      { label: 'Task', render: t => `<b>${Core.esc(t.title)}</b>${t.notes ? `<br><small class="muted">${Core.esc(t.notes)}</small>` : ''}` },
      { label: 'Type', render: t => Core.badge(t.type) },
      { label: 'Due', render: t => Core.fmtDate(t.dueDate) + (t.status === 'open' && t.dueDate < today ? ' <span class="badge b-danger">overdue</span>' : '') },
      { label: 'Priority', render: t => Core.badge(t.priority) },
      { label: 'Assignee', key: 'assigneeName' },
      { label: 'Status', render: t => Core.badge(t.status) },
      { label: '', render: t => `<span class="row-actions"><button class="btn btn-outline btn-sm" onclick="Core.WhatsAppShare.open({entity:'task',id:'${t.id}'})">WhatsApp</button><button class="btn btn-outline btn-sm" onclick="Pages.openTaskFiles('${t.id}','${Core.esc(t.title)}')">Files</button><button class="btn btn-outline btn-sm" onclick="Pages.openTaskComments('${t.id}','${Core.esc(t.title)}')">Comments${t.comments?.length ? ' (' + t.comments.length + ')' : ''}</button>${canEdit && t.status === 'open' ? `<button class="btn btn-outline btn-sm" onclick="Pages.completeTask('${t.id}')">Mark done</button>` : ''}</span>` }
    ], d.tasks, { emptyTitle: 'No tasks', emptyText: 'Schedule follow-ups so no enquiry goes cold.' })}`;
});

Pages.openTaskForm = async function () {
  let users = [];
  try { users = (await Core.get('/crm/tasks')).users || []; } catch (_) {}
  Core.formModal({
    title: 'New task / follow-up',
    attachments: { module: 'crm-task', title: 'Task attachments' },
    fields: [
      { name: 'title', label: 'What needs doing? *', required: true },
      { name: 'type', label: 'Type', type: 'select', half: true, options: ['followup', 'task', 'visit'].map(v => ({ value: v, label: v })) },
      { name: 'priority', label: 'Priority', type: 'select', half: true, options: ['low', 'medium', 'high', 'urgent'].map(v => ({ value: v, label: v })) },
      { name: 'assignee', label: 'Assign to', type: 'select', half: true, options: [{ value: '', label: 'Myself (default)' }, ...users.map(u => ({ value: u.id, label: users.filter(x => x.name === u.name).length > 1 && u.email ? `${u.name} · ${u.email}` : u.name }))] },
      { name: 'dueDate', label: 'Due date', type: 'date', half: true },
      { name: 'startDate', label: 'Start date', type: 'date', half: true },
      { name: 'reminderBeforeDays', label: 'Remind before (days)', type: 'number', half: true, value: 0 },
      { name: 'description', label: 'Description', type: 'textarea' },
      { name: 'notes', label: 'Notes' }
    ],
    submitLabel: 'Create task',
    onSubmit: async v => {
      if (!v.assignee) delete v.assignee;
      const r = await Core.post('/crm/tasks', v);
      toast('Created', 'Task scheduled', 'success');
      Core.render();
      return r.task;
    }
  });
};

Pages.openTaskFiles = function (id, title) {
  const modal = Core.openModal({ title: 'Attachments — ' + (title || ''), wide: true, body: '', footer: '<button class="btn btn-outline" data-close>Close</button>' });
  modal.el.querySelector('.modal-body').innerHTML = Core.Attachments.sectionHtml({ module: 'crm-task', recordId: id, title: 'Task attachments' });
  Core.Attachments.mount(modal.el);
  modal.el.querySelector('[data-close]').onclick = modal.close;
};

Pages.openTaskComments = async function (id, title) {
  const d = await Core.get('/crm/tasks');
  const task = (d.tasks || []).find(t => t.id === id);
  const comments = task?.comments || [];
  const modal = Core.openModal({
    title: 'Comments — ' + (title || ''), wide: false,
    body: `<div class="task-comments">${comments.length ? comments.map(cm => `<div class="task-comment"><b>${Core.esc(cm.byName || 'Team')}</b><p>${Core.esc(cm.text)}</p><small class="muted">${Core.fmtDate(cm.at)}</small></div>`).join('') : '<div class="empty-state">No comments yet.</div>'}</div>
      <form id="task-comment-form"><label class="field"><span>Add a comment</span><textarea name="text" required maxlength="2000" rows="3"></textarea></label></form>`,
    footer: '<button class="btn btn-outline" data-close>Close</button><button class="btn btn-gold" type="submit" form="task-comment-form">Add comment</button>'
  });
  modal.el.querySelector('[data-close]').onclick = modal.close;
  modal.el.querySelector('#task-comment-form').addEventListener('submit', async e => {
    e.preventDefault();
    try {
      await Core.post('/crm/tasks/' + id + '/comments', { text: e.currentTarget.text.value });
      toast('Added', 'Comment posted', 'success');
      modal.close(); Pages.openTaskComments(id, title);
    } catch (err) { toast('Failed', err.message, 'error'); }
  });
};

Pages.completeTask = async id => {
  try { await Core.patch('/crm/tasks/' + id, { status: 'done' }); toast('Done', 'Task completed', 'success'); Core.render(); }
  catch (e) { toast('Failed', e.message, 'error'); }
};

Pages.deleteCustomer = async id => {
  const ok = await Core.confirm('Delete this customer? Customers with invoices, receipts, deals, tickets or AMC records cannot be deleted.', 'Delete customer');
  if (!ok) return;
  try { await Core.del('/crm/customers/' + id); toast('Deleted', 'Customer removed', 'success'); location.hash = '#/crm/customers'; }
  catch (e) { toast('Delete blocked', e.message, 'error'); }
};

/* ================= CONTACTS + MEETINGS ================= */
Core.route('crm/contacts', async () => {
  const [d, customers] = await Promise.all([Core.get('/crm/contacts'), Core.get('/crm/customers')]);
  document.getElementById('content').innerHTML = `${Core.pageHead('Contacts', 'Customer decision makers and operational contacts', Core.can('crm','edit') ? '<button class="btn btn-primary btn-lg" onclick="Pages.openContactForm()">+ New Contact</button>' : '')}
    <div class="card">
      ${Core.table([{label:'Contact',render:r=>`<div class="person-cell">${Core.monogram(r.name)}<span><b>${Core.esc(r.name)}</b><br><small class="muted">${Core.esc(r.designation||'')}</small></span></div>`},{label:'Customer',key:'customerName'},{label:'Phone',key:'phone'},{label:'Email',key:'email'},{label:'',render:r=>`<div class="actions-cell">${r.primary?'<span class="badge b-gold">Primary</span>':''}<button type="button" class="btn btn-outline btn-sm" onclick="Core.WhatsAppShare.open({entity:'contact',id:'${r.id}'})">WhatsApp</button></div>`}],d.contacts,{emptyTitle:'No contacts yet',emptyText:'Add a contact person against a customer.'})}
    </div>`;
  Pages._contactCustomers = customers.customers;
});
Pages.openContactForm = () => Core.formModal({title:'New customer contact',fields:[{name:'customerId',label:'Customer *',type:'select',required:true,options:(Pages._contactCustomers||[]).map(c=>({value:c.id,label:c.name}))},{name:'name',label:'Contact name *',required:true},{name:'designation',label:'Designation',half:true},{name:'phone',label:'Phone',half:true},{name:'email',label:'Email',type:'email'},{name:'primary',label:'Primary contact',type:'select',options:[{value:'false',label:'No'},{value:'true',label:'Yes'}]}],submitLabel:'Save contact',onSubmit:async v=>{v.primary=v.primary==='true';await Core.post('/crm/contacts',v);toast('Saved','Contact added','success');Core.render();}});

Core.route('crm/meetings', async () => {
  const [d, customers] = await Promise.all([Core.get('/crm/meetings'), Core.get('/crm/customers')]);
  document.getElementById('content').innerHTML = `${Core.pageHead('Meetings', 'Planned client calls, visits and online meetings', Core.can('crm','edit') ? '<button class="btn btn-gold" onclick="Pages.openMeetingForm()">+ Schedule Meeting</button>' : '')}
    ${Core.table([{label:'Meeting',render:r=>`<b>${Core.esc(r.title)}</b><br><small class="muted">${Core.esc(r.mode)}</small>`},{label:'Customer',key:'customerName'},{label:'When',render:r=>Core.fmtDate(r.scheduledAt)},{label:'Owner',key:'ownerName'},{label:'Status',render:r=>Core.badge(r.status)}],d.meetings,{emptyTitle:'No meetings planned',emptyText:'Schedule a client discussion or field visit.'})}`;
  Pages._meetingCustomers=customers.customers;
});
Pages.openMeetingForm=()=>Core.formModal({title:'Schedule meeting',fields:[{name:'customerId',label:'Customer *',type:'select',required:true,options:(Pages._meetingCustomers||[]).map(c=>({value:c.id,label:c.name}))},{name:'title',label:'Meeting title *',required:true},{name:'scheduledAt',label:'Date and time *',type:'datetime-local',required:true,half:true},{name:'durationMinutes',label:'Duration (minutes)',type:'number',half:true,value:30},{name:'mode',label:'Mode',type:'select',options:['office','online','visit'].map(v=>({value:v,label:v}))},{name:'notes',label:'Notes',type:'textarea'}],submitLabel:'Schedule',onSubmit:async v=>{await Core.post('/crm/meetings',v);toast('Scheduled','Meeting added to your plan','success');Core.render();}});

Core.route('crm/daily-work', async () => {
  const d = await Core.get('/crm/daily-work');
  document.getElementById('content').innerHTML = `${Core.pageHead('Daily Follow-up Command Centre', 'Today\'s calls, meetings and overdue collections in one view')}
    <div class="kpi-grid">${Core.kpi('Follow-ups due',d.totals.followUps,'Open tasks due today','','#/crm/tasks')}${Core.kpi('Meetings today',d.totals.meetings,'Planned customer discussions','','#/crm/meetings')}${Core.kpi('Late payments',d.totals.latePayments,Core.money(d.totals.overdueAmount)+' outstanding',d.totals.latePayments?'k-danger':'','#/crm/late-payments')}</div>
    <section class="section-block"><h3>Follow-ups due</h3>${Core.table([{label:'Task',key:'title'},{label:'Due',render:r=>Core.fmtDate(r.dueDate)},{label:'Priority',render:r=>Core.badge(r.priority)},{label:'Assignee',key:'assigneeName'}],d.tasks,{emptyTitle:'No follow-ups due',emptyText:'Your due follow-ups are clear for today.'})}</section>
    <section class="section-block"><h3>Meetings today</h3>${Core.table([{label:'Meeting',key:'title'},{label:'Customer',key:'customerName'},{label:'Time',render:r=>new Date(r.scheduledAt).toLocaleTimeString('en-IN',{hour:'2-digit',minute:'2-digit'})},{label:'Mode',render:r=>Core.badge(r.mode)}],d.meetings,{emptyTitle:'No meetings today',emptyText:'Schedule a customer meeting when needed.'})}</section>`;
});

Core.route('crm/late-payments', async () => {
  const d = await Core.get('/crm/late-payments');
  document.getElementById('content').innerHTML = `${Core.pageHead('Late Payments',Core.money(d.totalOutstanding)+' pending beyond the due date')}
    ${Core.table([{label:'Invoice',key:'number'},{label:'Customer',key:'customerName'},{label:'Due date',render:r=>Core.fmtDate(r.dueDate)},{label:'Overdue',render:r=>r.overdueDays+' days'},{label:'Outstanding',render:r=>Core.money(r.outstanding)},{label:'Status',render:r=>Core.badge(r.status)}],d.invoices,{emptyTitle:'No late payments',emptyText:'All open invoices are within their payment terms.'})}`;
});
