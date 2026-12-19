/* ============================================================
   Tech Defenders One — reusable attachment component + timeline
   Used by create/edit forms (staged uploads), detail views
   (live uploads) and the Document Center.
   ============================================================ */
'use strict';

Core.Attachments = (function () {
  const ACCEPT_BASE = '.pdf,.doc,.docx,.xls,.xlsx,.csv,.ppt,.pptx,.txt,.jpg,.jpeg,.png,.webp';
  const PERM_BY_PREFIX = [
    [/^crm-/, 'crm'], [/^sales-/, 'sales'], [/^finance-/, 'finance'], [/^purchase-/, 'purchase'],
    [/^supplier$/, 'purchase'], [/^hr-/, 'hr'], [/^project/, 'projects'], [/^ticket$/, 'service'],
    [/^product$/, 'inventory'], [/^vapt-/, 'service'], [/^hosting$/, 'admin'], [/^generic$/, 'dashboard']
  ];
  let seq = 0;

  function permFor(moduleKey) {
    for (const [pattern, perm] of PERM_BY_PREFIX) if (pattern.test(moduleKey || '')) return perm;
    return 'dashboard';
  }
  function canEditModule(moduleKey) {
    const perm = permFor(moduleKey);
    return Core.can(perm, 'edit') || Core.can(perm, 'create');
  }
  function fmtSize(bytes) {
    const n = Number(bytes) || 0;
    if (!n) return '—';
    if (n < 1024) return n + ' B';
    if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB';
    return (n / 1024 / 1024).toFixed(2) + ' MB';
  }
  function extOf(att) {
    if (att && att.ext) return String(att.ext).toLowerCase();
    const name = (att && (att.safeName || att.originalName || att.filename)) || '';
    return String(name).split('.').pop().toLowerCase();
  }
  function badge(att) {
    const ext = extOf(att);
    const label = { pdf: 'PDF', doc: 'DOC', docx: 'DOC', xls: 'XLS', xlsx: 'XLS', csv: 'CSV', ppt: 'PPT', pptx: 'PPT', txt: 'TXT', jpg: 'IMG', jpeg: 'IMG', png: 'IMG', webp: 'IMG', zip: 'ZIP' }[ext] || 'FILE';
    return `<span class="att-badge att-badge-${ext}">${label}</span>`;
  }

  function sectionHtml(opts) {
    opts = opts || {};
    const moduleKey = opts.module || 'generic';
    const editable = opts.canEdit !== undefined ? opts.canEdit : canEditModule(moduleKey);
    const accept = ACCEPT_BASE + (opts.allowZip ? ',.zip' : '');
    const id = 'att-' + (++seq);
    return `<div class="att" id="${id}" data-att-module="${Core.esc(moduleKey)}" data-att-record="${Core.esc(opts.recordId || '')}" data-att-editable="${editable ? '1' : '0'}" data-att-allow-zip="${opts.allowZip ? '1' : '0'}">
      <div class="att-head"><h4>${Core.esc(opts.title || 'Attachments')} <span class="att-count" hidden></span></h4>
      <small class="muted">PDF, DOC/DOCX, XLS/XLSX, CSV, PPT/PPTX, TXT, JPG, PNG, WEBP${opts.allowZip ? ', ZIP' : ''} · up to 10 MB each</small></div>
      ${editable ? `<div class="att-drop" tabindex="0" role="button" aria-label="Attach files">
        <span class="att-drop-ico">${Core.iconSvg('folder')}</span>
        <span><b>Drag &amp; drop files here</b> or <button type="button" class="btn btn-outline btn-sm att-browse">Browse files</button></span>
        <input type="file" class="att-input" multiple accept="${accept}" hidden>
      </div>` : ''}
      <div class="att-queue"></div>
      <div class="att-list"></div>
    </div>`;
  }

  function xhrUpload(url, formData, onProgress) {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', url);
      xhr.withCredentials = true;
      xhr.upload.onprogress = e => { if (e.lengthComputable && onProgress) onProgress(Math.round(e.loaded / e.total * 100)); };
      xhr.onload = () => {
        let data = {};
        try { data = JSON.parse(xhr.responseText || '{}'); } catch (_) {}
        if (xhr.status === 401) { location.href = '/'; return reject(new Error('Session expired')); }
        if (xhr.status >= 200 && xhr.status < 300) resolve(data);
        else reject(Object.assign(new Error(data.error || ('Upload failed (' + xhr.status + ')')), { status: xhr.status, data }));
      };
      xhr.onerror = () => reject(new Error('Network error — upload interrupted'));
      xhr.send(formData);
    });
  }

  function queueRow(section, file, state, message) {
    const queue = section.querySelector('.att-queue');
    const row = document.createElement('div');
    row.className = 'att-row att-queue-row';
    row.innerHTML = `${badge({ originalName: file.name })}
      <span class="att-meta"><b>${Core.esc(file.name)}</b><small>${Core.esc(message || fmtSize(file.size))}</small></span>
      <span class="att-progress"><i style="width:${state === 'done' ? 100 : 0}%"></i></span>
      <span class="att-actions">
        ${state === 'error' ? '<button type="button" class="btn btn-outline btn-sm att-retry">Retry</button>' : ''}
        <button type="button" class="btn btn-ghost btn-sm att-remove">Remove</button>
      </span>`;
    queue.appendChild(row);
    return row;
  }

  async function uploadOne(section, moduleKey, recordId, file, row, description) {
    const bar = row.querySelector('.att-progress i');
    const msg = row.querySelector('.att-meta small');
    row.classList.remove('att-row-error'); row.classList.add('att-row-uploading');
    if (bar) bar.style.width = '0%';
    if (msg) msg.textContent = 'Uploading…';
    const fd = new FormData();
    fd.append('module', moduleKey);
    if (recordId) fd.append('recordId', recordId);
    if (description) fd.append('description', description);
    fd.append('files', file);
    try {
      const data = await xhrUpload('/api/attachments/upload', fd, pct => { if (bar) bar.style.width = pct + '%'; });
      const result = (data.results || [])[0];
      if (!result || !result.ok) throw new Error((result && result.error) || 'Upload failed');
      row.remove();
      await loadList(section, true);
      return result.attachment;
    } catch (error) {
      row.classList.remove('att-row-uploading'); row.classList.add('att-row-error');
      if (msg) msg.textContent = error.message;
      if (bar) bar.style.width = '0%';
      const retry = row.querySelector('.att-retry') || document.createElement('button');
      retry.className = 'btn btn-outline btn-sm att-retry'; retry.textContent = 'Retry';
      talk(section, row, retry);
      retry.onclick = () => uploadOne(section, moduleKey, recordId, file, row, description);
      throw error;
    }
  }
  function talk(section, row, el) {
    const actions = row.querySelector('.att-actions');
    if (actions && !el.parentNode) actions.prepend(el);
  }

  async function loadList(section, quiet) {
    const moduleKey = section.dataset.attModule;
    const recordId = section.dataset.attRecord;
    const list = section.querySelector('.att-list');
    const count = section.querySelector('.att-count');
    if (!recordId) { if (count) count.hidden = true; return []; }
    try {
      const d = await Core.get('/attachments/record/' + encodeURIComponent(moduleKey) + '/' + encodeURIComponent(recordId));
      const rows = d.attachments || [];
      if (count) { count.hidden = !rows.length; count.textContent = rows.length; }
      const editable = section.dataset.attEditable === '1';
      list.innerHTML = rows.length ? rows.map(att => `
        <div class="att-row" data-id="${Core.esc(att.id)}">
          ${badge(att)}
          <span class="att-meta"><b>${Core.esc(att.safeName || att.originalName)}</b>
          <small>${fmtSize(att.sizeBytes)} · ${Core.esc(att.uploadedByName || 'Team')} · ${Core.fmtDate(att.createdAt)}${att.version > 1 ? ' · v' + att.version : ''}</small></span>
          <span class="att-actions">
            ${att.previewable ? `<button type="button" class="btn btn-outline btn-sm" data-act="preview">Preview</button>` : ''}
            <button type="button" class="btn btn-outline btn-sm" data-act="download">Download</button>
            <button type="button" class="btn btn-outline btn-sm" data-act="whatsapp">WhatsApp</button>
            ${editable ? `<button type="button" class="btn btn-outline btn-sm" data-act="replace">Replace</button>
            <button type="button" class="btn btn-ghost btn-sm" data-act="delete">Remove</button>` : ''}
          </span>
          <input type="file" class="att-replace-input" hidden>
        </div>`).join('')
        : '<div class="att-empty">No attachments yet.</div>';
      list.querySelectorAll('.att-row[data-id]').forEach(row => {
        const att = rows.find(r => r.id === row.dataset.id);
        row.querySelectorAll('[data-act]').forEach(btn => {
          btn.onclick = () => {
            const act = btn.dataset.act;
            if (act === 'preview') preview(att);
            if (act === 'download') download(att);
            if (act === 'whatsapp' && Core.WhatsAppShare) Core.WhatsAppShare.open({ entity: 'attachment', id: att.id });
            if (act === 'replace') row.querySelector('.att-replace-input').click();
            if (act === 'delete') remove(att, section);
          };
        });
        const input = row.querySelector('.att-replace-input');
        if (input) input.onchange = async () => {
          const file = input.files[0];
          input.value = '';
          if (!file) return;
          try {
            const fd = new FormData(); fd.append('file', file);
            await xhrUpload('/api/attachments/' + att.id + '/replace', fd);
            toast('Attachment replaced', att.safeName || '', 'success');
            loadList(section, true);
          } catch (e) { toast('Replace failed', e.message, 'error'); }
        };
      });
      return rows;
    } catch (error) {
      if (!quiet) list.innerHTML = `<div class="att-empty att-error">${Core.esc(error.message)} <button type="button" class="btn btn-outline btn-sm" onclick="Core.Attachments.loadList(this.closest('.att'))">Retry</button></div>`;
      return [];
    }
  }

  async function download(att) {
    try {
      const res = await fetch(att.downloadUrl || ('/api/attachments/' + att.id + '/download'), { credentials: 'same-origin' });
      if (!res.ok) { const d = await res.json().catch(() => ({})); throw new Error(d.error || 'Download failed'); }
      const blob = await res.blob();
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = att.safeName || att.originalName || 'file';
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    } catch (e) { toast('Download failed', e.message, 'error'); }
  }

  async function preview(att) {
    const ext = extOf(att);
    const url = att.previewUrl || ('/api/attachments/' + att.id + '/download?inline=1');
    let body = '';
    if (['jpg', 'jpeg', 'png', 'webp'].includes(ext)) body = `<img class="att-preview-img" src="${Core.esc(url)}" alt="${Core.esc(att.safeName || '')}">`;
    else if (ext === 'pdf') body = `<iframe class="att-preview-frame" src="${Core.esc(url)}" title="${Core.esc(att.safeName || 'Preview')}"></iframe>`;
    else if (['txt', 'csv'].includes(ext)) {
      const m = Core.openModal({ title: att.safeName || 'Preview', wide: true, body: '<p class="muted">Loading preview…</p>', footer: '<button class="btn btn-outline" data-close>Close</button>' });
      m.el.querySelector('[data-close]').onclick = m.close;
      try {
        const res = await fetch(url, { credentials: 'same-origin' });
        const text = await res.text();
        m.el.querySelector('.modal-body').innerHTML = `<pre class="att-preview-text">${Core.esc(text.slice(0, 60000))}</pre>`;
      } catch (e) { m.el.querySelector('.modal-body').innerHTML = `<p>${Core.esc(e.message)}</p>`; }
      return;
    } else {
      toast('Preview not available', 'Download this file to view it.', 'warning');
      return;
    }
    const m = Core.openModal({ title: att.safeName || 'Preview', wide: true, body, footer: '<button class="btn btn-outline" data-close>Close</button><button class="btn btn-gold" data-dl>Download</button>' });
    m.el.querySelector('[data-close]').onclick = m.close;
    m.el.querySelector('[data-dl]').onclick = () => download(att);
  }

  async function remove(att, section) {
    if (!await Core.confirm('Remove this attachment? This cannot be undone.', 'Remove attachment')) return;
    try {
      await Core.del('/attachments/' + att.id);
      toast('Removed', att.safeName || 'Attachment removed', 'success');
      if (section) loadList(section, true);
    } catch (e) { toast('Remove failed', e.message, 'error'); }
  }

  function stageFile(section, file) {
    const staged = section._staged || (section._staged = []);
    const item = { file, status: 'staged' };
    staged.push(item);
    const row = queueRow(section, file, 'staged', fmtSize(file.size) + ' · staged — uploads after save');
    row.querySelector('.att-remove').onclick = () => {
      item.status = 'removed';
      section._staged = staged.filter(s => s !== item);
      row.remove();
    };
    return item;
  }

  async function flushStaged(section, recordId) {
    const staged = (section._staged || []).filter(s => s.status === 'staged');
    if (!staged.length) return [];
    section.dataset.attRecord = recordId;
    const results = [];
    for (const item of staged) {
      const row = [...section.querySelectorAll('.att-queue-row')].find(r => r.querySelector('.att-meta b')?.textContent === item.file.name) || queueRow(section, item.file, 'uploading');
      try { results.push(await uploadOne(section, section.dataset.attModule, recordId, item.file, row)); }
      catch (_) { /* row shows the error with Retry */ }
    }
    section._staged = [];
    return results;
  }

  function wire(section) {
    if (!section || section._wired) return;
    section._wired = true;
    const input = section.querySelector('.att-input');
    const drop = section.querySelector('.att-drop');
    const moduleKey = section.dataset.attModule;
    const handleFiles = async files => {
      const list = [...files].filter(Boolean);
      if (!list.length) return;
      for (const file of list) {
        if (file.size > 10 * 1024 * 1024) { toast('File too large', `"${file.name}" exceeds 10 MB`, 'error'); continue; }
      }
      const valid = list.filter(f => f.size <= 10 * 1024 * 1024);
      if (!section.dataset.attRecord) {
        valid.forEach(f => stageFile(section, f));
      } else {
        for (const file of valid) {
          const row = queueRow(section, file, 'uploading', 'Uploading…');
          row.querySelector('.att-remove').onclick = () => row.remove();
          try { await uploadOne(section, moduleKey, section.dataset.attRecord, file, row); }
          catch (_) { /* inline error with retry */ }
        }
      }
    };
    if (input) {
      section.querySelector('.att-browse').addEventListener('click', e => { e.stopPropagation(); input.click(); });
      input.addEventListener('change', () => { handleFiles(input.files); input.value = ''; });
    }
    if (drop) {
      ['dragenter', 'dragover'].forEach(evt => drop.addEventListener(evt, e => { e.preventDefault(); drop.classList.add('att-drag'); }));
      ['dragleave', 'drop'].forEach(evt => drop.addEventListener(evt, e => { e.preventDefault(); drop.classList.remove('att-drag'); }));
      drop.addEventListener('drop', e => handleFiles(e.dataTransfer.files));
      drop.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); input && input.click(); } });
    }
    loadList(section);
  }

  function mount(root) {
    (root || document).querySelectorAll('.att:not([data-att-mounted])').forEach(section => {
      section.dataset.attMounted = '1';
      wire(section);
    });
  }

  /* -------- unified activity timeline -------- */
  async function mountTimeline(el, params) {
    if (!el) return;
    el.innerHTML = '<div class="skel" style="height:90px"></div>';
    try {
      const qs = new URLSearchParams(params).toString();
      const d = await Core.get('/hub/timeline?' + qs);
      const items = d.timeline || [];
      el.innerHTML = items.length ? `<ul class="timeline-v2">${items.map(item => `
        <li>
          <span class="timeline-dot timeline-dot-${Core.esc(item.kind)}"></span>
          <div><b>${Core.esc(item.title)}</b><small>${Core.esc(item.by)} · ${Core.fmtDate(item.at)}${item.meta && item.kind !== 'document' ? ' · ' + Core.esc(String(item.meta).replace(/_/g, ' ')) : ''}</small></div>
          ${item.attachmentId ? `<button type="button" class="btn btn-outline btn-sm" onclick="Core.Attachments.previewById('${Core.esc(item.attachmentId)}')">Preview</button>` : ''}
        </li>`).join('')}</ul>`
        : '<div class="empty-state">No activity recorded yet.</div>';
    } catch (e) {
      el.innerHTML = `<div class="empty-state">${Core.esc(e.message)} <button type="button" class="btn btn-outline btn-sm" onclick="Core.Attachments.mountTimeline(this.closest('[data-timeline]'), JSON.parse(this.closest('[data-timeline]').dataset.timeline))">Retry</button></div>`;
    }
  }
  async function previewById(id) {
    try {
      const d = await Core.get('/attachments/' + id);
      preview(d.attachment);
    } catch (e) { toast('Preview unavailable', e.message, 'error'); }
  }
  function timelineHtml(id, params) {
    return `<div id="${Core.esc(id)}" data-timeline='${Core.esc(JSON.stringify(params)).replace(/'/g, '&#39;')}'></div>`;
  }

  return {
    sectionHtml, mount, loadList, flushStaged, stageFile, uploadOne, preview, previewById, download, remove,
    mountTimeline, timelineHtml, fmtSize, extOf, badge, canEditModule, ACCEPT: ACCEPT_BASE
  };
})();
Core.timelineHtml = Core.Attachments.timelineHtml;
Core.mountTimeline = Core.Attachments.mountTimeline;

