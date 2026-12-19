/* ============================================================
   Document Center · Notification Center · VAPT · Hosting & Domains
   ============================================================ */
'use strict';
window.Pages = window.Pages || {};

/* ---------------- Document Center ---------------- */
Pages._docCenter = { q: '', module: '', ext: '', from: '', to: '', uploadedBy: '', page: 1 };

Core.route('documents', async () => {
  const s = Pages._docCenter;
  const host = document.getElementById('content');
  host.innerHTML = `${Core.pageHead('Document Center', 'Every authorized document across TECH DEFENDERS ONE — permission-filtered to your modules',
    '<button class="btn btn-gold" onclick="Pages.openDocUpload()">+ Upload document</button>')}
    <div id="doc-center-body"><div class="skel" style="height:220px"></div><p class="muted" style="margin-top:8px">Loading documents…</p></div>`;
  await Pages.renderDocCenter();
});

Pages.renderDocCenter = async () => {
  const s = Pages._docCenter;
  const params = new URLSearchParams({ limit: 50, page: s.page });
  if (s.q) params.set('q', s.q);
  if (s.module) params.set('module', s.module);
  if (s.ext) params.set('ext', s.ext);
  if (s.from) params.set('from', s.from);
  if (s.to) params.set('to', s.to);
  if (s.uploadedBy) params.set('uploadedBy', s.uploadedBy);
  let d;
  try { d = await Core.get('/attachments?' + params.toString()); }
  catch (e) { document.getElementById('doc-center-body').innerHTML = `<div class="card"><div class="empty-state">${Core.esc(e.message)}<br><button class="btn btn-outline btn-sm" style="margin-top:10px" onclick="Pages.renderDocCenter()">Retry</button></div></div>`; return; }
  Pages._docModules = d.modules || [];
  const exts = ['pdf', 'doc', 'docx', 'xls', 'xlsx', 'csv', 'ppt', 'pptx', 'txt', 'jpg', 'jpeg', 'png', 'webp', 'zip'];
  const moduleLabel = key => (d.modules.find(m => m.key === key) || {}).label || key;
  const linkFor = (module, recordId) => {
    const map = { 'crm-customer': '#/crm/customers/' + recordId, 'crm-lead': '#/crm/leads', 'crm-deal': '#/crm/deals', 'crm-task': '#/crm/tasks', 'sales-quotation': '#/sales/quotations', 'sales-invoice': '#/sales/invoices', 'finance-expense': '#/finance/expenses', 'hr-employee': '#/hr/employees', 'ticket': '#/service/tickets', 'product': '#/inventory/products', 'project': '#/projects/board', 'vapt-assessment': '#/service/vapt', 'hosting': '#/admin/hosting', 'generic': '#/documents' };
    return map[module] || '#/documents';
  };
  const st = d.storage || {};
  document.getElementById('doc-center-body').innerHTML = `
    <div class="grid-kpi">
      ${Core.kpi('Documents', d.total, (st.count || 0) + ' visible in total across your modules')}
      ${Core.kpi('Storage used', Core.Attachments.fmtSize(st.bytes || 0), 'attachment metadata + private blobs')}
      ${Core.kpi('Max per file', (st.maxMbPerFile || 10) + ' MB', st.scanStatus === 'configured' ? 'Malware scanner configured' : 'Malware scanning not configured')}
      ${Core.kpi('Page', d.page, 'showing up to ' + d.limit + ' results')}
    </div>
    <div class="filter-bar doc-filters">
      <input id="dc-q" placeholder="Search filename, record or description…" value="${Core.esc(s.q)}" aria-label="Search documents">
      <select id="dc-module" aria-label="Filter by module"><option value="">All modules</option>${(d.modules || []).map(m => `<option value="${Core.esc(m.key)}" ${s.module === m.key ? 'selected' : ''}>${Core.esc(m.label)}</option>`).join('')}</select>
      <select id="dc-ext" aria-label="Filter by type"><option value="">All types</option>${exts.map(x => `<option value="${x}" ${s.ext === x ? 'selected' : ''}>${x.toUpperCase()}</option>`).join('')}</select>
      <input id="dc-from" type="date" value="${Core.esc(s.from)}" aria-label="Uploaded from">
      <input id="dc-to" type="date" value="${Core.esc(s.to)}" aria-label="Uploaded to">
      <select id="dc-by" aria-label="Filter by uploader"><option value="">Any uploader</option>${(d.uploaders || []).map(u => `<option value="${Core.esc(u.id)}" ${s.uploadedBy === u.id ? 'selected' : ''}>${Core.esc(u.name)}</option>`).join('')}</select>
      <button class="btn btn-gold btn-sm" id="dc-apply">Search</button>
      <button class="btn btn-outline btn-sm" id="dc-clear">Clear</button>
    </div>
    <div id="dc-results">${Core.table([
      { label: 'File', render: r => `<span class="att-inline">${Core.Attachments.badge(r)}<span><b>${Core.esc(r.filename || r.safeName || r.originalName || 'file')}</b>${r.description ? `<br><small class="muted">${Core.esc(r.description)}</small>` : ''}</span></span>` },
      { label: 'Module', render: r => Core.esc(moduleLabel(r.module)) },
      { label: 'Related record', render: r => r.recordId ? `<a href="${Core.esc(linkFor(r.module, r.recordId))}">${Core.esc(r.recordLabel || 'Open record')}</a>` : '<span class="muted">General</span>' },
      { label: 'Uploaded by', render: r => Core.esc(r.uploadedByName || '-') },
      { label: 'Date', render: r => Core.fmtDate(r.createdAt) },
      { label: 'Size', render: r => Core.Attachments.fmtSize(r.sizeBytes) },
      { label: '', render: r => {
        if (r.legacy) return `<a class="btn btn-outline btn-sm" href="${Core.esc(r.downloadUrl)}">Download</a>`;
        const del = Core.Attachments.canEditModule(r.module) ? `<button class="btn btn-ghost btn-sm" onclick="Pages.deleteDoc('${Core.esc(r.id)}')">Delete</button>` : '';
        return `${r.previewable ? `<button class="btn btn-outline btn-sm" onclick="Core.Attachments.previewById('${Core.esc(r.id)}')">Preview</button>` : ''}<button class="btn btn-outline btn-sm" onclick="Core.Attachments.download({id:'${Core.esc(r.id)}',safeName:${JSON.stringify(r.safeName || r.originalName)}})">Download</button><button class="btn btn-outline btn-sm" onclick="Core.WhatsAppShare.open({entity:'attachment',id:'${Core.esc(r.id)}'})">WhatsApp</button>${del}`;
      } }
    ], d.attachments, { emptyTitle: 'No documents match', emptyText: 'Upload a document or clear the filters to see everything you can access.' })}</div>
    <div class="doc-pager">
      <button class="btn btn-outline btn-sm" id="dc-prev" ${s.page <= 1 ? 'disabled' : ''}>Previous</button>
      <span class="muted">Page ${d.page} of ${Math.max(1, Math.ceil(d.total / d.limit))}</span>
      <button class="btn btn-outline btn-sm" id="dc-next" ${d.page * d.limit >= d.total ? 'disabled' : ''}>Next</button>
    </div>`;
  const apply = () => {
    Pages._docCenter = {
      q: document.getElementById('dc-q').value.trim(),
      module: document.getElementById('dc-module').value,
      ext: document.getElementById('dc-ext').value,
      from: document.getElementById('dc-from').value,
      to: document.getElementById('dc-to').value,
      uploadedBy: document.getElementById('dc-by').value,
      page: 1
    };
    Pages.renderDocCenter();
  };
  document.getElementById('dc-apply').onclick = apply;
  document.getElementById('dc-q').addEventListener('keydown', e => { if (e.key === 'Enter') apply(); });
  document.getElementById('dc-q').addEventListener('input', e => { clearTimeout(Pages._dcTimer); Pages._dcTimer = setTimeout(apply, 500); });
  ['dc-module', 'dc-ext', 'dc-from', 'dc-to', 'dc-by'].forEach(id => document.getElementById(id).onchange = apply);
  document.getElementById('dc-clear').onclick = () => { Pages._docCenter = { q: '', module: '', ext: '', from: '', to: '', uploadedBy: '', page: 1 }; Pages.renderDocCenter(); };
  document.getElementById('dc-prev').onclick = () => { Pages._docCenter.page--; Pages.renderDocCenter(); };
  document.getElementById('dc-next').onclick = () => { Pages._docCenter.page++; Pages.renderDocCenter(); };
};

