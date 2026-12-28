/* ============================================================
   Pages: Sales (Quotations/SO/Invoices/Receipts),
          Purchase (PR/RFQ/PO/GRN/Suppliers),
          Inventory (Products/Summary/Ledger)
   ============================================================ */
'use strict';

/* ================= QUOTATIONS ================= */
Pages.renderQuotationsList = async () => {
  const d = await Core.get('/sales/quotations');
  const canEdit = Core.can('sales', 'edit');
  let activeStatus = '';
  document.getElementById('content').innerHTML = `
    ${Core.pageHead('Quotations', 'Estimates you send to customers — accept and convert to orders',
      Core.can('sales', 'create') ? '<button class="btn btn-primary btn-lg" onclick="Pages.openQuotationDrawer()">+ New Quotation</button>' : '')}
    <div class="card">
      <div class="toolbar">
        <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap" id="q-chips">
          <button type="button" class="chip active" data-st="">All <span class="tab__count">${d.quotations.length}</span></button>
          ${['draft', 'sent', 'accepted', 'rejected'].map(st => `<button type="button" class="chip" data-st="${st}" style="text-transform:capitalize">${st} <span class="tab__count">${d.quotations.filter(x => x.status === st).length}</span></button>`).join('')}
        </div>
        <input id="q-filter-search" type="search" placeholder="Search quotations, customers..." style="width:240px;height:38px;border-radius:99px">
      </div>
      <div id="quotations-table-host"></div>
    </div>`;
  const paintQuotes = () => {
    const qTerm = (document.getElementById('q-filter-search')?.value || '').toLowerCase();
    const rows = d.quotations.filter(q => (!activeStatus || q.status === activeStatus) && (!qTerm || `${q.number} ${q.customerName}`.toLowerCase().includes(qTerm)));
    document.getElementById('quotations-table-host').innerHTML = Core.table([
      { label: 'Number', render: q => `<a href="javascript:void(0)" onclick="Pages.openQuotationDrawer('${q.id}')"><b>${Core.esc(q.number)}</b></a>` },
      { label: 'Customer', render: s => `<div class="person-cell">${Core.monogram(s.customerName)}<span><b>${Core.esc(s.customerName)}</b><br><small class="muted">${s.customerNumber ? '#' + Core.esc(s.customerNumber) : ''}</small></span></div>` },
      { label: 'Date', render: q => Core.fmtDate(q.date) },
      { label: 'Valid until', render: q => Core.fmtDate(q.validUntil) },
      { label: 'Total', num: true, render: q => `<b>${Core.money(q.totals?.grandTotal)}</b>` },
      { label: 'Status', render: q => Core.badge(q.status) },
      { label: '', render: q => `<div class="actions-cell">
        <a class="btn btn-outline btn-sm" href="#/print/quotation/${q.id}">Preview / A4</a>
        <button type="button" class="btn btn-outline btn-sm" onclick="window.DocTemplates.downloadPdf('/sales/quotations/${q.id}/pdf','${Core.esc(q.number)}.pdf')">PDF</button>
        <button type="button" class="btn btn-outline btn-sm" onclick="Core.WhatsAppShare.open({entity:'quotation',id:'${q.id}'})">WhatsApp</button>
        ${canEdit ? `<button type="button" class="btn btn-outline btn-sm" onclick="Pages.openQuotationDrawer('${q.id}')">Edit</button>` : ''}
        ${canEdit && ['draft'].includes(q.status) ? `<button class="btn btn-outline btn-sm" onclick="Pages.setQuoteStatus('${q.id}','sent')">Mark sent</button>` : ''}
        ${canEdit && ['draft', 'sent'].includes(q.status) ? `<button class="btn btn-outline btn-sm" onclick="Pages.setQuoteStatus('${q.id}','accepted')">Accept</button>` : ''}
        ${canEdit && q.status === 'accepted' && !q.convertedToId ? `<button class="btn btn-primary btn-sm" onclick="Pages.quoteToSO('${q.id}')">Convert to Order</button>` : ''}
        ${q.convertedToId ? '<span class="badge b-success">converted</span>' : ''}
      </div>` }
    ], rows, { emptyTitle: 'No quotations yet', emptyText: 'Create your first quotation to start Lead-to-Cash.' });
  };
  paintQuotes();
  document.querySelectorAll('#q-chips .chip').forEach(btn => {
    btn.addEventListener('click', () => {
      activeStatus = btn.dataset.st || '';
      document.querySelectorAll('#q-chips .chip').forEach(c => c.classList.toggle('active', c === btn));
      paintQuotes();
    });
  });
  document.getElementById('q-filter-search').addEventListener('input', paintQuotes);
};

Core.route('sales/quotations', Pages.renderQuotationsList);

Pages.setQuoteStatus = async (id, status) => {
  try { await Core.patch('/sales/quotations/' + id + '/status', { status }); toast('Updated', 'Quotation marked ' + status, 'success'); Core.render(); }
  catch (e) { toast('Failed', e.message, 'error'); }
};

Pages.quoteToSO = async id => {
  const ok = await Core.confirm('Convert this accepted quotation into a confirmed sales order?', 'Convert');
  if (!ok) return;
  try {
    const r = await Core.post('/sales/quotations/' + id + '/convert-sales-order');
    toast('Converted', 'Sales order ' + r.salesOrder.number + ' created', 'success');
    location.hash = '#/sales/orders';
  } catch (e) { toast('Conversion failed', e.message, 'error'); }
};

Pages.deleteQuotation = async (id, drawer) => {
  if (!await Core.confirm('Delete this quotation permanently?', 'Delete Quotation')) return;
  try {
    await Core.del('/sales/quotations/' + id);
    if (drawer) { drawer.markClean(); drawer.close(); }
    toast('Deleted', 'Quotation removed', 'success');
    if (location.hash.startsWith('#/sales/quotations/') && location.hash !== '#/sales/quotations') {
      location.hash = '#/sales/quotations';
    } else {
      Core.render();
    }
  } catch (e) { toast('Delete failed', e.message, 'error'); }
};

Pages._computeClientDoc = function (lines, orgStateCode, posStateCode, opts = {}) {
  const r2 = n => Math.round((Number(n) || 0) * 100) / 100;
  const norm = c => { const s = String(c || '').trim(); return /^\d$/.test(s) ? '0' + s : s; };
  const intra = norm(orgStateCode) !== '' && norm(orgStateCode) === norm(posStateCode);
  const utgst = intra && window.DocTemplates?.isUtgst(posStateCode);
  let subtotal = 0, discountTotal = 0, taxable = 0, cgst = 0, sgst = 0, igst = 0;
  const outLines = (lines || []).map(l => {
    const qty = Number(l.qty) || 0;
    const rate = Number(l.rate) || 0;
    const discPct = Number(l.discountPct) || 0;
    const gstRate = Number(l.gstRate) || 0;
    const gross = r2(qty * rate);
    const discount = r2(gross * discPct / 100);
    const lineTaxable = r2(gross - discount);
    const tax = r2(lineTaxable * gstRate / 100);
    const half = r2(tax / 2);
    const secondHalf = r2(tax - half);
    subtotal += gross;
    discountTotal += discount;
    taxable += lineTaxable;
    if (intra) { cgst += half; sgst += secondHalf; }
    else { igst += tax; }
    return {
      ...l, gross, discount, taxableValue: lineTaxable,
      cgst: intra ? half : 0, sgst: intra ? secondHalf : 0, igst: intra ? 0 : tax,
      lineTotal: r2(lineTaxable + tax)
    };
  });
  const otherCharges = r2(Math.max(0, Number(opts.otherCharges) || 0));
  const rawTotal = r2(taxable + cgst + sgst + igst + otherCharges);
  const applyRoundOff = Boolean(opts.applyRoundOff);
  const rounded = applyRoundOff ? Math.round(rawTotal) : rawTotal;
  const roundOff = applyRoundOff ? r2(rounded - rawTotal) : 0;
  return {
    intra, utgst, lines: outLines,
    totals: {
      subtotal: r2(subtotal), discountTotal: r2(discountTotal), taxable: r2(taxable),
      cgst: r2(cgst), sgst: r2(sgst), igst: r2(igst), otherCharges, roundOff,
      grandTotal: r2(rounded)
    }
  };
};