/* ---- Saved views + CSV export bar (per-user, org-scoped) ---- */
Core.SavedViews = {
  barHtml(module, entity) {
    return `<div class="saved-views-bar" data-module="${Core.esc(module || '')}" data-entity="${Core.esc(entity || '')}">
      <select class="sv-select input-sm" aria-label="Saved views"><option value="">Saved views…</option></select>
      <button type="button" class="btn btn-outline btn-sm sv-save">Save view</button>
      <button type="button" class="btn btn-outline btn-sm sv-delete" hidden>Delete view</button>
      ${entity ? `<a class="btn btn-outline btn-sm sv-export" href="/api/hub/export/${Core.esc(entity)}.csv" download>Export CSV</a>` : ''}
    </div>`;
  },
  async mount(el, opts) {
    if (!el || !opts) return;
    const bar = el.querySelector('.saved-views-bar') || el;
    const moduleKey = bar.dataset.module || opts.module;
    const select = bar.querySelector('.sv-select');
    const delBtn = bar.querySelector('.sv-delete');
    const load = async () => {
      try {
        const d = await Core.get('/hub/views?module=' + encodeURIComponent(moduleKey));
        select.innerHTML = '<option value="">Saved views…</option>' + (d.views || []).map(v =>
          `<option value="${Core.esc(v.id)}">${Core.esc(v.name)}</option>`).join('');
        bar._views = d.views || [];
      } catch (_) {}
    };
    select.onchange = () => {
      const view = (bar._views || []).find(v => v.id === select.value);
      if (delBtn) delBtn.hidden = !view;
      if (view && opts.onApply) opts.onApply(view.config || {});
    };
    bar.querySelector('.sv-save').onclick = async () => {
      const config = opts.getConfig ? opts.getConfig() : {};
      const modal = Core.openModal({
        title: 'Save view', wide: false,
        body: `<label class="field"><span>View name</span><input id="sv-name" maxlength="80" placeholder="e.g. Open high-value leads"></label>`,
        footer: '<button class="btn btn-outline" data-cancel>Cancel</button><button class="btn btn-gold" data-save>Save view</button>'
      });
      modal.el.querySelector('[data-cancel]').onclick = modal.close;
      modal.el.querySelector('[data-save]').onclick = async () => {
        const viewName = modal.el.querySelector('#sv-name').value.trim();
        if (!viewName) { toast('Name required', 'Give this view a name', 'warning'); return; }
        try {
          await Core.post('/hub/views', { module: moduleKey, name: viewName, config });
          toast('Saved', 'View saved for your account', 'success');
          modal.close(); load();
        } catch (e) { toast('Not saved', e.message, 'error'); }
      };
    };
    if (delBtn) delBtn.onclick = async () => {
      if (!select.value) return;
      if (!await Core.confirm('Delete this saved view?', 'Delete view')) return;
      try { await Core.del('/hub/views/' + select.value); toast('Deleted', 'Saved view removed', 'success'); load(); }
      catch (e) { toast('Delete failed', e.message, 'error'); }
    };
    const exportLink = bar.querySelector('.sv-export');
    if (exportLink && opts.getConfig) {
      const sync = () => {
        const cfg = opts.getConfig() || {};
        const params = new URLSearchParams();
        if (cfg.q) params.set('q', cfg.q);
        if (cfg.status) params.set('status', cfg.status);
        if (cfg.from) params.set('from', cfg.from);
        if (cfg.to) params.set('to', cfg.to);
        exportLink.href = '/api/hub/export/' + (bar.dataset.entity) + '.csv' + (params.toString() ? '?' + params.toString() : '');
      };
      bar.querySelectorAll('input,select').forEach(() => {});
      exportLink.addEventListener('click', sync);
      sync();
    }
    load();
  }
};