Pages.deleteDoc = async id => {
  if (!await Core.confirm('Delete this document permanently?', 'Delete document')) return;
  try { await Core.del('/attachments/' + id); toast('Deleted', 'Document removed', 'success'); Pages.renderDocCenter(); }
  catch (e) { toast('Delete failed', e.message, 'error'); }
};

Pages.openDocUpload = async () => {
  let modules = Pages._docModules || [];
  if (!modules.length) { try { modules = (await Core.get('/attachments/modules')).modules; } catch (_) {} }
  const genericOnly = modules.filter(m => !m.requiresRecord);
  const state = { module: 'generic', recordId: '', recordLabel: '' };
  const modal = Core.openModal({
    title: 'Upload document', wide: true,
    body: `<form id="doc-up-form">
      <label class="field"><span>Module</span><select name="module">${genericOnly.concat(modules.filter(m => m.requiresRecord)).map(m => `<option value="${Core.esc(m.key)}" ${m.key === 'generic' ? 'selected' : ''}>${Core.esc(m.label)}</option>`).join('')}</select></label>
      <label class="field" id="doc-up-record-wrap" style="display:none"><span>Related record (search)</span><input name="q" placeholder="Type at least 3 characters…" autocomplete="off"><div class="doc-pick-results" id="doc-pick-results"></div><small class="muted" id="doc-pick-selected"></small></label>
      <label class="field"><span>Description (optional)</span><input name="description" maxlength="300"></label>
      <label class="field"><span>Files *</span><input name="files" type="file" multiple accept="${Core.Attachments.ACCEPT},.zip" required></label>
      <div class="att-progress doc-up-progress" hidden><i></i></div>
      <div class="callout" id="doc-up-result" hidden></div>
    </form>`,
    footer: '<button class="btn btn-outline" data-cancel>Cancel</button><button class="btn btn-gold" type="submit" form="doc-up-form">Upload</button>'
  });
  const form = modal.el.querySelector('#doc-up-form');
  const syncRecordWrap = () => {
    state.module = form.module.value;
    const needs = modules.find(m => m.key === state.module)?.requiresRecord;
    form.closest('form').querySelector('#doc-up-record-wrap').style.display = needs ? '' : 'none';
    if (!needs) { state.recordId = ''; }
  };
  form.module.onchange = syncRecordWrap;
  syncRecordWrap();
  const qInput = form.querySelector('[name="q"]');
  qInput.addEventListener('input', async () => {
    const q = qInput.value.trim();
    const box = modal.el.querySelector('#doc-pick-results');
    if (q.length < 3) { box.innerHTML = ''; return; }
    try {
      const d = await Core.get('/dashboard/search?q=' + encodeURIComponent(q));
      box.innerHTML = (d.results || []).slice(0, 8).map(r => `<button type="button" class="doc-pick" data-link="${Core.esc(r.link || '')}">${Core.esc(r.type)} · ${Core.esc(r.label)}</button>`).join('') || '<small class="muted">No matches</small>';
      box.querySelectorAll('.doc-pick').forEach((btn, i) => {
        btn.onclick = () => {
          const r = d.results[i];
          state.recordLabel = r.label;
          state.recordId = extractRecordId(state.module, r);
          modal.el.querySelector('#doc-pick-selected').textContent = 'Selected: ' + r.label;
          box.innerHTML = '';
        };
      });
    } catch (_) { box.innerHTML = ''; }
  });
  function extractRecordId(moduleKey, result) {
    // Search results expose record ids for invoices; otherwise fall back to picking via link parsing is unreliable,
    // so Documents uploaded to a module record use the picker id when available and otherwise require generic.
    return result.id || result.attachmentId || '';
  }
  modal.el.querySelector('[data-cancel]').onclick = modal.close;
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const files = [...form.files.files];
    if (!files.length) return;
    const needsRecord = modules.find(m => m.key === state.module)?.requiresRecord;
    if (needsRecord && !state.recordId) {
      // Fall back to a safe, explicit record id entry via prompt-free path: use generic upload so the file is never lost.
      toast('Pick a related record first', 'The file was not uploaded. Choose a record from the search results, or use “Document Center (general)”.', 'warning');
      return;
    }
    const btn = modal.el.querySelector('[type="submit"]'); btn.disabled = true;
    const barWrap = modal.el.querySelector('.doc-up-progress'); const bar = barWrap.querySelector('i');
    let uploaded = 0; const failures = [];
    for (const file of files) {
      barWrap.hidden = false; bar.style.width = '0%';
      const fd = new FormData();
      fd.append('module', needsRecord ? state.module : 'generic');
      if (needsRecord) fd.append('recordId', state.recordId);
      if (form.description.value) fd.append('description', form.description.value);
      fd.append('files', file);
      try {
        await new Promise((resolve, reject) => {
          const xhr = new XMLHttpRequest();
          xhr.open('POST', '/api/attachments/upload'); xhr.withCredentials = true;
          xhr.upload.onprogress = ev => { if (ev.lengthComputable) bar.style.width = Math.round(ev.loaded / ev.total * 100) + '%'; };
          xhr.onload = () => (xhr.status >= 200 && xhr.status < 300) ? resolve() : reject(new Error('Upload failed'));
          xhr.onerror = () => reject(new Error('Network error'));
          xhr.send(fd);
        });
        uploaded++;
      } catch (err) { failures.push(file.name); }
    }
    const box = modal.el.querySelector('#doc-up-result'); box.hidden = false;
    box.innerHTML = `<b>${uploaded} uploaded</b>${failures.length ? ` · failed: ${Core.esc(failures.join(', '))}` : ''}`;
    btn.disabled = false;
    if (uploaded) { toast('Uploaded', `${uploaded} document(s) uploaded`, 'success'); setTimeout(() => { modal.close(); Pages.renderDocCenter(); }, 600); }
  });
};