Pages.openQuotationDrawer = async function (id, viaRoute, routeCtx) {
  const isNew = !id || id === 'new';
  if (isNew && !Core.can('sales', 'create')) return toast('Permission denied', 'Cannot create quotation', 'error');
  const reqGen = routeCtx ? routeCtx.gen : Core._routeGen;
  const reqHash = location.hash || '#/dashboard';
  if (Pages._qOpenAbort) { try { Pages._qOpenAbort.abort(); } catch (_) {} }
  const controller = new AbortController();
  Pages._qOpenAbort = controller;
  const isStale = () => controller.signal.aborted || reqGen !== Core._routeGen || (viaRoute && (location.hash || '#/dashboard') !== reqHash);
  const onParentAbort = () => { try { controller.abort(); } catch (_) {} };
  if (routeCtx && routeCtx.signal) {
    if (routeCtx.signal.aborted) return;
    routeCtx.signal.addEventListener('abort', onParentAbort, { once: true });
  } else if (Core._routeAbort && Core._routeAbort.signal) {
    Core._routeAbort.signal.addEventListener('abort', onParentAbort, { once: true });
  }

  let custD, prodD, existingRes;
  try {
    [custD, prodD, existingRes] = await Promise.all([
      Core.get('/crm/customers', { signal: controller.signal }),
      Core.get('/inventory/products', { signal: controller.signal }).catch(e => {
        if (Core.isAbortError(e)) throw e;
        return { products: [] };
      }),
      !isNew ? Core.get('/sales/quotations/' + id, { signal: controller.signal }) : Promise.resolve(null)
    ]);
  } catch (e) {
    if (Core.isAbortError(e) || isStale()) return;
    toast('Failed to load quotation', e.message || 'Please try again', 'error');
    return;
  } finally {
    if (Pages._qOpenAbort === controller) Pages._qOpenAbort = null;
    if (routeCtx && routeCtx.signal) routeCtx.signal.removeEventListener('abort', onParentAbort);
    else if (Core._routeAbort && Core._routeAbort.signal) Core._routeAbort.signal.removeEventListener('abort', onParentAbort);
  }
  if (isStale()) return;

  const existing = existingRes ? existingRes.quotation : null;
  const customers = custD.customers || [];
  const products = prodD.products || [];
  if (!customers.length) {
    toast('Create customer first', 'Add a customer before creating a quotation', 'warning');
    location.hash = '#/crm/customers';
    return;
  }

  Pages._qCust = customers;
  Pages._qLines = existing && existing.lines?.length
    ? existing.lines.map(l => ({ name: l.name || '', hsn: l.hsn || '', uom: l.uom || 'Nos', qty: Number(l.qty) || 1, rate: Number(l.rate) || 0, discountPct: Number(l.discountPct) || 0, gstRate: Number(l.gstRate || 0) }))
    : [{ name: '', hsn: '', uom: 'Nos', qty: 1, rate: 0, discountPct: 0, gstRate: 18 }];

  const today = new Date().toISOString().slice(0, 10);
  const plus15 = new Date(Date.now() + 15 * 86400000).toISOString().slice(0, 10);
  const orgState = Core.state.org?.stateCode || '24';
  const explicitCustomerId = existing?.customerId || (customers.length === 1 ? customers[0].id : '');
  const defCust = explicitCustomerId ? customers.find(c => c.id === explicitCustomerId) : null;
  const initPos = existing?.placeOfSupply || defCust?.stateCode || orgState;
  const statesObj = window.DocTemplates?.STATES || { '24': 'Gujarat', '27': 'Maharashtra', '07': 'Delhi', '29': 'Karnataka', '33': 'Tamil Nadu' };
  const stateOptions = (sel) => Object.entries(statesObj).map(([k, v]) => `<option value="${k}" ${String(k) === String(sel).padStart(2, '0') ? 'selected' : ''}>${Core.esc(v)} (${k})</option>`).join('');
  const customerOptions = (customers.length > 1 && !existing?.customerId ? '<option value="">Select a customer...</option>' : '') +
    customers.map(c => `<option value="${c.id}" ${explicitCustomerId === c.id ? 'selected' : ''}>${Core.esc(c.name)} (${Core.esc(c.stateCode || '-')})</option>`).join('');

  const bodyHtml = `
    <div class="doc-drawer-tabs" role="tablist">
      <button type="button" class="active" data-qtab="edit" role="tab" aria-selected="true">Edit Quotation</button>
      <button type="button" data-qtab="preview" role="tab" aria-selected="false">Live A4 Preview</button>
    </div>
    <div id="q-tab-edit">
      <form id="q-drawer-form" novalidate>
        <div class="manual-entry-callout"><b>Commercial Quotation (Not a Tax Invoice)</b><span>Enter items or pick from catalog, set validity and scope of work, then preview A4 before saving or downloading PDF.</span></div>
        <div class="grid-3 document-meta">
          <label class="field"><span>Customer *</span>
            <select id="q-cust" name="customerId" required>${customerOptions}</select>
          </label>
          <label class="field"><span>Issue date *</span><input type="date" id="q-date" name="date" required value="${existing?.date || today}"></label>
          <label class="field"><span>Valid until</span><input type="date" id="q-valid" name="validUntil" value="${existing?.validUntil || plus15}"></label>
          <label class="field"><span>Place of supply *</span>
            <select id="q-pos" name="placeOfSupply" required>${stateOptions(initPos)}</select>
          </label>
          <label class="field"><span>Customer RFQ / Reference #</span><input type="text" id="q-ref" name="referenceNo" maxlength="120" value="${Core.esc(existing?.referenceNo || '')}" placeholder="RFQ / Email ref"></label>
          <label class="field"><span>Prepared by</span><input type="text" id="q-prep" name="preparedBy" maxlength="120" value="${Core.esc(existing?.preparedBy || Core.state.user?.name || '')}"></label>
        </div>

        <div class="form-section-head"><span>Line items & GST</span></div>
        <div class="catalog-quick-add">
          <select id="q-prod-pick" aria-label="Pick product from catalog">
            <option value="">Insert from catalog (optional)...</option>
            ${products.map(p => `<option value="${Core.esc(p.id)}">${Core.esc(p.name)} · ${Core.money(p.salePrice)} (${p.gstRate || 0}% GST)</option>`).join('')}
          </select>
          <button type="button" class="btn btn-outline btn-sm" id="q-prod-add">+ Insert Selected</button>
          <button type="button" class="btn btn-outline btn-sm" onclick="Pages.addSalesLine('q')">+ Add Manual Row</button>
        </div>
        <div class="lines-editor">
          <table class="manual-lines-table"><thead><tr><th>Description *</th><th>HSN / SAC</th><th>Unit</th><th>Qty *</th><th>Rate *</th><th>Disc %</th><th>GST %</th><th></th></tr></thead>
          <tbody id="q-lines"></tbody></table>
        </div>

        <div class="grid-2" style="margin-top:14px;align-items:start">
          <div>
            <label class="field"><span>Other / Freight Charges (INR)</span><input type="number" id="q-other" name="otherCharges" min="0" step="0.01" value="${Number(existing?.otherCharges || 0)}"></label>
            <label class="check" style="margin-top:10px"><input type="checkbox" id="q-round" name="applyRoundOff" ${existing?.applyRoundOff ? 'checked' : ''}> Round off grand total to nearest Rupee</label>
          </div>
          <div class="totals-box" id="q-totals"></div>
        </div>

        <details class="doc-meta-collapse" open>
          <summary>Scope of work, commercial terms & acceptance notes</summary>
          <div class="grid-2">
            <label class="field"><span>Delivery timeline</span><input type="text" id="q-delivery" name="deliveryTimeline" maxlength="400" value="${Core.esc(existing?.deliveryTimeline || '')}" placeholder="e.g. 2-3 weeks from PO confirmation"></label>
            <label class="field"><span>Payment terms</span><input type="text" id="q-payment" name="paymentTerms" maxlength="600" value="${Core.esc(existing?.paymentTerms || '')}" placeholder="e.g. 50% advance, 50% on delivery"></label>
            <label class="field"><span>Warranty & support</span><input type="text" id="q-warranty" name="warrantyTerms" maxlength="600" value="${Core.esc(existing?.warrantyTerms || '')}" placeholder="e.g. 12 months OEM + SLA support"></label>
            <label class="field"><span>Customer notes</span><input type="text" id="q-notes" name="notes" maxlength="2000" value="${Core.esc(existing?.notes || '')}" placeholder="Commercial notes"></label>
            <label class="field field-full"><span>Scope of work / deliverables</span><textarea id="q-scope" name="scopeOfWork" rows="2" maxlength="2000" placeholder="Key deliverables, onboarding, configuration">${Core.esc(existing?.scopeOfWork || '')}</textarea></label>
            <label class="field"><span>Project milestones</span><textarea id="q-milestones" name="milestones" rows="2" maxlength="2000" placeholder="Phase 1: Kickoff | Phase 2: Go-live">${Core.esc(existing?.milestones || '')}</textarea></label>
            <label class="field"><span>Exclusions</span><textarea id="q-exclusions" name="exclusions" rows="2" maxlength="2000" placeholder="Client-side ISP, civil work, third-party licenses">${Core.esc(existing?.exclusions || '')}</textarea></label>
            <label class="field field-full"><span>Terms & validity conditions</span><textarea id="q-terms" name="terms" rows="2" maxlength="2000" placeholder="Validity, taxes, acceptance conditions">${Core.esc(existing?.terms || '')}</textarea></label>
          </div>
        </details>

        <div class="document-attachments" style="margin-top:16px">
          ${existing && existing.documents?.length ? `<h3>Earlier quotation files</h3><div style="margin-bottom:10px">${existing.documents.map(docItem => `<div style="display:flex;justify-content:space-between;margin-bottom:5px"><span>${Core.esc(docItem.title)}</span><a href="/api/sales/documents/${docItem.id}/download" target="_blank" class="btn btn-sm btn-outline">Download</a></div>`).join('')}</div>` : ''}
          <div id="q-att-slot"></div>
        </div>
      </form>
    </div>
    <div id="q-tab-preview" class="hidden">
      <div class="td-a4-stage" id="q-a4-preview"></div>
    </div>`;

  let savedId = existing ? existing.id : '';
  let savedNumber = existing ? existing.number : 'DRAFT';

  const footerHtml = `
    <div class="drawer-foot-split">
      <div class="drawer-foot-group">
        <button type="button" class="btn btn-outline btn-sm" id="q-foot-preview">Preview A4</button>
        <button type="button" class="btn btn-outline btn-sm ${savedId ? '' : 'hidden'}" id="q-foot-pdf">Download PDF</button>
        <button type="button" class="btn btn-outline btn-sm ${savedId ? '' : 'hidden'}" id="q-foot-print">Print Page</button>
        ${savedId ? `<button type="button" class="btn btn-outline btn-sm" id="q-foot-dup">Duplicate</button>` : ''}
        ${savedId && !existing?.convertedToId ? `<button type="button" class="btn btn-danger btn-sm" id="q-foot-del">Delete</button>` : ''}
      </div>
      <div class="drawer-foot-group">
        <button type="button" class="btn btn-outline" data-cancel>Cancel</button>
        <button type="button" class="btn btn-outline" id="q-save-draft">${savedId ? 'Save Draft Changes' : 'Save Draft'}</button>
        <button type="submit" class="btn btn-gold" form="q-drawer-form" id="q-save-btn">${savedId ? 'Save & Close' : 'Save Quotation'}</button>
      </div>
    </div>`;

  const drawer = Core.openDrawer({
    title: existing ? `Edit Quotation · ${existing.number}` : 'New Commercial Quotation',
    subtitle: 'Commercial estimate & GST preview',
    routeGen: reqGen,
    size: 'xl',
    body: bodyHtml,
    footer: footerHtml
  });
  if (drawer.skipped) return;

  const buildPayload = () => {
    const validLines = Pages._qLines.filter(l => l.name.trim() && Number(l.qty) > 0)
      .map(l => ({ name: l.name.trim(), hsn: l.hsn.trim(), uom: l.uom.trim() || 'Nos', qty: Number(l.qty), rate: Number(l.rate) || 0, discountPct: Number(l.discountPct) || 0, gstRate: Number(l.gstRate) || 0 }));
    return {
      customerId: drawer.el.querySelector('#q-cust').value,
      date: drawer.el.querySelector('#q-date').value,
      validUntil: drawer.el.querySelector('#q-valid').value || null,
      placeOfSupply: drawer.el.querySelector('#q-pos').value,
      referenceNo: drawer.el.querySelector('#q-ref').value,
      preparedBy: drawer.el.querySelector('#q-prep').value,
      otherCharges: Number(drawer.el.querySelector('#q-other').value) || 0,
      applyRoundOff: drawer.el.querySelector('#q-round').checked,
      deliveryTimeline: drawer.el.querySelector('#q-delivery').value,
      paymentTerms: drawer.el.querySelector('#q-payment').value,
      warrantyTerms: drawer.el.querySelector('#q-warranty').value,
      scopeOfWork: drawer.el.querySelector('#q-scope').value,
      milestones: drawer.el.querySelector('#q-milestones').value,
      exclusions: drawer.el.querySelector('#q-exclusions').value,
      terms: drawer.el.querySelector('#q-terms').value,
      notes: drawer.el.querySelector('#q-notes').value,
      lines: validLines
    };
  };

  const renderPreviewTab = () => {
    const p = buildPayload();
    const cust = customers.find(c => c.id === p.customerId) || {};
    const computed = Pages._computeClientDoc(p.lines, Core.state.org?.stateCode || '24', p.placeOfSupply, { otherCharges: p.otherCharges, applyRoundOff: p.applyRoundOff });
    const draftDoc = { ...p, number: savedNumber || 'DRAFT (PREVIEW)', status: existing?.status || 'draft', lines: computed.lines, totals: computed.totals };
    drawer.el.querySelector('#q-a4-preview').innerHTML = window.DocTemplates.renderQuotationHtml(draftDoc, cust, Core.state.org || {});
  };

  const switchTab = mode => {
    const isPrev = mode === 'preview';
    drawer.el.querySelectorAll('[data-qtab]').forEach(btn => {
      const act = btn.dataset.qtab === mode;
      btn.classList.toggle('active', act);
      btn.setAttribute('aria-selected', act ? 'true' : 'false');
    });
    drawer.el.querySelector('#q-tab-edit').classList.toggle('hidden', isPrev);
    drawer.el.querySelector('#q-tab-preview').classList.toggle('hidden', !isPrev);
    const prevBtn = drawer.el.querySelector('#q-foot-preview');
    if (prevBtn) prevBtn.textContent = isPrev ? 'Back to Editor' : 'Preview A4';
    if (isPrev) renderPreviewTab();
  };

  drawer.el.querySelectorAll('[data-qtab]').forEach(b => b.onclick = () => switchTab(b.dataset.qtab));
  drawer.el.querySelector('#q-foot-preview').onclick = () => {
    const isPrev = !drawer.el.querySelector('#q-tab-preview').classList.contains('hidden');
    switchTab(isPrev ? 'edit' : 'preview');
  };

  drawer.el.querySelector('#q-cust').addEventListener('change', () => {
    const cust = customers.find(c => c.id === drawer.el.querySelector('#q-cust').value);
    if (cust?.stateCode) drawer.el.querySelector('#q-pos').value = String(cust.stateCode).padStart(2, '0');
    Pages.salesTotalsPreview('q');
  });
  ['#q-pos', '#q-other', '#q-round'].forEach(sel => drawer.el.querySelector(sel)?.addEventListener('change', () => Pages.salesTotalsPreview('q')));
  drawer.el.querySelector('#q-other')?.addEventListener('input', () => Pages.salesTotalsPreview('q'));

  drawer.el.querySelector('#q-prod-add').onclick = () => {
    const pid = drawer.el.querySelector('#q-prod-pick').value;
    const prod = products.find(x => x.id === pid);
    if (!prod) return toast('Select a product', 'Choose a product first or click + Add Manual Row', 'info');
    if (Pages._qLines.length === 1 && !Pages._qLines[0].name.trim() && Number(Pages._qLines[0].rate) === 0) {
      Pages._qLines[0] = { name: prod.name, hsn: prod.hsn || '', uom: prod.uom || 'Nos', qty: 1, rate: Number(prod.salePrice || 0), discountPct: 0, gstRate: Number(prod.gstRate ?? 18) };
    } else {
      Pages._qLines.push({ name: prod.name, hsn: prod.hsn || '', uom: prod.uom || 'Nos', qty: 1, rate: Number(prod.salePrice || 0), discountPct: 0, gstRate: Number(prod.gstRate ?? 18) });
    }
    Pages.renderSalesLines('q');
  };

  const qSlot = drawer.el.querySelector('#q-att-slot');
  if (qSlot && window.Core.Attachments) {
    qSlot.innerHTML = Core.Attachments.sectionHtml({ module: 'sales-quotation', recordId: savedId || '', title: 'Quotation attachments (specs, proposals, supporting files)' });
    Core.Attachments.mount(qSlot);
  }

  Pages.renderSalesLines('q');

  const persist = async (closeAfter) => {
    const payload = buildPayload();
    if (!payload.customerId) {
      switchTab('edit');
      drawer.el.querySelector('#q-cust')?.focus();
      return toast('Select customer', 'Please choose a customer before saving this quotation', 'warning');
    }
    if (!payload.lines.length) {
      switchTab('edit');
      return toast('Check lines', 'Enter description and quantity > 0 for at least one item', 'warning');
    }
    const saveBtn = drawer.el.querySelector('#q-save-btn');
    const draftBtn = drawer.el.querySelector('#q-save-draft');
    saveBtn.disabled = true; draftBtn.disabled = true;
    try {
      const r = savedId
        ? await Core.patch('/sales/quotations/' + savedId, payload)
        : await Core.post('/sales/quotations', payload);
      savedId = r.quotation.id;
      savedNumber = r.quotation.number;
      const attEl = drawer.el.querySelector('#q-att-slot .att');
      if (attEl && window.Core.Attachments && (attEl._staged || []).some(s => s.status === 'staged')) {
        await Core.Attachments.flushStaged(attEl, savedId);
      }
      drawer.markClean();
      drawer.el.querySelector('#q-foot-pdf')?.classList.remove('hidden');
      drawer.el.querySelector('#q-foot-print')?.classList.remove('hidden');
      toast('Saved', `Quotation ${savedNumber} saved cleanly`, 'success');
      if (closeAfter) {
        drawer.close();
        if (viaRoute) location.hash = '#/sales/quotations';
        else Core.render();
      } else {
        saveBtn.disabled = false; draftBtn.disabled = false;
        const ttl = drawer.el.querySelector('.drawer-head h2');
        if (ttl) ttl.textContent = `Edit Quotation · ${savedNumber}`;
        if (!drawer.el.querySelector('#q-tab-preview').classList.contains('hidden')) renderPreviewTab();
      }
    } catch (e) {
      saveBtn.disabled = false; draftBtn.disabled = false;
      toast('Save failed', e.message, 'error');
    }
  };

  drawer.el.querySelector('#q-save-draft').onclick = () => persist(false);
  drawer.el.querySelector('#q-drawer-form').onsubmit = e => { e.preventDefault(); persist(true); };
  drawer.el.querySelector('#q-foot-pdf').onclick = () => savedId && window.DocTemplates.downloadPdf('/sales/quotations/' + savedId + '/pdf', (savedNumber || 'quotation') + '.pdf');
  drawer.el.querySelector('#q-foot-print').onclick = () => {
    if (!savedId) return;
    drawer.markClean(); drawer.close();
    location.hash = '#/print/quotation/' + savedId;
  };
  const dupBtn = drawer.el.querySelector('#q-foot-dup');
  if (dupBtn) dupBtn.onclick = async () => {
    try {
      const r = await Core.post('/sales/quotations/' + savedId + '/duplicate', {});
      toast('Duplicated', r.quotation.number + ' created', 'success');
      drawer.markClean(); drawer.close();
      await Core.render();
      Pages.openQuotationDrawer(r.quotation.id);
    } catch (e) { toast('Duplicate failed', e.message, 'error'); }
  };
  const delBtn = drawer.el.querySelector('#q-foot-del');
  if (delBtn) delBtn.onclick = () => Pages.deleteQuotation(savedId, drawer);
  if (viaRoute) {
    const origClose = drawer.close;
    drawer.close = () => { origClose(); if (location.hash.startsWith('#/sales/quotations/') && location.hash !== '#/sales/quotations') history.replaceState(null, '', '#/sales/quotations'); };
  }
};

