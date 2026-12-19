'use strict';

const PDFDocument = require('pdfkit');
const { r2, stateLabel, isUtWithoutLegislature, amountInWords, normStateCode } = require('../util');

const PALETTE = {
  ink: '#111111',
  obsidian: '#18181b',
  muted: '#525c68',
  soft: '#6e7782',
  line: '#dce1e7',
  surface: '#f7f8fa',
  gold: '#b88a1e',
  goldBg: '#fdf8ec',
  goldBorder: '#e6d3a0',
  white: '#ffffff',
  warnBg: '#fffbeb',
  warnInk: '#92400e'
};

function clean(value, max = 500) {
  return String(value ?? '')
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, ' ')
    .trim()
    .slice(0, max);
}

function inr(value) {
  const num = Number(value || 0);
  const abs = Math.abs(num);
  const formatted = abs.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return (num < 0 ? '-Rs. ' : 'Rs. ') + formatted;
}

function fmtDate(d) {
  if (!d) return '-';
  const s = String(d).slice(0, 10);
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return s;
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${m[3]} ${months[Number(m[2]) - 1] || m[2]} ${m[1]}`;
}

function dataUrlToBuffer(dataUrl) {
  if (!dataUrl || typeof dataUrl !== 'string') return null;
  const match = /^data:image\/(png|jpe?g);base64,([A-Za-z0-9+/=]+)$/i.exec(dataUrl.trim());
  if (!match) return null;
  try {
    return Buffer.from(match[2], 'base64');
  } catch (_) {
    return null;
  }
}

function formatAddress(addr) {
  if (!addr) return '';
  if (typeof addr === 'string') return addr;
  return [addr.line1, addr.line2, addr.city, addr.state, addr.pincode].filter(Boolean).join(', ');
}

function groupTaxByHsn(lines, intra) {
  const map = new Map();
  for (const l of lines || []) {
    const hsn = clean(l.hsn || '—', 20) || '—';
    const rate = Number(l.gstRate || 0);
    const key = `${hsn}::${rate}`;
    if (!map.has(key)) {
      map.set(key, { hsn, rate, taxable: 0, cgst: 0, sgst: 0, igst: 0, totalTax: 0 });
    }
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

function finalizePages(doc, leftFooterText) {
  const range = doc.bufferedPageRange();
  const totalPages = range.count;
  for (let i = range.start; i < range.start + totalPages; i++) {
    doc.switchToPage(i);
    const bottomY = doc.page.height - 28;
    doc.save();
    doc.moveTo(36, bottomY - 6).lineTo(doc.page.width - 36, bottomY - 6).lineWidth(0.5).strokeColor(PALETTE.line).stroke();
    doc.font('Helvetica').fontSize(7.5).fillColor(PALETTE.soft);
    doc.text(clean(leftFooterText, 120), 36, bottomY, { width: 380, lineBreak: false });
    doc.text(`Page ${i - range.start + 1} of ${totalPages}`, doc.page.width - 136, bottomY, { width: 100, align: 'right', lineBreak: false });
    doc.restore();
  }
}

function drawCompanyHeader(doc, org, docMeta) {
  const margin = 36;
  const pageWidth = doc.page.width;
  const usableWidth = pageWidth - margin * 2; // 523.28pt on A4
  const startY = 34;

  // Top thin gold brand rule
  doc.rect(margin, startY, usableWidth, 3).fill(PALETTE.gold);

  const y0 = startY + 14;
  const logoBuf = dataUrlToBuffer(org.logoData);
  let textX = margin;
  if (logoBuf) {
    try {
      doc.image(logoBuf, margin, y0, { fit: [48, 48] });
      textX = margin + 58;
    } catch (_) {
      textX = margin;
    }
  }

  const leftColW = 300 - (textX - margin);
  doc.font('Helvetica-Bold').fontSize(16).fillColor(PALETTE.ink)
    .text(clean(org.legalName || org.name || 'Tech Defenders', 90), textX, y0, { width: leftColW });
  let ly = doc.y + 1;

  const tagline = clean(org.tagline || 'Protecting Your Digital Future', 100);
  if (tagline) {
    doc.font('Helvetica-Oblique').fontSize(8.5).fillColor(PALETTE.gold)
      .text(tagline, textX, ly, { width: leftColW });
    ly = doc.y + 3;
  }

  const addrText = clean(formatAddress(org.address), 180);
  const contactLine = [
    org.gstin ? `GSTIN: ${clean(org.gstin, 24)}` : '',
    org.pan ? `PAN: ${clean(org.pan, 18)}` : '',
    org.stateCode ? `State: ${stateLabel(org.stateCode)}` : ''
  ].filter(Boolean).join('  |  ');
  const reachLine = [
    org.phone ? `Tel: ${clean(org.phone, 24)}` : '',
    org.email ? clean(org.email, 60) : '',
    org.website ? clean(org.website, 60) : ''
  ].filter(Boolean).join('  |  ');
  const msmeLine = org.msmeNo ? `MSME / UDYAM: ${clean(org.msmeNo, 40)}` : '';

  doc.font('Helvetica').fontSize(8).fillColor(PALETTE.muted);
  if (addrText) { doc.text(addrText, textX, ly, { width: leftColW }); ly = doc.y + 1; }
  if (contactLine) { doc.text(contactLine, textX, ly, { width: leftColW }); ly = doc.y + 1; }
  if (reachLine) { doc.text(reachLine, textX, ly, { width: leftColW }); ly = doc.y + 1; }
  if (msmeLine) { doc.text(msmeLine, textX, ly, { width: leftColW }); ly = doc.y + 1; }

  // Right document block
  const rightX = margin + 318;
  const rightW = usableWidth - 318;
  let ry = y0;

  if (docMeta.badgeTop) {
    doc.roundedRect(rightX, ry, rightW, 16, 3).fill(docMeta.badgeBg || PALETTE.goldBg);
    doc.font('Helvetica-Bold').fontSize(7.2).fillColor(docMeta.badgeInk || PALETTE.gold)
      .text(docMeta.badgeTop, rightX + 6, ry + 4.5, { width: rightW - 12, align: 'center' });
    ry += 21;
  }

  doc.font('Helvetica-Bold').fontSize(19).fillColor(PALETTE.obsidian)
    .text(docMeta.title, rightX, ry, { width: rightW, align: 'right' });
  ry = doc.y + 4;

  const rows = docMeta.rows || [];
  const metaBoxH = Math.max(24, rows.length * 13 + 10);
  doc.roundedRect(rightX, ry, rightW, metaBoxH, 4).lineWidth(0.75).fillAndStroke(PALETTE.surface, PALETTE.line);
  let my = ry + 6;
  for (const [label, val] of rows) {
    doc.font('Helvetica').fontSize(7.8).fillColor(PALETTE.muted)
      .text(label, rightX + 8, my, { width: 88 });
    doc.font('Helvetica-Bold').fontSize(8).fillColor(PALETTE.ink)
      .text(clean(val || '-', 48), rightX + 94, my, { width: rightW - 102, align: 'right' });
    my += 13;
  }

  return Math.max(ly, ry + metaBoxH) + 12;
}

function drawTwoCards(doc, y, leftCard, rightCard) {
  const margin = 36;
  const usableWidth = doc.page.width - margin * 2;
  const gap = 10;
  const colW = (usableWidth - gap) / 2;

  const measureCard = card => {
    let lines = 1;
    for (const row of card.lines) {
      if (row) lines += Math.max(1, Math.ceil(clean(row, 220).length / 44));
    }
    return Math.max(64, 22 + lines * 11 + 8);
  };
  const h = Math.max(measureCard(leftCard), measureCard(rightCard));

  [
    { x: margin, card: leftCard },
    { x: margin + colW + gap, card: rightCard }
  ].forEach(({ x, card }) => {
    doc.roundedRect(x, y, colW, h, 4).lineWidth(0.7).fillAndStroke(PALETTE.white, PALETTE.line);
    doc.rect(x, y, colW, 18).fill(PALETTE.surface);
    doc.moveTo(x, y + 18).lineTo(x + colW, y + 18).lineWidth(0.6).strokeColor(PALETTE.line).stroke();
    doc.font('Helvetica-Bold').fontSize(7.5).fillColor(PALETTE.muted)
      .text(card.heading.toUpperCase(), x + 8, y + 5.5, { width: colW - 16 });
    let cy = y + 24;
    if (card.title) {
      doc.font('Helvetica-Bold').fontSize(9.5).fillColor(PALETTE.ink)
        .text(clean(card.title, 80), x + 8, cy, { width: colW - 16 });
      cy = doc.y + 2;
    }
    doc.font('Helvetica').fontSize(8).fillColor(PALETTE.muted);
    for (const line of card.lines) {
      if (!line) continue;
      doc.text(clean(line, 200), x + 8, cy, { width: colW - 16 });
      cy = doc.y + 1.5;
    }
  });

  return y + h + 12;
}

function drawItemsTable(doc, startY, lines, opts) {
  const margin = 36;
  const pageHeight = doc.page.height;
  const { intra, isUtgst } = opts;
  const sgstLabel = isUtgst ? 'UTGST' : 'SGST';

  // Total width must stay <= 523pt for clean A4 alignment
  const cols = intra
    ? [
        { label: '#', w: 20, align: 'center' },
        { label: 'Description of Goods / Services', w: 125, align: 'left' },
        { label: 'HSN/SAC', w: 44, align: 'center' },
        { label: 'Qty/UQC', w: 44, align: 'right' },
        { label: 'Rate', w: 52, align: 'right' },
        { label: 'Disc.', w: 34, align: 'right' },
        { label: 'Taxable', w: 56, align: 'right' },
        { label: 'CGST', w: 46, align: 'right' },
        { label: sgstLabel, w: 46, align: 'right' },
        { label: 'Total', w: 56, align: 'right' }
      ]
    : [
        { label: '#', w: 20, align: 'center' },
        { label: 'Description of Goods / Services', w: 150, align: 'left' },
        { label: 'HSN/SAC', w: 48, align: 'center' },
        { label: 'Qty/UQC', w: 46, align: 'right' },
        { label: 'Rate', w: 56, align: 'right' },
        { label: 'Disc.', w: 36, align: 'right' },
        { label: 'Taxable', w: 60, align: 'right' },
        { label: 'IGST', w: 50, align: 'right' },
        { label: 'Total', w: 57, align: 'right' }
      ];

  const totalW = cols.reduce((s, c) => s + c.w, 0);

  const drawHeader = y => {
    doc.rect(margin, y, totalW, 20).fill(PALETTE.obsidian);
    let x = margin;
    doc.font('Helvetica-Bold').fontSize(7.4).fillColor(PALETTE.white);
    for (const c of cols) {
      doc.text(c.label, x + 3, y + 6, { width: c.w - 6, align: c.align });
      x += c.w;
    }
    return y + 20;
  };

  let y = drawHeader(startY);
  const safeList = (lines || []).length ? lines : [];

  safeList.forEach((l, idx) => {
    const desc = clean(l.name || 'Item', 240);
    doc.font('Helvetica').fontSize(8);
    const descH = doc.heightOfString(desc, { width: cols[1].w - 6 });
    const rowH = Math.max(20, descH + 10);

    if (y + rowH > pageHeight - 70) {
      doc.addPage();
      y = drawHeader(38);
    }

    if (idx % 2 === 1) {
      doc.rect(margin, y, totalW, rowH).fill('#fafbfc');
    }
    doc.moveTo(margin, y + rowH).lineTo(margin + totalW, y + rowH).lineWidth(0.45).strokeColor(PALETTE.line).stroke();

    const ratePct = Number(l.gstRate || 0);
    const halfPct = r2(ratePct / 2);
    const discDisplay = Number(l.discountPct || 0) > 0 ? `${r2(l.discountPct)}%` : '—';
    const qtyText = `${Number(l.qty || 0)} ${clean(l.uom || 'Nos', 8)}`;

    const values = intra
      ? [
          String(idx + 1),
          desc,
          clean(l.hsn || '—', 16) || '—',
          qtyText,
          inr(l.rate),
          discDisplay,
          inr(l.taxableValue),
          `${inr(l.cgst)}\n(${halfPct}%)`,
          `${inr(l.sgst)}\n(${halfPct}%)`,
          inr(l.lineTotal)
        ]
      : [
          String(idx + 1),
          desc,
          clean(l.hsn || '—', 16) || '—',
          qtyText,
          inr(l.rate),
          discDisplay,
          inr(l.taxableValue),
          `${inr(l.igst)}\n(${ratePct}%)`,
          inr(l.lineTotal)
        ];

    const finalRowH = Math.max(rowH, intra || ratePct > 0 ? 24 : 20);
    if (y + finalRowH > pageHeight - 70) {
      doc.addPage();
      y = drawHeader(38);
    }

    let x = margin;
    values.forEach((val, colIdx) => {
      const c = cols[colIdx];
      const isTaxCol = intra ? (colIdx === 7 || colIdx === 8) : colIdx === 7;
      const isTotalCol = colIdx === cols.length - 1;
      doc.font(isTotalCol || colIdx === 1 ? 'Helvetica-Bold' : 'Helvetica')
        .fontSize(isTaxCol ? 6.9 : 7.6)
        .fillColor(colIdx === 1 || isTotalCol ? PALETTE.ink : PALETTE.muted)
        .text(val, x + 3, y + 5, { width: c.w - 6, align: c.align });
      x += c.w;
    });

    y += finalRowH;
  });

  return y + 10;
}

function drawTaxBreakup(doc, y, groups, intra, isUtgst) {
  if (!groups.length) return y;
  const margin = 36;
  const pageHeight = doc.page.height;
  const sgstLabel = isUtgst ? 'UTGST' : 'SGST';
  const estH = 28 + groups.length * 15;
  if (y + estH > pageHeight - 70) { doc.addPage(); y = 40; }

  doc.font('Helvetica-Bold').fontSize(7.5).fillColor(PALETTE.muted)
    .text('HSN / SAC TAX SUMMARY', margin, y);
  y += 11;

  const cols = intra
    ? [
        { label: 'HSN / SAC', w: 90, align: 'left' },
        { label: 'Taxable Value', w: 105, align: 'right' },
        { label: 'CGST', w: 108, align: 'right' },
        { label: sgstLabel, w: 108, align: 'right' },
        { label: 'Total Tax', w: 112, align: 'right' }
      ]
    : [
        { label: 'HSN / SAC', w: 110, align: 'left' },
        { label: 'Taxable Value', w: 145, align: 'right' },
        { label: 'IGST', w: 140, align: 'right' },
        { label: 'Total Tax', w: 128, align: 'right' }
      ];
  const totalW = cols.reduce((s, c) => s + c.w, 0);

  doc.rect(margin, y, totalW, 15).fill(PALETTE.surface);
  let x = margin;
  doc.font('Helvetica-Bold').fontSize(7).fillColor(PALETTE.muted);
  for (const c of cols) { doc.text(c.label, x + 4, y + 4, { width: c.w - 8, align: c.align }); x += c.w; }
  y += 15;

  for (const g of groups) {
    doc.moveTo(margin, y + 14).lineTo(margin + totalW, y + 14).lineWidth(0.4).strokeColor(PALETTE.line).stroke();
    const halfRate = r2(g.rate / 2);
    const cells = intra
      ? [g.hsn, inr(g.taxable), `${inr(g.cgst)} (${halfRate}%)`, `${inr(g.sgst)} (${halfRate}%)`, inr(g.totalTax)]
      : [g.hsn, inr(g.taxable), `${inr(g.igst)} (${g.rate}%)`, inr(g.totalTax)];
    x = margin;
    doc.font('Helvetica').fontSize(7.3).fillColor(PALETTE.ink);
    cells.forEach((v, idx) => { doc.text(v, x + 4, y + 3.5, { width: cols[idx].w - 8, align: cols[idx].align }); x += cols[idx].w; });
    y += 14;
  }

  return y + 10;
}

function drawTotalsSection(doc, y, totals, opts) {
  const margin = 36;
  const usableWidth = doc.page.width - margin * 2;
  const pageHeight = doc.page.height;
  const { intra, isUtgst, leftBlock } = opts;

  const rows = [
    ['Subtotal (Gross)', inr(totals.subtotal || 0)]
  ];
  if (Number(totals.discountTotal || 0) > 0) rows.push(['Discount', '-' + inr(totals.discountTotal)]);
  rows.push(['Taxable Value', inr(totals.taxable || 0)]);
  if (intra) {
    rows.push(['CGST', inr(totals.cgst || 0)]);
    rows.push([isUtgst ? 'UTGST' : 'SGST', inr(totals.sgst || 0)]);
  } else {
    rows.push(['IGST', inr(totals.igst || 0)]);
  }
  if (Number(totals.otherCharges || 0) > 0) rows.push(['Other Charges', inr(totals.otherCharges)]);
  if (Number(totals.roundOff || 0) !== 0) {
    const ro = Number(totals.roundOff);
    rows.push(['Round Off', (ro > 0 ? '+' : '') + inr(ro)]);
  }

  const boxH = rows.length * 14 + 34;
  if (y + Math.max(boxH, 100) > pageHeight - 75) { doc.addPage(); y = 40; }

  // Left: Amount in words + Bank/Commercial notes
  const leftW = 292;
  let ly = y;
  doc.roundedRect(margin, ly, leftW, 38, 4).lineWidth(0.6).fillAndStroke(PALETTE.goldBg, PALETTE.goldBorder);
  doc.font('Helvetica-Bold').fontSize(7).fillColor(PALETTE.gold)
    .text('AMOUNT IN WORDS (INR)', margin + 8, ly + 6, { width: leftW - 16 });
  doc.font('Helvetica-Bold').fontSize(8.2).fillColor(PALETTE.ink)
    .text(amountInWords(totals.grandTotal || 0), margin + 8, ly + 17, { width: leftW - 16 });
  ly = Math.max(ly + 44, doc.y + 10);

  if (leftBlock) ly = leftBlock(margin, ly, leftW);

  // Right: Totals card
  const rightX = margin + 306;
  const rightW = usableWidth - 306;
  doc.roundedRect(rightX, y, rightW, boxH, 4).lineWidth(0.75).fillAndStroke(PALETTE.white, PALETTE.line);
  let ry = y + 8;
  for (const [label, val] of rows) {
    doc.font('Helvetica').fontSize(8).fillColor(PALETTE.muted)
      .text(label, rightX + 10, ry, { width: 100 });
    doc.font('Helvetica-Bold').fontSize(8.2).fillColor(PALETTE.ink)
      .text(val, rightX + 108, ry, { width: rightW - 118, align: 'right' });
    ry += 14;
  }

  doc.rect(rightX, ry + 4, rightW, 24).fill(PALETTE.obsidian);
  doc.font('Helvetica-Bold').fontSize(9.5).fillColor(PALETTE.white)
    .text('GRAND TOTAL', rightX + 10, ry + 11, { width: 100 });
  doc.font('Helvetica-Bold').fontSize(10.5).fillColor(PALETTE.goldBg)
    .text(inr(totals.grandTotal || 0), rightX + 100, ry + 10.5, { width: rightW - 110, align: 'right' });

  return Math.max(ly, y + boxH) + 12;
}

/* ================================================================
 * QUOTATION PDF (Distinct Commercial Proposal — Never Tax Invoice)
 * ================================================================ */
function generateQuotationPdf(quotation, customer = {}, org = {}) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      margin: 36,
      bufferPages: true,
      info: {
        Title: `Quotation ${quotation.number || ''}`,
        Author: org.legalName || org.name || 'Tech Defenders',
        Subject: 'Commercial Quotation'
      }
    });
    const chunks = [];
    doc.on('data', c => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const posCode = quotation.placeOfSupply || customer.stateCode || org.stateCode;
    const intra = normStateCode(org.stateCode) === normStateCode(posCode);
    const isUtgst = intra && isUtWithoutLegislature(posCode);

    let y = drawCompanyHeader(doc, org, {
      title: 'QUOTATION',
      badgeTop: 'QUOTATION ONLY — NOT A TAX INVOICE',
      badgeBg: PALETTE.warnBg,
      badgeInk: PALETTE.warnInk,
      rows: [
        ['Quotation #', quotation.number || '-'],
        ['Issue Date', fmtDate(quotation.date)],
        ['Valid Until', fmtDate(quotation.validUntil)],
        ['Reference #', quotation.referenceNo || '—'],
        ['Prepared By', quotation.preparedBy || org.name || 'Sales Desk'],
        ['Place of Supply', stateLabel(posCode)]
      ]
    });

    const billAddr = formatAddress(customer.billingAddress) || formatAddress(customer.address) || '';
    y = drawTwoCards(doc, y, {
      heading: 'Prepared For (Customer)',
      title: customer.name || quotation.customerName || 'Valued Client',
      lines: [
        billAddr,
        customer.gstin ? `GSTIN: ${customer.gstin}` : 'GSTIN: Unregistered / Not Provided',
        customer.contactName ? `Attn: ${customer.contactName}` : '',
        [customer.phone, customer.email].filter(Boolean).join('  |  '),
        `Place of Supply: ${stateLabel(posCode)}`
      ]
    }, {
      heading: 'Commercial Overview',
      title: `Status: ${String(quotation.status || 'draft').toUpperCase()}`,
      lines: [
        `Tax Regime: ${intra ? (isUtgst ? 'Intra-State (CGST + UTGST)' : 'Intra-State (CGST + SGST)') : 'Inter-State (IGST)'}`,
        `Delivery Timeline: ${quotation.deliveryTimeline || 'As per agreed schedule'}`,
        `Payment Terms: ${quotation.paymentTerms || 'As mutually agreed'}`,
        `Warranty / Support: ${quotation.warrantyTerms || 'Standard OEM / Tech Defenders warranty'}`
      ]
    });

    y = drawItemsTable(doc, y, quotation.lines || [], { intra, isUtgst });

    const taxGroups = groupTaxByHsn(quotation.lines || [], intra);
    y = drawTaxBreakup(doc, y, taxGroups, intra, isUtgst);

    y = drawTotalsSection(doc, y, quotation.totals || {}, {
      intra,
      isUtgst,
      leftBlock: (x, ly, w) => {
        if (quotation.scopeOfWork) {
          doc.font('Helvetica-Bold').fontSize(7.8).fillColor(PALETTE.ink).text('SCOPE OF WORK', x, ly, { width: w });
          ly = doc.y + 2;
          doc.font('Helvetica').fontSize(7.8).fillColor(PALETTE.muted).text(clean(quotation.scopeOfWork, 900), x, ly, { width: w });
          ly = doc.y + 8;
        }
        if (quotation.milestones) {
          doc.font('Helvetica-Bold').fontSize(7.8).fillColor(PALETTE.ink).text('PROJECT MILESTONES', x, ly, { width: w });
          ly = doc.y + 2;
          doc.font('Helvetica').fontSize(7.8).fillColor(PALETTE.muted).text(clean(quotation.milestones, 600), x, ly, { width: w });
          ly = doc.y + 8;
        }
        return ly;
      }
    });

    if (doc.y > doc.page.height - 150) { doc.addPage(); y = 40; } else { y = Math.max(y, doc.y + 4); }

    const margin = 36;
    const usableWidth = doc.page.width - margin * 2;
    const extraBlocks = [
      ['Terms, Validity & Conditions', quotation.terms || quotation.notes || org.invoiceTerms || '1. Validity: Valid strictly until the date stated above.\n2. Taxes: GST as applicable at time of billing.\n3. This is a commercial quotation and not a tax invoice.'],
      quotation.exclusions ? ['Exclusions / Customer Responsibilities', quotation.exclusions] : null
    ].filter(Boolean);

    for (const [heading, text] of extraBlocks) {
      doc.font('Helvetica-Bold').fontSize(8).fillColor(PALETTE.ink).text(heading.toUpperCase(), margin, y, { width: usableWidth });
      y = doc.y + 2;
      doc.font('Helvetica').fontSize(7.7).fillColor(PALETTE.muted).text(clean(text, 1200), margin, y, { width: usableWidth });
      y = doc.y + 8;
    }

    if (y + 80 > doc.page.height - 50) { doc.addPage(); y = 46; }
    y += 8;
    const sigW = (usableWidth - 16) / 2;
    doc.roundedRect(margin, y, sigW, 74, 4).lineWidth(0.6).strokeColor(PALETTE.line).stroke();
    doc.font('Helvetica-Bold').fontSize(7.5).fillColor(PALETTE.muted)
      .text(`FOR ${clean((org.legalName || org.name || 'TECH DEFENDERS').toUpperCase(), 60)}`, margin + 10, y + 8, { width: sigW - 20 });
    doc.moveTo(margin + 10, y + 50).lineTo(margin + sigW - 10, y + 50).lineWidth(0.5).strokeColor(PALETTE.line).stroke();
    doc.font('Helvetica').fontSize(7.5).fillColor(PALETTE.soft)
      .text('Authorized Signatory & Date', margin + 10, y + 55, { width: sigW - 20 });

    const rx = margin + sigW + 16;
    doc.roundedRect(rx, y, sigW, 74, 4).lineWidth(0.6).strokeColor(PALETTE.line).stroke();
    doc.font('Helvetica-Bold').fontSize(7.5).fillColor(PALETTE.muted)
      .text('CUSTOMER ACCEPTANCE', rx + 10, y + 8, { width: sigW - 20 });
    doc.moveTo(rx + 10, y + 50).lineTo(rx + sigW - 10, y + 50).lineWidth(0.5).strokeColor(PALETTE.line).stroke();
    doc.font('Helvetica').fontSize(7.5).fillColor(PALETTE.soft)
      .text('Authorized Signature, Stamp & Date', rx + 10, y + 55, { width: sigW - 20 });

    finalizePages(doc, `${org.name || 'Tech Defenders'} · Quotation ${quotation.number || ''} · QUOTATION ONLY — NOT A TAX INVOICE`);
    doc.end();
  });
}

/* ================================================================
 * GST TAX INVOICE PDF (CBIC CGST Rule 46 & Rule 48 Compliant)
 * ================================================================ */
function generateInvoicePdf(invoice, customer = {}, org = {}, opts = {}) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      margin: 36,
      bufferPages: true,
      info: {
        Title: `Tax Invoice ${invoice.number || ''}`,
        Author: org.legalName || org.name || 'Tech Defenders',
        Subject: 'GST Tax Invoice'
      }
    });
    const chunks = [];
    doc.on('data', c => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const posCode = invoice.placeOfSupply || customer.stateCode || org.stateCode;
    const intra = normStateCode(org.stateCode) === normStateCode(posCode);
    const isUtgst = intra && isUtWithoutLegislature(posCode);
    const copyType = clean(opts.copyType || 'ORIGINAL FOR RECIPIENT', 40).toUpperCase();

    let y = drawCompanyHeader(doc, org, {
      title: 'TAX INVOICE',
      badgeTop: copyType,
      badgeBg: PALETTE.goldBg,
      badgeInk: PALETTE.gold,
      rows: [
        ['Invoice #', invoice.number || '-'],
        ['Invoice Date', fmtDate(invoice.date)],
        ['Due Date', fmtDate(invoice.dueDate)],
        ['Place of Supply', stateLabel(posCode)],
        ['Reverse Charge', invoice.reverseCharge ? 'Yes' : 'No'],
        ...(invoice.customerPo ? [['Customer PO', invoice.customerPo]] : [])
      ]
    });

    const billAddr = formatAddress(invoice.billingAddress) || formatAddress(customer.billingAddress) || formatAddress(customer.address) || 'Same as record';
    const shipAddr = formatAddress(invoice.shippingAddress) || formatAddress(customer.shippingAddress) || billAddr;
    const hasEway = Boolean(invoice.gstEwayBill?.ewbNo);
    const dispatchLines = [
      shipAddr,
      `Delivery State: ${stateLabel(posCode)}`,
      invoice.challanNo ? `Challan / LR #: ${invoice.challanNo}${invoice.challanDate ? ' (' + fmtDate(invoice.challanDate) + ')' : ''}` : '',
      invoice.transporter ? `Transporter: ${invoice.transporter}` : '',
      invoice.vehicleNo ? `Vehicle #: ${invoice.vehicleNo}` : '',
      hasEway ? `e-Way Bill #: ${invoice.gstEwayBill.ewbNo}` : ''
    ];

    y = drawTwoCards(doc, y, {
      heading: 'Details of Receiver (Billed To)',
      title: customer.legalName || customer.name || invoice.customerName || 'Customer',
      lines: [
        billAddr,
        customer.gstin ? `GSTIN / UIN: ${customer.gstin}` : 'GSTIN / UIN: Unregistered',
        `State & Code: ${stateLabel(customer.stateCode || posCode)}`,
        [customer.phone, customer.email].filter(Boolean).join('  |  ')
      ]
    }, {
      heading: 'Details of Consignee (Shipped To)',
      title: customer.legalName || customer.name || invoice.customerName || 'Customer',
      lines: dispatchLines
    });

    y = drawItemsTable(doc, y, invoice.lines || [], { intra, isUtgst });

    const taxGroups = groupTaxByHsn(invoice.lines || [], intra);
    y = drawTaxBreakup(doc, y, taxGroups, intra, isUtgst);

    y = drawTotalsSection(doc, y, invoice.totals || {}, {
      intra,
      isUtgst,
      leftBlock: (x, ly, w) => {
        // Bank & Authentic UPI section
        if (org.bankName || org.bankAccountNo || org.upiId) {
          doc.font('Helvetica-Bold').fontSize(7.8).fillColor(PALETTE.ink).text('BANK & PAYMENT DETAILS', x, ly, { width: w });
          ly = doc.y + 2;
          const qrBuf = dataUrlToBuffer(org.upiQrData);
          const bankTextW = qrBuf ? w - 62 : w;
          doc.font('Helvetica').fontSize(7.6).fillColor(PALETTE.muted);
          const bankLines = [
            org.bankName ? `Bank: ${org.bankName}` : '',
            org.bankAccountNo ? `A/c No: ${org.bankAccountNo}` : '',
            org.bankIfsc ? `IFSC: ${org.bankIfsc}` : '',
            org.upiId ? `UPI ID: ${org.upiId}` : ''
          ].filter(Boolean).join('\n');
          doc.text(bankLines, x, ly, { width: bankTextW });
          if (qrBuf) {
            try { doc.image(qrBuf, x + w - 54, ly - 2, { fit: [52, 52] }); } catch (_) {}
          }
          ly = Math.max(doc.y + 8, qrBuf ? ly + 56 : doc.y + 8);
        }
        // Authentic IRN / E-Invoice details ONLY if present in genuine integration field
        if (invoice.gstEinvoice?.irn) {
          doc.roundedRect(x, ly, w, 46, 3).lineWidth(0.6).fillAndStroke(PALETTE.surface, PALETTE.line);
          doc.font('Helvetica-Bold').fontSize(7).fillColor(PALETTE.ink).text('E-INVOICE (IRP VERIFIED)', x + 6, ly + 5, { width: w - 12 });
          doc.font('Helvetica').fontSize(6.8).fillColor(PALETTE.muted)
            .text(`IRN: ${clean(invoice.gstEinvoice.irn, 72)}\nAck #: ${clean(invoice.gstEinvoice.ackNo || '-', 32)}  |  Ack Date: ${clean(invoice.gstEinvoice.ackDate || '-', 24)}`, x + 6, ly + 15, { width: w - 12 });
          ly += 52;
        }
        return ly;
      }
    });

    const margin = 36;
    const usableWidth = doc.page.width - margin * 2;
    if (Math.max(y, doc.y) + 95 > doc.page.height - 50) { doc.addPage(); y = 42; } else { y = Math.max(y, doc.y + 4); }

    const termsText = invoice.notes || org.invoiceTerms || '1. Goods once sold will not be taken back.\n2. Subject to jurisdiction of supplier state courts.';
    doc.font('Helvetica-Bold').fontSize(7.6).fillColor(PALETTE.ink).text('TERMS, CONDITIONS & DECLARATION', margin, y, { width: usableWidth - 195 });
    const ty = doc.y + 2;
    doc.font('Helvetica').fontSize(7.4).fillColor(PALETTE.muted)
      .text(clean(termsText + '\nDeclaration: We declare that this invoice shows the actual price of the goods/services described and that all particulars are true and correct.', 900), margin, ty, { width: usableWidth - 195 });

    const sigX = margin + usableWidth - 180;
    doc.roundedRect(sigX, y, 180, 70, 4).lineWidth(0.6).strokeColor(PALETTE.line).stroke();
    doc.font('Helvetica-Bold').fontSize(7.4).fillColor(PALETTE.ink)
      .text(`For ${clean(org.legalName || org.name || 'Tech Defenders', 40)}`, sigX + 8, y + 7, { width: 164, align: 'center' });
    doc.moveTo(sigX + 12, y + 48).lineTo(sigX + 168, y + 48).lineWidth(0.5).strokeColor(PALETTE.line).stroke();
    doc.font('Helvetica').fontSize(7).fillColor(PALETTE.soft)
      .text(invoice.gstEinvoice?.irn ? 'Digitally Signed (e-Invoice)' : 'Authorised Signatory', sigX + 8, y + 53, { width: 164, align: 'center' });

    finalizePages(doc, `${org.legalName || org.name || 'Tech Defenders'} · Tax Invoice ${invoice.number || ''} · Generated under CGST Rule 46`);
    doc.end();
  });
}

module.exports = { generateQuotationPdf, generateInvoicePdf, groupTaxByHsn };