/* ---------------- Notification Center ---------------- */
Core.route('notifications', async () => {
  const host = document.getElementById('content');
  host.innerHTML = `${Core.pageHead('Notification Center', 'Everything that needs your attention, in one place',
    '<button class="btn btn-outline" onclick="Pages.runReminders()">Run reminder scan</button><button class="btn btn-gold" onclick="Pages.markAllNotifications()">Mark all as read</button>')}
    <div class="filter-bar"><select id="notif-filter" aria-label="Filter notifications"><option value="all">All notifications</option><option value="unread">Unread only</option></select></div>
    <div id="notif-list"><div class="skel" style="height:160px"></div></div>
    <div class="card card-pad" style="margin-top:18px"><h3>Notification preferences</h3><p class="muted">Choose which events notify you. Changes apply immediately.</p><div id="notif-prefs"></div>
    <button class="btn btn-gold btn-sm" onclick="Pages.saveNotifPrefs()" style="margin-top:10px">Save preferences</button></div>`;
  await Pages.loadNotifications();
  document.getElementById('notif-filter').onchange = Pages.loadNotifications;
  try {
    const d = await Core.get('/dashboard/notifications/preferences');
    Pages._notifPrefs = d.preferences;
    document.getElementById('notif-prefs').innerHTML = `<div class="notif-prefs-grid">${d.categories.map(c => `
      <label class="check"><input type="checkbox" data-pref="${Core.esc(c.key)}" ${d.preferences[c.key] ? 'checked' : ''}> ${Core.esc(c.label)}</label>`).join('')}</div>`;
  } catch (_) {}
});