/* Deep-link fallback for #/sales/quotations/new and #/sales/quotations/:id */
Core.route('sales/quotations/:id', async (p, routeCtx) => {
  await Pages.renderQuotationsList();
  if (routeCtx && !routeCtx.isActive()) return;
  Pages.openQuotationDrawer(p.id, true, routeCtx);
});

Pages.addSalesLine = function (kind) {
  const key = kind === 'inv' ? '_invLines' : '_qLines';
  Pages[key].push({ name: '', hsn: '', uom: 'Nos', qty: 1, rate: 0, discountPct: 0, gstRate: 18 });
  Pages.renderSalesLines(kind);
};

Pages.renderSalesLines = function (kind) {
  const key = kind === 'inv' ? '_invLines' : '_qLines';
  const lines = Pages[key];
  const tbody = document.getElementById(kind + '-lines');
  if (!tbody) return;
  tbody.innerHTML = lines.map((l, i) => `
    <tr>
      <td data-label="Description"><input aria-label="Line ${i + 1} description" maxlength="200" value="${Core.esc(l.name)}" placeholder="Product or service description" oninput="Pages.salesLineChange('${kind}',${i},'name',this.value)"></td>
      <td data-label="HSN / SAC"><input aria-label="Line ${i + 1} HSN or SAC" maxlength="20" value="${Core.esc(l.hsn)}" placeholder="e.g. 998313" oninput="Pages.salesLineChange('${kind}',${i},'hsn',this.value)"></td>
      <td data-label="Unit"><input aria-label="Line ${i + 1} unit" maxlength="20" value="${Core.esc(l.uom)}" placeholder="Nos" oninput="Pages.salesLineChange('${kind}',${i},'uom',this.value)"></td>
      <td data-label="Qty"><input aria-label="Line ${i + 1} quantity" type="number" min="0.01" step="any" value="${l.qty}" oninput="Pages.salesLineChange('${kind}',${i},'qty',this.value)"></td>
      <td data-label="Rate"><input aria-label="Line ${i + 1} rate" type="number" min="0" step="0.01" value="${l.rate}" oninput="Pages.salesLineChange('${kind}',${i},'rate',this.value)"></td>
      <td data-label="Discount %"><input aria-label="Line ${i + 1} discount percentage" type="number" min="0" max="100" step="0.01" value="${l.discountPct}" oninput="Pages.salesLineChange('${kind}',${i},'discountPct',this.value)"></td>
      <td data-label="GST %"><input aria-label="Line ${i + 1} GST percentage" type="number" min="0" max="100" step="0.01" value="${l.gstRate}" oninput="Pages.salesLineChange('${kind}',${i},'gstRate',this.value)"></td>
      <td class="line-remove"><button class="rm" type="button" aria-label="Remove line ${i + 1}" title="Remove line" onclick="Pages.removeSalesLine('${kind}',${i})">&times;</button></td>
    </tr>`).join('');
  Pages.salesTotalsPreview(kind);
};

Pages.salesLineChange = (kind, index, field, value) => {
  const key = kind === 'inv' ? '_invLines' : '_qLines';
  const line = Pages[key][index];
  line[field] = ['name', 'hsn', 'uom'].includes(field) ? value : Number(value);
  Pages.salesTotalsPreview(kind);
};
Pages.removeSalesLine = (kind, index) => {
  const key = kind === 'inv' ? '_invLines' : '_qLines';
  Pages[key].splice(index, 1);
  if (!Pages[key].length) Pages[key].push({ name: '', hsn: '', uom: 'Nos', qty: 1, rate: 0, discountPct: 0, gstRate: 18 });
  Pages.renderSalesLines(kind);
};

Pages.salesTotalsPreview = function (kind) {
  const box = document.getElementById(kind + '-totals');
  if (!box) return;
  let taxable = 0, cg = 0, sg = 0, ig = 0;
  const customers = kind === 'inv' ? Pages._invCust : Pages._qCust;
  const cust = (customers || []).find(c => c.id === document.getElementById(kind + '-cust')?.value);
  const pos = document.getElementById(kind + '-pos')?.value || cust?.stateCode || Core.state.org?.stateCode;
  const otherCharges = Number(document.getElementById(kind + '-other')?.value) || 0;
  const applyRoundOff = Boolean(document.getElementById(kind + '-round')?.checked);
  const lines = kind === 'inv' ? Pages._invLines : Pages._qLines;
  const doc = Pages._computeClientDoc(lines, Core.state.org?.stateCode || '24', pos, { otherCharges, applyRoundOff });
  const t = doc.totals;
  box.innerHTML = `
    <div class="tr"><span>Taxable value</span><span>${Core.money(t.taxable)}</span></div>
    ${doc.intra
      ? `<div class="tr"><span>CGST</span><span>${Core.money(t.cgst)}</span></div><div class="tr"><span>${doc.utgst ? 'UTGST' : 'SGST'}</span><span>${Core.money(t.sgst)}</span></div>`
      : `<div class="tr"><span>IGST</span><span>${Core.money(t.igst)}</span></div>`}
    ${t.otherCharges > 0 ? `<div class="tr"><span>Other charges</span><span>${Core.money(t.otherCharges)}</span></div>` : ''}
    ${t.roundOff !== 0 ? `<div class="tr"><span>Round off</span><span>${t.roundOff > 0 ? '+' : ''}${Core.money(t.roundOff)}</span></div>` : ''}
    <div class="tr grand"><span>Grand total</span><span>${Core.money(t.grandTotal)}</span></div>
    <small class="muted" style="display:block;margin-top:6px">${Core.esc(window.DocTemplates?.amountInWords(t.grandTotal) || '')}</small>`;
};

/* ================= SALES ORDERS ================= */
Core.route('sales/orders', async () => {
  const d = await Core.get('/sales/sales-orders');
  const canEdit = Core.can('sales', 'edit');
  document.getElementById('content').innerHTML = `
    ${Core.pageHead('Sales Orders', 'Confirmed customer orders - raise GST invoices against remaining quantity',
      Core.can('sales', 'create') ? '<button class="btn btn-gold" onclick="location.hash=\'#/sales/quotations/new\'">+ New (via quotation)</button>' : '')}
    ${Core.table([
      { label: 'Number', render: s => `<b>${Core.esc(s.number)}</b><br><small class="muted">from ${Core.esc(s.sourceType || 'direct')}</small>` },
      { label: 'Customer', key: 'customerName' },
      { label: 'Date', render: s => Core.fmtDate(s.date) },
      { label: 'Total', num: true, render: s => Core.money(s.totals?.grandTotal) },
      { label: 'Progress', render: s => {
          const lines = Array.isArray(s.lines) ? s.lines : [];
          const tot = lines.reduce((a, l) => a + (Number(l.qty) || 0), 0);
          const inv = lines.reduce((a, l) => a + (Number(l.invoicedQty) || 0), 0);
          return `<div class="funnel-track" style="width:110px"><div class="funnel-fill" style="width:${tot ? Math.round(inv / tot * 100) : 0}%"></div></div>
            <small class="muted">${inv}/${tot} invoiced</small>`;
        } },
      { label: 'Status', render: s => Core.badge(s.status) },
      { label: '', render: s => canEdit && !['completed', 'cancelled'].includes(s.status)
        ? `<button class="btn btn-gold btn-sm" onclick="Pages.openInvoiceFromSO('${s.id}')">Create Invoice</button>` : '' }
    ], d.salesOrders, { emptyTitle: 'No sales orders', emptyText: 'Accept a quotation and convert it into an order.' })}`;
});

Pages.openSOEdit = async function(soId) {
    const data = await Core.get('/sales/sales-orders/' + soId);
    let extraHTML = '';
    if (data.boms && data.boms.length) {
      extraHTML += '<h4>Associated BOMs</h4><ul>' + data.boms.map(b => '<li>' + Core.esc(b.code) + ' - ' + Core.esc(b.notes) + '</li>').join('') + '</ul>';
    } else {
      extraHTML += '<h4>Associated BOMs</h4><p class="muted">No BOMs linked.</p>';
    }
    if (Core.can('manufacturing', 'create')) {
      extraHTML += `<button type="button" class="btn btn-outline btn-sm" style="margin-top:8px" onclick="Core.closeModal(); setTimeout(() => { location.hash = '#/manufacturing/boms'; Pages.openBomForm('${soId}'); }, 300)">+ Create BOM for this Order</button>`;
    }

    const d = await Core.get('/sales/sales-orders');
    const so = d.salesOrders.find(s => s.id === soId);
    Core.formModal({
      title: 'Edit Sales Order Details',
      afterBody: extraHTML,
      fields: [
        { name: 'poNumber', label: 'PO Number', value: so.poNumber },
        { name: 'transportDetails', label: 'Transport Details', value: so.transportDetails },
        { name: 'packingDetails', label: 'Packing Details', value: so.packingDetails },
        { name: 'notes', label: 'Notes', type: 'textarea', value: so.notes }
      ],
      submitLabel: 'Save',
      onSubmit: async v => {
        await Core.patch('/sales/sales-orders/' + soId, v);
        toast('Updated', 'Sales order updated', 'success');
        Core.render();
      }
    });
  };

  Pages.openInvoiceFromSO = async soId => {
  const d = await Core.get('/sales/sales-orders');
  const so = d.salesOrders.find(s => s.id === soId);
  const remaining = so.lines.map((l, idx) => ({ idx, name: l.name, qty: l.qty, invoiced: l.invoicedQty || 0 }))
    .filter(l => l.qty > l.invoiced);
  if (!remaining.length) return toast('Nothing to invoice', 'All lines are fully invoiced', 'warning');

  const m = Core.openModal({
    title: 'Create GST invoice from ' + so.number,
    wide: true,
    body: `<form id="inv-form">
      <p class="muted" style="margin-bottom:12px;font-size:13px">Enter the quantity to invoice now (partial invoicing supported).</p>
      <div class="grid-2">${remaining.map(l => `
        <label class="field"><span>${Core.esc(l.name)} <small>(remaining ${l.qty - l.invoiced})</small></span>
        <input type="number" name="qty_${l.idx}" min="0" max="${l.qty - l.invoiced}" step="any" value="${l.qty - l.invoiced}"></label>`).join('')}
      </div></form>`,
    footer: `<button class="btn btn-outline" data-cancel>Cancel</button>
             <button class="btn btn-gold" type="submit" form="inv-form">Create Invoice</button>`
  });
  m.el.querySelector('[data-cancel]').onclick = m.close;
  m.el.querySelector('#inv-form').addEventListener('submit', async e => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const lines = [];
    for (const [k, v] of fd.entries()) {
      const idx = Number(k.replace('qty_', ''));
      const qty = Number(v);
      if (qty > 0) lines.push({ index: idx, qty });
    }
    try {
      const r = await Core.post('/sales/sales-orders/' + soId + '/invoice', { lines });
      m.close();
      toast('Invoice created', r.invoice.number + ' generated (AMC checked)', 'success');
      location.hash = '#/sales/invoices';
    } catch (err) { toast('Failed', err.message, 'error'); }
  });
};

