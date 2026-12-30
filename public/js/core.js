/* ============================================================
   Tech Defenders One - Frontend core
   API client, hash router, app shell, shared UI components.
   ============================================================ */
'use strict';

const Core = {
  state: { user: null, org: null, perms: {}, moduleAccess: {}, appAccess: {}, dashboardWidgets: {}, organizations: [], openNavGroup: null, lastNavHash: null, openDashboardApp: null },
  routes: [],
  _routeGen: 0,
  _routeAbort: null,
  WORKSPACE_MODULES: ['crm', 'sales', 'purchase', 'inventory', 'manufacturing', 'service', 'finance', 'hr', 'projects', 'operations', 'reports', 'communication', 'whatsapp', 'automation', 'dataImport', 'admin'],

  iconSvg(name) {
    const paths = {
      grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
      dashboard: '<rect x="3" y="3" width="18" height="18" rx="3"/><path d="M7 15v2M12 11v6M17 7v10"/>',
      users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',
      receipt: '<path d="M6 2h12v20l-3-2-3 2-3-2-3 2z"/><path d="M9 7h6M9 11h6M9 15h4"/>',
      bag: '<path d="M6 7h12l1 14H5z"/><path d="M9 7V5a3 3 0 0 1 6 0v2"/>',
      box: '<path d="m21 8-9-5-9 5 9 5z"/><path d="m3 8 9 5 9-5v8l-9 5-9-5z"/>',
      cog: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .34 1.88l.06.06-2.83 2.83-.06-.06A1.7 1.7 0 0 0 15 19.4a1.7 1.7 0 0 0-1 .6l-.1.1V24h-4v-3.9l-.1-.1a1.7 1.7 0 0 0-1-.6 1.7 1.7 0 0 0-1.88.34l-.06.06-2.83-2.83.06-.06A1.7 1.7 0 0 0 4.6 15a1.7 1.7 0 0 0-.6-1l-.1-.1H0v-4h3.9l.1-.1a1.7 1.7 0 0 0 .6-1 1.7 1.7 0 0 0-.34-1.88l-.06-.06 2.83-2.83.06.06A1.7 1.7 0 0 0 9 4.6a1.7 1.7 0 0 0 1-.6l.1-.1V0h4v3.9l.1.1a1.7 1.7 0 0 0 1 .6 1.7 1.7 0 0 0 1.88-.34l.06-.06 2.83 2.83-.06.06A1.7 1.7 0 0 0 19.4 9a1.7 1.7 0 0 0 .6 1l.1.1H24v4h-3.9l-.1.1a1.7 1.7 0 0 0-.6 1z"/>',
      headset: '<path d="M4 14v-2a8 8 0 0 1 16 0v2"/><path d="M18 19c0 1.7-1.3 3-3 3h-3"/><rect x="3" y="13" width="4" height="6" rx="2"/><rect x="17" y="13" width="4" height="6" rx="2"/>',
      wallet: '<path d="M3 5h15a3 3 0 0 1 3 3v11H3z"/><path d="M3 5a3 3 0 0 1 3-3h11v3M15 12h6"/>',
      user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
      folder: '<path d="M3 6h6l2 2h10v12H3z"/>',
      activity: '<path d="M3 12h4l2-7 4 14 2-7h6"/>',
      chart: '<path d="M3 3v18h18"/><path d="M7 16v-5M12 16V7M17 16v-8"/>',
      mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>',
      zap: '<path d="M13 2 3 14h8l-1 8 10-12h-8z"/>',
      database: '<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v7c0 1.7 3.6 3 8 3s8-1.3 8-3V5M4 12v7c0 1.7 3.6 3 8 3s8-1.3 8-3v-7"/>',
      shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="m9 12 2 2 4-5"/>',
      whatsapp: '<path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/>',
      alert: '<path d="M10.3 2.9 1.8 17a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 2.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4M12 17h.01"/>',
      check: '<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>',
      sparkles: '<path d="m12 3 1.5 4.5L18 9l-4.5 1.5L12 15l-1.5-4.5L6 9l4.5-1.5z"/><path d="m19 15 .8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z"/>',
      archive: '<path d="M3 6h18v15H3zM2 3h20v3H2z"/><path d="M9 10h6"/>',
      compass: '<circle cx="12" cy="12" r="9"/><path d="m16 8-3 5-5 3 3-5z"/>',
      card: '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20"/>'
    };
    return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name] || paths.grid}</svg>`;
  },

  navIcon(path) {
    const p = String(path || '');
    if (p.includes('dashboard')) return this.iconSvg('dashboard');
    if (p.includes('crm')) return this.iconSvg('users');
    if (p.includes('sales') || p.includes('purchase')) return this.iconSvg('receipt');
    if (p.includes('inventory') || p.includes('manufacturing')) return this.iconSvg('box');
    if (p.includes('service')) return this.iconSvg('headset');
    if (p.includes('finance')) return this.iconSvg('wallet');
    if (p.includes('hr')) return this.iconSvg('user');
    if (p.includes('projects')) return this.iconSvg('folder');
    if (p.includes('operations')) return this.iconSvg('activity');
    if (p.includes('reports')) return this.iconSvg('chart');
    if (p.includes('communication')) return this.iconSvg('mail');
    if (p.includes('whatsapp')) return this.iconSvg('whatsapp');
    if (p.includes('automation')) return this.iconSvg('zap');
    if (p.includes('data')) return this.iconSvg('database');
    if (p.includes('admin')) return this.iconSvg('shield');
    if (p.includes('ai')) return this.iconSvg('sparkles');
    if (p.includes('backup')) return this.iconSvg('archive');
    if (p.includes('onboarding')) return this.iconSvg('compass');
    if (p.includes('plan')) return this.iconSvg('card');
    return this.iconSvg('grid');
  },

  /* ---------------- API ---------------- */
  async api(method, url, body, opts) {
    const signal = opts && opts.signal ? opts.signal : undefined;
    const res = await fetch('/api' + url, {
      method,
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
      signal
    });
    let data = {};
    try { data = await res.json(); } catch (_) {}
    if (res.status === 401) { location.href = '/'; throw new Error('Session expired'); }
    if (!res.ok) {
      const error = new Error(data.error || ('Request failed (' + res.status + ')'));
      error.code = data.code;
      error.status = res.status;
      error.details = data.details;
      throw error;
    }
    return data;
  },

  routeContext() {
    const gen = this._routeGen;
    const hash = location.hash || '#/dashboard';
    return {
      gen,
      hash,
      signal: this._routeAbort ? this._routeAbort.signal : undefined,
      isActive: () => gen === this._routeGen && (location.hash || '#/dashboard') === hash
    };
  },

  isAbortError(err) {
    return Boolean(err && (err.name === 'AbortError' || err.code === 'ABORT_ERR'));
  },

  updateTopbarContext(hash) {
    const clean = String(hash || '#/dashboard').replace(/^#\//, '').split('?')[0];
    const workspaceModule = this.workspaceModuleForHash(hash);
    if (workspaceModule) {
      const config = this.workspaceConfig(workspaceModule);
      const crumb = document.getElementById('topbar-crumb');
      const title = document.getElementById('topbar-title');
      if (crumb) crumb.textContent = 'Workspace';
      if (title) title.textContent = config.label;
      return;
    }
    let match = null;
    for (const group of this.NAV) {
      const item = group.items.find(candidate => {
        const path = candidate.path.replace(/^#\//, '');
        return clean === path || clean.startsWith(path + '/');
      });
      if (item) { match = { group: group.group, item }; break; }
    }
    const crumb = document.getElementById('topbar-crumb');
    const title = document.getElementById('topbar-title');
    if (crumb) crumb.textContent = match ? match.group : 'Workspace';
    if (title) title.textContent = match ? match.item.label : clean.split('/')[0].replace(/-/g, ' ');
  },
  get(u, opts) { return this.api('GET', u, undefined, opts); },
  post(u, b, opts) { return this.api('POST', u, b, opts); },
  put(u, b, opts) { return this.api('PUT', u, b, opts); },
  patch(u, b, opts) { return this.api('PATCH', u, b, opts); },
  del(u, opts) { return this.api('DELETE', u, undefined, opts); },
  async upload(u, file) {
    const body = new FormData(); body.append('file', file);
    const res = await fetch('/api' + u, { method: 'POST', credentials: 'same-origin', body });
    let data = {}; try { data = await res.json(); } catch (_) {}
    if (res.status === 401) { location.href = '/'; throw new Error('Session expired'); }
    if (!res.ok) throw new Error(data.error || `Upload failed (${res.status})`);
    return data;
  },
  async uploadForm(u, formData) {
    const res = await fetch('/api' + u, { method: 'POST', credentials: 'same-origin', body: formData });
    let data = {}; try { data = await res.json(); } catch (_) {}
    if (res.status === 401) { location.href = '/'; throw new Error('Session expired'); }
    if (!res.ok) throw new Error(data.error || `Upload failed (${res.status})`);
    return data;
  },

  /* ---------------- permissions ---------------- */
  can(mod, action) {
    const access = this.state.moduleAccess || {};
    if (access[mod] === false) return false;
    if (mod === 'dashboard') return access.dashboard !== false;
    if (access[mod] === true && action === 'view') return true;
    const p = this.state.perms || {};
    if (p['*'] && (p['*'].includes('*') || p['*'].includes(action))) return true;
    const acts = p[mod];
    return !!acts && (acts.includes('*') || acts.includes(action));
  },

  appKeyForHash(hash) {
    const path = String(hash || '').replace(/^#\//, '').split('?')[0].replace(/\/$/, '');
    const keys = [...new Set(this.NAV.flatMap(group => group.items.map(item => item.path.replace(/^#\//, ''))))]
      .sort((a, b) => b.length - a.length);
    return keys.find(key => path === key || path.startsWith(key + '/')) || null;
  },

  canApp(hashOrPath) {
    if (this.state.user?.role === 'super_admin') return true;
    const key = this.appKeyForHash(String(hashOrPath).startsWith('#/') ? hashOrPath : '#/' + hashOrPath);
    return !key || (this.state.appAccess || {})[key] !== false;
  },
  /* ---------------- Share to WhatsApp Service ---------------- */
  openWhatsAppShare({ sourceModule, sourceRecordId, contactId, phoneNumber, message, attachments, metadata } = {}) {
    if (!Core.WhatsAppShare || !Core.WhatsAppShare.open) {
      if (window.toast) toast('WhatsApp unavailable', 'The WhatsApp module is not loaded.', 'warning');
      return Promise.resolve();
    }
    const known = ['invoice', 'quotation', 'receipt', 'customer', 'lead', 'task', 'contact', 'sales_order', 'attachment'];
    const requested = (metadata && metadata.entity) || sourceModule;
    const entity = known.includes(requested) ? requested : 'share';
    const firstAttachment = Array.isArray(attachments) && attachments.length ? attachments[0] : null;
    return Core.WhatsAppShare.open({
      entity,
      id: entity === 'share' ? null : sourceRecordId,
      phone: phoneNumber || '',
      contactName: (metadata && metadata.contactName) || '',
      message: message || '',
      customerId: (entity === 'customer' || entity === 'contact') ? contactId || null : null,
      attachment: firstAttachment
    });
  },

/* ---------------- boot ---------------- */

  /* ---------------- boot ---------------- */
  async boot() {
    try {
      const me = await this.get('/auth/me');
      this.state.user = me.user;
      this.state.org = me.org;
      this.state.localization = me.localization || null;
      if (window.LocalizationUI && me.localization) window.LocalizationUI.applyOrgLocalization(me.localization);
      this.state.perms = me.permissions || {};
      this.state.moduleAccess = me.moduleAccess || {};
      this.state.appAccess = me.appAccess || {};
      this.state.dashboardWidgets = me.dashboardWidgets || {};
      if (me.isSuperAdmin) {
        const platform = await this.get('/admin/organizations');
        this.state.organizations = platform.organizations || [];
      }
    } catch (e) { location.href = '/login'; return; }

    this.registerWorkspaceRoutes();
    this.buildSidebar();
    this.buildTopbar();
    this.refreshNotifDot();
    if (window.WhatsAppNotif) window.WhatsAppNotif.start();
    window.addEventListener('hashchange', () => {
      this.closeAllOverlays();
      document.getElementById('app-shell')?.classList.remove('mobile-nav-open', 'mobile-search-open');
      this.render();
    });
    document.addEventListener('keydown', e => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); document.getElementById('global-search').focus(); }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b') { e.preventDefault(); this.toggleCollapse(); }
    });
    if (location.pathname.startsWith('/app/') && !location.hash) {
      const sub = location.pathname.replace(/^\/app\/?/, '').replace(/\/+$/, '');
      history.replaceState(null, '', '/app' + (sub ? '#/' + sub : '#/dashboard'));
    }
    if (!location.hash || !this.can(this.moduleForHash(location.hash), 'view') || !this.canApp(location.hash)) location.hash = this.defaultRoute();
    this.render();
    if (this.state.user.mustChangePassword) this.forcePasswordChange();
  },

  workspaceModuleForHash(hash) {
    const module = this.moduleForHash(hash);
    return this.WORKSPACE_MODULES.includes(module) ? module : null;
  },

  workspaceRootForModule(module) {
    return {
      crm: 'crm', sales: 'sales', purchase: 'purchase', inventory: 'inventory',
      manufacturing: 'manufacturing', service: 'service', finance: 'finance',
      hr: 'hr', projects: 'projects', operations: 'operations', reports: 'reports',
      communication: 'communication', whatsapp: 'whatsapp', automation: 'automation', dataImport: 'data-import',
      admin: 'admin'
    }[module] || module;
  },

  workspaceConfig(module) {
    const groupName = {
      crm: 'CRM', sales: 'Sales', purchase: 'Purchase', inventory: 'Inventory',
      manufacturing: 'Manufacturing', service: 'Service', finance: 'Accounts',
      hr: 'HR', projects: 'Projects', operations: 'Operations', reports: 'Reports',
      communication: 'Communication', whatsapp: 'WhatsApp', automation: 'Automations', dataImport: 'Data Import',
      admin: 'Administration'
    }[module];
    const label = {
      crm: 'CRM', sales: 'Sales', purchase: 'Purchase', inventory: 'Inventory',
      manufacturing: 'Manufacturing', service: 'Support', finance: 'Finance',
      hr: 'HR', projects: 'Projects', operations: 'Operations', reports: 'Reports',
      communication: 'Communication', whatsapp: 'WhatsApp', automation: 'Automations', dataImport: 'Data Import',
      admin: 'Administration'
    }[module] || module;
    const description = {
      crm: 'Customer relationships, pipeline and follow-ups.',
      sales: 'Quotations, orders, invoicing and collection workflows.',
      purchase: 'Requisitions, supplier quotes, purchase orders and receipts.',
      inventory: 'Products, stock, reservations and warehouse operations.',
      manufacturing: 'BOMs, work orders and production planning.',
      service: 'Service tickets, dispatch, AMC and SLA control.',
      finance: 'Accounts, journals, expenses, banking and financial reports.',
      hr: 'Employee records, attendance, payroll and leave.',
      projects: 'Projects, work orders and task management.',
      operations: 'Operational inbox, approvals and daily controls.',
      reports: 'Live report centre and custom report builder.',
      communication: 'Email, consent, history and delivery analytics.',
      whatsapp: 'Embedded WhatsApp workspace, CRM contacts, smart reminders, AI assistant, templates and Cloud API.',
      automation: 'Workflow builder and operational automation.',
      dataImport: 'Data packages, smart imports and client documents.',
      admin: 'Users, roles, organizations, integrations and system settings.'
    }[module] || 'Manage this business module.';
    const group = this.visibleNavGroups().find(candidate => candidate.group === groupName);
    return {
      module, label, description, groupName,
      root: this.workspaceRootForModule(module),
      items: group ? group.items : []
    };
  },

  workspaceRootForGroup(group) {
    return {
      'All Apps': 'apps', 'Backup & Restore': 'my-backup', CRM: 'crm', Sales: 'sales',
      Purchase: 'purchase', Inventory: 'inventory', Manufacturing: 'manufacturing',
      Service: 'service', Accounts: 'finance', HR: 'hr', Projects: 'projects',
      Operations: 'operations', Reports: 'reports', Communication: 'communication',
      WhatsApp: 'whatsapp', Automations: 'automation', 'Data Import': 'data-import', Administration: 'admin'
    }[group] || '';
  },

  workspaceDescription(group) {
    return {
      CRM: 'Relationships and pipeline',
      Sales: 'Orders, invoices and collections',
      Purchase: 'Procurement and suppliers',
      Inventory: 'Stock and warehouse control',
      Manufacturing: 'Production and work orders',
      Service: 'Tickets, SLA and field service',
      Accounts: 'Accounting and financial control',
      HR: 'People, attendance and payroll',
      Projects: 'Plans, tasks and timelines',
      Operations: 'Daily operational control',
      Reports: 'Live business reporting',
      Communication: 'Consent and delivery',
      WhatsApp: 'Workspace, Connection Centre & Reminders',
      Automations: 'Workflow automation',
      'Data Import': 'Controlled data operations',
      Administration: 'Users, access and settings'
    }[group] || 'Business applications';
  },

  registerWorkspaceRoutes() {
    const roots = [
      ['crm', 'crm'], ['sales', 'sales'], ['purchase', 'purchase'], ['inventory', 'inventory'],
      ['manufacturing', 'manufacturing'], ['service', 'service'], ['finance', 'finance'],
      ['hr', 'hr'], ['projects', 'projects'], ['operations', 'operations'], ['reports', 'reports'],
      ['communication', 'communication'], ['whatsapp', 'whatsapp'], ['automation', 'automation'],
      ['data-import', 'dataImport'], ['admin', 'admin']
    ];
    roots.forEach(([root, module]) => {
      if (this.routes.some(route => route.pattern === root)) return;
      this.route(root, async () => {
        document.getElementById('content').innerHTML = this.moduleOverview(module);
      });
    });
  },

  moduleOverview(module) {
    const config = this.workspaceConfig(module);
    const apps = config.items.map(item => `
      <a class="workspace-app-card" href="${item.path}">
        <span>${this.navIcon(item.path)}</span>
        <div><b>${this.esc(item.label)}</b><small>${this.esc(config.label)} application</small></div>
        <i>&#8594;</i>
      </a>`).join('');
    return `<section class="workspace-overview">
      <div class="workspace-overview-hero"><span>${this.esc(config.label.toUpperCase())} WORKSPACE</span><h2>${this.esc(config.label)} applications</h2><p>${this.esc(config.description)}</p></div>
      <div class="workspace-app-grid">${apps}</div>
    </section>`;
  },

  workspaceShell(module, innerHtml, hash) {
    const config = this.workspaceConfig(module);
    const rootPath = '#/' + config.root;
    const rootItem = { path: rootPath, label: 'Overview', icon: config.root };
    const items = config.items.some(item => item.path === rootPath) ? config.items : [rootItem, ...config.items];
    const tabs = items.map(item => {
      const active = item.path === rootPath
        ? hash === rootPath
        : hash === item.path || hash.startsWith(item.path + '/');
      return `<a class="workspace-tab ${active ? 'active' : ''}" href="${item.path}" data-workspace-tab="${item.path}">
        <span>${this.navIcon(item.path)}</span>${this.esc(item.label)}</a>`;
    }).join('');
    return `<section class="workspace-shell">
      <header class="phead">
        <div class="phead-copy">
          <div class="phead__eyebrow">Tech Defenders One &middot; Module Workspace</div>
          <h1>${this.esc(config.label)}</h1>
          <p>${this.esc(config.description)}</p>
        </div>
        <div class="phead-actions">
          <div class="workspace-search">${this.iconSvg('grid')}<input type="search" placeholder="Filter ${this.esc(config.label)} tabs..." aria-label="Filter module applications" oninput="Core.filterWorkspaceApps(this.value)"></div>
        </div>
      </header>
      <div class="workspace-tabs-wrap" data-tabs-wrap>
        <button type="button" class="tab-scroll-btn tab-scroll-btn--left" data-tabs-prev aria-label="Scroll tabs left" hidden><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="m15 18-6-6 6-6"/></svg></button>
        <nav class="workspace-tabs" aria-label="${this.esc(config.label)} applications">${tabs}<span class="tabs__line"></span></nav>
        <button type="button" class="tab-scroll-btn tab-scroll-btn--right" data-tabs-next aria-label="Scroll tabs right" hidden><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="m9 18 6-6-6-6"/></svg></button>
      </div>
      <div class="workspace-content">${innerHtml}</div>
    </section>`;
  },

  scrollActiveTabIntoView(nav, immediate) {
    if (!nav) return;
    const active = nav.querySelector('.workspace-tab.active, .tab.active, button.active');
    if (!active) return;
    const maxScroll = Math.max(0, nav.scrollWidth - nav.clientWidth);
    if (maxScroll <= 1) return;
    const pad = 18;
    const leftEdge = active.offsetLeft;
    const rightEdge = leftEdge + active.offsetWidth;
    const viewLeft = nav.scrollLeft;
    const viewRight = viewLeft + nav.clientWidth;
    let target = null;
    if (leftEdge <= 12) {
      target = 0;
    } else if (rightEdge >= nav.scrollWidth - 16) {
      target = maxScroll;
    } else if (leftEdge < viewLeft + pad) {
      target = Math.max(0, leftEdge - pad);
    } else if (rightEdge > viewRight - pad) {
      target = Math.min(maxScroll, rightEdge - nav.clientWidth + pad);
    }
    if (target !== null && Math.abs(target - viewLeft) > 1) {
      const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      nav.scrollTo({ left: target, behavior: (immediate || reduced) ? 'auto' : 'smooth' });
    }
  },

  initTabStrip(wrap) {
    if (!wrap || wrap.dataset.tabScrollBound === '1') return;
    const nav = wrap.querySelector('.workspace-tabs, .customer-tabs, .tabs');
    if (!nav) return;
    wrap.dataset.tabScrollBound = '1';
    const prevBtn = wrap.querySelector('[data-tabs-prev]');
    const nextBtn = wrap.querySelector('[data-tabs-next]');

    const updateArrows = () => {
      const overflow = nav.scrollWidth - nav.clientWidth;
      if (overflow <= 2) {
        if (prevBtn) prevBtn.hidden = true;
        if (nextBtn) nextBtn.hidden = true;
        wrap.classList.remove('has-left', 'has-right');
        return;
      }
      const hasLeft = nav.scrollLeft > 2;
      const hasRight = nav.scrollLeft < overflow - 2;
      if (prevBtn) prevBtn.hidden = !hasLeft;
      if (nextBtn) nextBtn.hidden = !hasRight;
      wrap.classList.toggle('has-left', hasLeft);
      wrap.classList.toggle('has-right', hasRight);
    };

    wrap._updateTabArrows = updateArrows;

    // Smooth mouse-wheel -> horizontal scroll when pointer is over the sub-nav
    let targetLeft = nav.scrollLeft;
    let wheelRaf = 0;
    const stepWheel = () => {
      const max = Math.max(0, nav.scrollWidth - nav.clientWidth);
      if (targetLeft < 0) targetLeft = 0;
      if (targetLeft > max) targetLeft = max;
      const diff = targetLeft - nav.scrollLeft;
      if (Math.abs(diff) <= 0.75) {
        nav.scrollLeft = targetLeft;
        wheelRaf = 0;
        updateArrows();
        return;
      }
      nav.scrollLeft += diff * 0.28;
      wheelRaf = requestAnimationFrame(stepWheel);
    };

    const stepScroll = dir => {
      const max = Math.max(0, nav.scrollWidth - nav.clientWidth);
      const step = Math.max(180, Math.round(nav.clientWidth * 0.55));
      const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      targetLeft = Math.max(0, Math.min(max, nav.scrollLeft + dir * step));
      if (reduced) {
        if (wheelRaf) { cancelAnimationFrame(wheelRaf); wheelRaf = 0; }
        nav.scrollLeft = targetLeft;
        updateArrows();
      } else if (!wheelRaf) {
        wheelRaf = requestAnimationFrame(stepWheel);
      }
    };
    if (prevBtn) prevBtn.onclick = e => { e.stopPropagation(); stepScroll(-1); };
    if (nextBtn) nextBtn.onclick = e => { e.stopPropagation(); stepScroll(1); };

    wrap.addEventListener('wheel', e => {
      const max = nav.scrollWidth - nav.clientWidth;
      if (max <= 2) return;
      const raw = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
      if (!raw) return;
      e.preventDefault();
      if (!wheelRaf) targetLeft = nav.scrollLeft;
      const mult = e.deltaMode === 1 ? 36 : (e.deltaMode === 2 ? nav.clientWidth * 0.8 : 1);
      targetLeft += raw * mult * 1.15;
      if (!wheelRaf) wheelRaf = requestAnimationFrame(stepWheel);
    }, { passive: false });

    // Click-drag horizontal scrolling without breaking clicks on tabs
    let down = false;
    let startX = 0;
    let startLeft = 0;
    let dragged = false;
    nav.addEventListener('mousedown', e => {
      if (e.button !== 0 || e.target.closest('button.tab-scroll-btn, input')) return;
      down = true;
      dragged = false;
      startX = e.clientX;
      startLeft = nav.scrollLeft;
      if (wheelRaf) { cancelAnimationFrame(wheelRaf); wheelRaf = 0; }
    });
    const onMove = e => {
      if (!document.body.contains(nav)) {
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
        return;
      }
      if (!down) return;
      const dx = e.clientX - startX;
      if (!dragged && Math.abs(dx) > 6) {
        dragged = true;
        nav.classList.add('is-dragging');
      }
      if (dragged) {
        nav.scrollLeft = startLeft - dx;
      }
    };
    const onUp = () => {
      if (!document.body.contains(nav)) {
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
        return;
      }
      if (!down) return;
      down = false;
      if (dragged) {
        nav.classList.remove('is-dragging');
        setTimeout(() => { dragged = false; }, 60);
      }
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    nav.addEventListener('dragstart', e => e.preventDefault());
    nav.addEventListener('click', e => {
      if (dragged) {
        e.preventDefault();
        e.stopPropagation();
      }
    }, true);

    nav.addEventListener('scroll', () => {
      if (!wheelRaf) targetLeft = nav.scrollLeft;
      updateArrows();
    }, { passive: true });

    if (typeof ResizeObserver === 'function') {
      const ro = new ResizeObserver(() => updateArrows());
      ro.observe(nav);
    }
    requestAnimationFrame(() => {
      updateArrows();
      this.scrollActiveTabIntoView(nav, true);
      updateArrows();
      requestAnimationFrame(() => {
        this.scrollActiveTabIntoView(nav, true);
        updateArrows();
      });
    });
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => {
        if (document.body.contains(nav)) {
          this.scrollActiveTabIntoView(nav, true);
          updateArrows();
        }
      }).catch(() => {});
    }
  },

  initWorkspaceTabNav() {
    document.querySelectorAll('[data-tabs-wrap]').forEach(wrap => this.initTabStrip(wrap));
  },

  filterWorkspaceApps(query) {
    const term = query.toLowerCase().trim();
    document.querySelectorAll('.workspace-tab').forEach(tab => {
      tab.style.display = !term || tab.textContent.toLowerCase().includes(term) ? 'flex' : 'none';
    });
    document.querySelectorAll('[data-tabs-wrap]').forEach(w => w._updateTabArrows && w._updateTabArrows());
  },

  /* ---------------- navigation model ---------------- */
  NAV: [
    { group: 'Overview', items: [
      { path: '#/dashboard', label: 'Dashboard', icon: '&#9636;', mod: 'dashboard' },
      { path: '#/documents', label: 'Document Center', icon: '&#9783;', mod: 'dashboard' },
      { path: '#/notifications', label: 'Notifications', icon: '&#128276;', mod: 'dashboard' },
      { path: '#/ai/command-centre', label: 'AI Command Centre', icon: '&#10022;', mod: 'dashboard' },
      { path: '#/my-plan', label: 'My Plan', icon: '&#128179;', mod: 'dashboard' },
      { path: '#/apps', label: 'All Apps', icon: '&#9638;', mod: 'dashboard' },
      { path: '#/onboarding', label: 'Get Started', icon: '&#10024;', mod: 'dashboard' }
      ,{ path: '#/my-backup', label: 'My Data Backup', icon: '&#128190;', mod: 'dashboard' }
    ]},
    { group: 'All Apps', items: [
      { path: '#/apps', label: 'Business Apps', icon: '&#9638;', mod: 'dashboard' }
    ]},
    { group: 'Backup & Restore', items: [
      { path: '#/my-backup', label: 'My Data Backup', icon: '&#128190;', mod: 'dashboard' }
    ]},
    { group: 'CRM', items: [
      { path: '#/crm/intelligence', label: 'Customer Intelligence', icon: '&#9673;', mod: 'crm' },
      { path: '#/crm/automation', label: 'Sales Automation', icon: '&#9889;', mod: 'crm' },
      { path: '#/crm/leads', label: 'Leads', icon: '&#9737;', mod: 'crm' },
      { path: '#/crm/customers', label: 'Customers', icon: '&#9823;', mod: 'crm' },
      { path: '#/crm/contacts', label: 'Contacts', icon: '&#9787;', mod: 'crm' },
      { path: '#/crm/deals', label: 'Deals Pipeline', icon: '&#9670;', mod: 'crm' },
      { path: '#/crm/tasks', label: 'Tasks & Follow-ups', icon: '&#10003;', mod: 'crm' },
      { path: '#/crm/meetings', label: 'Meetings', icon: '&#128197;', mod: 'crm' },
      { path: '#/crm/daily-work', label: 'Daily Work Centre', icon: '&#9889;', mod: 'crm' },
      { path: '#/crm/late-payments', label: 'Late Payments', icon: '&#9888;', mod: 'crm' }
    ]},
    { group: 'Sales', items: [
      { path: '#/sales/recurring', label: 'Recurring & Payments', icon: '&#8635;', mod: 'sales' },
      { path: '#/sales/quotations', label: 'Quotations', icon: '&#9998;', mod: 'sales' },
      { path: '#/sales/ai-quote', label: 'AI Quote Draft', icon: '&#10022;', mod: 'sales' },
      { path: '#/sales/documents', label: 'Sales Documents', icon: '&#9636;', mod: 'sales' },
      { path: '#/sales/orders', label: 'Sales Orders', icon: '&#8865;', mod: 'sales' },
      { path: '#/sales/invoices', label: 'GST Invoices', icon: '&#8377;', mod: 'sales' },
      { path: '#/sales/receipts', label: 'Receipts', icon: '&#9986;', mod: 'sales' },
      { path: '#/sales/credit-notes', label: 'Credit Notes', icon: '&#8634;', mod: 'sales' }
      ,{ path: '#/sales/visits', label: 'Sales Visits', icon: '&#128205;', mod: 'sales' }
      ,{ path: '#/sales/dispatches', label: 'Dispatch', icon: '&#128666;', mod: 'sales' }
      ,{ path: '#/sales/gate-passes', label: 'Gate Passes', icon: '&#127915;', mod: 'sales' }
      ,{ path: '#/sales/collections', label: 'Collections Centre', icon: '&#128176;', mod: 'sales' }
      ,{ path: '#/sales/b2b-commerce', label: 'B2B Commerce', icon: '&#128722;', mod: 'sales' }
    ]},
    { group: 'Purchase', items: [
      { path: '#/purchase/requisitions', label: 'Requisitions', icon: '&#9997;', mod: 'purchase' },
      { path: '#/purchase/rfqs', label: 'RFQs & Quotes', icon: '&#9878;', mod: 'purchase' },
      { path: '#/purchase/orders', label: 'Purchase Orders', icon: '&#9644;', mod: 'purchase' },
      { path: '#/purchase/grns', label: 'GRN / Receipts', icon: '&#10515;', mod: 'purchase' },
      { path: '#/purchase/suppliers', label: 'Suppliers', icon: '&#9881;', mod: 'purchase' }
      ,{ path: '#/purchase/billing', label: 'Vendor Billing', icon: '&#8377;', mod: 'purchase' }
      ,{ path: '#/purchase/matching', label: '3-Way Match & Landed Cost', icon: '&#8801;', mod: 'purchase' }
    ]},
    { group: 'Inventory', items: [
      { path: '#/inventory/products', label: 'Products', icon: '&#9635;', mod: 'inventory' },
      { path: '#/inventory/summary', label: 'Stock Summary', icon: '&#9638;', mod: 'inventory' },
      { path: '#/inventory/ledger', label: 'Stock Ledger', icon: '&#8801;', mod: 'inventory' },
      { path: '#/inventory/reservations', label: 'Reservations', icon: '&#9673;', mod: 'inventory' }
      ,{ path: '#/inventory/price-lists', label: 'Price Lists', icon: '&#127991;', mod: 'inventory' }
      ,{ path: '#/inventory/assets', label: 'Assets', icon: '&#127970;', mod: 'inventory' }
      ,{ path: '#/inventory/damage-loss', label: 'Damage / Loss', icon: '&#9888;', mod: 'inventory' }
      ,{ path: '#/inventory/quality', label: 'Quality & Traceability', icon: '&#10003;', mod: 'inventory' }
      ,{ path: '#/inventory/warehouses', label: 'Warehouses', icon: '&#127970;', mod: 'inventory' }
      ,{ path: '#/inventory/warehouse-operations', label: 'Warehouse Operations', icon: '&#9638;', mod: 'inventory' }
    ]},
    { group: 'Manufacturing', items: [
      { path: '#/manufacturing/planning', label: 'MRP & Work Centres', icon: '&#9881;', mod: 'manufacturing' },
      { path: '#/manufacturing/boms', label: 'BOMs', icon: '&#8981;', mod: 'manufacturing' },
      { path: '#/manufacturing/jobs', label: 'Job Orders', icon: '&#9883;', mod: 'manufacturing' }
    ]},
    { group: 'Service', items: [
      { path: '#/service/dispatch', label: 'Dispatch & Knowledge', icon: '&#9992;', mod: 'service' },
      { path: '#/service/amc', label: 'AMC Contracts', icon: '&#9742;', mod: 'service' },
      { path: '#/service/tickets', label: 'Service Tickets', icon: '&#9873;', mod: 'service' },
      { path: '#/service/vapt', label: 'VAPT Assessments', icon: '&#128737;', mod: 'service' },
      { path: '#/service/sla-control', label: 'SLA & Technician Control', icon: '&#9201;', mod: 'service' }
    ]},
    { group: 'Accounts', items: [
      { path: '#/finance/accounts', label: 'Chart of Accounts', icon: '&#8721;', mod: 'finance' },
      { path: '#/finance/journals', label: 'Journal Entries', icon: '&#8776;', mod: 'finance' },
      { path: '#/finance/expenses', label: 'Expenses', icon: '&#8364;', mod: 'finance' },
      { path: '#/finance/banking', label: 'Banking & Reconciliation', icon: '&#127974;', mod: 'finance' },
      { path: '#/finance/production-controls', label: 'Production Controls', icon: '&#128274;', mod: 'finance' },
      { path: '#/finance/petty-cash', label: 'Petty Cash', icon: '&#128181;', mod: 'finance' },
      { path: '#/finance/cost-centers', label: 'Cost Centres', icon: '&#9678;', mod: 'finance' },
      { path: '#/finance/cheques', label: 'Cheque Status', icon: '&#9745;', mod: 'finance' },
      { path: '#/finance/gst-dashboard', label: 'GST Dashboard', icon: '&#8377;', mod: 'finance' },
      { path: '#/finance/pnl', label: 'Profit & Loss', icon: '&#8593;', mod: 'finance' },
      { path: '#/finance/ledgers', label: 'Ledgers & Statements', icon: '&#9776;', mod: 'finance' },
      { path: '#/finance/customer-accounts', label: 'Customer Accounts', icon: '&#128101;', mod: 'finance' }
    ]},
    { group: 'HR', items: [
      { path: '#/hr/self-service', label: 'My Employee Desk', icon: '&#128100;', mod: 'hr' },
      { path: '#/hr/employees', label: 'Employees', icon: '&#9786;', mod: 'hr' },
      { path: '#/hr/attendance', label: 'Attendance', icon: '&#9200;', mod: 'hr' },
      { path: '#/hr/payroll', label: 'Payroll & Payslips', icon: '&#8377;', mod: 'hr' },
      { path: '#/hr/leaves', label: 'Leave Requests', icon: '&#9203;', mod: 'hr' }
    ]},
    { group: 'Projects', items: [
      { path: '#/projects/board', label: 'Projects & Work Orders', icon: '&#128193;', mod: 'projects' }
    ]},
    { group: 'Operations', items: [
      { path: '#/operations/inbox', label: 'Operations Inbox', icon: '&#9889;', mod: 'operations' }
    ]},
    { group: 'Reports', items: [
      { path: '#/reports/builder', label: 'Custom Report Builder', icon: '&#9881;', mod: 'reports' },
      { path: '#/reports/command', label: 'Report Centre', icon: '&#128202;', mod: 'reports' },
      { path: '#/reports/sales', label: 'Sales Report', icon: '&#8613;', mod: 'reports' },
      { path: '#/reports/receivables', label: 'Receivable Aging', icon: '&#8987;', mod: 'reports' },
      { path: '#/reports/stock', label: 'Stock Valuation', icon: '&#9639;', mod: 'reports' },
      { path: '#/reports/funnel', label: 'Lead Funnel', icon: '&#9711;', mod: 'reports' },
      { path: '#/reports/service', label: 'Service Summary', icon: '&#9889;', mod: 'reports' }
    ]},
    { group: 'Communication', items: [
      { path: '#/communication/governance', label: 'Consent & Segments', icon: '&#10003;', mod: 'communication' },
      { path: '#/communication/email', label: 'Email Center', icon: '&#9993;', mod: 'communication' },
      { path: '#/communication/history', label: 'Communication History', icon: '&#8635;', mod: 'communication' },
      { path: '#/communication/analytics', label: 'Delivery Analytics', icon: '&#9636;', mod: 'communication' }
    ]},
    { group: 'WhatsApp', items: [
      { path: '#/whatsapp/inbox', label: 'Workspace', icon: '&#128172;', mod: 'whatsapp' },
      { path: '#/whatsapp/web', label: 'Connection Centre', icon: '&#127760;', mod: 'whatsapp' },
      { path: '#/whatsapp/contacts', label: 'Contacts', icon: '&#128101;', mod: 'whatsapp' },
      { path: '#/whatsapp/reminders', label: 'Reminders', icon: '&#9200;', mod: 'whatsapp' },
      { path: '#/whatsapp/templates', label: 'Templates', icon: '&#128196;', mod: 'whatsapp' },
      { path: '#/whatsapp/ai', label: 'AI Assistant', icon: '&#10024;', mod: 'whatsapp' },
      { path: '#/whatsapp/logs', label: 'Logs & Analytics', icon: '&#8635;', mod: 'whatsapp' },
      { path: '#/whatsapp/settings', label: 'Setup & Preferences', icon: '&#9881;', mod: 'whatsapp' }
    ]},
    { group: 'Automations', items: [
      { path: '#/automation/dashboard', label: 'Overview', icon: '&#9889;', mod: 'automation' },
      { path: '#/automation/marketplace', label: 'Marketplace', icon: '&#128218;', mod: 'automation' },
      { path: '#/automation/ai-builder', label: 'AI Builder', icon: '&#10024;', mod: 'automation' },
      { path: '#/automation/builder', label: 'Workflow Editor', icon: '&#128279;', mod: 'automation' },
      { path: '#/automation/executions', label: 'Execution Logs', icon: '&#9201;', mod: 'automation' },
      { path: '#/automation/settings', label: 'Approvals & Webhooks', icon: '&#9881;', mod: 'automation' }
    ]},
    { group: 'Data Import', items: [
      { path: '#/data-package', label: 'Data Package Studio', icon: '&#10024;', mod: 'dataImport' },
      { path: '#/data-import', label: 'Smart Data Import', icon: '&#8682;', mod: 'dataImport' },
      { path: '#/client-documents', label: 'Client Documents', icon: '&#9636;', mod: 'dataImport' }
    ]},
    { group: 'Administration', items: [
      { path: '#/admin/api-hub', label: 'API & Integration Hub', icon: '&#8644;', mod: 'admin' },
      { path: '#/admin/security', label: 'Security Centre', icon: '&#128737;', mod: 'admin' },
      { path: '#/sales/b2b-commerce', label: 'B2B Commerce', icon: '&#128722;', mod: 'sales' },
      { path: '#/admin/subscription', label: 'Plan & Subscription', icon: '&#128179;', mod: 'admin' },
      { path: '#/admin/subscription-manager', label: 'Subscription Manager', icon: '&#128179;', mod: 'admin', superOnly: true },
      { path: '#/admin/platform', label: 'Platform Control', icon: '&#9733;', mod: 'admin', superOnly: true },
      { path: '#/admin/localization', label: 'Global Localization', icon: '&#127758;', mod: 'admin', superOnly: true },
      { path: '#/admin/users', label: 'Users & Roles', icon: '&#9820;', mod: 'admin' },
      { path: '#/admin/approvals', label: 'Approval Center', icon: '&#10003;', mod: 'admin' },
      { path: '#/admin/hosting', label: 'Hosting & Domains', icon: '&#127760;', mod: 'admin' },
      { path: '#/admin/integrations', label: 'Live Integrations', icon: '&#9881;', mod: 'admin' },
      { path: '#/admin/branches', label: 'Branches', icon: '&#8962;', mod: 'admin' },
      { path: '#/admin/settings', label: 'Company Settings', icon: '&#9881;', mod: 'admin' },
      { path: '#/admin/sequences', label: 'Numbering Series', icon: '&#8477;', mod: 'admin' },
      { path: '#/admin/audit', label: 'Audit Log', icon: '&#9000;', mod: 'admin' }
    ]}
  ],

  /* ---------------- sidebar ---------------- */
  buildSidebar() {
    const sb = document.getElementById('sidebar');
    const cur = location.hash || '#/dashboard';
    const groups = this.visibleNavGroups();
    const activeGroup = groups.find(group => {
      const root = this.workspaceRootForGroup(group.group);
      return group.items.some(item => cur.startsWith(item.path)) ||
        (root && (cur === '#/' + root || cur.startsWith('#/' + root + '/')));
    });
    const activeKey = activeGroup ? this.navGroupKey(activeGroup.group) : null;
    if (this.state.lastNavHash !== cur) {
      this.state.openNavGroup = activeKey;
      this.state.lastNavHash = cur;
    }

    const dividerBefore = new Set(['Operations', 'Administration']);
    let html = `<a class="rail__brand" href="#/dashboard">
      <div class="rail__logo-wrap"><img src="/assets/tech-defenders-logo.webp" alt="Tech Defenders"></div>
      <div class="rail__brand-copy"><b class="rail__name">Tech Defenders</b><span class="rail__sub">One</span></div>
    </a>
    <button type="button" class="rail__toggle" id="btn-collapse" onclick="Core.toggleCollapse()" title="Toggle sidebar (Ctrl+B)" aria-label="Toggle sidebar">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="m15 18-6-6 6-6"/></svg>
    </button>
    <nav class="rail__nav" aria-label="Primary navigation">
      <div class="rail__pill" aria-hidden="true"></div>`;

    for (const group of groups) {
      if (dividerBefore.has(group.group)) {
        html += `<div class="rail__divider" role="separator"></div>`;
      }
      const root = this.workspaceRootForGroup(group.group);
      const rootPath = root ? '#/' + root : null;
      const targetPath = group.group === 'Overview' ? '#/dashboard' : (rootPath || group.items[0].path);
      const parentActive = group.group === 'Overview'
        ? (cur === '#/dashboard' || cur === '#/' || ['#/documents', '#/notifications', '#/ai/command-centre', '#/my-plan', '#/onboarding'].some(p => cur.startsWith(p)))
        : (group.items.some(item => cur === item.path || cur.startsWith(item.path + '/')) ||
          (rootPath && (cur === rootPath || cur.startsWith(rootPath + '/'))));
      const hasLiveDot = group.group === 'Operations' || group.group === 'Communication' || group.group === 'WhatsApp';

      html += `<a href="${targetPath}" class="rail__it nav-item ${parentActive ? 'active' : ''}" data-path="${targetPath}" data-label="${this.esc(group.group)}" title="${this.esc(group.group)}">
        <span class="rail__ico">${this.navIcon(targetPath)}</span>
        <span class="rail__label lbl">${this.esc(group.group)}</span>
        ${hasLiveDot ? '<span class="rail__dot" aria-hidden="true"></span>' : ''}
      </a>`;
    }

    const u = this.state.user;
    html += `</nav><div class="rail__foot">
      <a href="#/admin/settings" class="rail__user" title="${this.esc(u.name)}">
        <div class="avatar">${this.esc((u.name || '?').split(' ').map(w => w[0]).slice(0, 2).join('').toUpperCase())}</div>
        <div class="rail__user-meta"><b>${this.esc(u.name)}</b><span>${this.esc(this.roleLabel(u.role))}</span></div>
      </a>
    </div>`;
    sb.innerHTML = html;
    if (window.MercioMotion) {
      window.MercioMotion.bindRailTooltips();
      window.MercioMotion.syncRailPill(true);
    }
  },

  openNavGroup(key) {
    this.state.openNavGroup = key;
    const shell = document.getElementById('app-shell');
    if (shell.classList.contains('collapsed') && !window.matchMedia('(max-width: 900px)').matches) { shell.classList.remove('collapsed'); document.body.classList.remove('rail-collapsed'); }
    this.buildSidebar();
    if (window.matchMedia('(max-width: 900px)').matches) shell.classList.add('mobile-nav-open');
  },

  /*
    for (const g of groups) {
      const visible = g.items.filter(it =>
        (!it.superOnly || this.state.user.role === 'super_admin') &&
        (!it.mod || this.can(it.mod, 'view')) && this.canApp(it.path)
      );
      if (!visible.length) continue;
      const key = this.navGroupKey(g.group);
      if (g.group === 'Overview') {
        const item = visible[0];
        html += `<div class="nav-group nav-overview"><a href="${item.path}" class="nav-item nav-overview-link ${cur.startsWith(item.path) ? 'active' : ''}" data-path="${item.path}">
          <span class="nav-ico">${this.navIcon(item.path)}</span><span class="lbl">${item.label}</span></a></div>`;
        continue;
      }
      const open = this.state.openNavGroup === key;
      html += `<section class="nav-group nav-accordion ${open ? 'open' : ''}" data-nav-group="${key}">
        <button type="button" class="nav-group-toggle" aria-expanded="${open}" aria-controls="nav-panel-${key}" onclick="Core.toggleNavGroup('${key}')">
          <span class="nav-ico">${this.navIcon(visible[0].path)}</span><span class="nav-group-name">${this.esc(g.group)}</span><span class="nav-group-count">${visible.length}</span><span class="nav-chevron" aria-hidden="true">&#8964;</span>
        </button><div class="nav-group-items" id="nav-panel-${key}">`;
      for (const it of visible) {
        html += `<a href="${it.path}" class="nav-item ${cur.startsWith(it.path) ? 'active' : ''}" data-path="${it.path}">
          <span class="nav-ico">${this.navIcon(it.path)}</span><span class="lbl">${it.label}</span></a>`;
      }
      html += `</div></section>`;
    }
    const u = this.state.user;
    html += `
      <div class="side-foot">
        <div class="side-user">
          <div class="avatar">${this.esc((u.name || '?').split(' ').map(w => w[0]).slice(0, 2).join('').toUpperCase())}</div>
          <div class="side-user-meta"><b>${this.esc(u.name)}</b><span>${this.esc(this.roleLabel(u.role))}</span></div>
        </div>
      </div>`;
    sb.innerHTML = html;
  },*/

  navGroupKey(label) {
    return String(label || '').toLowerCase().replace(/[^a-z0-9]+/g, '-');
  },

  visibleNavGroups() {
    return this.NAV.map(group => ({ ...group, items: group.items.filter(item =>
      (!item.superOnly || this.state.user.role === 'super_admin') &&
      (!item.mod || this.can(item.mod, 'view')) && this.canApp(item.path)
    ) })).filter(group => group.items.length);
  },

  toggleNavGroup(key) {
    const shell = document.getElementById('app-shell');
    if (shell.classList.contains('collapsed') && !window.matchMedia('(max-width: 900px)').matches) { shell.classList.remove('collapsed'); document.body.classList.remove('rail-collapsed'); }
    this.state.openNavGroup = this.state.openNavGroup === key ? null : key;
    this.buildSidebar();
  },

  filterLauncherApps(q) {
    const term = q.toLowerCase();
    document.querySelectorAll('.app-dock-group').forEach(group => {
      const groupName = group.dataset.groupName.toLowerCase();
      const links = [...group.querySelectorAll('.app-dock-link')];
      const matching = links.filter(link => link.textContent.toLowerCase().includes(term));
      const visible = !term || groupName.includes(term) || matching.length;
      group.style.display = visible ? 'grid' : 'none';
      links.forEach(link => {
        link.style.display = !term || groupName.includes(term) || link.textContent.toLowerCase().includes(term) ? 'flex' : 'none';
      });
    });
  },

  appLauncher() {
    const groups = this.visibleNavGroups().filter(group => group.group !== 'Overview');
    if (!groups.length) return '';
    return `<section class="app-dock" aria-labelledby="app-dock-title">
      <div class="app-dock-head">
        <div><span>QUICK LAUNCH</span><h2 id="app-dock-title">Your business workspace</h2><p>Jump directly to the applications available to your role.</p></div>
        <input class="app-dock-search" type="search" placeholder="Filter apps..." oninput="Core.filterLauncherApps(this.value)" aria-label="Filter business apps">
      </div>
      <div class="app-dock-grid">${groups.map(group => `
        <article class="app-dock-group" data-group-name="${this.esc(group.group)}">
          <a class="app-dock-group-head" href="#/${this.workspaceRootForGroup(group.group)}">
            <span>${this.navIcon(group.items[0].path)}</span>
            <div><b>${this.esc(group.group)}</b><small>${group.items.length} ${group.items.length === 1 ? 'app' : 'apps'} · ${this.esc(this.workspaceDescription(group.group))}</small></div>
          </a>
          <div class="app-dock-links">${group.items.slice(0, 4).map(item => `<a class="app-dock-link" href="${item.path}"><span>${this.navIcon(item.path)}</span>${this.esc(item.label)}<b>&#8594;</b></a>`).join('')}</div>
        </article>`).join('')}</div>
    </section>`;
  },

  toggleDashboardApp(key) {
    this.state.openDashboardApp = this.state.openDashboardApp === key ? null : key;
    document.querySelectorAll('[data-dashboard-app]').forEach(module => {
      const open = module.dataset.dashboardApp === this.state.openDashboardApp;
      module.classList.toggle('open', open);
      const toggle = module.querySelector('.app-module-toggle');
      if (toggle) toggle.setAttribute('aria-expanded', String(open));
    });
  },

  toggleCollapse() {
    const shell = document.getElementById('app-shell');
    if (window.matchMedia('(max-width: 900px)').matches) {
      shell.classList.toggle('mobile-nav-open');
    } else {
      const collapsed = shell.classList.toggle('collapsed');
      document.body.classList.toggle('rail-collapsed', collapsed);
      if (window.MercioMotion) window.MercioMotion.animateRailToggle(collapsed);
    }
  },

  shortOrgLabel(name) {
    const clean = String(name || 'Workspace')
      .replace(/\b(Pvt\.?\s*Ltd\.?|Private Limited|LLP|LLC|Inc\.?|Corp\.?|Limited|Co\.?)\b/gi, '')
      .replace(/\s+/g, ' ')
      .trim();
    const parts = clean.split(' ').filter(Boolean);
    if (parts.length >= 3) {
      return parts.slice(0, 2).map(w => w[0].toUpperCase()).join('') + ' ' + parts[2];
    }
    if (clean.length <= 14) return clean || 'Workspace';
    if (parts.length === 2) return parts[0][0].toUpperCase() + '. ' + parts[1].slice(0, 10);
    return clean.slice(0, 12);
  },

  /* ---------------- topbar ---------------- */
  buildTopbar() {
    const u = this.state.user;
    const orgChip = document.getElementById('org-chip');
    const orgName = this.state.org.name || 'Workspace';
    orgChip.innerHTML = `<span class="org-chip__full">${this.esc(orgName)}</span><span class="org-chip__short" aria-hidden="true">${this.esc(this.shortOrgLabel(orgName))}</span>`;
    orgChip.setAttribute('aria-label', orgName);
    orgChip.title = u.role === 'super_admin'
      ? `${orgName} — Switch active organization`
      : orgName;
    orgChip.onclick = () => {
      if (u.role === 'super_admin') this.openOrganizationSwitcher();
    };
    document.getElementById('user-avatar').textContent = (u.name || '?').split(' ').map(w => w[0]).slice(0, 2).join('').toUpperCase();

    const mobileMenu = document.getElementById('btn-mobile-menu');
    if (mobileMenu) mobileMenu.onclick = () => this.toggleCollapse();
    this.updateTopbarContext(location.hash);
    document.getElementById('nav-overlay').onclick = () => document.getElementById('app-shell').classList.remove('mobile-nav-open');
    document.getElementById('sidebar').addEventListener('click', e => {
      if (e.target.closest('.nav-item, .rail__brand, .rail__user') && window.matchMedia('(max-width: 900px)').matches) {
        document.getElementById('app-shell').classList.remove('mobile-nav-open');
      }
    });
    const mobileSearchBtn = document.getElementById('btn-mobile-search');
    if (mobileSearchBtn) {
      mobileSearchBtn.onclick = e => {
        e.stopPropagation();
        const shell = document.getElementById('app-shell');
        const open = shell.classList.toggle('mobile-search-open');
        if (open) setTimeout(() => document.getElementById('global-search')?.focus(), 40);
      };
    }

    /* global search: categorized suggestions, recent searches, keyboard navigation */
    const gs = document.getElementById('global-search');
    const pop = document.getElementById('search-pop');
    let searchTimer = null;
    let searchResults = [];
    let searchActive = -1;
    let recentSearches = null;
    const openSearchPop = () => {
      const wasHidden = pop.classList.contains('hidden');
      pop.classList.remove('hidden');
      if (wasHidden && window.MercioMotion) window.MercioMotion.animatePopoverOpen(pop);
    };
    const saveRecent = q => { if (q && q.length >= 3) Core.post('/hub/search/recent', { q }).catch(() => {}); };
    const paintSearch = () => {
      const groups = new Map();
      searchResults.forEach(r => { if (!groups.has(r.type)) groups.set(r.type, []); groups.get(r.type).push(r); });
      let idx = -1;
      pop.innerHTML = [...groups.entries()].map(([type, rows]) => `
        <div class="search-group">${Core.esc(type)}</div>
        ${rows.map(r => { idx++; const active = idx === searchActive; return `<a href="${Core.esc(r.link || '#/dashboard')}" class="search-item ${active ? 'is-active' : ''}" data-idx="${idx}"><span><b>${Core.esc(r.label)}</b>${r.sub ? `<small>${Core.esc(r.sub)}</small>` : ''}</span><span class="st">${Core.esc(r.type)}</span></a>`; }).join('')}`).join('');
      pop.querySelectorAll('.search-item').forEach(el => {
        el.addEventListener('mousedown', e => e.preventDefault());
        el.onclick = e => { e.preventDefault(); saveRecent(gs.value.trim()); pop.classList.add('hidden'); location.hash = el.getAttribute('href'); };
      });
    };
    const showRecent = async () => {
      if (!recentSearches) { try { recentSearches = (await Core.get('/hub/search/recent')).recent || []; } catch (_) { recentSearches = []; } }
      if (!recentSearches.length) { pop.innerHTML = '<div class="dd-empty">Type at least 3 characters to search every record</div>'; }
      else {
        pop.innerHTML = '<div class="search-group">Recent searches</div>' + recentSearches.map(q =>
          `<a href="#" class="search-item search-recent"><span><b>${Core.esc(q)}</b></span><span class="st">Recent</span></a>`).join('');
        pop.querySelectorAll('.search-recent').forEach((el, i) => {
          el.onclick = e => { e.preventDefault(); gs.value = recentSearches[i]; gs.dispatchEvent(new Event('input')); gs.focus(); };
        });
      }
      openSearchPop();
    };
    gs.addEventListener('input', () => {
      clearTimeout(searchTimer);
      const q = gs.value.trim();
      if (!q) { searchResults = []; searchActive = -1; showRecent(); return; }
      if (q.length < 3) { pop.innerHTML = '<div class="dd-empty">Type at least 3 characters to search every record</div>'; openSearchPop(); return; }
      searchTimer = setTimeout(async () => {
        try {
          const d = await Core.get('/dashboard/search?q=' + encodeURIComponent(q));
          searchResults = d.results || [];
          searchActive = searchResults.length ? 0 : -1;
          if (searchResults.length) paintSearch();
          else pop.innerHTML = '<div class="dd-empty">No matches found</div>';
          openSearchPop();
        } catch (_) {}
      }, 180);
    });
    gs.addEventListener('focus', () => { if (gs.value.trim().length < 3) showRecent(); else if (searchResults.length) { paintSearch(); openSearchPop(); } });
    gs.addEventListener('keydown', e => {
      if (pop.classList.contains('hidden')) return;
      if (e.key === 'ArrowDown') { e.preventDefault(); searchActive = Math.min(searchResults.length - 1, searchActive + 1); paintSearch(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); searchActive = Math.max(0, searchActive - 1); paintSearch(); }
      else if (e.key === 'Enter') {
        e.preventDefault();
        const r = searchResults[searchActive];
        if (r && r.link) { saveRecent(gs.value.trim()); pop.classList.add('hidden'); location.hash = r.link; }
      } else if (e.key === 'Escape') pop.classList.add('hidden');
    });
    document.addEventListener('click', e => {
      if (!e.target.closest('.global-search') && !e.target.closest('#btn-mobile-search')) {
        pop.classList.add('hidden');
        document.getElementById('app-shell')?.classList.remove('mobile-search-open');
      }
      if (!e.target.closest('.notif-wrap')) document.getElementById('notif-dd').classList.add('hidden');
      if (!e.target.closest('.user-wrap') && !e.target.closest('#btn-quickcreate')) document.getElementById('user-dd').classList.add('hidden');
    });
    pop.addEventListener('click', e => { if (e.target.closest('a')) pop.classList.add('hidden'); });

    /* notifications */
    document.getElementById('btn-notif').onclick = () => this.toggleNotif();

    /* user menu */
    document.getElementById('btn-user').onclick = () => {
      const dd = document.getElementById('user-dd');
      const wasOpen = !dd.classList.contains('hidden') && dd.dataset.mode === 'user';
      if (wasOpen) { dd.classList.add('hidden'); return; }
      dd.dataset.mode = 'user';
      dd.style.width = '240px';
      dd.innerHTML = `
        <div class="dd-head"><div>${this.esc(u.name)}<br><small class="muted" style="font-weight:500">${this.esc(u.email)}</small></div></div>
        <a class="user-menu-item" href="#/admin/settings">Workspace settings</a>
        <button class="user-menu-item" id="um-signout">Sign out</button>`;
      dd.classList.remove('hidden');
      if (window.MercioMotion) window.MercioMotion.animatePopoverOpen(dd);
      dd.querySelector('#um-signout').onclick = async () => {
        try { await this.post('/auth/logout'); } catch (_) {}
        location.href = '/';
      };
    };

    /* quick create */
    document.getElementById('btn-quickcreate').onclick = e => {
      e.stopPropagation();
      const dd = document.getElementById('user-dd');
      dd.dataset.mode = 'quick';
      const items = [];
      if (this.can('crm', 'create')) items.push(['New Lead', "Pages.openLeadForm()"]);
      if (this.can('crm', 'create')) items.push(['New Customer', "Pages.openCustomerForm()"]);
      if (this.can('sales', 'create')) items.push(['New Quotation', "location.hash='#/sales/quotations/new'"]);
      if (this.can('sales', 'create')) items.push(['New GST Invoice', "location.hash='#/sales/invoices/new'"]);
      if (this.can('service', 'create')) items.push(['New Ticket', "Pages.openTicketForm()"]);
      if (this.can('inventory', 'create')) items.push(['New Product', "location.hash='#/inventory/products/new'"]);
      dd.className = 'dropdown';
      dd.style.width = '220px';
      dd.innerHTML = '<div class="dd-head">Quick create</div>' +
        items.map(([l, c]) => `<button class="user-menu-item" onclick="${c};document.getElementById('user-dd').classList.add('hidden')">${l}</button>`).join('');
      dd.classList.remove('hidden');
      if (window.MercioMotion) window.MercioMotion.animatePopoverOpen(dd);
    };
  },

  updateNotifBadgeCount(unread) {
    const badge = document.getElementById('notif-dot');
    if (!badge) return;
    const n = Number(unread || 0);
    badge.textContent = n > 99 ? '99+' : String(n);
    badge.classList.toggle('is-zero', n === 0);
  },

  async toggleNotif() {
    const dd = document.getElementById('notif-dd');
    const btn = document.getElementById('btn-notif');
    if (!dd.classList.contains('hidden')) { dd.classList.add('hidden'); return; }
    if (window.MercioMotion) window.MercioMotion.ringBell(btn);
    try {
      const d = await this.get('/dashboard/notifications');
      this.updateNotifBadgeCount(d.unread);
      dd.innerHTML = `
        <div class="dd-head">Notifications ${d.unread ? `<button class="btn btn-ghost btn-sm" id="mark-read">Mark all read</button>` : ''}</div>
        <div class="dd-list">${d.notifications.length
          ? d.notifications.map(n => {
              const tag = n.link && /^#\/[a-z0-9/_-]+$/i.test(n.link) ? 'a' : 'div';
              const href = tag === 'a' ? ` href="${this.esc(n.link)}"` : '';
              return `<${tag}${href} class="dd-item"><b>${this.esc(n.title)}</b><small>${this.esc(n.body)}</small></${tag}>`;
            }).join('')
          : '<div class="dd-empty">You are all caught up.</div>'}</div>
        <a class="dd-foot" href="#/notifications">View all notifications</a>`;
      dd.classList.remove('hidden');
      if (window.MercioMotion) window.MercioMotion.animatePopoverOpen(dd);
      const mr = dd.querySelector('#mark-read');
      if (mr) mr.onclick = async () => { await this.post('/dashboard/notifications/read'); dd.classList.add('hidden'); this.refreshNotifDot(); };
    } catch (_) {}
  },

  async refreshNotifDot() {
    try {
      const d = await this.get('/dashboard/notifications');
      this.updateNotifBadgeCount(d.unread);
    } catch (_) {}
  },
  refreshNotifBadge() { return this.refreshNotifDot(); },

  /* ---------------- router ---------------- */
  route(pattern, handler) {
    this.routes.push({ pattern, handler });
  },

  loadingHtml(label) {
    const text = label ? `Loading ${this.esc(label)}…` : 'Loading workspace data…';
    return `<div class="page-loading-box" role="status" aria-live="polite">
      <div class="page-loading-msg"><span class="page-loading-spinner" aria-hidden="true"></span><span>${text}</span></div>
      <div class="skel" style="width:42%"></div>
      <div class="skel" style="width:94%;height:34px"></div>
      <div class="skel" style="width:86%;height:34px"></div>
      <div class="skel" style="width:70%;height:34px"></div>
    </div>`;
  },

  async render() {
    const hash = location.hash || '#/dashboard';
    const module = this.moduleForHash(hash);
    if (!this.can(module, 'view') || !this.canApp(hash)) {
      const fallback = this.defaultRoute();
      if (hash !== fallback) { location.hash = fallback; return; }
    }
    const gen = ++this._routeGen;
    if (this._routeAbort) { try { this._routeAbort.abort(); } catch (_) {} }
    const controller = new AbortController();
    this._routeAbort = controller;
    const routeCtx = {
      gen,
      hash,
      signal: controller.signal,
      isActive: () => gen === this._routeGen && (location.hash || '#/dashboard') === hash
    };

    this.buildSidebar(); // refresh active state
    this.updateTopbarContext(hash);
    const content = document.getElementById('content');
    const cleanHash = hash.replace(/^#\//, '').split('?')[0];

    const showLoadingShell = (workspaceMod, titleLabel) => {
      if (workspaceMod) {
        content.innerHTML = this.workspaceShell(workspaceMod, this.loadingHtml(titleLabel), hash);
        this.initWorkspaceTabNav();
      } else {
        content.innerHTML = `<div class="phead page-head"><div class="phead-copy"><h1>${this.esc(titleLabel || 'Dashboard')}</h1></div></div>${this.loadingHtml(titleLabel)}`;
      }
    };

    const runMatchedRoute = async (route, params, workspaceMod, titleLabel) => {
      showLoadingShell(workspaceMod, titleLabel);
      const outlet = workspaceMod ? content.querySelector('.workspace-content') : content;
      const originalContent = content;
      try {
        await route.handler(params, routeCtx);
      } catch (e) {
        if (this.isAbortError(e) || gen !== this._routeGen) return;
        const target = (workspaceMod && originalContent.querySelector('.workspace-content')) || originalContent;
        target.innerHTML = `<div class="card card-pad"><div class="empty-state">
          <div class="big">${this.iconSvg('alert')}</div><h3>Could not load this page</h3>
          <p>${this.esc(e.message)}</p>
          <button class="btn btn-outline" style="margin-top:12px" onclick="Core.render()">Retry</button></div></div>`;
      }
      if (gen !== this._routeGen) return;
      if (workspaceMod && !originalContent.querySelector('.workspace-shell')) {
        const frag = document.createRange().createContextualFragment(this.workspaceShell(workspaceMod, '', hash));
        const wsOutlet = frag.querySelector('.workspace-content');
        while (originalContent.firstChild) wsOutlet.appendChild(originalContent.firstChild);
        originalContent.appendChild(frag);
        this.initWorkspaceTabNav();
      } else if (workspaceMod && outlet && !originalContent.querySelector('.workspace-shell')) {
        this.initWorkspaceTabNav();
      }
      const scroller = document.getElementById('app-scroll');
      if (scroller) scroller.scrollTop = 0;
      else window.scrollTo(0, 0);
      if (window.MercioMotion) window.MercioMotion.animatePageEntrance(originalContent);
    };

    if (cleanHash === '' || cleanHash === 'dashboard') {
      const dashboardRoute = this.routes.find(r => r.pattern === 'dashboard');
      if (dashboardRoute) {
        await runMatchedRoute(dashboardRoute, {}, null, 'Dashboard');
        return;
      }
    }

    for (const r of this.routes) {
      const patParts = r.pattern.split('/').filter(Boolean);
      const hashParts = cleanHash.split('/').filter(Boolean);
      if (patParts.length !== hashParts.length) continue;
      const params = {};
      let ok = true;
      for (let i = 0; i < patParts.length; i++) {
        if (patParts[i].startsWith(':')) params[patParts[i].slice(1)] = decodeURIComponent(hashParts[i]);
        else if (patParts[i] !== hashParts[i]) { ok = false; break; }
      }
      if (!ok) continue;
      const workspaceModule = this.workspaceModuleForHash(hash);
      const cfg = workspaceModule ? this.workspaceConfig(workspaceModule) : null;
      const activeItem = cfg ? cfg.items.find(it => hash === it.path || hash.startsWith(it.path + '/')) : null;
      await runMatchedRoute(r, params, workspaceModule, activeItem ? activeItem.label : (cfg ? cfg.label : cleanHash.split('/')[0]));
      return;
    }
    if (gen !== this._routeGen) return;
    content.innerHTML = `<div class="card card-pad"><div class="empty-state">
      <div class="big">${this.iconSvg('grid')}</div><h3>Page not found</h3><p>The route <code>${this.esc(hash)}</code> does not exist.</p></div></div>`;
    if (window.MercioMotion) window.MercioMotion.animatePageEntrance(content);
  },

  openOrganizationSwitcher() {
    const orgs = this.state.organizations || [];
    const m = this.openModal({
      title: 'Switch organization',
      body: `<p class="muted" style="margin-bottom:14px">Choose the workspace whose complete business data you want to view and manage.</p>
        <div class="org-switch-list">
          ${orgs.map(org => `<button class="org-switch-item ${org.id === this.state.org.id ? 'active' : ''}" data-org-id="${this.esc(org.id)}">
            <span><b>${this.esc(org.name)}</b><small>${this.esc(org.legalName || org.email || '')}</small></span>
            <span class="badge ${org.id === this.state.org.id ? 'b-gold' : 'b-neutral'}">${org.id === this.state.org.id ? 'Active' : 'Open'}</span>
          </button>`).join('')}
        </div>`,
      footer: '<button class="btn btn-outline" data-cancel>Cancel</button>'
    });
    m.el.querySelectorAll('[data-org-id]').forEach(button => {
      button.addEventListener('click', async () => {
        if (button.dataset.orgId === this.state.org.id) return m.close();
        button.disabled = true;
        try {
          await this.post('/admin/switch-organization', { orgId: button.dataset.orgId });
          location.hash = '#/dashboard';
          location.reload();
        } catch (error) {
          button.disabled = false;
          toast('Workspace not changed', error.message, 'error');
        }
      });
    });
  },

  moduleForHash(hash) {
    const first = String(hash || '').replace(/^#\//, '').split('/')[0] || 'dashboard';
    if (first === 'print') return 'sales';
    if (['data-import', 'data-package', 'client-documents'].includes(first)) return 'dataImport';
    return first;
  },

  defaultRoute() {
    const roleHome = {
      employee: '#/hr/self-service',
      engineer: '#/operations/inbox',
      accountant: '#/finance/ledgers',
      purchase_manager: '#/purchase/orders',
      store_manager: '#/inventory/summary',
      production_manager: '#/manufacturing/jobs',
      service_manager: '#/service/tickets',
      sales_exec: '#/crm/daily-work',
      sales_manager: '#/crm/daily-work'
    }[this.state.user?.role];
    if (roleHome && this.can(this.moduleForHash(roleHome), 'view') && this.canApp(roleHome)) return roleHome;
    for (const group of this.NAV) {
      const item = group.items.find(candidate =>
        (!candidate.superOnly || this.state.user.role === 'super_admin') &&
        (!candidate.mod || this.can(candidate.mod, 'view')) && this.canApp(candidate.path)
      );
      if (item) return item.path;
    }
    return '#/dashboard';
  },

  roleLabel(role) {
    if (role === 'super_admin') return 'Super Admin';
    return String(role || '').split('_').map(part => part.charAt(0).toUpperCase() + part.slice(1)).join(' ');
  },

  forcePasswordChange() {
    const m = this.openModal({
      title: 'Change temporary password', closable: false,
      body: `<p class="muted" style="margin-bottom:14px">Your administrator issued a temporary password. Choose a private password before continuing.</p>
        <form id="forced-password-form" class="grid-2">
          <label class="field" style="grid-column:1/-1"><span>Current temporary password</span><input name="currentPassword" type="password" autocomplete="current-password" required></label>
          <label class="field"><span>New password</span><input name="newPassword" type="password" minlength="8" autocomplete="new-password" required></label>
          <label class="field"><span>Confirm password</span><input name="confirmPassword" type="password" minlength="8" autocomplete="new-password" required></label>
        </form>`,
      footer: '<button class="btn btn-gold" type="submit" form="forced-password-form">Save new password</button>'
    });
    m.el.querySelector('#forced-password-form').addEventListener('submit', async event => {
      event.preventDefault();
      const values = new FormData(event.target);
      if (values.get('newPassword') !== values.get('confirmPassword')) return toast('Check password', 'New passwords do not match', 'error');
      try {
        const result = await this.post('/auth/change-password', {
          currentPassword: values.get('currentPassword'), newPassword: values.get('newPassword')
        });
        this.state.user = result.user;
        m.close();
        toast('Password changed', 'Your account is ready to use', 'success');
        this.render();
      } catch (error) { toast('Password not changed', error.message, 'error'); }
    });
  },



  /* ---------------- shared UI helpers ---------------- */
  esc(s) {
    const MAP = { '&': '&' + 'amp;', '<': '&' + 'lt;', '>': '&' + 'gt;', '"': '&' + 'quot;', "'": '&' + '#39;' };
    return String(s == null ? '' : s).replace(/[&<>"']/g, ch => MAP[ch]);
  },

  t(key, fallback) {
    return window.LocalizationUI ? window.LocalizationUI.t(key, fallback) : (fallback || key);
  },

  money(n, currencyOverride, localeOverride) {
    if (window.LocalizationUI) return window.LocalizationUI.formatMoney(n, currencyOverride, localeOverride);
    return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(Number(n) || 0);
  },
  moneyShort(n, currencyOverride) {
    if (window.LocalizationUI) return window.LocalizationUI.formatMoneyShort(n, currencyOverride);
    n = Number(n) || 0;
    if (Math.abs(n) >= 1e7) return '\u20B9' + (n / 1e7).toFixed(2) + ' Cr';
    if (Math.abs(n) >= 1e5) return '\u20B9' + (n / 1e5).toFixed(2) + ' L';
    if (Math.abs(n) >= 1e3) return '\u20B9' + (n / 1e3).toFixed(1) + 'K';
    return this.money(n);
  },
  fmtDate(d) {
    if (window.LocalizationUI) return window.LocalizationUI.formatDate(d);
    if (!d) return '-';
    const dt = new Date(d);
    if (isNaN(dt)) return '-';
    return dt.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
  },

  monogram(name) {
    const str = String(name || '?').trim();
    const parts = str.split(/\s+/).filter(Boolean);
    const initials = parts.length >= 2
      ? (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
      : str.slice(0, 2).toUpperCase();
    let hash = 0;
    for (let i = 0; i < str.length; i++) hash = ((hash << 5) - hash) + str.charCodeAt(i);
    const tone = Math.abs(hash) % 6;
    return `<span class="monogram mono-${tone}" aria-hidden="true">${this.esc(initials || '?')}</span>`;
  },

  STATUS_CLASS: {
    // greens
    won: 'b-success', paid: 'b-success', approved: 'b-success', accepted: 'b-success',
    converted: 'b-success', completed: 'b-success', resolved: 'b-success', active: 'b-success',
    received: 'b-success', pass: 'b-success', closed: 'b-neutral', done: 'b-success',
    // reds
    lost: 'b-danger', rejected: 'b-danger', cancelled: 'b-danger', expired: 'b-danger',
    overdue: 'b-danger', breached: 'b-danger', out_of_stock: 'b-danger', fail: 'b-danger',
    unpaid: 'b-danger', urgent: 'b-danger',
    // ambers
    pending: 'b-warning', pending_approval: 'b-warning', partial: 'b-warning',
    expiring_soon: 'b-warning', low: 'b-warning', waiting_parts: 'b-warning',
    waiting_customer: 'b-warning', high: 'b-warning', medium: 'b-info',
    // blues / neutrals
    draft: 'b-neutral', sent: 'b-info', confirmed: 'b-info', in_progress: 'b-info',
    assigned: 'b-info', open: 'b-gold', new: 'b-gold', contacted: 'b-info',
    qualified: 'b-gold', proposal: 'b-info', negotiation: 'b-warning',
    released: 'b-info', planned: 'b-neutral', awarded: 'b-success',
    asset: 'b-info', liability: 'b-warning', equity: 'b-gold', income: 'b-success', expense: 'b-danger',
    goods: 'b-info', raw: 'b-warning', finished: 'b-success', service: 'b-gold',
    casual: 'b-info', sick: 'b-danger', earned: 'b-success', unpaid: 'b-neutral',
    login: 'b-info', create: 'b-success', update: 'b-warning', delete: 'b-danger', suspicious_login: 'b-danger'
  },
  badge(status) {
    const cls = this.STATUS_CLASS[String(status)] || 'b-neutral';
    return `<span class="badge ${cls}">${this.esc(String(status).replace(/_/g, ' '))}</span>`;
  },

  pageHead(title, sub, actionsHtml) {
    return `<div class="phead page-head">
      <div class="phead-copy page-head-copy"><div class="crumbs"><span>Tech Defenders One</span><i>/</i><b>${this.esc(title)}</b></div>
      <h1>${this.esc(title)}</h1>${sub ? `<p>${this.esc(sub)}</p>` : ''}</div>
      <div class="phead-actions page-actions">${actionsHtml || ''}</div>
    </div>`;
  },

  kpi(label, value, sub, tone, link) {
    const tag = link ? 'a' : 'div';
    const href = link ? ` href="${this.esc(link)}"` : '';
    return `<${tag}${href} class="kpi ${tone || ''} ${link ? 'kpi-link' : ''}" data-lift>
      <div class="k-label">${this.esc(label)}</div>
      <div class="k-value">${value}</div>
      ${sub ? `<div class="k-sub">${this.esc(sub)}</div>` : ''}
    </${tag}>`;
  },

  table(columns, rows, opts) {
    opts = opts || {};
    if (!rows.length) {
      return `<div class="card"><div class="empty-state"><div class="big">${opts.emptyIcon || this.iconSvg('box')}</div>
        <h3>${opts.emptyTitle || 'Nothing here yet'}</h3><p>${opts.emptyText || 'Records you create will appear here.'}</p></div></div>`;
    }
    const head = columns.map(c => `<th class="${c.num ? 'num' : ''}">${c.label}</th>`).join('');
    const body = rows.map((row, i) => '<tr>' + columns.map(c => {
      const plainLabel = String(c.label || '').replace(/<[^>]+>/g, '').trim();
      const clsList = [c.num ? 'num' : '', !plainLabel ? 'actions-td' : ''].filter(Boolean).join(' ');
      return `<td${clsList ? ` class="${clsList}"` : ''} data-label="${this.esc(plainLabel || 'Actions')}">${c.render ? c.render(row, i) : this.esc(row[c.key] != null ? row[c.key] : '-')}</td>`;
    }).join('') + '</tr>').join('');
    return `<div class="data-table-shell"><div class="table-wrap"><table class="tbl data-table">
      <thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div></div>`;
  },

  /* ---------------- dialogs & unified right-side form drawers ---------------- */
  _drawerStack: [],

  closeAllOverlays() {
    if (this._routeAbort) { try { this._routeAbort.abort(); } catch (_) {} this._routeAbort = null; }
    if (Array.isArray(this._drawerStack)) {
      while (this._drawerStack.length) {
        const entry = this._drawerStack.pop();
        if (entry && typeof entry.cleanup === 'function') entry.cleanup();
        entry?.backdrop?.remove?.();
        entry?.el?.remove?.();
      }
    }
    document.querySelectorAll('#modal-host .modal-backdrop').forEach(el => {
      if (typeof el._cleanup === 'function') el._cleanup();
      el.remove();
    });
    document.querySelectorAll('#drawer-host .drawer-backdrop, #drawer-host .drawer').forEach(el => el.remove());
    document.body.classList.remove('drawer-open');
  },

  closeModal() {
    const modals = document.querySelectorAll('#modal-host .modal-backdrop');
    if (modals.length) {
      modals[modals.length - 1].remove();
      return;
    }
    const top = this._drawerStack[this._drawerStack.length - 1];
    if (top) top.forceClose();
  },

  bindFormValidation(rootEl, formEl) {
    if (!formEl) return () => true;
    const clearFieldError = el => {
      const wrap = el?.closest?.('.field');
      if (wrap) {
        wrap.classList.remove('has-error');
        wrap.querySelectorAll('.field-error').forEach(n => n.remove());
      }
      el?.removeAttribute?.('aria-invalid');
    };
    const showFieldError = el => {
      clearFieldError(el);
      const wrap = el?.closest?.('.field');
      const msg = el?.validationMessage || 'Please check this field';
      el?.setAttribute?.('aria-invalid', 'true');
      if (wrap) {
        wrap.classList.add('has-error');
        const err = document.createElement('span');
        err.className = 'field-error';
        err.textContent = msg;
        wrap.appendChild(err);
      }
    };
    formEl.setAttribute('novalidate', 'novalidate');
    formEl.addEventListener('input', ev => clearFieldError(ev.target), true);
    formEl.addEventListener('change', ev => clearFieldError(ev.target), true);
    const validateAll = () => {
      formEl.querySelectorAll('.field.has-error').forEach(w => {
        w.classList.remove('has-error');
        w.querySelectorAll('.field-error').forEach(n => n.remove());
      });
      const controls = [...formEl.querySelectorAll('input, select, textarea')].filter(el => !el.disabled && el.type !== 'hidden');
      let firstInvalid = null;
      for (const el of controls) {
        if (!el.checkValidity()) {
          showFieldError(el);
          if (!firstInvalid) firstInvalid = el;
        }
      }
      if (firstInvalid) {
        firstInvalid.scrollIntoView({ behavior: 'smooth', block: 'center' });
        setTimeout(() => firstInvalid.focus?.(), 60);
        return false;
      }
      return true;
    };
    formEl.addEventListener('submit', ev => {
      if (!validateAll()) {
        ev.preventDefault();
        ev.stopImmediatePropagation();
      }
    }, true);
    return validateAll;
  },

  openModal(opts) {
    const isFormModal = Boolean(
      opts.hasForm ||
      (opts.className && opts.className.includes('form')) ||
      /<form\b/i.test(opts.body || '')
    );
    if (isFormModal) {
      const bodyStr = opts.body || '';
      const isXL = /manual-lines-table|automation-form|campaign-form|doc-meta-form|jr-form|grn-form|edit-invoice-form|purchase-invoice-form|advanced-sales-form|bom-form|tl-actions/i.test(bodyStr);
      const size = opts.size || (isXL ? 'xl' : (opts.wide ? 'lg' : 'md'));
      return this.openDrawer({
        ...opts,
        size,
        confirmUnsaved: opts.confirmUnsaved !== false
      });
    }

    const host = document.getElementById('modal-host');
    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop';
    backdrop.innerHTML = `
      <div class="modal ${opts.wide ? 'wide' : ''} ${this.esc(opts.className || '')}" role="dialog" aria-modal="true" aria-label="${this.esc(opts.title)}">
        <div class="modal-head"><h3>${this.esc(opts.title)}</h3>
          ${opts.closable === false ? '' : '<button class="modal-x" type="button" aria-label="Close">&times;</button>'}</div>
        <div class="modal-body">${opts.body || ''}</div>
        ${opts.footer ? `<div class="modal-foot">${opts.footer}</div>` : ''}
      </div>`;
    host.appendChild(backdrop);
    const modalEl = backdrop.querySelector('.modal');
    if (window.MercioMotion) window.MercioMotion.animateModalOpen(backdrop, modalEl);
    const previousFocus = document.activeElement;
    let keyHandler;
    let closing = false;
    const close = () => {
      if (closing) return;
      closing = true;
      if (keyHandler) document.removeEventListener('keydown', keyHandler);
      const finish = () => {
        backdrop.remove();
        if (previousFocus?.focus) previousFocus.focus();
      };
      if (window.MercioMotion) window.MercioMotion.animateModalClose(backdrop, modalEl, finish);
      else finish();
    };
    backdrop.addEventListener('click', e => {
      if (opts.closable !== false && (e.target === backdrop || e.target.closest('.modal-x') || e.target.closest('[data-cancel]') || e.target.closest('[data-close]'))) close();
    });
    keyHandler = e => {
      const topModal = [...document.querySelectorAll('#modal-host .modal-backdrop')].pop();
      if (topModal !== backdrop) return;
      if (e.key === 'Escape' && opts.closable !== false) close();
      if (e.key === 'Tab') {
        const focusable = [...backdrop.querySelectorAll('button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href]')];
        if (!focusable.length) return;
        const first = focusable[0], last = focusable[focusable.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    };
    document.addEventListener('keydown', keyHandler);
    setTimeout(() => backdrop.querySelector('input, select, textarea, button')?.focus(), 0);
    return { close, el: backdrop };
  },

  /* ---------------- floating right-side drawer (Mercio 26px radius, multi-layer stack, dirty guard) ---------------- */
  openDrawer(opts) {
    if (opts.routeGen != null && opts.routeGen !== this._routeGen) {
      return { close: () => {}, requestClose: async () => {}, markClean: () => {}, el: document.createElement('div'), backdrop: document.createElement('div'), skipped: true };
    }
    const host = document.getElementById('drawer-host') || document.body;
    const layer = this._drawerStack.length;
    const zBase = 140 + layer * 4;
    const backdrop = document.createElement('div');
    backdrop.className = 'drawer-backdrop';
    backdrop.style.zIndex = String(zBase);
    const drawer = document.createElement('aside');
    const sizeCls = opts.size && ['md', 'lg', 'xl'].includes(opts.size) ? `drawer-${opts.size}` : '';
    drawer.className = `drawer ${sizeCls} ${this.esc(opts.className || '')}`;
    drawer.style.zIndex = String(zBase + 1);
    drawer.setAttribute('role', 'dialog');
    drawer.setAttribute('aria-modal', 'true');
    drawer.setAttribute('aria-label', opts.title || 'Form panel');
    const closable = opts.closable !== false;
    drawer.innerHTML = `
      <div class="drawer-head">
        <div><h2>${this.esc(opts.title || '')}</h2>${opts.subtitle ? `<p>${this.esc(opts.subtitle)}</p>` : ''}</div>
        ${closable ? '<button class="modal-x" type="button" aria-label="Close">&times;</button>' : ''}
      </div>
      <div class="drawer-body">${opts.body || ''}</div>
      ${opts.footer ? `<div class="drawer-foot">${opts.footer}</div>` : ''}`;
    host.appendChild(backdrop);
    host.appendChild(drawer);
    document.body.classList.add('drawer-open');
    if (window.MercioMotion) window.MercioMotion.animateDrawerOpen(backdrop, drawer);

    const previousFocus = document.activeElement;
    let closing = false;
    let confirming = false;
    let dirty = false;

    const forms = [...drawer.querySelectorAll('form')];
    forms.forEach(formEl => this.bindFormValidation(drawer, formEl));

    const updateDirtyUi = () => {
      const foot = drawer.querySelector('.drawer-foot');
      if (!foot) return;
      let pill = foot.querySelector('.drawer-dirty-pill');
      if (dirty) {
        if (!pill) {
          pill = document.createElement('span');
          pill.className = 'drawer-dirty-pill';
          pill.textContent = 'Unsaved changes';
          foot.appendChild(pill);
        }
      } else if (pill) {
        pill.remove();
      }
    };

    const markDirty = ev => {
      if (opts.confirmUnsaved === false) return;
      if (!ev.target || !ev.target.closest('form')) return;
      if (!dirty) { dirty = true; updateDirtyUi(); }
    };
    drawer.addEventListener('input', markDirty, true);
    drawer.addEventListener('change', markDirty, true);

    const markClean = () => { dirty = false; updateDirtyUi(); };

    let keyHandler;
    const forceClose = () => {
      if (closing) return;
      closing = true;
      document.removeEventListener('keydown', keyHandler);
      const idx = this._drawerStack.indexOf(entry);
      if (idx >= 0) this._drawerStack.splice(idx, 1);
      const finish = () => {
        backdrop.remove();
        drawer.remove();
        if (!this._drawerStack.length) document.body.classList.remove('drawer-open');
        if (previousFocus?.focus) try { previousFocus.focus(); } catch (_) {}
      };
      if (window.MercioMotion) window.MercioMotion.animateDrawerClose(backdrop, drawer, finish);
      else finish();
    };

    const requestClose = async () => {
      if (closing || confirming) return;
      if (!closable) return;
      if (dirty && opts.confirmUnsaved !== false) {
        confirming = true;
        const discard = await this.confirm('You have unsaved changes. Discard them and close?', 'Unsaved changes');
        confirming = false;
        if (!discard) return;
      }
      forceClose();
    };

    const entry = { el: drawer, backdrop, forceClose, requestClose, markClean, cleanup: () => document.removeEventListener('keydown', keyHandler) };
    this._drawerStack.push(entry);

    // Intercept Cancel / Close / × clicks in capture phase to honor dirty check before legacy .onclick handlers
    drawer.addEventListener('click', ev => {
      const trigger = ev.target.closest('.modal-x, [data-cancel], [data-close]');
      if (!trigger) return;
      ev.preventDefault();
      ev.stopImmediatePropagation();
      requestClose();
    }, true);

    backdrop.addEventListener('click', () => {
      if (closable) requestClose();
    });

    keyHandler = e => {
      if (document.querySelector('#modal-host .modal-backdrop')) return;
      if (this._drawerStack[this._drawerStack.length - 1] !== entry) return;
      if (e.key === 'Escape' && closable) {
        e.preventDefault();
        requestClose();
      } else if (e.key === 'Tab') {
        const focusable = [...drawer.querySelectorAll('button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), a[href]')];
        if (!focusable.length) return;
        const first = focusable[0], last = focusable[focusable.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    };
    document.addEventListener('keydown', keyHandler);
    setTimeout(() => drawer.querySelector('input:not([type="hidden"]), select, textarea, button')?.focus(), 40);

    // Attach wrapper element `.el` pointing to `drawer` (matches openModal/openDrawer consumers)
    return { close: forceClose, requestClose, markClean, el: drawer, backdrop };
  },

  confirm(message, title) {
    return new Promise(resolve => {
      const m = this.openModal({
        title: title || 'Please confirm',
        body: `<p style="font-size:14px">${this.esc(message)}</p>`,
        footer: `<button class="btn btn-outline" data-no>Cancel</button>
                 <button class="btn btn-dark" data-yes>Confirm</button>`
      });
      m.el.querySelector('[data-no]').onclick = () => { m.close(); resolve(false); };
      m.el.querySelector('[data-yes]').onclick = () => { m.close(); resolve(true); };
    });
  },

  /* generic form drawer (was formModal). fields: [{name,label,type,options,value,required,placeholder,half,min,max,section,inputmode,autocomplete,pattern}] */
  formModal(opts) {
    const renderField = f => {
      if (f.type === 'section') {
        return `<div class="form-section-head">${this.esc(f.label)}</div>`;
      }
      if (f.type === 'collapsible-start') {
        return `<details class="form-collapse" ${f.open ? 'open' : ''} style="grid-column:1/-1"><summary>${this.esc(f.label)}</summary><div class="grid-2 form-collapse-grid">`;
      }
      if (f.type === 'collapsible-end') {
        return `</div></details>`;
      }
      const val = f.value != null ? f.value : '';
      const req = f.required ? 'required' : '';
      let input;
      if (f.type === 'select') {
        input = `<select name="${f.name}" ${req}>${(f.options || [])
          .map(o => `<option value="${this.esc(o.value)}" ${String(o.value) === String(val) ? 'selected' : ''}>${this.esc(o.label)}</option>`).join('')}</select>`;
      } else if (f.type === 'textarea') {
        input = `<textarea name="${f.name}" rows="${f.rows || 3}" ${req} placeholder="${this.esc(f.placeholder || '')}">${this.esc(val)}</textarea>`;
      } else if (f.type === 'checkbox') {
        return `<label class="check" style="${f.half ? 'min-height:44px;margin-top:22px' : 'grid-column:1/-1'}"><input type="checkbox" name="${f.name}" ${val ? 'checked' : ''}> ${this.esc(f.label)}</label>`;
      } else {
        const extraAttrs = [
          f.step ? `step="${this.esc(f.step)}"` : '',
          f.min != null ? `min="${this.esc(f.min)}"` : '',
          f.max != null ? `max="${this.esc(f.max)}"` : '',
          f.inputmode ? `inputmode="${this.esc(f.inputmode)}"` : '',
          f.autocomplete ? `autocomplete="${this.esc(f.autocomplete)}"` : '',
          f.pattern ? `pattern="${this.esc(f.pattern)}"` : ''
        ].filter(Boolean).join(' ');
        input = `<input type="${f.type || 'text'}" name="${f.name}" value="${this.esc(val)}" ${req} placeholder="${this.esc(f.placeholder || '')}" ${extraAttrs}>`;
      }
      return `<label class="field" ${f.half ? '' : 'style="grid-column:1/-1"'}>
        <span>${this.esc(f.label)}</span>${input}</label>`;
    };
    const fieldsHtml = opts.fields.map(renderField).join('');

    const attachmentsHtml = (opts.attachments && window.Core.Attachments)
      ? `<div id="fm-attachments" style="grid-column:1/-1">${window.Core.Attachments.sectionHtml({
          module: opts.attachments.module || 'generic',
          recordId: opts.attachments.recordId || '',
          title: opts.attachments.title || 'Attachments',
          allowZip: opts.attachments.allowZip
        })}</div>` : '';

    const extraHtml = opts.afterBody ? `<div style="grid-column:1/-1;margin-top:8px">${opts.afterBody}</div>` : '';
    const size = opts.size || ((opts.wide || opts.attachments || opts.fields.length >= 10) ? 'lg' : 'md');
    const submitLabel = opts.submitLabel || 'Save';

    const m = this.openDrawer({
      title: opts.title,
      subtitle: opts.subtitle || '',
      size,
      confirmUnsaved: true,
      className: 'form-drawer',
      body: `<form id="fm-form"><div class="grid-2">${fieldsHtml}${attachmentsHtml}${extraHtml}</div></form>`,
      footer: `<button class="btn btn-gold" type="submit" form="fm-form">${submitLabel}</button>
               <button class="btn btn-outline" data-cancel>Cancel</button>`
    });
    if (opts.attachments && window.Core.Attachments) window.Core.Attachments.mount(m.el);

    m.el.querySelector('#fm-form').addEventListener('submit', async e => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const values = {};
      for (const f of opts.fields) {
        if (f.type === 'section' || f.type === 'collapsible-start' || f.type === 'collapsible-end') continue;
        if (f.type === 'checkbox') { values[f.name] = fd.get(f.name) === 'on'; continue; }
        let v = fd.get(f.name);
        if (f.type === 'number') v = v === '' || v == null ? null : Number(v);
        values[f.name] = v;
      }
      const btn = m.el.querySelector('[type="submit"]');
      const origLabel = btn.textContent;
      btn.disabled = true;
      btn.setAttribute('aria-busy', 'true');
      btn.textContent = 'Saving…';
      try {
        const result = await opts.onSubmit(values);
        if (opts.attachments && window.Core.Attachments) {
          const section = m.el.querySelector('#fm-attachments .att');
          const stagedCount = section ? (section._staged || []).filter(s => s.status === 'staged').length : 0;
          if (section && (stagedCount || (section.dataset.attRecord && section.querySelectorAll('.att-queue-row').length))) {
            const extractId = r => {
              if (!r || typeof r !== 'object') return null;
              if (r.id) return r.id;
              for (const key of ['lead', 'customer', 'deal', 'task', 'ticket', 'expense', 'employee', 'project', 'product', 'invoice', 'quotation', 'workOrder', 'assignment', 'finding', 'assessment', 'record', 'meeting', 'contact', 'receipt']) {
                if (r[key] && r[key].id) return r[key].id;
              }
              return null;
            };
            const recordId = opts.attachments.recordId || extractId(result);
            if (recordId && stagedCount) {
              btn.textContent = 'Uploading attachments…';
              await window.Core.Attachments.flushStaged(section, recordId);
            } else if (stagedCount) {
              toast('Attachments not linked', 'The record was saved, but no record ID was returned, so staged files were not uploaded. Attach them from the record view.', 'warning');
            }
          }
        }
        m.markClean();
        m.close();
      } catch (err) {
        toast('Action failed', err.message, 'error');
        btn.disabled = false;
        btn.removeAttribute('aria-busy');
        btn.textContent = origLabel;
      }
    });
    return m;
  },

  /* bar chart renderer (pure CSS) */
  barChart(rows, valueKey, labelKey, altKey) {
    const max = Math.max(...rows.map(r => Number(r[valueKey]) || 0), 1);
    return `<div class="chart-bars">${rows.map(r => {
      const pct = Math.round((Number(r[valueKey]) || 0) / max * 100);
      return `<div class="chart-bar ${altKey && r[altKey] ? 'alt' : ''}">
        <em>${this.esc(r.fmt || '')}</em><i style="height:${Math.max(pct, 2)}%" title="${this.esc(String(r[labelKey]))}: ${this.money(r[valueKey])}"></i>
        <span>${this.esc(String(r[labelKey]).slice(5))}</span></div>`;
    }).join('')}</div>`;
  }
};

window.Core = Core;
window.toast = window.toast || function (title, msg, kind) {
  const host = document.getElementById('toast-host');
  const t = document.createElement('div');
  t.className = 'toast t-' + (kind || 'info');
  const heading = document.createElement('b');
  heading.textContent = String(title || 'Notice');
  t.append(heading, document.createTextNode(String(msg || '')));
  host.appendChild(t);
  setTimeout(() => { t.style.opacity = '0'; t.style.transition = 'opacity .3s'; setTimeout(() => t.remove(), 320); }, 3800);
};