Pages.loadNotifications = async () => {
  const filter = (document.getElementById('notif-filter') || {}).value || 'all';
  try {
    const d = await Core.get('/dashboard/notifications?limit=100');
    const rows = filter === 'unread' ? d.notifications.filter(n => !n.read) : d.notifications;
    document.getElementById('notif-list').innerHTML = rows.length ? `<div class="notif-list">${rows.map(n => `
      <button type="button" class="notif-item ${n.read ? '' : 'is-unread'}" data-id="${Core.esc(n.id)}" data-link="${Core.esc(n.link || '')}">
        <span class="notif-dot notif-dot-${Core.esc(n.type || 'info')}"></span>
        <span class="notif-copy"><b>${Core.esc(n.title)}</b><small>${Core.esc(n.body || '')}</small><small class="muted">${Core.fmtDate(n.createdAt)}</small></span>
        ${n.read ? '' : '<span class="badge b-gold">New</span>'}
      </button>`).join('')}</div>`
      : '<div class="card"><div class="empty-state"><h3>Nothing here</h3><p>No notifications match this filter.</p></div></div>';
    document.querySelectorAll('.notif-item').forEach(el => {
      el.onclick = async () => {
        try { await Core.post('/dashboard/notifications/' + el.dataset.id + '/read', {}); } catch (_) {}
        if (el.dataset.link) location.hash = el.dataset.link;
        else Pages.loadNotifications();
      };
    });
    if (window.Core && Core.refreshNotifBadge) Core.refreshNotifBadge();
  } catch (e) {
    document.getElementById('notif-list').innerHTML = `<div class="card"><div class="empty-state">${Core.esc(e.message)}<br><button class="btn btn-outline btn-sm" style="margin-top:10px" onclick="Pages.loadNotifications()">Retry</button></div></div>`;
  }
};
Pages.markAllNotifications = async () => {
  try { await Core.post('/dashboard/notifications/read', {}); toast('Done', 'All notifications marked as read', 'success'); Pages.loadNotifications(); }
  catch (e) { toast('Failed', e.message, 'error'); }
};
Pages.saveNotifPrefs = async () => {
  const payload = {};
  document.querySelectorAll('[data-pref]').forEach(el => { payload[el.dataset.pref] = el.checked; });
  try { await Core.patch('/dashboard/notifications/preferences', payload); toast('Saved', 'Notification preferences updated', 'success'); Pages.loadNotifications(); }
  catch (e) { toast('Not saved', e.message, 'error'); }
};
Pages.runReminders = async () => {
  try {
    const d = await Core.post('/hub/reminders/run', {});
    toast('Reminder scan complete', `${d.result.created} new notification(s) created`, 'success');
    Pages.loadNotifications();
  } catch (e) { toast('Scan failed', e.message, 'error'); }
};