/* ================= INVOICES ================= */
Pages.openInvoiceDrawer = async function (id, viaRoute) {
  const isNew = !id || id === 'new';
  if (isNew && !Core.can('sales', 'create')) return toast('Permission denied', 'Cannot create GST invoice', 'error');
  const [custD, prodD, existingRes] = await Promise.all([
    Core.get('/crm/customers'),
    Core.get('/inventory/products').catch(() => ({ products: [] })),
    !isNew ? Core.get('/sales/invoices/' + id) : Promise.resolve(null)
  ]);
  const inv = existingRes ? existingRes.invoice : null;
  const customers = custD.customers || [];
  const products = prodD.products || [];
  if (!customers.length) {
    toast('Create customer first', 'A GST invoice needs a billing customer', 'warning');
    location.hash = '#/crm/customers';
    return;
  }

  Pages._invCust = customers;
  const firstCustomer = customers.find(c => c.id === inv?.customerId) || customers[0];
  const today = new Date().toISOString().slice(0, 10);
  const dueDateDefault = Pages.invoiceDueDate(today, firstCustomer?.paymentTermsDays);
  Pages._invLines = inv && inv.lines?.length
    ? inv.lines.map(l => ({ name: l.name || '', hsn: l.hsn || '', uom: l.uom || 'Nos', qty: Number(l.qty) || 1, rate: Number(l.rate) || 0, discountPct: Number(l.discountPct) || 0, gstRate: Number(l.gstRate || 0) }))
    : [{ name: '', hsn: '', uom: 'Nos', qty: 1, rate: 0, discountPct: 0, gstRate: 18 }];

  const orgState = Core.state.org?.stateCode || '24';
  const initPos = inv?.placeOfSupply || firstCustomer?.stateCode || orgState;
  const statesObj = window.DocTemplates?.STATES || { '24': 'Gujarat', '27': 'Maharashtra', '07': 'Delhi', '29': 'Karnataka', '33': 'Tamil Nadu' };
  const stateOptions = sel => Object.entries(statesObj).map(([k, v]) => `<option value="${k}" ${String(k) === String(sel).padStart(2, '0') ? 'selected' : ''}>${Core.esc(v)} (${k})</option>`).join('');

  const bodyHtml = `
    <div class="doc-drawer-tabs" role="tablist">
      <button type="button" class="active" data-itab="edit" role="tab" aria-selected="true">Edit GST Invoice</button>
      <button type="button" data-itab="preview" role="tab" aria-selected="false">Live A4 Tax Invoice Preview</button>
    </div>
    <div id="inv-tab-edit">
      <form id="inv-drawer-form" novalidate>
        <div class="manual-entry-callout invoice-callout"><b>${inv ? `GST Correction · ${Core.esc(inv.number)}` : 'CBIC Rule 46 Compliant GST Invoice'}</b><span>${inv ? 'Allowed only before payment and IRN generation. Totals and accounting journals recalculate automatically.' : 'Generates a sequential FY Tax Invoice and posts GST + accounting ledger entries automatically.'}</span></div>
        <div class="grid-3 document-meta">
          <label class="field"><span>Customer *</span>
            <select id="inv-cust" name="customerId" required>${customers.map(c => `<option value="${c.id}" ${firstCustomer?.id === c.id ? 'selected' : ''}>${Core.esc(c.name)} (${Core.esc(c.stateCode || '-')})</option>`).join('')}</select>
          </label>
          <label class="field"><span>Invoice date *</span><input type="date" id="inv-date" name="date" required value="${inv?.date || today}"></label>
          <label class="field"><span>Due date *</span><input type="date" id="inv-due" name="dueDate" required value="${inv?.dueDate || dueDateDefault}"></label>
          <label class="field"><span>Place of supply *</span>
            <select id="inv-pos" name="placeOfSupply" required>${stateOptions(initPos)}</select>
          </label>
          <label class="field"><span>Supply type</span>
            <select id="inv-supply-type" name="supplyType">
              ${['B2B', 'B2C', 'Export with Payment', 'Export without Payment', 'SEZ'].map(s => `<option value="${s}" ${(inv?.supplyType || 'B2B') === s ? 'selected' : ''}>${s}</option>`).join('')}
            </select>
          </label>
          <label class="check" style="align-self:end;padding-bottom:8px"><input type="checkbox" id="inv-rcm" name="reverseCharge" ${inv?.reverseCharge ? 'checked' : ''}> Tax payable on Reverse Charge (RCM)</label>
          ${!inv ? `<label class="field"><span>Billing address</span><select id="inv-billing-address" name="billingAddressId"><option value="">Customer billing address</option></select></label>
          <label class="field"><span>Delivery / consignee address</span><select id="inv-shipping-address" name="shippingAddressId"><option value="">Customer delivery address</option></select></label>` : ''}
        </div>

        <div class="form-section-head"><span>Line items & GST breakdown</span></div>
        <div class="catalog-quick-add">
          <select id="inv-prod-pick" aria-label="Insert item from catalog">
            <option value="">Insert from catalog (optional)...</option>
            ${products.map(p => `<option value="${Core.esc(p.id)}">${Core.esc(p.name)} · ${Core.money(p.salePrice)} (${p.gstRate || 0}% GST)</option>`).join('')}
          </select>
          <button type="button" class="btn btn-outline btn-sm" id="inv-prod-add">+ Insert Selected</button>
          <button type="button" class="btn btn-outline btn-sm" onclick="Pages.addSalesLine('inv')">+ Add Manual Row</button>
        </div>
        <div class="lines-editor">
          <table class="manual-lines-table"><thead><tr><th>Description *</th><th>HSN / SAC</th><th>Unit</th><th>Qty *</th><th>Rate *</th><th>Disc %</th><th>GST %</th><th></th></tr></thead>
          <tbody id="inv-lines"></tbody></table>
        </div>

        <div class="grid-2" style="margin-top:14px;align-items:start">
          <div>
            <label class="field"><span>Other / Packaging Charges (INR)</span><input type="number" id="inv-other" name="otherCharges" min="0" step="0.01" value="${Number(inv?.otherCharges || 0)}"></label>
            <label class="check" style="margin-top:10px"><input type="checkbox" id="inv-round" name="applyRoundOff" ${inv ? (inv.applyRoundOff ? 'checked' : '') : 'checked'}> Round off grand total to nearest Rupee</label>
          </div>
          <div class="totals-box" id="inv-totals"></div>
        </div>

        <details class="doc-meta-collapse">
          <summary>Purchase Order, Dispatch / Challan & Notes</summary>
          <div class="grid-3">
            <label class="field"><span>Customer PO #</span><input type="text" id="inv-po" name="customerPo" maxlength="100" value="${Core.esc(inv?.customerPo || '')}" placeholder="PO reference"></label>
            <label class="field"><span>PO date</span><input type="date" id="inv-podate" name="poDate" value="${Core.esc(inv?.poDate || '')}"></label>
            <label class="field"><span>Challan / LR #</span><input type="text" id="inv-challan" name="challanNo" maxlength="100" value="${Core.esc(inv?.challanNo || '')}"></label>
            <label class="field"><span>Challan date</span><input type="date" id="inv-challan-date" name="challanDate" value="${Core.esc(inv?.challanDate || '')}"></label>
            <label class="field"><span>Transporter</span><input type="text" id="inv-transporter" name="transporter" maxlength="120" value="${Core.esc(inv?.transporter || '')}"></label>
            <label class="field"><span>Vehicle #</span><input type="text" id="inv-vehicle" name="vehicleNo" maxlength="40" value="${Core.esc(inv?.vehicleNo || '')}" placeholder="e.g. GJ01AB1234"></label>
          </div>
          <label class="field" style="margin-top:10px"><span>Notes / Additional terms</span><textarea id="inv-notes" name="notes" rows="2" maxlength="2000" placeholder="Payment, delivery or reference notes">${Core.esc(inv?.notes || '')}</textarea></label>
        </details>

        ${!inv ? '<div id="inv-att-slot" style="margin-top:16px"></div>' : ''}
      </form>
    </div>
    <div id="inv-tab-preview" class="hidden">
      <div class="td-a4-stage" id="inv-a4-preview"></div>
    </div>`;

  const drawer = Core.openDrawer({
    title: inv ? `Edit Tax Invoice · ${inv.number}` : 'New GST Tax Invoice',
    subtitle: 'CBIC CGST Rule 46 Compliant Document',
    size: 'xl',
    body: bodyHtml,
    footer: `
      <div class="drawer-foot-split">
        <div class="drawer-foot-group">
          <button type="button" class="btn btn-outline btn-sm" id="inv-foot-preview">Preview A4</button>
          ${inv ? `<button type="button" class="btn btn-outline btn-sm" id="inv-foot-pdf">Download PDF</button><button type="button" class="btn btn-outline btn-sm" id="inv-foot-print">Print Page</button>` : ''}
        </div>
        <div class="drawer-foot-group">
          <button type="button" class="btn btn-outline" data-cancel>Cancel</button>
          <button type="submit" class="btn btn-gold" form="inv-drawer-form" id="inv-save">${inv ? 'Save Corrected Invoice' : 'Issue GST Tax Invoice'}</button>
        </div>
      </div>`
  });

  const buildInvPayload = () => {
    const validLines = Pages._invLines.filter(l => l.name.trim() && Number(l.qty) > 0)
      .map(l => ({ name: l.name.trim(), hsn: l.hsn.trim(), uom: l.uom.trim() || 'Nos', qty: Number(l.qty), rate: Number(l.rate) || 0, discountPct: Number(l.discountPct) || 0, gstRate: Number(l.gstRate) || 0 }));
    return {
      customerId: drawer.el.querySelector('#inv-cust').value,
      date: drawer.el.querySelector('#inv-date').value,
      dueDate: drawer.el.querySelector('#inv-due').value,
      placeOfSupply: drawer.el.querySelector('#inv-pos').value,
      supplyType: drawer.el.querySelector('#inv-supply-type').value,
      reverseCharge: drawer.el.querySelector('#inv-rcm').checked,
      otherCharges: Number(drawer.el.querySelector('#inv-other').value) || 0,
      applyRoundOff: drawer.el.querySelector('#inv-round').checked,
      customerPo: drawer.el.querySelector('#inv-po').value,
      poDate: drawer.el.querySelector('#inv-podate').value,
      challanNo: drawer.el.querySelector('#inv-challan').value,
      challanDate: drawer.el.querySelector('#inv-challan-date').value,
      transporter: drawer.el.querySelector('#inv-transporter').value,
      vehicleNo: drawer.el.querySelector('#inv-vehicle').value,
      notes: drawer.el.querySelector('#inv-notes').value,
      billingAddressId: drawer.el.querySelector('#inv-billing-address')?.value || null,
      shippingAddressId: drawer.el.querySelector('#inv-shipping-address')?.value || null,
      lines: validLines
    };
  };

  const renderInvPreview = () => {
    const p = buildInvPayload();
    const cust = customers.find(c => c.id === p.customerId) || {};
    const computed = Pages._computeClientDoc(p.lines, Core.state.org?.stateCode || '24', p.placeOfSupply, { otherCharges: p.otherCharges, applyRoundOff: p.applyRoundOff });
    const draftInv = { ...inv, ...p, number: inv?.number || 'DRAFT (PREVIEW)', lines: computed.lines, totals: computed.totals };
    drawer.el.querySelector('#inv-a4-preview').innerHTML = window.DocTemplates.renderInvoiceHtml(draftInv, cust, Core.state.org || {}, { copyType: 'ORIGINAL FOR RECIPIENT' });
  };

  const switchTab = mode => {
    const isPrev = mode === 'preview';
    drawer.el.querySelectorAll('[data-itab]').forEach(btn => {
      const act = btn.dataset.itab === mode;
      btn.classList.toggle('active', act);
      btn.setAttribute('aria-selected', act ? 'true' : 'false');
    });
    drawer.el.querySelector('#inv-tab-edit').classList.toggle('hidden', isPrev);
    drawer.el.querySelector('#inv-tab-preview').classList.toggle('hidden', !isPrev);
    const prevBtn = drawer.el.querySelector('#inv-foot-preview');
    if (prevBtn) prevBtn.textContent = isPrev ? 'Back to Editor' : 'Preview A4';
    if (isPrev) renderInvPreview();
  };

  drawer.el.querySelectorAll('[data-itab]').forEach(b => b.onclick = () => switchTab(b.dataset.itab));
  drawer.el.querySelector('#inv-foot-preview').onclick = () => {
    const isPrev = !drawer.el.querySelector('#inv-tab-preview').classList.contains('hidden');
    switchTab(isPrev ? 'edit' : 'preview');
  };

  drawer.el.querySelector('#inv-cust').addEventListener('change', () => {
    const cust = customers.find(c => c.id === drawer.el.querySelector('#inv-cust').value);
    if (cust?.stateCode) drawer.el.querySelector('#inv-pos').value = String(cust.stateCode).padStart(2, '0');
    const dt = drawer.el.querySelector('#inv-date').value;
    drawer.el.querySelector('#inv-due').value = Pages.invoiceDueDate(dt, cust?.paymentTermsDays);
    if (!inv && cust) Pages.loadInvoiceAddresses(cust.id);
    Pages.salesTotalsPreview('inv');
  });
  drawer.el.querySelector('#inv-date').addEventListener('change', () => {
    const cust = customers.find(c => c.id === drawer.el.querySelector('#inv-cust').value);
    drawer.el.querySelector('#inv-due').value = Pages.invoiceDueDate(drawer.el.querySelector('#inv-date').value, cust?.paymentTermsDays);
  });
  ['#inv-pos', '#inv-other', '#inv-round'].forEach(sel => drawer.el.querySelector(sel)?.addEventListener('change', () => Pages.salesTotalsPreview('inv')));
  drawer.el.querySelector('#inv-other')?.addEventListener('input', () => Pages.salesTotalsPreview('inv'));

  drawer.el.querySelector('#inv-prod-add').onclick = () => {
    const pid = drawer.el.querySelector('#inv-prod-pick').value;
    const prod = products.find(x => x.id === pid);
    if (!prod) return toast('Select a product', 'Choose a product first or click + Add Manual Row', 'info');
    if (Pages._invLines.length === 1 && !Pages._invLines[0].name.trim() && Number(Pages._invLines[0].rate) === 0) {
      Pages._invLines[0] = { name: prod.name, hsn: prod.hsn || '', uom: prod.uom || 'Nos', qty: 1, rate: Number(prod.salePrice || 0), discountPct: 0, gstRate: Number(prod.gstRate ?? 18) };
    } else {
      Pages._invLines.push({ name: prod.name, hsn: prod.hsn || '', uom: prod.uom || 'Nos', qty: 1, rate: Number(prod.salePrice || 0), discountPct: 0, gstRate: Number(prod.gstRate ?? 18) });
    }
    Pages.renderSalesLines('inv');
  };

  if (!inv) {
    Pages.loadInvoiceAddresses(firstCustomer.id);
    const invSlot = drawer.el.querySelector('#inv-att-slot');
    if (invSlot && window.Core.Attachments) {
      invSlot.innerHTML = Core.Attachments.sectionHtml({ module: 'sales-invoice', title: 'Invoice attachments (PO, delivery proof, supporting files)' });
      Core.Attachments.mount(invSlot);
    }
  }
  Pages.renderSalesLines('inv');

  if (inv) {
    drawer.el.querySelector('#inv-foot-pdf').onclick = () => window.DocTemplates.downloadPdf('/sales/invoices/' + inv.id + '/pdf', (inv.number || 'invoice') + '.pdf');
    drawer.el.querySelector('#inv-foot-print').onclick = () => { drawer.markClean(); drawer.close(); location.hash = '#/print/invoice/' + inv.id; };
  }

  drawer.el.querySelector('#inv-drawer-form').onsubmit = async e => {
    e.preventDefault();
    const payload = buildInvPayload();
    if (!payload.lines.length) {
      switchTab('edit');
      return toast('Check lines', 'Enter description and quantity > 0 for at least one line', 'warning');
    }
    if (!payload.date || !payload.dueDate || payload.dueDate < payload.date) {
      switchTab('edit');
      return toast('Check dates', 'Due date must be on or after invoice date', 'warning');
    }
    const saveBtn = drawer.el.querySelector('#inv-save');
    saveBtn.disabled = true;
    saveBtn.textContent = 'Saving…';
    try {
      let result;
      if (inv) {
        result = await Core.patch('/sales/invoices/' + inv.id, payload);
        drawer.markClean();
        drawer.close();
        toast('Invoice updated', `${result.invoice.number} GST totals & journal recalculated`, 'success');
        Core.render();
      } else {
        try {
          result = await Core.post('/sales/invoices', payload);
        } catch (err) {
          if (err.code !== 'CREDIT_WARNING') throw err;
          const w = err.details || {};
          const msg = `Outstanding: ${Core.money(w.outstanding || 0)} · New invoice: ${Core.money(w.proposedInvoice || 0)} · Projected: ${Core.money(w.projectedOutstanding || 0)}. Create anyway?`;
          if (!await Core.confirm(msg, 'Credit limit / overdue warning')) {
            saveBtn.disabled = false; saveBtn.textContent = 'Issue GST Tax Invoice'; return;
          }
          result = await Core.post('/sales/invoices', { ...payload, overrideCreditWarning: true });
        }
        const invAtt = drawer.el.querySelector('#inv-att-slot .att');
        if (invAtt && window.Core.Attachments && (invAtt._staged || []).some(s => s.status === 'staged')) {
          await Core.Attachments.flushStaged(invAtt, result.invoice.id);
        }
        drawer.markClean();
        drawer.close();
        toast('Invoice created', result.invoice.number + ' ready for print & PDF', 'success');
        location.hash = '#/print/invoice/' + result.invoice.id;
      }
    } catch (error) {
      saveBtn.disabled = false;
      saveBtn.textContent = inv ? 'Save Corrected Invoice' : 'Issue GST Tax Invoice';
      toast('Invoice failed', error.message, 'error');
    }
  };

  if (viaRoute) {
    const origClose = drawer.close;
    drawer.close = () => { origClose(); if (location.hash === '#/sales/invoices/new') history.replaceState(null, '', '#/sales/invoices'); };
  }
};

