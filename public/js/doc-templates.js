/* ============================================================
   Tech Defenders Executive Document Templates
   Quotation & CBIC Rule 46/48 GST Tax Invoice (A4 Portrait)
   ============================================================ */
'use strict';

window.DocTemplates = (function () {
  const STATES = {
    '01': 'Jammu & Kashmir', '02': 'Himachal Pradesh', '03': 'Punjab', '04': 'Chandigarh',
    '05': 'Uttarakhand', '06': 'Haryana', '07': 'Delhi', '08': 'Rajasthan',
    '09': 'Uttar Pradesh', '10': 'Bihar', '11': 'Sikkim', '12': 'Arunachal Pradesh',
    '13': 'Nagaland', '14': 'Manipur', '15': 'Mizoram', '16': 'Tripura',
    '17': 'Meghalaya', '18': 'Assam', '19': 'West Bengal', '20': 'Jharkhand',
    '21': 'Odisha', '22': 'Chhattisgarh', '23': 'Madhya Pradesh', '24': 'Gujarat',
    '26': 'Dadra & Nagar Haveli and Daman & Diu', '27': 'Maharashtra', '29': 'Karnataka',
    '30': 'Goa', '31': 'Lakshadweep', '32': 'Kerala', '33': 'Tamil Nadu',
    '34': 'Puducherry', '35': 'Andaman & Nicobar Islands', '36': 'Telangana',
    '37': 'Andhra Pradesh', '38': 'Ladakh', '97': 'Other Territory'
  };
  const UT_NO_LEGISLATURE = new Set(['04', '26', '31', '35', '38']);

  const r2 = n => Math.round((Number(n) || 0) * 100) / 100;
  const normState = c => {
    const s = String(c || '').trim();
    return /^\d$/.test(s) ? '0' + s : s;
  };
  const stateLabel = code => {
    const c = normState(code);
    return STATES[c] ? `${STATES[c]} (${c})` : (c || '—');
  };
  const isUtgst = code => UT_NO_LEGISLATURE.has(normState(code));
  const fmtAddr = addr => {
    if (!addr) return '';
    if (typeof addr === 'string') return addr;
    return [addr.line1, addr.line2, addr.city, addr.state, addr.pincode].filter(Boolean).join(', ');
  };

  function amountInWords(amount) {
    const num = Number(amount) || 0;
    const abs = Math.abs(num);
    let rupees = Math.floor(abs + 1e-9);
    let paise = Math.round((abs - rupees) * 100);
    if (paise === 100) { rupees += 1; paise = 0; }
    const ones = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
      'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
    const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
    const two = n => n < 20 ? ones[n] : tens[Math.floor(n / 10)] + (n % 10 ? ' ' + ones[n % 10] : '');
    const words = n => {
      if (!n) return 'Zero';
      const parts = [];
      const cr = Math.floor(n / 10000000); n %= 10000000;
      const lk = Math.floor(n / 100000); n %= 100000;
      const th = Math.floor(n / 1000); n %= 1000;
      const hu = Math.floor(n / 100); n %= 100;
      if (cr) parts.push((cr >= 100 ? words(cr) : two(cr)) + ' Crore');
      if (lk) parts.push(two(lk) + ' Lakh');
      if (th) parts.push(two(th) + ' Thousand');
      if (hu) parts.push(ones[hu] + ' Hundred');
      if (n) parts.push(two(n));
      return parts.join(' ').trim();
    };
    let text = 'Rupees ' + words(rupees);
    if (paise > 0) text += ' and ' + two(paise) + ' Paise';
    return (num < 0 ? 'Minus ' : '') + text + ' Only';
  }

  function groupHsn(lines, intra) {
    const map = new Map();
    for (const l of (lines || [])) {
      const hsn = String(l.hsn || '—').trim() || '—';
      const rate = Number(l.gstRate || 0);
      const key = `${hsn}::${rate}`;
      if (!map.has(key)) map.set(key, { hsn, rate, taxable: 0, cgst: 0, sgst: 0, igst: 0, totalTax: 0 });
      const g = map.get(key);
      g.taxable = r2(g.taxable + Number(l.taxableValue || 0));
      if (intra) {
        g.cgst = r2(g.cgst + Number(l.cgst || 0));
        g.sgst = r2(g.sgst + Number(l.sgst || 0));
        g.totalTax = r2(g.totalTax + Number(l.cgst || 0) + Number(l.sgst || 0));
      } else {
        g.igst = r2(g.igst + Number(l.igst || 0));
        g.totalTax = r2(g.totalTax + Number(l.igst || 0));
      }
    }
    return [...map.values()];
  }

  function brandHeaderHtml(org, meta) {
    const esc = Core.esc;
    const addr = fmtAddr(org.address);
    const idsLine = [
      org.gstin ? `GSTIN: <strong>${esc(org.gstin)}</strong>` : '',
      org.pan ? `PAN: ${esc(org.pan)}` : '',
      org.stateCode ? `State: ${esc(stateLabel(org.stateCode))}` : ''
    ].filter(Boolean).join(' &middot; ');
    const reachLine = [
      org.phone ? `Tel: ${esc(org.phone)}` : '',
      org.email ? esc(org.email) : '',
      org.website ? esc(org.website) : ''
    ].filter(Boolean).join(' &middot; ');

    return `
      <div class="td-a4-top-rule"></div>
      <header class="td-a4-head">
        <div class="td-a4-brand">
          <img class="td-a4-logo" src="${esc(org.logoData || '/assets/tech-defenders-logo.webp')}" alt="${esc(org.name || 'Tech Defenders')} logo">
          <div class="td-a4-brand-info">
            <div class="td-a4-company">${esc(org.legalName || org.name || 'Tech Defenders')}</div>
            <div class="td-a4-tagline">${esc(org.tagline || 'Protecting Your Digital Future')}</div>
            ${addr ? `<p class="td-a4-line">${esc(addr)}</p>` : ''}
            ${idsLine ? `<p class="td-a4-line">${idsLine}</p>` : ''}
            ${reachLine ? `<p class="td-a4-line">${reachLine}</p>` : ''}
            ${org.msmeNo ? `<p class="td-a4-line">MSME / UDYAM: <strong>${esc(org.msmeNo)}</strong></p>` : ''}
          </div>
        </div>
        <div class="td-a4-docbox">
          ${meta.pill ? `<div class="td-a4-pill ${meta.pillClass || ''}">${esc(meta.pill)}</div>` : ''}
          <h1 class="td-a4-title">${esc(meta.title)}</h1>
          <div class="td-a4-meta-card">
            ${meta.rows.map(([k, v]) => `<div class="td-a4-meta-row"><span>${esc(k)}</span><strong>${esc(v || '—')}</strong></div>`).join('')}
          </div>
        </div>
      </header>`;
  }

  function itemsTableHtml(lines, intra, utFlag) {
    const esc = Core.esc;
    const sgstLbl = utFlag ? 'UTGST' : 'SGST';
    const list = lines || [];
    if (!list.length) {
      return '<div class="empty-state" style="padding:20px;margin:14px 0">No line items added yet.</div>';
    }
    return `
      <div class="td-a4-table-wrap">
        <table class="td-a4-table">
          <thead>
            <tr>
              <th class="c">#</th>
              <th>Description of Goods / Services</th>
              <th class="c">HSN/SAC</th>
              <th class="r">Qty / UQC</th>
              <th class="r">Rate</th>
              <th class="r">Disc.</th>
              <th class="r">Taxable</th>
              ${intra
                ? `<th class="r">CGST</th><th class="r">${sgstLbl}</th>`
                : `<th class="r">IGST</th>`}
              <th class="r">Line Total</th>
            </tr>
          </thead>
          <tbody>
            ${list.map((l, i) => {
              const rate = Number(l.gstRate || 0);
              const halfRate = r2(rate / 2);
              const disc = Number(l.discountPct || 0);
              return `
                <tr>
                  <td class="c">${i + 1}</td>
                  <td class="desc">${esc(l.name || 'Line item')}</td>
                  <td class="c mono">${esc(l.hsn || '—')}</td>
                  <td class="r">${esc(l.qty)} <span class="uqc">${esc(l.uom || 'Nos')}</span></td>
                  <td class="r">${Core.money(l.rate || 0)}</td>
                  <td class="r">${disc > 0 ? esc(disc) + '%' : '—'}</td>
                  <td class="r">${Core.money(l.taxableValue || 0)}</td>
                  ${intra
                    ? `<td class="r taxcell">${Core.money(l.cgst || 0)}<small>${halfRate}%</small></td><td class="r taxcell">${Core.money(l.sgst || 0)}<small>${halfRate}%</small></td>`
                    : `<td class="r taxcell">${Core.money(l.igst || 0)}<small>${rate}%</small></td>`}
                  <td class="r totalcell">${Core.money(l.lineTotal || 0)}</td>
                </tr>`;
            }).join('')}
          </tbody>
        </table>
      </div>`;
  }

  function hsnTableHtml(lines, intra, utFlag) {
    const groups = groupHsn(lines, intra);
    if (!groups.length) return '';
    const sgstLbl = utFlag ? 'UTGST' : 'SGST';
    return `
      <div class="td-a4-hsn">
        <div class="td-a4-sec-label">HSN / SAC TAX SUMMARY</div>
        <table class="td-a4-mini-table">
          <thead>
            <tr>
              <th>HSN / SAC</th>
              <th class="r">Taxable Value</th>
              ${intra
                ? `<th class="r">CGST</th><th class="r">${sgstLbl}</th>`
                : `<th class="r">IGST</th>`}
              <th class="r">Total Tax</th>
            </tr>
          </thead>
          <tbody>
            ${groups.map(g => {
              const half = r2(g.rate / 2);
              return `<tr>
                <td class="mono">${Core.esc(g.hsn)}</td>
                <td class="r">${Core.money(g.taxable)}</td>
                ${intra
                  ? `<td class="r">${Core.money(g.cgst)} (${half}%)</td><td class="r">${Core.money(g.sgst)} (${half}%)</td>`
                  : `<td class="r">${Core.money(g.igst)} (${g.rate}%)</td>`}
                <td class="r"><strong>${Core.money(g.totalTax)}</strong></td>
              </tr>`;
            }).join('')}
          </tbody>
        </table>
      </div>`;
  }

  function totalsBlockHtml(totals, intra, utFlag, grandLabel) {
    const t = totals || {};
    const rows = [
      ['Subtotal (Gross)', Core.money(t.subtotal || 0)]
    ];
    if (Number(t.discountTotal || 0) > 0) rows.push(['Discount', '-' + Core.money(t.discountTotal)]);
    rows.push(['Taxable Value', Core.money(t.taxable || 0)]);
    if (intra) {
      rows.push(['CGST', Core.money(t.cgst || 0)]);
      rows.push([utFlag ? 'UTGST' : 'SGST', Core.money(t.sgst || 0)]);
    } else {
      rows.push(['IGST', Core.money(t.igst || 0)]);
    }
    if (Number(t.otherCharges || 0) > 0) rows.push(['Other Charges', Core.money(t.otherCharges)]);
    if (Number(t.roundOff || 0) !== 0) {
      const ro = Number(t.roundOff);
      rows.push(['Round Off', (ro > 0 ? '+' : '') + Core.money(ro)]);
    }
    return `
      <div class="td-a4-totals-card">
        ${rows.map(([k, v]) => `<div class="td-a4-tot-row"><span>${Core.esc(k)}</span><strong>${Core.esc(v)}</strong></div>`).join('')}
        <div class="td-a4-grand">
          <span>${Core.esc(grandLabel || 'GRAND TOTAL')}</span>
          <strong>${Core.money(t.grandTotal || 0)}</strong>
        </div>
      </div>`;
  }

  function renderQuotationHtml(q, cust = {}, org = {}) {
    const esc = Core.esc;
    const posCode = q.placeOfSupply || cust.stateCode || org.stateCode;
    const intra = normState(org.stateCode) === normState(posCode);
    const utFlag = intra && isUtgst(posCode);
    const t = q.totals || {};
    const custAddr = fmtAddr(cust.billingAddress) || fmtAddr(cust.address) || '—';
    const taxModeLabel = intra ? (utFlag ? 'Intra-State (CGST + UTGST)' : 'Intra-State (CGST + SGST)') : 'Inter-State (IGST)';

    return `
      <article class="td-a4-sheet">
        ${brandHeaderHtml(org, {
          title: 'QUOTATION',
          pill: 'QUOTATION ONLY — NOT A TAX INVOICE',
          pillClass: 'is-quote',
          rows: [
            ['Quotation #', q.number || 'DRAFT'],
            ['Issue Date', Core.fmtDate(q.date)],
            ['Valid Until', q.validUntil ? Core.fmtDate(q.validUntil) : '—'],
            ['Reference #', q.referenceNo || '—'],
            ['Prepared By', q.preparedBy || org.name || 'Sales Desk'],
            ['Place of Supply', stateLabel(posCode)],
            ['Status', String(q.status || 'draft').toUpperCase()]
          ]
        })}

        <section class="td-a4-two-cards">
          <div class="td-a4-party-card">
            <div class="td-a4-card-head">Prepared For (Customer)</div>
            <div class="td-a4-card-body">
              <div class="td-a4-party-name">${esc(cust.name || q.customerName || 'Select a customer')}</div>
              <p>${esc(custAddr)}</p>
              <p><strong>GSTIN:</strong> ${esc(cust.gstin || 'Unregistered / Not Provided')}</p>
              ${cust.contactName ? `<p><strong>Attn:</strong> ${esc(cust.contactName)}</p>` : ''}
              <p>${[cust.phone, cust.email].filter(Boolean).map(esc).join(' &middot; ') || '—'}</p>
              <p><strong>Place of Supply:</strong> ${esc(stateLabel(posCode))}</p>
            </div>
          </div>
          <div class="td-a4-party-card">
            <div class="td-a4-card-head">Commercial Overview</div>
            <div class="td-a4-card-body">
              <p><strong>Tax Regime:</strong> ${esc(taxModeLabel)}</p>
              <p><strong>Delivery Timeline:</strong> ${esc(q.deliveryTimeline || 'As per mutually agreed schedule')}</p>
              <p><strong>Payment Terms:</strong> ${esc(q.paymentTerms || 'As mutually agreed')}</p>
              <p><strong>Warranty / Support:</strong> ${esc(q.warrantyTerms || 'Standard OEM / Tech Defenders warranty')}</p>
            </div>
          </div>
        </section>

        ${itemsTableHtml(q.lines || [], intra, utFlag)}
        ${hsnTableHtml(q.lines || [], intra, utFlag)}

        <section class="td-a4-bottom-grid">
          <div class="td-a4-left-col">
            <div class="td-a4-words">
              <span>AMOUNT IN WORDS (INR)</span>
              <strong>${esc(amountInWords(t.grandTotal || 0))}</strong>
            </div>
            ${q.scopeOfWork ? `<div class="td-a4-note-box"><h4>Scope of Work</h4><p>${esc(q.scopeOfWork)}</p></div>` : ''}
            ${q.milestones ? `<div class="td-a4-note-box"><h4>Project Milestones</h4><p>${esc(q.milestones)}</p></div>` : ''}
          </div>
          ${totalsBlockHtml(t, intra, utFlag, 'QUOTATION TOTAL')}
        </section>

        <section class="td-a4-terms">
          <div class="td-a4-sec-label">TERMS, VALIDITY & CONDITIONS</div>
          <p>${esc(q.terms || q.notes || org.invoiceTerms || '1. Validity: This quotation is valid strictly until the validity date mentioned above.\n2. Taxes: GST rates are applied as prevailing on date of quotation and subject to statutory changes at invoicing.\n3. Note: This document is a commercial proposal only and must not be treated as a Tax Invoice.')}</p>
          ${q.exclusions ? `<div class="td-a4-sec-label" style="margin-top:8px">EXCLUSIONS / CLIENT RESPONSIBILITIES</div><p>${esc(q.exclusions)}</p>` : ''}
        </section>

        <footer class="td-a4-sign-grid">
          <div class="td-a4-sign-box">
            <span>For ${esc(org.legalName || org.name || 'Tech Defenders')}</span>
            <div class="td-a4-sign-line">Authorised Signatory & Date</div>
          </div>
          <div class="td-a4-sign-box">
            <span>Customer Acceptance</span>
            <div class="td-a4-sign-line">Authorized Signature, Company Stamp & Date</div>
          </div>
        </footer>
        <div class="td-a4-doc-foot">
          <span>${esc(org.name || 'Tech Defenders')} &middot; ${esc(q.number || 'Draft')} &middot; QUOTATION ONLY — NOT A TAX INVOICE</span>
          <span>Protecting Your Digital Future</span>
        </div>
      </article>`;
  }

  function renderInvoiceHtml(inv, cust = {}, org = {}, opts = {}) {
    const esc = Core.esc;
    const posCode = inv.placeOfSupply || cust.stateCode || org.stateCode;
    const intra = normState(org.stateCode) === normState(posCode);
    const utFlag = intra && isUtgst(posCode);
    const t = inv.totals || {};
    const copyType = String(opts.copyType || 'ORIGINAL FOR RECIPIENT').toUpperCase();
    const billAddr = fmtAddr(inv.billingAddress) || fmtAddr(cust.billingAddress) || fmtAddr(cust.address) || 'Same as record';
    const shipAddr = fmtAddr(inv.shippingAddress) || fmtAddr(cust.shippingAddress) || billAddr;
    const hasEway = Boolean(inv.gstEwayBill?.ewbNo);
    const hasIrn = Boolean(inv.gstEinvoice?.irn);

    return `
      <article class="td-a4-sheet">
        ${brandHeaderHtml(org, {
          title: 'TAX INVOICE',
          pill: copyType,
          pillClass: 'is-invoice',
          rows: [
            ['Invoice #', inv.number || 'DRAFT'],
            ['Invoice Date', Core.fmtDate(inv.date)],
            ['Due Date', Core.fmtDate(inv.dueDate)],
            ['Place of Supply', stateLabel(posCode)],
            ['Reverse Charge', inv.reverseCharge ? 'Yes (RCM)' : 'No'],
            ...(inv.customerPo ? [['Customer PO', inv.customerPo]] : [])
          ]
        })}

        <section class="td-a4-two-cards">
          <div class="td-a4-party-card">
            <div class="td-a4-card-head">Details of Receiver (Billed To)</div>
            <div class="td-a4-card-body">
              <div class="td-a4-party-name">${esc(cust.legalName || cust.name || inv.customerName || 'Select a customer')}</div>
              <p>${esc(billAddr)}</p>
              <p><strong>GSTIN / UIN:</strong> ${esc(cust.gstin || 'Unregistered')}</p>
              <p><strong>State & Code:</strong> ${esc(stateLabel(cust.stateCode || posCode))}</p>
              <p>${[cust.phone, cust.email].filter(Boolean).map(esc).join(' &middot; ') || '—'}</p>
            </div>
          </div>
          <div class="td-a4-party-card">
            <div class="td-a4-card-head">Details of Consignee (Shipped To & Dispatch)</div>
            <div class="td-a4-card-body">
              <div class="td-a4-party-name">${esc(cust.legalName || cust.name || inv.customerName || 'Customer')}</div>
              <p>${esc(shipAddr)}</p>
              <p><strong>Delivery State:</strong> ${esc(stateLabel(posCode))}</p>
              ${inv.challanNo ? `<p><strong>Challan #:</strong> ${esc(inv.challanNo)}${inv.challanDate ? ' (' + esc(Core.fmtDate(inv.challanDate)) + ')' : ''}</p>` : ''}
              ${inv.transporter ? `<p><strong>Transporter:</strong> ${esc(inv.transporter)}</p>` : ''}
              ${inv.vehicleNo ? `<p><strong>Vehicle #:</strong> ${esc(inv.vehicleNo)}</p>` : ''}
              ${hasEway ? `<p><strong>e-Way Bill #:</strong> ${esc(inv.gstEwayBill.ewbNo)}</p>` : ''}
            </div>
          </div>
        </section>

        ${itemsTableHtml(inv.lines || [], intra, utFlag)}
        ${hsnTableHtml(inv.lines || [], intra, utFlag)}

        <section class="td-a4-bottom-grid">
          <div class="td-a4-left-col">
            <div class="td-a4-words">
              <span>INVOICE AMOUNT IN WORDS (INR)</span>
              <strong>${esc(amountInWords(t.grandTotal || 0))}</strong>
            </div>

            ${(org.bankName || org.bankAccountNo || org.upiId || org.upiQrData) ? `
              <div class="td-a4-bank-card">
                <div>
                  <h4>Bank & Payment Instructions</h4>
                  ${org.bankName ? `<p><strong>Bank:</strong> ${esc(org.bankName)}</p>` : ''}
                  ${org.bankAccountNo ? `<p><strong>A/c No.:</strong> ${esc(org.bankAccountNo)}</p>` : ''}
                  ${org.bankIfsc ? `<p><strong>IFSC:</strong> ${esc(org.bankIfsc)}</p>` : ''}
                  ${org.upiId ? `<p><strong>UPI ID:</strong> ${esc(org.upiId)}</p>` : ''}
                </div>
                ${org.upiQrData ? `<img class="td-a4-qr" src="${esc(org.upiQrData)}" alt="UPI payment QR code">` : ''}
              </div>` : ''}

            ${hasIrn ? `
              <div class="td-a4-note-box">
                <h4>e-Invoice IRP Details</h4>
                <p class="mono">IRN: ${esc(inv.gstEinvoice.irn)}</p>
                <p>Ack #: ${esc(inv.gstEinvoice.ackNo || '—')} &middot; Date: ${esc(inv.gstEinvoice.ackDate || '—')}</p>
              </div>` : ''}
          </div>
          ${totalsBlockHtml(t, intra, utFlag, 'INVOICE TOTAL')}
        </section>

        <section class="td-a4-terms td-a4-invoice-foot">
          <div class="td-a4-terms-col">
            <div class="td-a4-sec-label">TERMS, CONDITIONS & DECLARATION</div>
            <p>${esc(inv.notes || org.invoiceTerms || 'Goods once sold will not be taken back. Subject to jurisdiction of supplier state courts.')}</p>
            <p style="margin-top:6px"><strong>Declaration:</strong> We declare that this invoice shows the actual price of the goods/services described and that all particulars are true and correct.</p>
          </div>
          <div class="td-a4-sign-box">
            <span>For ${esc(org.legalName || org.name || 'Tech Defenders')}</span>
            <div class="td-a4-sign-line">${hasIrn ? 'Digitally Signed (e-Invoice)' : 'Authorised Signatory'}</div>
          </div>
        </section>
        <div class="td-a4-doc-foot">
          <span>${esc(org.legalName || org.name || 'Tech Defenders')} &middot; ${esc(inv.number || 'Draft')} &middot; Generated under CGST Rule 46</span>
          <span>${esc(copyType)}</span>
        </div>
      </article>`;
  }

  async function downloadPdf(apiPath, filename) {
    try {
      const res = await fetch('/api' + apiPath, { credentials: 'same-origin' });
      if (!res.ok) {
        let msg = 'PDF download failed (' + res.status + ')';
        try { const j = await res.json(); if (j.error) msg = j.error; } catch (_) {}
        throw new Error(msg);
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename || 'document.pdf';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      toast('PDF downloaded', filename || 'Document saved cleanly', 'success');
    } catch (err) {
      toast('Download failed', err.message, 'error');
    }
  }

  return {
    STATES, stateLabel, isUtgst, amountInWords, groupHsn,
    renderQuotationHtml, renderInvoiceHtml, downloadPdf
  };
})();