/* ---------------- VAPT ---------------- */
Core.route('service/vapt', async () => {
  const [summary, list, customers] = await Promise.all([
    Core.get('/vapt/summary'), Core.get('/vapt/assessments'), Core.get('/crm/customers').catch(() => ({ customers: [] }))
  ]);
  Pages._vaptCustomers = customers.customers || [];
  document.getElementById('content').innerHTML = `
    ${Core.pageHead('VAPT Assessments', 'Vulnerability assessments, findings lifecycle and remediation tracking',
      Core.can('service', 'create') ? '<button class="btn btn-gold" onclick="Pages.openVaptForm()">+ New assessment</button>' : '')}
    <div class="grid-kpi">
      ${Core.kpi('Assessments', summary.assessments, 'in this workspace')}
      ${Core.kpi('Open findings', summary.openFindings, 'awaiting remediation or verification', summary.openFindings ? 'k-danger' : 'k-success')}
      ${Core.kpi('Critical open', summary.criticalOpen, 'act immediately', summary.criticalOpen ? 'k-danger' : '')}
      ${Core.kpi('High severity', summary.bySeverity.high || 0, 'total recorded')}
    </div>
    ${Core.table([
      { label: 'Assessment', render: r => `<b>${Core.esc(r.name)}</b><br><small class="muted">${Core.esc(r.customerName || r.type || '')}</small>` },
      { label: 'Status', render: r => Core.badge(r.status) },
      { label: 'Findings', render: r => `${r.findingCounts.total} total · ${r.findingCounts.open} open` },
      { label: 'Critical / High', render: r => `${r.findingCounts.bySeverity.critical || 0} / ${r.findingCounts.bySeverity.high || 0}` },
      { label: 'Period', render: r => `${Core.fmtDate(r.startDate)} – ${Core.fmtDate(r.endDate)}` },
      { label: '', render: r => `<button class="btn btn-outline btn-sm" onclick="Pages.openVaptDetail('${Core.esc(r.id)}')">Open</button>` }
    ], list.assessments, { emptyTitle: 'No VAPT assessments', emptyText: 'Start an assessment to track security findings and remediation.' })}`;
});