Core.route('sales/invoices/new', async () => {
  await Pages.renderInvoicesList();
  Pages.openInvoiceDrawer(null, true);
});

Pages.invoiceDueDate = (invoiceDate, termsDays) => {
  const date = new Date((invoiceDate || new Date().toISOString().slice(0, 10)) + 'T00:00:00Z');
  date.setUTCDate(date.getUTCDate() + (Number(termsDays) || 30));
  return date.toISOString().slice(0, 10);
};

Pages.loadInvoiceAddresses = async customerId => {
  const billing = document.getElementById('inv-billing-address'), shipping = document.getElementById('inv-shipping-address');
  if (!billing || !shipping) return;
  billing.innerHTML = '<option value="">Customer billing address</option>'; shipping.innerHTML = '<option value="">Customer delivery address</option>';
  try { const data = await Core.get('/customer-tools/customers/' + encodeURIComponent(customerId) + '/addresses'); (data.addresses || []).forEach(address => { const label = `${address.label} · ${[address.line1,address.city].filter(Boolean).join(', ')}`; const option = `<option value="${Core.esc(address.id)}">${Core.esc(label)}</option>`; if (['billing','branch','other'].includes(address.type)) billing.insertAdjacentHTML('beforeend',option); if (['delivery','godown','branch','other'].includes(address.type)) shipping.insertAdjacentHTML('beforeend',option); }); } catch (_) {}
};

Pages.renderInvoicesList = async () => {
  const d = await Core.get('/sales/invoices');
  Pages._invoiceRows = d.invoices;
  let activeStatus = '';
  document.getElementById('content').innerHTML = `
    ${Core.pageHead('GST Invoices', 'Create direct manual invoices or raise them from confirmed Sales Orders',
      Core.can('sales', 'create') ? '<button class="btn btn-primary btn-lg" onclick="Pages.openInvoiceDrawer()">+ New Invoice</button>' : '')}
    <div class="card">
      <div class="toolbar">
        <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap" id="inv-chips">
          <button type="button" class="chip active" data-st="">All <span class="tab__count">${d.invoices.length}</span></button>
          ${['unpaid', 'partial', 'paid', 'cancelled'].map(st => `<button type="button" class="chip" data-st="${st}" style="text-transform:capitalize">${st} <span class="tab__count">${d.invoices.filter(x => x.status === st).length}</span></button>`).join('')}
        </div>
        <input id="inv-filter-search" type="search" placeholder="Search invoice #, customer..." style="width:240px;height:38px;border-radius:99px">
      </div>
      <div id="invoices-table-host"></div>
    </div>`;
  const paintInvoices = () => {
    const q = (document.getElementById('inv-filter-search')?.value || '').toLowerCase();
    const rows = d.invoices.filter(i => (!activeStatus || i.status === activeStatus) && (!q || `${i.number} ${i.customerName}`.toLowerCase().includes(q)));
    document.getElementById('invoices-table-host').innerHTML = Core.table([
      { label: 'Number', render: i => `<a href="#/print/invoice/${i.id}"><b>${Core.esc(i.number)}</b></a>` },
      { label: 'Customer', render: i => `<div class="person-cell">${Core.monogram(i.customerName)}<span><b>${Core.esc(i.customerName)}</b></span></div>` },
      { label: 'Date', render: i => Core.fmtDate(i.date) },
      { label: 'Due', render: i => Core.fmtDate(i.dueDate) },
      { label: 'Total', num: true, render: i => `<b>${Core.money(i.totals?.grandTotal)}</b>` },
      { label: 'Paid', num: true, render: i => Core.money(i.paidAmount) },
      { label: 'Balance', num: true, render: i => `<b style="color:${i.balanceDue > 0 ? 'var(--bad)' : 'var(--good)'}">${Core.money(i.balanceDue)}</b>` },
      { label: 'Status', render: i => Core.badge(i.status) },
      { label: 'GST network', render: i => i.gstEwayBill?.ewayBillNo || i.gstEinvoice?.ewayBillNo
        ? `<span class="badge b-success">EWB ${Core.esc(i.gstEwayBill?.ewayBillNo || i.gstEinvoice?.ewayBillNo)}</span>`
        : (i.gstEinvoice?.irn ? '<span class="badge b-info">IRN generated</span>' : '<span class="badge b-neutral">Not submitted</span>') },
      { label: '', render: i => `<div class="actions-cell"><a class="btn btn-outline btn-sm" href="#/print/invoice/${i.id}">View / A4</a>
        <button type="button" class="btn btn-outline btn-sm" onclick="window.DocTemplates.downloadPdf('/sales/invoices/${i.id}/pdf','${Core.esc(i.number)}.pdf')">PDF</button>
        <button type="button" class="btn btn-outline btn-sm" onclick="Core.WhatsAppShare.open({entity:'invoice',id:'${i.id}'})">Share WhatsApp</button>
        ${Core.can('sales', 'edit') && i.sourceType === 'manual' && !i.paidAmount && !i.gstEinvoice?.irn && !['cancelled', 'credited'].includes(i.status) ? `<button class="btn btn-ghost btn-sm" onclick="Pages.editInvoice('${i.id}')">Edit</button>` : ''}
        ${Core.can('sales', 'edit') && !['cancelled', 'credited'].includes(i.status) && !i.gstEinvoice?.irn ? `<button class="btn btn-dark btn-sm" onclick="Pages.generateEinvoice('${i.id}')">Generate IRN</button>` : ''}
        ${Core.can('sales', 'edit') && i.gstEinvoice?.irn && !i.gstEwayBill?.ewayBillNo && !i.gstEinvoice?.ewayBillNo ? `<button class="btn btn-dark btn-sm" onclick="Pages.generateEwayBill('${i.id}')">E-Way Bill</button>` : ''}
        ${Core.can('sales', 'edit') && i.customerEmail ? `<button class="btn btn-ghost btn-sm" onclick="Pages.emailInvoiceById('${Core.esc(i.id)}')">Email</button>` : ''}
        ${Core.can('sales', 'edit') && i.customerPhone ? `<button class="btn btn-ghost btn-sm" onclick="Pages.whatsappInvoiceById('${Core.esc(i.id)}')">WhatsApp API</button><button class="btn btn-ghost btn-sm" onclick="Pages.manualInvoiceWhatsApp('${Core.esc(i.id)}')">Open WhatsApp</button>` : ''}
        ${Core.can('sales', 'edit') && !['cancelled', 'credited'].includes(i.status) ? `<button class="btn btn-ghost btn-sm" onclick="Pages.createCreditNote('${i.id}')">Credit</button>` : ''}
        ${Core.can('sales', 'delete') && !['cancelled', 'credited'].includes(i.status) && !i.paidAmount ? `<button class="btn btn-ghost btn-sm" onclick="Pages.cancelInvoice('${i.id}')">Cancel</button>` : ''}</div>` }
    ], rows, { emptyTitle: 'No invoices yet', emptyText: 'Create a direct manual invoice or raise one from a Sales Order.' });
  };
  paintInvoices();
  document.querySelectorAll('#inv-chips .chip').forEach(btn => {
    btn.addEventListener('click', () => {
      activeStatus = btn.dataset.st || '';
      document.querySelectorAll('#inv-chips .chip').forEach(c => c.classList.toggle('active', c === btn));
      paintInvoices();
    });
  });
  document.getElementById('inv-filter-search').addEventListener('input', paintInvoices);
};

Core.route('sales/invoices', Pages.renderInvoicesList);

Pages.editInvoice = id => Pages.openInvoiceDrawer(id);

Pages.generateEinvoice = async invoiceId => {
  const confirmed = await Core.confirm('Submit this invoice to the GST Invoice Registration Portal? Customer/company GSTIN, address, pincode and every HSN/SAC must be complete.', 'Generate GST IRN');
  if (!confirmed) return;
  try {
    const result = await Core.post('/integrations/gst/einvoice/' + invoiceId, {});
    toast(result.duplicate ? 'IRN already exists' : 'GST e-Invoice generated', result.submission.irn || 'IRP accepted', 'success');
    Core.render();
  } catch (error) {
    toast('GST submission failed', error.details?.join(' · ') || error.message, 'error');
  }
};

Pages.generateEwayBill = invoiceId => Core.formModal({
  title: 'Generate E-Way Bill',
  fields: [
    { name: 'distance', label: 'Approx. distance (km) *', type: 'number', value: 1, half: true, required: true },
    { name: 'transMode', label: 'Transport mode *', type: 'select', half: true, required: true, options: [
      { value: '1', label: 'Road' }, { value: '2', label: 'Rail' }, { value: '3', label: 'Air' }, { value: '4', label: 'Ship' }
    ] },
    { name: 'vehicleNo', label: 'Vehicle number (required for road)', half: true, placeholder: 'GJ01AB1234' },
    { name: 'vehicleType', label: 'Vehicle type', type: 'select', half: true, options: [{ value: 'R', label: 'Regular' }, { value: 'O', label: 'Over-dimensional cargo' }] },
    { name: 'transporterId', label: 'Transporter GSTIN / TRANSIN', half: true },
    { name: 'transporterName', label: 'Transporter name', half: true },
    { name: 'transportDocumentNo', label: 'Transport document number', half: true },
    { name: 'transportDocumentDate', label: 'Transport document date', type: 'date', half: true }
  ],
  submitLabel: 'Submit E-Way Bill',
  onSubmit: async values => {
    const result = await Core.post('/integrations/gst/ewaybill/' + invoiceId, values);
    toast(result.duplicate ? 'E-Way Bill already exists' : 'E-Way Bill generated', result.submission.ewayBillNo || 'GST provider accepted', 'success');
    Core.render();
  }
});

Pages.emailInvoiceById = id => {
  const item = (Pages._invoiceRows || []).find(invoice => invoice.id === id);
  if (item) Pages.emailInvoice({ id: item.id, number: item.number, to: item.customerEmail, total: item.totals?.grandTotal });
};

Pages.whatsappInvoiceById = id => {
  const item = (Pages._invoiceRows || []).find(invoice => invoice.id === id);
  if (item) Pages.whatsappInvoice({ id: item.id, number: item.number, to: item.customerPhone, total: item.totals?.grandTotal });
};

Pages.manualInvoiceWhatsApp = id => {
  const invoice = (Pages._invoiceRows || []).find(item => item.id === id);
  if (!invoice) return;
  let mobile = String(invoice.customerPhone || '').replace(/\D/g, '');
  if (mobile.length === 10) mobile = '91' + mobile;
  if (mobile.length < 11 || mobile.length > 15) return toast('WhatsApp not opened', 'Customer mobile number is invalid', 'error');
  const message = encodeURIComponent(`Your invoice ${invoice.number} for ${Core.money(invoice.totals?.grandTotal || 0)} is ready. Please contact Tech Defenders for any clarification.`);
  window.open(`https://wa.me/${mobile}?text=${message}`, '_blank', 'noopener,noreferrer');
};

Pages.emailInvoice = invoice => Core.formModal({
  title: `Email ${invoice.number}`,
  fields: [
    { name: 'to', label: 'Recipient email *', value: invoice.to, required: true },
    { name: 'subject', label: 'Subject *', value: `Invoice ${invoice.number} from Tech Defenders`, required: true },
    { name: 'text', label: 'Message *', type: 'textarea', value: `Your invoice ${invoice.number} for ${Core.money(invoice.total)} is ready. Please contact Tech Defenders for the PDF or any clarification.`, required: true }
  ], submitLabel: 'Send via Brevo',
  onSubmit: async values => {
    const result = await Core.post('/integrations/email/send', { ...values, reference: invoice.number, idempotencyKey: `invoice-email:${invoice.id}:${Date.now()}` });
    toast('Email accepted', result.delivery.providerId, 'success');
  }
});

Pages.whatsappInvoice = invoice => Core.formModal({
  title: `WhatsApp ${invoice.number}`,
  fields: [
    { name: 'to', label: 'Mobile with country code *', value: invoice.to, required: true },
    { name: 'templateName', label: 'Approved Meta template name *', required: true, placeholder: 'invoice_ready' },
    { name: 'language', label: 'Language code *', value: 'en_US', half: true, required: true }
  ], submitLabel: 'Send via WhatsApp',
  onSubmit: async values => {
    const result = await Core.post('/integrations/whatsapp/send', { ...values, parameters: [invoice.number, String(invoice.total || 0)], reference: invoice.number, idempotencyKey: `invoice-whatsapp:${invoice.id}:${Date.now()}` });
    toast('WhatsApp accepted', result.delivery.providerId, 'success');
  }
});

Core.route('sales/credit-notes', async () => {
  const data = await Core.get('/sales/credit-notes');
  document.getElementById('content').innerHTML = `
    ${Core.pageHead('Credit Notes', 'Posted sales reversals with accounting and stock-return entries')}
    ${Core.table([
      { label: 'Credit note', render: note => `<b>${Core.esc(note.number)}</b>` },
      { label: 'Invoice', render: note => Core.esc(note.invoiceNumber) },
      { label: 'Customer', key: 'customerName' },
      { label: 'Date', render: note => Core.fmtDate(note.date) },
      { label: 'Reason', key: 'reason' },
      { label: 'Amount', num: true, render: note => Core.money(note.totals?.grandTotal) },
      { label: 'Status', render: note => Core.badge(note.status) }
    ], data.creditNotes, { emptyTitle: 'No credit notes', emptyText: 'Use Credit on an invoice to post a full reversal.' })}`;
});

Pages.createCreditNote = invoiceId => {
  Core.formModal({
    title: 'Create full credit note',
    fields: [
      { name: 'date', label: 'Credit note date', type: 'date', half: true, value: new Date().toISOString().slice(0, 10) },
      { name: 'reason', label: 'Reason *', type: 'textarea', required: true, placeholder: 'Return, pricing correction, cancellation...' }
    ],
    submitLabel: 'Post Credit Note',
    onSubmit: async values => {
      const result = await Core.post('/sales/credit-notes', { invoiceId, ...values });
      toast('Credit note posted', result.creditNote.number + ' created', 'success');
      location.hash = '#/sales/credit-notes';
    }
  });
};

