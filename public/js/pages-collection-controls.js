'use strict';
window.Pages = window.Pages || {};
const collectionMoney = value => Core.money(Number(value) || 0);
Pages.collectionCustomer = async id => {
  const data = await Core.get('/collections/customers/' + id);
  Pages._collectionData = data;
  const invoices = data.invoices || [];
  document.getElementById('content').innerHTML = `${Core.pageHead(Core.esc(data.customer.name), 'Collection account, credit position and communication history', '<button class="btn btn-outline" onclick="location.hash=\'#/sales/collections\'">Back to collections</button>')}
    <div class="stats-grid" style="margin-bottom:18px">${Core.kpi('Outstanding', collectionMoney(data.outstanding), '')}${Core.kpi('Overdue', collectionMoney(data.overdueAmount), data.overdueCount + ' invoice(s)')}${Core.kpi('Credit limit', data.creditLimit ? collectionMoney(data.creditLimit) : 'Not set', data.creditExceeded ? 'Limit exceeded' : 'Available control')}${Core.kpi('Risk rating', String(data.riskRating || 'low').toUpperCase(), data.maxOverdueDays ? data.maxOverdueDays + ' days oldest overdue' : 'No aged overdue')}</div>
    ${data.creditExceeded || data.overdueCount ? `<div class="manual-entry-callout invoice-callout"><b>Collection attention needed</b><span>${data.creditExceeded ? 'Outstanding is above the configured credit limit. ' : ''}${data.overdueCount ? `${data.overdueCount} invoice(s) are overdue.` : ''}</span></div>` : ''}
    ${Core.can('sales','edit') ? `<div class="collection-followup"><label class="field"><span>Collection owner</span><select id="collection-owner"><option value="">Unassigned</option>${(data.users||[]).map(u=>`<option value="${Core.esc(u.id)}" ${u.id===data.customer.collectionOwnerId?'selected':''}>${Core.esc(u.name)} · ${Core.esc(u.role)}</option>`).join('')}</select></label><label class="field"><span>Next collection date</span><input id="collection-date" type="date" value="${Core.esc(data.customer.nextCollectionDate||'')}"></label><button class="btn btn-gold" onclick="Pages.saveCollectionFollowUp('${Core.esc(data.customer.id)}')">Save follow-up</button></div>` : ''}
    <div class="card card-pad" style="margin-top:18px"><h3>Open invoices</h3>${Core.table([{label:'Invoice',key:'number'},{label:'Due date',render:r=>Core.fmtDate(r.dueDate)},{label:'Due',render:r=>collectionMoney((Number(r.totals?.grandTotal)||0)-(Number(r.paidAmount)||0))},{label:'Status',render:r=>Core.badge(r.status)},{label:'Action',render:r=>Core.can('sales','edit')?`<span class="collection-actions"><button class="btn btn-gold btn-sm" onclick="Pages.sendCollectionReminder('${Core.esc(r.id)}','whatsapp')">WhatsApp</button><button class="btn btn-outline btn-sm" onclick="Pages.sendCollectionReminder('${Core.esc(r.id)}','email')">Email</button></span>`:'-'}], invoices,{emptyTitle:'No open invoices',emptyText:'This customer has no outstanding invoices.'})}</div>
    <div class="card card-pad" style="margin-top:18px"><h3>Communication history</h3>${Core.table([{label:'When',render:r=>r.createdAt ? new Date(r.createdAt).toLocaleString() : '-'},{label:'Channel',render:r=>Core.badge(r.channel)},{label:'Type',key:'messageType'},{label:'Status',render:r=>Core.badge(r.status)},{label:'Invoice',render:r=>invoices.find(i=>i.id===r.relatedInvoiceId)?.number || '-'}],data.history,{emptyTitle:'No collection messages yet',emptyText:'Use Send reminder to create a logged WhatsApp-ready reminder.'})}</div>`;
};
Core.route('sales/collections', async () => {
  const data = await Core.get('/collections/customers');
  const today=new Date().toISOString().slice(0,10), high=data.customers.filter(r=>r.riskRating==='high').length, due=data.customers.filter(r=>r.nextCollectionDate&&r.nextCollectionDate<=today).length;
  document.getElementById('content').innerHTML = `${Core.pageHead('Collections Centre', 'Prioritize overdue receivables, credit exposure and payment follow-up')}<div class="grid-kpi">${Core.kpi('Credit risk',high,'high-risk customers','k-danger')}${Core.kpi('Collections due today',due,'scheduled follow-ups',due?'k-gold':'')}${Core.kpi('Total outstanding',collectionMoney(data.customers.reduce((s,r)=>s+r.outstanding,0)),'open receivables')}</div>${Core.table([{label:'Customer',key:'name'},{label:'Outstanding',render:r=>collectionMoney(r.outstanding)},{label:'Overdue',render:r=>r.overdueCount ? collectionMoney(r.overdueAmount) : '-'},{label:'Next follow-up',render:r=>r.nextCollectionDate?Core.fmtDate(r.nextCollectionDate):'-'},{label:'Risk',render:r=>Core.badge(r.riskRating||'low')},{label:'',render:r=>`<button class="btn btn-outline btn-sm" onclick="Pages.collectionCustomer('${Core.esc(r.id)}')">Open</button>`}], data.customers,{emptyTitle:'No receivables to follow up',emptyText:'Open invoices will appear here automatically.'})}`;
});
Pages.saveCollectionFollowUp=async id=>{try{await Core.patch('/collections/customers/'+id+'/follow-up',{collectionOwnerId:document.getElementById('collection-owner').value,nextCollectionDate:document.getElementById('collection-date').value});toast('Follow-up saved','Collection responsibility and date updated','success');Pages.collectionCustomer(id);}catch(error){toast('Not saved',error.message,'error');}};
Pages.sendCollectionReminder = async (invoiceId,channel='whatsapp') => {
  if (channel === 'whatsapp' && Core.WhatsAppShare) {
    return Core.WhatsAppShare.open({ entity: 'invoice', id: invoiceId });
  }
  const data = Pages._collectionData; const invoice = (data?.invoices || []).find(row => row.id === invoiceId); if (!invoice) return;
  const result = await Core.post('/collections/reminders', { invoiceId, channel });
  window.open(result.url, '_blank', 'noopener,noreferrer');
  toast('Email opened', 'Review the message and press Send. The reminder was logged.', 'success');
  Pages.collectionCustomer(data.customer.id);
};