Pages.openVaptForm = () => Core.formModal({
  title: 'New VAPT assessment', attachments: { module: 'vapt-assessment' },
  fields: [
    { name: 'name', label: 'Assessment name *', required: true, placeholder: 'Q1 external VAPT — Acme' },
    { name: 'customerId', label: 'Customer', type: 'select', options: [{ value: '', label: '- internal / none -' }, ...(Pages._vaptCustomers || []).map(c => ({ value: c.id, label: c.name }))], half: true },
    { name: 'type', label: 'Type', type: 'select', half: true, options: ['VAPT', 'Penetration Test', 'Red Team', 'Compliance Audit'].map(v => ({ value: v, label: v })) },
    { name: 'startDate', label: 'Start date', type: 'date', half: true },
    { name: 'endDate', label: 'End date', type: 'date', half: true },
    { name: 'scope', label: 'Scope', type: 'textarea', placeholder: 'Domains, IPs, applications in scope…' },
    { name: 'notes', label: 'Notes', type: 'textarea' }
  ],
  submitLabel: 'Create assessment',
  onSubmit: async v => {
    if (!v.customerId) delete v.customerId;
    const r = await Core.post('/vapt/assessments', v);
    toast('Created', 'Assessment created. Attach evidence below.', 'success');
    Core.render();
    return r.assessment;
  }
});

Pages.openVaptDetail = async id => {
  const d = await Core.get('/vapt/assessments/' + id);
  const a = d.assessment, findings = d.findings || [];
  const sevBadge = s => `<span class="badge sev-${Core.esc(s)}">${Core.esc(s)}</span>`;
  const modal = Core.openModal({
    title: a.name, wide: true,
    body: `<p class="muted">${Core.esc(a.customerName || '')} · ${Core.esc(a.type)} · ${Core.badge(a.status)} · ${Core.fmtDate(a.startDate)} – ${Core.fmtDate(a.endDate)}</p>
      ${a.scope ? `<p><b>Scope:</b> ${Core.esc(a.scope)}</p>` : ''}
      <div class="section-title" style="margin-top:14px"><h3>Findings (${findings.length})</h3>
      ${Core.can('service', 'create') ? `<button class="btn btn-gold btn-sm" data-add-finding>+ Add finding</button>` : ''}</div>
      ${findings.length ? Core.table([
        { label: 'Severity', render: r => sevBadge(r.severity) },
        { label: 'Finding', render: r => `<b>${Core.esc(r.title)}</b><br><small class="muted">${Core.esc(r.affectedAsset || '')}${r.cvss ? ' · CVSS ' + Core.esc(r.cvss) : ''}</small>` },
        { label: 'Status', render: r => Core.can('service', 'edit')
          ? `<select class="input-sm" onchange="Pages.setFindingStatus('${Core.esc(r.id)}',this.value)">${['open', 'confirmed', 'remediating', 'verified', 'closed', 'risk_accepted'].map(s => `<option value="${s}" ${r.status === s ? 'selected' : ''}>${s.replace(/_/g, ' ')}</option>`).join('')}</select>`
          : Core.badge(r.status) },
        { label: 'Due', render: r => Core.fmtDate(r.remediationDueDate) },
        { label: '', render: r => `<button class="btn btn-outline btn-sm" onclick="Pages.openFindingEvidence('${Core.esc(r.id)}','${Core.esc(r.title)}')">Evidence</button>` }
      ], findings) : '<div class="empty-state">No findings recorded yet.</div>'}
      <div id="vapt-att-slot" style="margin-top:16px"></div>`,
    footer: '<button class="btn btn-outline" data-close>Close</button>'
  });
  modal.el.querySelector('[data-close]').onclick = modal.close;
  const slot = modal.el.querySelector('#vapt-att-slot');
  slot.innerHTML = Core.Attachments.sectionHtml({ module: 'vapt-assessment', recordId: a.id, title: 'Assessment evidence & reports' });
  Core.Attachments.mount(slot);
  const addBtn = modal.el.querySelector('[data-add-finding]');
  if (addBtn) addBtn.onclick = () => {
    modal.close();
    Pages.openFindingForm(a.id);
  };
};