Pages.cancelInvoice = invoiceId => {
  Core.formModal({
    title: 'Cancel unpaid invoice',
    fields: [{ name: 'reason', label: 'Cancellation reason *', type: 'textarea', required: true }],
    submitLabel: 'Cancel Invoice',
    onSubmit: async values => {
      await Core.post('/sales/invoices/cancel/' + invoiceId, values);
      toast('Invoice cancelled', 'Accounting, stock, order quantities and AMC state were reversed', 'success');
      Core.render();
    }
  });
};

/* ================= RECEIPTS ================= */
Core.route('sales/receipts', async () => {
  const d = await Core.get('/sales/receipts');
  document.getElementById('content').innerHTML = `
    ${Core.pageHead('Receipts', 'Payments received, allocated across invoices',
      Core.can('sales', 'edit') ? '<button class="btn btn-gold" onclick="Pages.openReceiptForm()">+ Record Receipt</button>' : '')}
    ${Core.table([
      { label: 'Number', render: r => `<b>${Core.esc(r.number)}</b>` },
      { label: 'Customer', key: 'customerName' },
      { label: 'Date', render: r => Core.fmtDate(r.date) },
        { label: 'Sales Order(s)', render: r => Core.esc(r.salesOrderNumbers) },
      { label: 'Amount', num: true, render: r => Core.money(r.amount) },
      { label: 'Mode', render: r => Core.badge(r.mode === 'bank' ? 'confirmed' : r.mode) },
      { label: 'Reference', key: 'reference' },
      { label: 'Allocated to', render: r => (r.allocations || []).length + ' invoice(s)' },
      { label: '', render: r => `<button type="button" class="btn btn-outline btn-sm" onclick="Core.WhatsAppShare.open({entity:'receipt',id:'${r.id}'})">Share WhatsApp</button>` }
    ], d.receipts, { emptyTitle: 'No receipts yet', emptyText: 'Record payments against outstanding invoices.' })}`;
});

Pages.openReceiptForm = async (selectedCustomerId) => {
  const custD = await Core.get('/crm/customers');
  Core.formModal({
    title: 'Record receipt',
    fields: [
      { name: 'customerId', label: 'Customer *', type: 'select', required: true,
        options: custD.customers.map(c => ({ value: c.id, label: c.name })), value: selectedCustomerId || '' },
      { name: 'amount', label: 'Amount received (INR) *', type: 'number', step: '0.01', required: true, half: true },
      { name: 'mode', label: 'Mode', type: 'select', half: true,
        options: ['bank', 'cash', 'upi', 'cheque', 'card'].map(v => ({ value: v, label: v.toUpperCase() })) },
      { name: 'date', label: 'Date', type: 'date', half: true },
        { name: 'salesOrderId', label: 'Link to Sales Order (optional)', type: 'select', options: [{value: '', label: '-- None --'}].concat(soD.salesOrders.map(so => ({ value: so.id, label: so.number + ' (' + so.customerName + ')' }))) },
      { name: 'reference', label: 'Reference (UTR / cheque no.)', half: true },
      { name: 'note', label: 'Note' }
    ],
    submitLabel: 'Record receipt',
    onSubmit: async v => {
      /* allocate proportionally across the customer's open invoices (oldest first) */
      const cd = await Core.get('/crm/customers/' + v.customerId);
      let left = Number(v.amount);
      const allocations = [];
      const open = cd.invoices
        .filter(i => !['cancelled', 'paid'].includes(i.status))
        .sort((a, b) => String(a.date).localeCompare(String(b.date)));
      for (const inv of open) {
        if (left <= 0) break;
        const due = Math.round(((inv.totals?.grandTotal || 0) - (inv.paidAmount || 0)) * 100) / 100;
        if (due <= 0) continue;
        const amt = Math.min(left, due);
        allocations.push({ invoiceId: inv.id, amount: amt });
        left = Math.round((left - amt) * 100) / 100;
      }
      if (!allocations.length) throw new Error('This customer has no open invoices to allocate against');
      const r = await Core.post('/sales/receipts', { ...v, allocations });
      toast('Receipt recorded', r.receipt.number + ' allocated to ' + allocations.length + ' invoice(s)', 'success');
      Core.render();
    }
  });
};

/* ================= PURCHASE REQUISITIONS ================= */
Core.route('purchase/requisitions', async () => {
  const d = await Core.get('/purchase/requisitions');
  const canApprove = Core.can('purchase', 'approve'), canEdit = Core.can('purchase', 'edit');
  document.getElementById('content').innerHTML = `
    ${Core.pageHead('Purchase Requisitions', 'Internal requests with approval before buying',
      Core.can('purchase', 'create') ? '<button class="btn btn-gold" onclick="Pages.openRequisitionForm()">+ New Requisition</button>' : '')}
    ${Core.table([
      { label: 'Number', render: r => `<b>${Core.esc(r.number)}</b><br><small class="muted">${Core.esc(r.department)}</small>` },
      { label: 'Requested by', key: 'requestedByName' },
      { label: 'Items', render: r => (r.lines || []).map(l => `${Core.esc(l.description)} x${l.qty}`).join('<br>') },
      { label: 'Required by', render: r => Core.fmtDate(r.requiredBy) },
      { label: 'Status', render: r => Core.badge(r.status) },
      { label: '', render: r => `<div class="actions-cell">
        ${canApprove && r.status === 'pending_approval' ? `
          <button class="btn btn-outline btn-sm" onclick="Pages.approveReq('${r.id}',true)">Approve</button>
          <button class="btn btn-ghost btn-sm" onclick="Pages.approveReq('${r.id}',false)">Reject</button>` : ''}
        ${canEdit && r.status === 'approved' && !r.rfqId ? `<button class="btn btn-gold btn-sm" onclick="Pages.reqToRFQ('${r.id}')">Send RFQ</button>` : ''}
        ${r.rfqId ? '<span class="badge b-info">rfq raised</span>' : ''}
      </div>` }
    ], d.requisitions, { emptyTitle: 'No requisitions', emptyText: 'Raise internal purchase requests here.' })}`;
});

Pages.approveReq = async (id, approve) => {
  let comment = '';
  if (!approve) {
    comment = prompt('Rejection reason (required):') || '';
    if (!comment.trim()) return toast('Reason required', 'A comment is mandatory when rejecting', 'warning');
  }
  try {
    await Core.post('/purchase/requisitions/' + id + '/approve', { decision: approve ? 'approved' : 'rejected', comment });
    toast(approve ? 'Approved' : 'Rejected', 'Requisition updated', approve ? 'success' : 'warning');
    Core.render();
  } catch (e) { toast('Failed', e.message, 'error'); }
};

Pages.openRequisitionForm = function () {
  Core.formModal({
    title: 'New purchase requisition',
    fields: [
      { name: 'department', label: 'Department', half: true },
      { name: 'requiredBy', label: 'Required by', type: 'date', half: true },
      { name: 'priority', label: 'Priority', type: 'select', half: true, options: ['low', 'normal', 'high'].map(v => ({ value: v, label: v })) },
      { name: 'reason', label: 'Business reason', half: true },
      { name: 'lineDesc', label: 'Item description *', required: true },
      { name: 'lineQty', label: 'Quantity *', type: 'number', required: true, half: true },
      { name: 'lineRate', label: 'Estimated rate', type: 'number', step: '0.01', half: true }
    ],
    submitLabel: 'Submit for approval',
    onSubmit: async v => {
      await Core.post('/purchase/requisitions', {
        department: v.department, requiredBy: v.requiredBy, priority: v.priority, reason: v.reason,
        lines: [{ description: v.lineDesc, qty: v.lineQty, estRate: v.lineRate || 0 }]
      });
      toast('Submitted', 'Requisition sent for approval', 'success');
      Core.render();
    }
  });
};

Pages.reqToRFQ = async reqId => {
  const supD = await Core.get('/purchase/suppliers');
  const m = Core.openModal({
    title: 'Send RFQ to vendors',
    body: `<form id="rfq-form">
      <p class="muted" style="font-size:13px;margin-bottom:10px">Select the suppliers who should quote:</p>
      ${supD.suppliers.map(s => `<label class="check" style="margin-bottom:8px"><input type="checkbox" name="vendor" value="${s.id}"> ${Core.esc(s.name)}</label>`).join('')}
      <label class="field" style="margin-top:12px"><span>Quotes due by</span><input type="date" name="dueDate"></label>
    </form>`,
    footer: `<button class="btn btn-outline" data-cancel>Cancel</button>
             <button class="btn btn-gold" type="submit" form="rfq-form">Send RFQ</button>`
  });
  m.el.querySelector('[data-cancel]').onclick = m.close;
  m.el.querySelector('#rfq-form').addEventListener('submit', async e => {
    e.preventDefault();
    const vendorIds = [...m.el.querySelectorAll('input[name="vendor"]:checked')].map(i => i.value);
    if (!vendorIds.length) return toast('Select vendors', 'Choose at least one supplier', 'warning');
    try {
      const r = await Core.post('/purchase/requisitions/' + reqId + '/convert-rfq', { vendorIds, dueDate: new FormData(e.target).get('dueDate') });
      m.close();
      toast('RFQ sent', r.rfq.number + ' created for ' + vendorIds.length + ' vendor(s)', 'success');
      location.hash = '#/purchase/rfqs';
    } catch (err) { toast('Failed', err.message, 'error'); }
  });
};

/* ================= RFQs ================= */
Core.route('purchase/rfqs', async () => {
  const d = await Core.get('/purchase/rfqs');
  document.getElementById('content').innerHTML = `
    ${Core.pageHead('RFQs & Vendor Quotes', 'Compare quotes side-by-side and award lines to vendors')}
    ${Core.table([
      { label: 'RFQ', render: r => `<b>${Core.esc(r.number)}</b>` },
      { label: 'Vendors', render: r => r.vendors.map(name => Core.esc(name)).join(', ') || '-' },
      { label: 'Lines', num: true, render: r => r.lines.length },
      { label: 'Quotes in', num: true, render: r => r.quoteCount },
      { label: 'Status', render: r => Core.badge(r.status) },
      { label: '', render: r => `<button class="btn btn-outline btn-sm" onclick="Pages.openRFQDetail('${r.id}')">Open comparison</button>` }
    ], d.rfqs, { emptyTitle: 'No RFQs', emptyText: 'Convert an approved requisition into an RFQ.' })}`;
});

Pages.openRFQDetail = async id => {
  const d = await Core.get('/purchase/rfqs/' + id);
  const rfq = d.rfq;
  const canEdit = Core.can('purchase', 'edit');
  const canAward = Core.can('purchase', 'approve');
  const vendors = rfq.vendorIds.map(vid => ({ id: vid, name: (d.comparison[0]?.quotes.find(q => q.vendorName) , '') }));

  /* build vendor list from quotes or vendorIds */
  const vendorNames = {};
  for (const line of d.comparison) for (const q of line.quotes) vendorNames[q.vendorName] = true;

  const cmpRows = d.comparison.map((line, li) => `
    <tr><td><b>${Core.esc(line.description)}</b><br><small class="muted">qty ${line.qty}</small></td>
    ${line.quotes.map((q, qi) => `<td>
      ${q.rate != null ? `${Core.money(q.rate)}<br><small class="muted">+${q.taxPct}% GST &middot; ${q.leadTimeDays ?? '-'}d lead</small>
      ${canAward && rfq.status === 'open' ? `<label class="check" style="margin-top:6px;font-size:11px"><input type="checkbox" data-line="${li}" data-vendor="${qi}"> award</label>` : ''}` : '<span class="muted">no quote</span>'}
    </td>`).join('')}</tr>`).join('');

  const quoteForm = canEdit && rfq.status === 'open' && rfq.vendorIds.length ? `
    <div class="card-head" style="border-top:1px solid var(--line);margin-top:6px"><h3>Record a vendor quote</h3></div>
    <div class="card-pad">
      <form id="quote-form">
        <label class="field"><span>Vendor *</span><select name="vendorId">
          ${rfq.vendorIds.map(vid => `<option value="${vid}">${Core.esc(vendorLabel(vid))}</option>`).join('')}
        </select></label>
        <div class="grid-2">
        ${rfq.lines.map((l, i) => `
          <label class="field"><span>${Core.esc(l.description)} - rate *</span><input type="number" step="any" name="rate_${i}" required></label>
          <label class="field"><span>GST %</span><input type="number" step="any" name="tax_${i}" value="18"></label>`).join('')}
        </div>
        <div class="grid-2">
          <label class="field"><span>Freight (INR)</span><input type="number" step="any" name="freight" value="0"></label>
          <label class="field"><span>Lead time (days)</span><input type="number" name="leadTimeDays" value="7"></label>
        </div>
        <button class="btn btn-dark">Save quote</button>
      </form>
    </div>` : '';

  function vendorLabel(vid) {
    // resolve from any quote or fall back
    for (const line of d.comparison) { const q = line.quotes.find(x => x.vendorName); if (q) break; }
    return Pages._supNames?.[vid] || vid.slice(0, 8);
  }

  const m = Core.openModal({
    title: rfq.number + ' - vendor comparison',
    wide: true,
    body: `
      <div class="meta-grid" style="margin-bottom:14px">
        <div class="meta-item"><span>Status</span><b>${Core.badge(rfq.status)}</b></div>
        <div class="meta-item"><span>Vendors invited</span><b>${rfq.vendorIds.length}</b></div>
        <div class="meta-item"><span>Quotes received</span><b>${(rfq.quotes || []).length}</b></div>
      </div>
      <div class="table-wrap"><table class="tbl">
        <thead><tr><th>Item</th>${Object.keys(vendorNames).map(v => `<th>${Core.esc(v)}</th>`).join('')}</tr></thead>
        <tbody>${cmpRows}</tbody></table></div>
      ${quoteForm}`,
    footer: canAward && rfq.status === 'open'
      ? `<button class="btn btn-gold" id="award-btn">Award selected lines</button><button class="btn btn-outline" data-cancel>Close</button>`
      : `<button class="btn btn-outline" data-cancel>Close</button>`
  });
  m.el.querySelector('[data-cancel]').onclick = m.close;

  /* need supplier names for the quote form */
  Core.get('/purchase/suppliers').then(sd => { Pages._supNames = Object.fromEntries(sd.suppliers.map(s => [s.id, s.name])); }).catch(() => {});

  const qb = m.el.querySelector('#quote-form');
  if (qb) qb.addEventListener('submit', async e => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const lines = rfq.lines.map((_, i) => ({ rate: Number(fd.get('rate_' + i)), taxPct: Number(fd.get('tax_' + i)) }));
    try {
      await Core.post('/purchase/rfqs/' + id + '/quotes', {
        vendorId: fd.get('vendorId'), lines,
        freight: Number(fd.get('freight')) || 0,
        leadTimeDays: Number(fd.get('leadTimeDays')) || 7
      });
      toast('Quote saved', 'Vendor quote recorded', 'success');
      m.close(); Pages.openRFQDetail(id);
    } catch (err) { toast('Failed', err.message, 'error'); }
  });

  const ab = m.el.querySelector('#award-btn');
  if (ab) ab.onclick = async () => {
    const checks = [...m.el.querySelectorAll('input[data-line]:checked')];
    if (!checks.length) return toast('Nothing selected', 'Tick the quotes you want to award', 'warning');
    const byVendor = {};
    for (const c of checks) {
      const li = Number(c.dataset.line), qi = Number(c.dataset.vendor);
      const vendorName = Object.keys(vendorNames)[qi];
      /* map vendor name back to id via quotes */
      const quote = rfq.quotes.find(q => ((Pages._supNames || {})[q.vendorId]) === vendorName);
      const vid = quote ? quote.vendorId : null;
      if (!vid) continue;
      (byVendor[vid] = byVendor[vid] || []).push(li);
    }
    const awards = Object.entries(byVendor).map(([vendorId, lineIndexes]) => ({ vendorId, lineIndexes }));
    try {
      const r = await Core.post('/purchase/rfqs/' + id + '/award', { awards });
      m.close();
      toast('Awarded', r.purchaseOrders.map(p => p.number).join(', ') + ' created', 'success');
      Core.render();
    } catch (err) { toast('Award failed', err.message, 'error'); }
  };
};

/* ================= PURCHASE ORDERS ================= */
Core.route('purchase/orders', async () => {
  const d = await Core.get('/purchase/purchase-orders');
  const canEdit = Core.can('purchase', 'edit');
  const canGRN = Core.can('inventory', 'edit');
  let activeStatus = '';
  document.getElementById('content').innerHTML = `
    ${Core.pageHead('Purchase Orders', 'Orders to suppliers — receive through GRN',
      Core.can('purchase', 'create') ? '<button class="btn btn-primary btn-lg" onclick="Pages.openPOForm()">+ New PO</button>' : '')}
    <div class="card">
      <div class="toolbar">
        <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap" id="po-chips">
          <button type="button" class="chip active" data-st="">All <span class="tab__count">${d.purchaseOrders.length}</span></button>
          ${['draft', 'sent', 'partial', 'received'].map(st => `<button type="button" class="chip" data-st="${st}" style="text-transform:capitalize">${st} <span class="tab__count">${d.purchaseOrders.filter(x => x.status === st).length}</span></button>`).join('')}
        </div>
        <input id="po-search" type="search" placeholder="Search PO #, supplier..." style="width:240px;height:38px;border-radius:99px">
      </div>
      <div id="po-table-host"></div>
    </div>`;
  const paintPO = () => {
    const q = (document.getElementById('po-search')?.value || '').toLowerCase();
    const rows = d.purchaseOrders.filter(p => (!activeStatus || p.status === activeStatus) && (!q || `${p.number} ${p.supplierName}`.toLowerCase().includes(q)));
    document.getElementById('po-table-host').innerHTML = Core.table([
      { label: 'PO', render: p => `<b>${Core.esc(p.number)}</b><br><small class="muted">${p.rfqId ? 'from RFQ' : 'manual'}</small>` },
      { label: 'Supplier', render: p => `<div class="person-cell">${Core.monogram(p.supplierName)}<span><b>${Core.esc(p.supplierName)}</b></span></div>` },
      { label: 'Items', render: p => (p.lines || []).map(l => `${Core.esc(l.description)} x${l.qty}`).join('<br>') },
      { label: 'Value', num: true, render: p => `<b>${Core.money(p.total)}</b>` },
      { label: 'Received', render: p => {
          const lines = p.lines || [];
          const tot = lines.reduce((a, l) => a + (Number(l.qty) || 0), 0);
          const rec = lines.reduce((a, l) => a + (Number(l.receivedQty) || 0), 0);
          return `<div class="funnel-track" style="width:100px"><div class="funnel-fill" style="width:${tot ? Math.round(rec / tot * 100) : 0}%"></div></div><small class="muted">${rec}/${tot}</small>`;
        } },
      { label: 'Status', render: p => Core.badge(p.status) },
      { label: '', render: p => `<div class="actions-cell">
        ${canEdit && p.status === 'draft' ? `<button class="btn btn-outline btn-sm" onclick="Pages.setPOStatus('${p.id}','sent')">Send</button>` : ''}
        ${canGRN && ['sent', 'partial'].includes(p.status) ? `<button class="btn btn-primary btn-sm" onclick="Pages.openGRNForm('${p.id}')">Receive (GRN)</button>` : ''}
      </div>` }
    ], rows, { emptyTitle: 'No purchase orders', emptyText: 'Award an RFQ or create a manual PO.' });
  };
  paintPO();
  document.querySelectorAll('#po-chips .chip').forEach(b => b.addEventListener('click', () => {
    activeStatus = b.dataset.st || '';
    document.querySelectorAll('#po-chips .chip').forEach(c => c.classList.toggle('active', c === b));
    paintPO();
  }));
  document.getElementById('po-search').addEventListener('input', paintPO);
});

Pages.setPOStatus = async (id, status) => {
  try { await Core.patch('/purchase/purchase-orders/' + id + '/status', { status }); toast('Updated', 'PO marked ' + status, 'success'); Core.render(); }
  catch (e) { toast('Failed', e.message, 'error'); }
};

Pages.openPOForm = async () => {
  const supD = await Core.get('/purchase/suppliers');
  Core.formModal({
    title: 'New purchase order',
    fields: [
      { name: 'supplierId', label: 'Supplier *', type: 'select', required: true, options: supD.suppliers.map(s => ({ value: s.id, label: s.name })) },
      { name: 'expectedDate', label: 'Expected delivery', type: 'date', half: true },
      { name: 'notes', label: 'Notes', half: true },
      { name: 'desc', label: 'Item description *', required: true },
      { name: 'qty', label: 'Quantity *', type: 'number', required: true, half: true },
      { name: 'rate', label: 'Rate *', type: 'number', step: '0.01', required: true, half: true },
      { name: 'taxPct', label: 'GST %', type: 'number', value: 18, half: true }
    ],
    submitLabel: 'Create PO',
    onSubmit: async v => {
      const r = await Core.post('/purchase/purchase-orders', {
        supplierId: v.supplierId, expectedDate: v.expectedDate, notes: v.notes,
        lines: [{ description: v.desc, qty: v.qty, rate: v.rate, taxPct: v.taxPct }]
      });
      toast('Created', r.purchaseOrder.number + ' drafted', 'success');
      Core.render();
    }
  });
};

/* ---- GRN ---- */
Core.route('purchase/grns', async () => {
  const d = await Core.get('/purchase/grns');
  document.getElementById('content').innerHTML = `
    ${Core.pageHead('GRN - Goods Received', 'Receipts with QC split; accepted quantity updates stock automatically')}
    ${Core.table([
      { label: 'GRN', render: g => `<b>${Core.esc(g.number)}</b>` },
      { label: 'PO', key: 'poNumber' },
      { label: 'Supplier', key: 'supplierName' },
      { label: 'Date', render: g => Core.fmtDate(g.date) },
      { label: 'Lines', render: g => g.lines.map(l => `${Core.esc(l.description)}: acc ${l.acceptedQty}/rej ${l.rejectedQty}`).join('<br>') },
      { label: 'QC', render: g => Core.badge(g.qcStatus) },
      { label: 'Invoice no.', key: 'invoiceNo' }
    ], d.grns, { emptyTitle: 'No GRNs yet', emptyText: 'Receive purchase orders to create GRNs.' })}`;
});

Pages.openGRNForm = async poId => {
  const [poD, prodD, whD] = await Promise.all([Core.get('/purchase/purchase-orders'), Core.get('/inventory/products'), Core.get('/inventory/warehouses')]);
  const po = poD.purchaseOrders.find(p => p.id === poId);
  const pending = po.lines.map((l, idx) => ({ idx, ...l })).filter(l => l.qty > (l.receivedQty || 0));
  const m = Core.openModal({
    title: 'Receive goods - ' + po.number,
    wide: true,
    body: `<form id="grn-form">
      <div class="table-wrap"><table class="tbl"><thead><tr><th>Item</th><th>Pending</th><th>Received</th><th>Rejected</th><th>Stock product</th><th>Batch</th></tr></thead>
      <tbody>${pending.map(l => `<tr>
        <td>${Core.esc(l.description)}</td><td>${l.qty - (l.receivedQty || 0)}</td>
        <td><input type="number" step="any" name="rec_${l.idx}" value="${l.qty - (l.receivedQty || 0)}" style="width:80px"></td>
        <td><input type="number" step="any" name="rej_${l.idx}" value="0" style="width:70px"></td>
        <td><select name="prod_${l.idx}" style="min-width:170px">
          <option value="">- not tracked -</option>
          ${prodD.products.filter(p => p.type !== 'service').map(p => `<option value="${p.id}" ${p.name.toLowerCase().includes(l.description.toLowerCase().split(' ')[0]) ? 'selected' : ''}>${Core.esc(p.name)}</option>`).join('')}
        </select></td>
        <td><input name="batch_${l.idx}" placeholder="optional" style="width:90px"></td>
      </tr>`).join('')}</tbody></table></div>
      <div class="grid-2" style="margin-top:12px">
        <label class="field"><span>Warehouse</span><select name="warehouseId">${whD.warehouses.map(w => `<option value="${w.id}" ${w.isDefault ? 'selected' : ''}>${Core.esc(w.name)}</option>`).join('')}</select></label>
        <label class="field"><span>Supplier invoice no.</span><input name="invoiceNo"></label>
        <label class="field"><span>QC result</span><select name="qcStatus"><option value="pass">Pass</option><option value="fail">Fail</option><option value="pending">Pending</option></select></label>
      </div>
    </form>`,
    footer: `<button class="btn btn-outline" data-cancel>Cancel</button>
             <button class="btn btn-gold" type="submit" form="grn-form">Post GRN & Update Stock</button>`
  });
  m.el.querySelector('[data-cancel]').onclick = m.close;
  m.el.querySelector('#grn-form').addEventListener('submit', async e => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const lines = pending.map(l => ({
      poLineIndex: l.idx,
      productId: fd.get('prod_' + l.idx) || null,
      receivedQty: Number(fd.get('rec_' + l.idx)),
      rejectedQty: Number(fd.get('rej_' + l.idx)),
      batch: fd.get('batch_' + l.idx)
    })).filter(l => l.receivedQty > 0 || l.rejectedQty > 0);
    try {
      const r = await Core.post('/purchase/grns', { poId, lines, qcStatus: fd.get('qcStatus'), invoiceNo: fd.get('invoiceNo'), warehouseId: fd.get('warehouseId') });
      m.close();
      toast('GRN posted', r.grn.number + ' - stock updated for accepted qty', 'success');
      Core.render();
    } catch (err) { toast('Failed', err.message, 'error'); }
  });
};

/* ================= SUPPLIERS ================= */
Core.route('purchase/suppliers', async () => {
  const d = await Core.get('/purchase/suppliers');
  document.getElementById('content').innerHTML = `
    ${Core.pageHead('Suppliers', 'Your vendor master',
      Core.can('purchase', 'create') ? '<button class="btn btn-primary btn-lg" onclick="Pages.openSupplierForm()">+ New Supplier</button>' : '')}
    <div class="card">
      <div class="toolbar">
        <span class="muted" style="font-size:13px;font-weight:600">${d.suppliers.length} suppliers</span>
        <input id="sup-search" type="search" placeholder="Search suppliers, GSTIN..." style="width:240px;height:38px;border-radius:99px">
      </div>
      <div id="sup-table-host"></div>
    </div>`;
  const paintSup = () => {
    const q = (document.getElementById('sup-search')?.value || '').toLowerCase();
    const rows = d.suppliers.filter(x => !q || `${x.name} ${x.contactPerson || ''} ${x.gstin || ''}`.toLowerCase().includes(q));
    document.getElementById('sup-table-host').innerHTML = Core.table([
      { label: 'Supplier', render: s => `<div class="person-cell">${Core.monogram(s.name)}<span><b>${Core.esc(s.name)}</b><br><small class="muted">${Core.esc(s.contactPerson || '')}</small></span></div>` },
      { label: 'Contact', render: s => `${Core.esc(s.email || '-')}<br><small class="muted">${Core.esc(s.phone || '')}</small>` },
      { label: 'GSTIN', key: 'gstin' },
      { label: 'State code', key: 'stateCode' },
      { label: 'Address', key: 'address' },
      { label: '', render: s => Core.can('purchase', 'edit') ? `<div class="actions-cell"><button class="btn btn-outline btn-sm" onclick="Pages.manageSupplierPortal('${s.id}')">Portal</button><button class="btn btn-ghost btn-sm" onclick="Pages.openSupplierForm('${s.id}')">Edit</button></div>` : '' }
    ], rows, { emptyTitle: 'No suppliers', emptyText: 'Add vendors to send RFQs.' });
  };
  paintSup();
  document.getElementById('sup-search').addEventListener('input', paintSup);
});

Pages.openSupplierForm = async function (id) {
  const d = await Core.get('/purchase/suppliers'); const existing = id ? d.suppliers.find(s => s.id === id) : null;
  Core.formModal({
    title: existing ? 'Edit supplier' : 'New supplier',
    fields: [
      { name: 'name', label: 'Supplier name *', required: true, value: existing?.name },
      { name: 'contactPerson', label: 'Contact person', half: true, value: existing?.contactPerson },
      { name: 'phone', label: 'Phone', half: true, value: existing?.phone },
      { name: 'email', label: 'Email', type: 'email', value: existing?.email },
      { name: 'gstin', label: 'GSTIN', half: true, value: existing?.gstin },
      { name: 'address', label: 'Address', half: true, value: existing?.address }
    ],
    submitLabel: existing ? 'Save changes' : 'Create supplier',
    onSubmit: async v => { if (existing) await Core.patch('/purchase/suppliers/' + existing.id, v); else await Core.post('/purchase/suppliers', v); toast('Saved', existing ? 'Supplier updated' : 'Supplier added', 'success'); Core.render(); }
  });
};