Pages.setFindingStatus = async (id, status) => {
  try { await Core.patch('/vapt/findings/' + id, { status }); toast('Updated', 'Finding status changed', 'success'); }
  catch (e) { toast('Failed', e.message, 'error'); Core.render(); }
};

Pages.openFindingForm = assessmentId => Core.formModal({
  title: 'Add finding', attachments: { module: 'vapt-finding' },
  fields: [
    { name: 'title', label: 'Finding title *', required: true },
    { name: 'severity', label: 'Severity', type: 'select', half: true, options: ['critical', 'high', 'medium', 'low', 'info'].map(v => ({ value: v, label: v })) },
    { name: 'cvss', label: 'CVSS score', half: true, placeholder: '7.5' },
    { name: 'affectedAsset', label: 'Affected asset / URL' },
    { name: 'remediationDueDate', label: 'Remediation due', type: 'date', half: true },
    { name: 'description', label: 'Description / evidence summary', type: 'textarea' },
    { name: 'recommendation', label: 'Recommendation', type: 'textarea' }
  ],
  submitLabel: 'Record finding',
  onSubmit: async v => {
    const r = await Core.post('/vapt/assessments/' + assessmentId + '/findings', v);
    toast('Finding recorded', 'Attach screenshots and evidence to the finding.', 'success');
    Core.render();
    return r.finding;
  }
});

Pages.openFindingEvidence = (findingId, title) => {
  const modal = Core.openModal({ title: 'Evidence — ' + (title || ''), wide: true, body: '', footer: '<button class="btn btn-outline" data-close>Close</button>' });
  modal.el.querySelector('.modal-body').innerHTML = Core.Attachments.sectionHtml({ module: 'vapt-finding', recordId: findingId, title: 'Finding evidence', allowZip: true });
  Core.Attachments.mount(modal.el);
  modal.el.querySelector('[data-close]').onclick = modal.close;
};

/* ---------------- Hosting & Domains ---------------- */
Core.route('admin/hosting', async () => {
  const [d, customers] = await Promise.all([Core.get('/hosting'), Core.get('/crm/customers').catch(() => ({ customers: [] }))]);
  Pages._hostingCustomers = customers.customers || [];
  const s = d.summary;
  document.getElementById('content').innerHTML = `
    ${Core.pageHead('Hosting & Domains', 'Domains, hosting plans and SSL certificates with expiry tracking',
      Core.can('admin', 'edit') ? '<button class="btn btn-gold" onclick="Pages.openHostingForm()">+ Add record</button>' : '')}
    <div class="grid-kpi">
      ${Core.kpi('Records', s.total, 'domains, hosting & SSL')}
      ${Core.kpi('Expiring ≤30 days', s.expiringSoon, 'renewal attention needed', s.expiringSoon ? 'k-danger' : 'k-success')}
      ${Core.kpi('Expired', s.expired, 'already past expiry', s.expired ? 'k-danger' : '')}
      ${Core.kpi('Tracked cost', Core.money(s.annualCost), 'sum of recorded costs')}
    </div>
    ${Core.table([
      { label: 'Name', render: r => `<b>${Core.esc(r.name)}</b><br><small class="muted">${Core.esc(r.provider || '')}</small>` },
      { label: 'Type', render: r => Core.badge(r.type) },
      { label: 'Customer', key: 'customerName' },
      { label: 'Expiry', render: r => `${Core.fmtDate(r.expiryDate)}${r.daysToExpiry != null ? `<br><small class="${r.expired ? 'text-danger' : r.expiringSoon ? 'text-warning' : 'muted'}">${r.expired ? Math.abs(r.daysToExpiry) + 'd ago' : r.daysToExpiry + 'd left'}</small>` : ''}` },
      { label: 'Auto-renew', render: r => r.autoRenew ? 'Yes' : 'No' },
      { label: 'Cost', render: r => Core.money(r.cost) },
      { label: '', render: r => Core.can('admin', 'edit') ? `<button class="btn btn-outline btn-sm" onclick="Pages.openHostingForm('${Core.esc(r.id)}')">Edit</button> <button class="btn btn-outline btn-sm" onclick="Pages.hostingFiles('${Core.esc(r.id)}','${Core.esc(r.name)}')">Files</button> <button class="btn btn-ghost btn-sm" onclick="Pages.deleteHosting('${Core.esc(r.id)}')">Delete</button>` : '' }
    ], d.records, { emptyTitle: 'No hosting records', emptyText: 'Add domains, hosting plans and certificates to track renewals.' })}`;
  Pages._hostingRecords = d.records;
});