Pages.createSupplierPortalInvite = async id => {
  try {
    const result = await Core.post('/purchase/suppliers/' + id + '/portal-invite', {});
    const value = result.inviteUrl || result.token;
    if (value) await navigator.clipboard.writeText(value);
    toast('Supplier invite ready', result.emailStatus === 'sent' ? 'Invitation emailed and secure link copied.' : 'Secure link copied. Email could not be sent automatically.', result.emailStatus === 'sent' ? 'success' : 'warning');
  } catch (error) { toast('Invite failed', error.message, 'error'); }
};

Pages.manageSupplierPortal = async id => {
  try {
    const [data, workspace] = await Promise.all([Core.get('/purchase/suppliers/' + id + '/portal-access'), Core.get('/purchase/suppliers/' + id + '/portal-workspace')]);
    const active = data.invites.find(row => row.active);
    const documents = workspace.documents.length ? `<div class="table-wrap"><table class="tbl"><thead><tr><th>Document</th><th>Status</th><th>Review</th></tr></thead><tbody>${workspace.documents.map(doc => `<tr><td><b>${Core.esc(doc.title)}</b><br><small class="muted">${Core.esc(doc.type)} · ${Core.fmtDate(doc.createdAt)}</small><br><a class="link" href="/api/purchase/suppliers/${id}/portal-documents/${doc.id}/download">Download</a></td><td>${Core.badge(doc.status)}</td><td><select data-doc-review="${doc.id}"><option value="">Choose…</option><option value="under_review">Under review</option><option value="approved">Approve</option><option value="rejected">Reject</option></select></td></tr>`).join('')}</tbody></table></div>` : '<div class="empty-state">No supplier documents uploaded yet.</div>';
    const activity = workspace.activity.length ? `<ul class="timeline" style="padding:10px 0">${workspace.activity.slice(0,10).map(row => `<li><b>${Core.esc(String(row.action).replace(/_/g,' '))}</b><small>${Core.esc(row.detail || row.entityType)} · ${Core.fmtDate(row.createdAt)}</small></li>`).join('')}</ul>` : '<p class="muted">No portal activity yet.</p>';
    const accessHtml = active ? `<p><b>Active invitation</b></p><p class="muted">Expires ${Core.fmtDate(active.expiresAt)} · ${Core.esc(active.email || '')}</p><p>Resend creates a fresh secure link and cancels the previous link.</p>` : '<div class="empty-state">No active invitation. Create one to email a secure access link.</div>';
    const modal = Core.openModal({ title: 'Supplier portal control', wide: true,
      body: `${accessHtml}<div class="grid-even" style="margin-top:18px"><section><div class="card-head"><h3>Submitted documents</h3></div>${documents}</section><section><div class="card-head"><h3>Recent portal activity</h3></div>${activity}</section></div>`,
      footer: `<button class="btn btn-outline" data-cancel>Close</button>${active ? '<button class="btn btn-outline" data-revoke>Revoke</button><button class="btn btn-gold" data-send>Resend invite</button>' : '<button class="btn btn-gold" data-send>Send invite</button>'}` });
    modal.el.querySelector('[data-cancel]').onclick = modal.close;
    modal.el.querySelector('[data-send]').onclick = async () => { await Pages.createSupplierPortalInvite(id); modal.close(); };
    if (active) modal.el.querySelector('[data-revoke]').onclick = async () => { await Core.post('/purchase/suppliers/' + id + '/portal-revoke', {}); toast('Portal access revoked', 'The private link can no longer be used.', 'success'); modal.close(); };
    modal.el.querySelectorAll('[data-doc-review]').forEach(select => { select.onchange = async () => { if (!select.value) return; try { const note = select.value === 'rejected' ? (prompt('Reason for rejection (optional)') || '') : ''; await Core.patch('/purchase/suppliers/' + id + '/portal-documents/' + select.dataset.docReview, { status: select.value, reviewNote: note }); toast('Document reviewed', 'Supplier document status updated.', 'success'); modal.close(); Pages.manageSupplierPortal(id); } catch (error) { toast('Review failed', error.message, 'error'); } }; });
  } catch (error) { toast('Portal access failed', error.message, 'error'); }
};

/* ================= PRODUCTS ================= */
Core.route('inventory/products', async () => {
  const d = await Core.get('/inventory/products');
  const canEdit = Core.can('inventory', 'edit');
  let activeType = '';
  document.getElementById('content').innerHTML = `
    ${Core.pageHead('Products & Services', `${d.products.length} items in your master`,
      Core.can('inventory', 'create') ? '<button class="btn btn-primary btn-lg" onclick="location.hash=\'#/inventory/products/new\'">+ New Product</button>' : '')}
    <div class="card">
      <div class="toolbar">
        <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap" id="prod-chips">
          <button type="button" class="chip active" data-tp="">All <span class="tab__count">${d.products.length}</span></button>
          ${['goods', 'raw', 'finished', 'service'].map(tp => `<button type="button" class="chip" data-tp="${tp}" style="text-transform:capitalize">${tp} <span class="tab__count">${d.products.filter(x => (x.type || 'goods') === tp).length}</span></button>`).join('')}
        </div>
        <input id="prod-search" type="search" placeholder="Search SKU, name, HSN..." style="width:240px;height:38px;border-radius:99px">
      </div>
      <div id="prod-table-host"></div>
    </div>`;
  const paintProd = () => {
    const q = (document.getElementById('prod-search')?.value || '').toLowerCase();
    const rows = d.products.filter(p => (!activeType || (p.type || 'goods') === activeType) && (!q || `${p.sku} ${p.name} ${p.category || ''} ${p.hsn || ''}`.toLowerCase().includes(q)));
    document.getElementById('prod-table-host').innerHTML = Core.table([
      { label: 'SKU', render: p => `<b>${Core.esc(p.sku)}</b>` },
      { label: 'Name', render: p => `<b>${Core.esc(p.name)}</b><br><small class="muted">${Core.esc(p.category || 'General')} · HSN ${Core.esc(p.hsn || '-')}</small>` },
      { label: 'Type', render: p => Core.badge(p.type || 'goods') },
      { label: 'UOM', render: p => Core.esc(p.uom || 'Nos') },
      { label: 'Purchase', num: true, render: p => Core.money(p.purchasePrice ?? p.costPrice ?? 0) },
      { label: 'Sale', num: true, render: p => Core.money(p.salePrice ?? p.price ?? p.rate ?? 0) },
      { label: 'Stock', num: true, render: p => {
          const tp = p.type || 'goods';
          if (tp === 'service') return '<span class="muted">-</span>';
          const bal = p.balance ?? p.stock ?? 0;
          const min = p.minStock ?? p.reorderLevel ?? 0;
          const tone = bal <= 0 ? 'var(--bad)' : bal <= min ? 'var(--warn)' : 'var(--good)';
          return `<b style="color:${tone}">${bal}</b> <small class="muted">(min ${min})</small>`;
        } },
      { label: 'AMC', render: p => p.amcEligible ? `<span class="badge b-gold">${p.amcMonths}m</span>` : '-' },
      { label: '', render: p => canEdit ? `<div class="actions-cell">
          <button class="btn btn-ghost btn-sm" onclick="Pages.openProductForm('${p.id}')">&#9998;</button>
          ${p.type !== 'service' ? `<button class="btn btn-outline btn-sm" onclick="Pages.openAdjustForm('${p.id}')">Adjust</button>` : ''}
        </div>` : '' }
    ], rows, { emptyTitle: 'No products', emptyText: 'Add products, raw materials and services.' });
  };
  paintProd();
  document.querySelectorAll('#prod-chips .chip').forEach(b => b.addEventListener('click', () => {
    activeType = b.dataset.tp || '';
    document.querySelectorAll('#prod-chips .chip').forEach(c => c.classList.toggle('active', c === b));
    paintProd();
  }));
  document.getElementById('prod-search').addEventListener('input', paintProd);
});

Core.route('inventory/products/new', async () => {
  Pages.openProductForm();
  history.replaceState(null, '', '#/inventory/products');
});

Pages.openProductForm = async id => {
  const d = await Core.get('/inventory/products');
  const p = id ? d.products.find(x => x.id === id) : null;
  Core.formModal({
    title: p ? 'Edit product' : 'New product',
    fields: [
      { name: 'sku', label: 'SKU *', required: true, half: true, value: p?.sku },
      { name: 'name', label: 'Name *', required: true, half: true, value: p?.name },
      { name: 'category', label: 'Category', half: true, value: p?.category || 'General' },
      { name: 'type', label: 'Type', type: 'select', half: true, options: ['goods', 'raw', 'finished', 'service'].map(v => ({ value: v, label: v })), value: p?.type || 'goods' },
      { name: 'hsn', label: 'HSN / SAC', half: true, value: p?.hsn },
      { name: 'uom', label: 'UOM', half: true, value: p?.uom || 'Nos' },
      { name: 'gstRate', label: 'GST %', type: 'number', half: true, value: p?.gstRate ?? 18 },
      { name: 'purchasePrice', label: 'Purchase price', type: 'number', step: '0.01', half: true, value: p?.purchasePrice },
      { name: 'salePrice', label: 'Sale price', type: 'number', step: '0.01', half: true, value: p?.salePrice },
      { name: 'minStock', label: 'Min stock / reorder level', type: 'number', half: true, value: p?.minStock },
      { name: 'openingStock', label: 'Opening stock (new items only)', type: 'number', half: true, value: 0 },
      { name: 'amcEligible', label: `AMC eligible (auto-create contract on invoice)`, type: 'checkbox', value: p?.amcEligible },
      { name: 'amcMonths', label: 'AMC duration (months)', type: 'number', half: true, value: p?.amcMonths }
    ],
    submitLabel: p ? 'Save changes' : 'Create product',
    attachments: { module: 'product', recordId: p?.id, title: 'Product images & specifications' },
    onSubmit: async v => {
      let saved;
      if (p) saved = await Core.patch('/inventory/products/' + p.id, v);
      else saved = await Core.post('/inventory/products', v);
      toast('Saved', p ? 'Product updated' : 'Product created', 'success');
      Core.render();
      return saved.product;
    }
  });
};

Pages.openAdjustForm = async productId => {
  const whD = await Core.get('/inventory/warehouses');
  Core.formModal({
    title: 'Stock adjustment (reason mandatory)',
    fields: [
      { name: 'warehouseId', label: 'Warehouse', type: 'select', options: whD.warehouses.map(w => ({ value: w.id, label: w.name })) },
      { name: 'qty', label: 'Quantity (+ add / - remove) *', type: 'number', step: 'any', required: true, half: true },
      { name: 'reason', label: 'Reason *', required: true, half: true, placeholder: 'damage count cycle-count etc.' }
    ],
    submitLabel: 'Post adjustment',
    onSubmit: async v => {
      await Core.post('/inventory/adjustments', { ...v, productId });
      toast('Adjusted', 'Ledger entry posted', 'success');
      Core.render();
    }
  });
};

/* ================= STOCK SUMMARY ================= */
Core.route('inventory/summary', async () => {
  const d = await Core.get('/inventory/summary');
  document.getElementById('content').innerHTML = `
    ${Core.pageHead('Stock Summary', 'Balances per product per warehouse - derived from the ledger')}
    ${Core.table([
      { label: 'SKU', key: 'sku' },
      { label: 'Product', key: 'productName' },
      { label: 'Warehouse', key: 'warehouse' },
      { label: 'Balance', num: true, render: r => `<b>${r.balance}</b> ${Core.esc(r.uom)}` },
      { label: 'Min level', num: true, key: 'minStock' },
      { label: 'Value', num: true, render: r => Core.money(r.value) },
      { label: 'Health', render: r => Core.badge(r.status) }
    ], d.summary, { emptyTitle: 'No stock yet', emptyText: 'Opening stock, GRNs and production output will appear here.' })}`;
});

/* ================= STOCK LEDGER ================= */
Core.route('inventory/ledger', async () => {
  const [ledD, prodD] = await Promise.all([Core.get('/inventory/ledger'), Core.get('/inventory/products')]);
  document.getElementById('content').innerHTML = `
    ${Core.pageHead('Stock Ledger', 'Every movement is an immutable event - nothing is overwritten')}
    <div class="filter-bar">
      <select onchange="Pages.filterLedger(this.value)">
        <option value="">All products</option>
        ${prodD.products.map(p => `<option value="${p.id}">${Core.esc(p.name)}</option>`).join('')}
      </select>
    </div>
    <div id="ledger-table"></div>`;
  Pages._ledger = ledD.entries;
  const render = rows => {
    document.getElementById('ledger-table').innerHTML = Core.table([
      { label: 'Date', render: e => Core.fmtDate(e.date) },
      { label: 'Product', key: 'productName' },
      { label: 'Warehouse', key: 'warehouseName' },
      { label: 'Event', render: e => Core.badge(e.type) },
      { label: 'Qty', num: true, render: e => `<b style="color:${e.qty >= 0 ? 'var(--success)' : 'var(--danger)'}">${e.qty > 0 ? '+' : ''}${e.qty}</b>` },
      { label: 'Rate', num: true, render: e => Core.money(e.rate) },
      { label: 'Reference', render: e => Core.esc(e.refNumber || e.note || '-') }
    ], rows, { emptyTitle: 'No ledger entries' });
  };
  render(ledD.entries);
  Pages.filterLedger = pid => render(pid ? ledD.entries.filter(e => e.productId === pid) : ledD.entries);
});


Pages.uploadQuotationAttachment = async function(id) {
  const title = document.getElementById('q-attach-title').value;
  const fileInput = document.getElementById('q-attach-file');
  if (!title || !fileInput.files.length) return toast('Missing details', 'Please provide a title and select a file', 'error');
  
  const file = fileInput.files[0];
  if (file.size > 1.5 * 1024 * 1024) return toast('File too large', 'Must be under 1.5 MB', 'error');
  
  const reader = new FileReader();
  reader.onload = async () => {
    try {
      await Core.post('/sales/documents', {
        entityType: 'quotation',
        entityId: id,
        title: title,
        contentData: reader.result
      });
      toast('Attached', 'Document attached successfully', 'success');
      Core.render(); // refresh to show attachment
    } catch(e) {
      toast('Error', e.message, 'error');
    }
  };
  reader.readAsDataURL(file);
};