Pages.openHostingForm = id => {
  const existing = id ? (Pages._hostingRecords || []).find(r => r.id === id) : null;
  Core.formModal({
    title: existing ? 'Edit hosting record' : 'Add hosting / domain record',
    attachments: existing ? { module: 'hosting', recordId: existing.id } : { module: 'hosting' },
    fields: [
      { name: 'name', label: 'Domain / service name *', required: true, value: existing?.name },
      { name: 'type', label: 'Type', type: 'select', half: true, options: ['domain', 'hosting', 'ssl'].map(v => ({ value: v, label: v })), value: existing?.type || 'hosting' },
      { name: 'customerId', label: 'Customer', type: 'select', half: true, options: [{ value: '', label: '- none -' }, ...(Pages._hostingCustomers || []).map(c => ({ value: c.id, label: c.name }))], value: existing?.customerId || '' },
      { name: 'provider', label: 'Provider', half: true, value: existing?.provider },
      { name: 'registrar', label: 'Registrar', half: true, value: existing?.registrar },
      { name: 'startDate', label: 'Start date', type: 'date', half: true, value: existing?.startDate },
      { name: 'expiryDate', label: 'Expiry date', type: 'date', half: true, value: existing?.expiryDate },
      { name: 'cost', label: 'Cost', type: 'number', step: '0.01', half: true, value: existing?.cost },
      { name: 'autoRenew', label: 'Auto-renew enabled', type: 'checkbox', value: existing?.autoRenew },
      { name: 'notes', label: 'Notes', type: 'textarea', value: existing?.notes }
    ],
    submitLabel: existing ? 'Save changes' : 'Add record',
    onSubmit: async v => {
      if (!v.customerId) delete v.customerId;
      let record;
      if (existing) { record = (await Core.patch('/hosting/' + existing.id, v)).record; }
      else { record = (await Core.post('/hosting', v)).record; }
      toast('Saved', 'Hosting record saved', 'success');
      Core.render();
      return record;
    }
  });
};

Pages.hostingFiles = (id, name) => {
  const modal = Core.openModal({ title: 'Files — ' + (name || ''), wide: true, body: '', footer: '<button class="btn btn-outline" data-close>Close</button>' });
  modal.el.querySelector('.modal-body').innerHTML = Core.Attachments.sectionHtml({ module: 'hosting', recordId: id, title: 'Certificates, agreements & receipts' });
  Core.Attachments.mount(modal.el);
  modal.el.querySelector('[data-close]').onclick = modal.close;
};

Pages.deleteHosting = async id => {
  if (!await Core.confirm('Delete this hosting record?', 'Delete record')) return;
  try { await Core.del('/hosting/' + id); toast('Deleted', 'Record removed', 'success'); Core.render(); }
  catch (e) { toast('Failed', e.message, 'error'); }
};
