'use strict';
/**
 * TECH DEFENDERS ONE — Universal attachments + product hub tests.
 * Isolated DATA_DIR. Covers: PDF/image/spreadsheet multi-upload, preview,
 * download, replace, delete, invalid + spoofed + oversized rejection,
 * unauthenticated + cross-organization denial, persistence after re-list,
 * Document Center, legacy sales-document hardening, global search,
 * notifications + preferences, saved views, timeline, reminders,
 * VAPT workflow, hosting register and CSV export permissions.
 */
process.env.DATA_DIR = require('fs').mkdtempSync(require('path').join(require('os').tmpdir(), 'tdos-attach-'));
process.env.AUTO_SEED = 'true';
process.env.JWT_SECRET = 'attachments-test-only-secret-that-is-longer-than-32-characters';
process.env.NODE_ENV = 'test';
process.env.ALLOW_DEV_RESET_TOKEN = 'false';
process.env.AUTH_TEST_OTP_DELIVERY = 'capture';
process.env.INITIAL_SUPERADMIN_PASSWORD = 'TestSuperAdmin@123';
process.env.INITIAL_STAFF_PASSWORD = 'TestStaffAccount@123';
process.env.ATTACHMENT_MAX_MB = '1'; // effective cap = min(1, storage default 10) = 1MB for the oversized check
const http = require('http');
const fs = require('fs');
const store = require('./db/store');
const app = require('./server');
let BASE = '';
const server = app.listen(0, '127.0.0.1');

let passed = 0, failed = 0;
const check = (name, cond, extra) => {
  if (cond) { passed++; console.log(`  PASS  ${name}`); }
  else { failed++; console.log(`  FAIL  ${name}${extra !== undefined ? ' :: ' + JSON.stringify(extra).slice(0, 500) : ''}`); }
};

function raw(method, path, { cookie, body, contentType } = {}) {
  return new Promise((resolve, reject) => {
    const data = body == null ? null : (Buffer.isBuffer(body) ? body : Buffer.from(JSON.stringify(body)));
    const headers = {};
    if (cookie) headers.cookie = cookie;
    if (data) { headers['content-type'] = contentType || 'application/json'; headers['content-length'] = data.length; }
    const req = http.request(BASE + path, { method, headers }, res => {
      const chunks = [];
      res.on('data', c => chunks.push(c));
      res.on('end', () => {
        const buf = Buffer.concat(chunks);
        let json = null;
        try { json = JSON.parse(buf.toString('utf8')); } catch (_) {}
        resolve({ status: res.statusCode, headers: res.headers, body: buf, json });
      });
    });
    req.on('error', reject);
    if (data) req.write(data);
    req.end();
  });
}
const api = (method, path, body, cookie) => raw(method, path, { cookie, body });
function cookieOf(res) {
  const set = res.headers['set-cookie'];
  if (!set) return null;
  const list = Array.isArray(set) ? set : [set];
  const c = list.map(x => x.split(';')[0]).filter(x => x.startsWith('td_token='));
  return c.length ? c.join('; ') : list[0].split(';')[0];
}
function multipart(fields, files) {
  const boundary = '----tdtest' + Date.now() + Math.random().toString(16).slice(2);
  const parts = [];
  for (const [name, value] of Object.entries(fields)) {
    parts.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`));
  }
  for (const file of files) {
    parts.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="files"; filename="${file.name}"\r\nContent-Type: ${file.type || 'application/octet-stream'}\r\n\r\n`));
    parts.push(file.buffer);
    parts.push(Buffer.from('\r\n'));
  }
  parts.push(Buffer.from(`--${boundary}--\r\n`));
  return { body: Buffer.concat(parts), contentType: `multipart/form-data; boundary=${boundary}` };
}
const upload = (cookie, fields, files) => {
  const mp = multipart(fields, files);
  return raw('POST', '/api/attachments/upload', { cookie, body: mp.body, contentType: mp.contentType });
};
const bf = (name, buffer) => ({ name, buffer, type: 'application/octet-stream' });

const pdfBytes = label => Buffer.from(`%PDF-1.4\n1 0 obj\n<< /Title (${label}) >>\nendobj\n%%EOF\n`);
const pngBytes = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from('IHDR-fake-png-payload')]);
const xlsxBytes = Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.from('fake-xlsx-zip-payload')]);
const zipBytes = Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.from('fake-zip-payload')]);
const exeBytes = Buffer.concat([Buffer.from([0x4d, 0x5a, 0x90, 0x00]), Buffer.from('MZ-fake-executable')]);
const csvBytes = Buffer.from('name,amount\nAcme,100\n');

async function registerWorkspace(email, company) {
  // Public signup is disabled by policy; provision the second tenant directly inside the isolated test store.
  const org = store.insert('organizations', {
    name: company, legalName: company, gstin: '', pan: '', email: email.toLowerCase(), phone: '',
    address: { line1: '', city: '', state: '', pincode: '' }, stateCode: '24', currency: 'INR',
    financialYearStart: '2026-04-01', timezone: 'Asia/Kolkata', taxMode: 'exclusive'
  });
  store.insert('users', {
    orgId: org.id, name: 'Org Two Owner', email: email.toLowerCase(), role: 'admin',
    passwordHash: require('bcryptjs').hashSync('Str0ng@Pass123', 10), phone: '', active: true,
    tokenVersion: 0, mustChangePassword: false, moduleAccess: {}, dashboardWidgets: {}
  });
  const done = await api('POST', '/api/auth/login', { email, password: 'Str0ng@Pass123' });
  return { res: done, cookie: cookieOf(done), user: done.json && done.json.user };
}

(async () => {
  try {
    await new Promise(r => server.once('listening', r));
    BASE = `http://127.0.0.1:${server.address().port}`;
    await new Promise(r => setTimeout(r, 300));
    console.log('\n== Universal attachments (mandatory upload tests) ==');
    const login = await api('POST', '/api/auth/login', { email: 'admin@techdefenders.in', password: 'TestStaffAccount@123' });
    check('admin login', login.status === 200, login.json);
    const admin = cookieOf(login);
    const adminUser = login.json.user;

    const org2 = await registerWorkspace('owner2@attachments.test', 'Org Two Attachments');
    check('second organization owner registered', org2.res.status === 200 && org2.cookie, org2.res.json);
    const org2Cookie = org2.cookie;

    const viewerRes = await api('POST', '/api/admin/users', { name: 'Viewer Veer', email: 'viewer@attachments.test', role: 'viewer' }, admin);
    check('viewer user created', viewerRes.status === 200 && viewerRes.json.user?.role === 'viewer', viewerRes.json);
    const viewerId = viewerRes.json.user.id;
    await api('PATCH', `/api/admin/users/${viewerId}/password`, { newPassword: 'View3r@Pass123', mustChangePassword: false }, admin);
    const viewerLogin = await api('POST', '/api/auth/login', { email: 'viewer@attachments.test', password: 'View3r@Pass123' });
    const viewerCookie = cookieOf(viewerLogin);
    check('viewer login', viewerLogin.status === 200 && viewerCookie, viewerLogin.json);

    const custRes = await api('POST', '/api/crm/customers', { name: 'Attachment Customer', contactPerson: 'Asha', email: 'asha@example.com', stateCode: '24' }, admin);
    check('customer created', custRes.status === 200 && custRes.json.customer?.id, custRes.json);
    const customerId = custRes.json.customer.id;

    /* 1. PDF upload */
    let r = await upload(admin, { module: 'crm-customer', recordId: customerId }, [bf('agreement.pdf', pdfBytes('Agreement v1'))]);
    check('upload one PDF', r.status === 201 && r.json.results?.[0]?.ok === true, r.json);
    const pdfAtt = r.json.results[0].attachment;
    check('attachment metadata hides storage key', pdfAtt && !pdfAtt.storageKey && pdfAtt.ext === 'pdf' && pdfAtt.mimeType === 'application/pdf', pdfAtt);
    check('scan status is honest (not_configured, never fake-scanned)', pdfAtt.scanStatus === 'not_configured', pdfAtt.scanStatus);

    /* 2. Multiple files: image + spreadsheet + csv */
    r = await upload(admin, { module: 'crm-customer', recordId: customerId }, [
      bf('site-photo.png', pngBytes), bf('price-list.xlsx', xlsxBytes), bf('ledger.csv', csvBytes)
    ]);
    check('upload multiple files (image, spreadsheet, csv)', r.status === 201 && r.json.uploaded === 3, r.json);

    /* 3. Persistence across re-list (simulated refresh) */
    r = await api('GET', `/api/attachments/record/crm-customer/${customerId}`, null, admin);
    check('attachments persist after refresh', r.status === 200 && r.json.attachments.length === 4, r.json);

    /* 4. Preview (inline) */
    r = await raw('GET', `/api/attachments/${pdfAtt.id}/download?inline=1`, { cookie: admin });
    check('preview PDF inline', r.status === 200 && String(r.headers['content-type']).includes('application/pdf') && String(r.headers['content-disposition']).startsWith('inline') && r.body.subarray(0, 5).toString() === '%PDF-', { status: r.status, headers: r.headers });

    /* 5. Download (attachment disposition) */
    r = await raw('GET', `/api/attachments/${pdfAtt.id}/download`, { cookie: admin });
    check('download attachment', r.status === 200 && String(r.headers['content-disposition']).startsWith('attachment') && String(r.headers['x-content-type-options']) === 'nosniff', { status: r.status });

    /* 6. Replace */
    r = await raw('POST', `/api/attachments/${pdfAtt.id}/replace`, Object.assign({ cookie: admin }, (() => {
      const boundary = '----tdrep' + Date.now();
      const body = Buffer.concat([
        Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="agreement-v2.pdf"\r\nContent-Type: application/pdf\r\n\r\n`),
        pdfBytes('Agreement v2'), Buffer.from(`\r\n--${boundary}--\r\n`)
      ]);
      return { body, contentType: `multipart/form-data; boundary=${boundary}` };
    })()));
    check('replace attachment increments version', r.status === 200 && r.json.attachment.version === 2 && r.json.attachment.originalName === 'agreement-v2.pdf', r.json);
    const dl = await raw('GET', `/api/attachments/${pdfAtt.id}/download`, { cookie: admin });
    check('replaced content is served', dl.body.toString().includes('Agreement v2'));

    /* 7. Invalid executable + spoofed PDF + double extension */
    r = await upload(admin, { module: 'crm-customer', recordId: customerId }, [bf('payload.exe', exeBytes)]);
    check('reject executable upload', r.status === 400 && r.json.results?.[0]?.ok === false, r.json);
    r = await upload(admin, { module: 'crm-customer', recordId: customerId }, [bf('fake.pdf', exeBytes)]);
    check('reject spoofed PDF (signature mismatch)', r.status === 400 && r.json.results?.[0]?.ok === false, r.json);
    r = await upload(admin, { module: 'crm-customer', recordId: customerId }, [bf('statement.pdf.exe', exeBytes)]);
    check('reject double-extension trick', r.status === 400 && r.json.results?.[0]?.ok === false, r.json);

    /* 8. Oversized (cap is 1MB in this test env) */
    const bigPdf = Buffer.concat([pdfBytes('Big'), Buffer.alloc(1200 * 1024, 65)]);
    r = await upload(admin, { module: 'crm-customer', recordId: customerId }, [bf('big.pdf', bigPdf)]);
    check('reject oversized file', r.status === 400 && r.json.results?.[0]?.ok === false && /MB|limit/i.test(r.json.results[0].error || ''), r.json);

    /* 9. ZIP only where allowed */
    r = await upload(admin, { module: 'crm-customer', recordId: customerId }, [bf('bundle.zip', zipBytes)]);
    check('reject ZIP on customer module', r.status === 400 && r.json.results?.[0]?.ok === false, r.json);
    const projRes = await api('POST', '/api/p0/projects', { name: 'Attach Project', customerId }, admin);
    check('project created', projRes.status === 201, projRes.json);
    r = await upload(admin, { module: 'project', recordId: projRes.json.project.id }, [bf('deliverables.zip', zipBytes)]);
    check('allow ZIP on project module', r.status === 201 && r.json.results?.[0]?.ok === true, r.json);

    /* 10. Unauthenticated download */
    r = await raw('GET', `/api/attachments/${pdfAtt.id}/download`, {});
    check('unauthenticated download denied', r.status === 401, r.status);

    /* 11. Cross-organization denial (download + upload to foreign record) */
    r = await raw('GET', `/api/attachments/${pdfAtt.id}/download`, { cookie: org2Cookie });
    check('cross-organization download denied', r.status === 404, r.status);
    r = await upload(org2Cookie, { module: 'crm-customer', recordId: customerId }, [bf('foreign.pdf', pdfBytes('Foreign'))]);
    check('cross-organization upload to foreign record denied', [400, 403, 404].includes(r.status) && !r.json.results?.[0]?.ok, r.json);

    /* 12. Permission: viewer can download, cannot upload */
    r = await raw('GET', `/api/attachments/${pdfAtt.id}/download`, { cookie: viewerCookie });
    check('viewer (crm view) can download own-org attachment', r.status === 200, r.status);
    r = await upload(viewerCookie, { module: 'crm-customer', recordId: customerId }, [bf('viewer.pdf', pdfBytes('Viewer'))]);
    check('viewer cannot upload (403)', r.status === 403, r.json);

    /* 13. Remove */
    const listNow = await api('GET', `/api/attachments/record/crm-customer/${customerId}`, null, admin);
    const removable = listNow.json.attachments.find(a => a.safeName === 'ledger.csv');
    r = await api('DELETE', `/api/attachments/${removable.id}`, null, admin);
    check('remove attachment', r.status === 200, r.json);
    r = await api('GET', `/api/attachments/${removable.id}`, null, admin);
    check('removed attachment is gone', r.status === 404, r.status);

    console.log('\n== Document Center ==');
    r = await api('GET', '/api/attachments?module=crm-customer&q=agreement', null, admin);
    check('document center filters by module + filename', r.status === 200 && r.json.attachments.length >= 1 && r.json.attachments.every(a => a.module === 'crm-customer'), r.json?.attachments?.length);
    check('document center storage summary present', r.json.storage && r.json.storage.bytes > 0 && r.json.storage.scanStatus === 'not_configured', r.json.storage);
    r = await api('GET', '/api/attachments', null, org2Cookie);
    check('document center is tenant-isolated', r.status === 200 && r.json.attachments.every(a => !a.originalName?.includes('agreement')), r.json.attachments?.length);

    console.log('\n== Legacy sales documents hardening ==');
    const quoteRes = await api('POST', '/api/sales/quotations', { customerId, date: '2026-12-11', lines: [{ name: 'Widget', qty: 1, rate: 100, gstRate: 18 }] }, admin);
    check('quotation created for legacy doc test', quoteRes.status === 200 || quoteRes.status === 201, quoteRes.json);
    const quotationId = quoteRes.json.quotation.id;
    const exeData = 'data:application/octet-stream;base64,' + exeBytes.toString('base64');
    r = await api('POST', '/api/sales/documents', { entityType: 'quotation', entityId: quotationId, title: 'evil.exe', contentData: exeData }, admin);
    check('legacy sales doc: executable rejected', r.status === 400, r.json);
    const pdfData = 'data:application/pdf;base64,' + pdfBytes('Legacy').toString('base64');
    r = await api('POST', '/api/sales/documents', { entityType: 'quotation', entityId: quotationId, title: 'legacy-spec.pdf', contentData: pdfData }, admin);
    check('legacy sales doc: valid PDF accepted', r.status === 200 && r.json.document?.ext === 'pdf', r.json);
    const legacyId = r.json.document.id;
    r = await raw('GET', `/api/sales/documents/${legacyId}/download`, { cookie: admin });
    check('legacy sales doc: secure download', r.status === 200 && String(r.headers['x-content-type-options']) === 'nosniff' && !String(r.headers['content-disposition']).includes('inline; filename="evil'), r.headers);
    r = await api('POST', '/api/sales/documents', { entityType: 'quotation', entityId: 'nonexistent-id', title: 'x.pdf', contentData: pdfData }, admin);
    check('legacy sales doc: unknown entity rejected', r.status === 404, r.json);

    console.log('\n== Hub: search, notifications, timeline, views, export ==');
    const taskRes = await api('POST', '/api/crm/tasks', { title: 'Call Attachment Customer about renewal', assignee: viewerId, priority: 'high' }, admin);
    check('task created and assigned to viewer', taskRes.status === 200 && taskRes.json.task?.assignee === viewerId, taskRes.json);
    r = await api('GET', '/api/dashboard/search?q=Attachment%20Customer', null, admin);
    check('global search finds customer', r.status === 200 && r.json.results.some(x => x.type === 'Customer' && x.id === customerId), r.json.results?.map(x => x.type));
    r = await api('GET', '/api/dashboard/search?q=agreement-v2', null, admin);
    check('global search finds documents', r.json.results.some(x => x.type === 'Document'), r.json.results);
    r = await api('GET', '/api/dashboard/search?q=renewal', null, viewerCookie);
    check('global search finds tasks (permission-aware)', (r.json.results || []).some(x => x.type === 'Task'), r.json.results);

    await api('POST', '/api/hub/search/recent', { q: 'Attachment Customer' }, admin);
    r = await api('GET', '/api/hub/search/recent', null, admin);
    check('recent searches stored per user', r.json.recent.includes('Attachment Customer'), r.json);

    r = await api('GET', '/api/dashboard/notifications?limit=100', null, viewerCookie);
    const taskNotif = r.json.notifications.find(n => n.category === 'taskAssigned');
    check('assignment notification delivered to viewer', Boolean(taskNotif), r.json.notifications?.map(n => n.category));
    if (taskNotif) {
      const marked = await api('POST', `/api/dashboard/notifications/${taskNotif.id}/read`, {}, viewerCookie);
      check('mark single notification read', marked.status === 200, marked.json);
    }
    const beforeCount = (await api('GET', '/api/dashboard/notifications?limit=100', null, viewerCookie)).json.notifications.filter(n => n.category === 'taskAssigned').length;
    await api('PATCH', '/api/dashboard/notifications/preferences', { taskAssigned: false }, viewerCookie);
    await api('POST', '/api/crm/tasks', { title: 'Second assigned task for prefs', assignee: viewerId }, admin);
    const afterCount = (await api('GET', '/api/dashboard/notifications?limit=100', null, viewerCookie)).json.notifications.filter(n => n.category === 'taskAssigned').length;
    check('disabled notification preference suppresses events', afterCount === 0, { beforeCount, afterCount });
    await api('PATCH', '/api/dashboard/notifications/preferences', { taskAssigned: true }, viewerCookie);
    const restoredCount = (await api('GET', '/api/dashboard/notifications?limit=100', null, viewerCookie)).json.notifications.filter(n => n.category === 'taskAssigned').length;
    check('no notification was created while preference was disabled', restoredCount === beforeCount, { beforeCount, restoredCount });

    r = await api('GET', `/api/hub/timeline?module=crm-customer&recordId=${customerId}`, null, admin);
    check('timeline includes document events', r.status === 200 && r.json.timeline.some(i => i.kind === 'document'), r.json.timeline?.slice(0, 3));

    r = await api('POST', '/api/hub/views', { module: 'crm/leads', name: 'Open leads test view', config: { status: 'new' } }, admin);
    check('saved view created', r.status === 201, r.json);
    const viewId = r.json.view.id;
    r = await api('GET', '/api/hub/views?module=crm/leads', null, admin);
    check('saved view listed for owner', r.json.views.some(v => v.id === viewId), r.json);
    r = await api('DELETE', `/api/hub/views/${viewId}`, null, admin);
    check('saved view deleted', r.status === 200, r.json);

    r = await api('POST', '/api/hub/reminders/run', {}, admin);
    check('reminder runner executes', r.status === 200 && typeof r.json.result.created === 'number', r.json);

    r = await raw('GET', '/api/hub/export/customers.csv', { cookie: admin });
    check('CSV export for authorized user', r.status === 200 && r.body.toString().includes('Attachment Customer'), { status: r.status });
    r = await raw('GET', '/api/hub/export/customers.csv', { cookie: viewerCookie });
    check('CSV export denied without export/edit permission', r.status === 403, r.status);

    console.log('\n== VAPT + Hosting ==');
    r = await api('POST', '/api/vapt/assessments', { name: 'Attachment Test VAPT', type: 'VAPT', customerId }, admin);
    check('VAPT assessment created', r.status === 201, r.json);
    const assessmentId = r.json.assessment.id;
    r = await api('POST', `/api/vapt/assessments/${assessmentId}/findings`, { title: 'SQL injection in login', severity: 'critical', affectedAsset: 'https://example.test/login' }, admin);
    check('critical finding recorded', r.status === 201 && r.json.finding.severity === 'critical', r.json);
    const findingId = r.json.finding.id;
    r = await api('GET', '/api/vapt/summary', null, admin);
    check('VAPT summary counts critical open', r.json.criticalOpen >= 1, r.json);
    r = await api('PATCH', `/api/vapt/findings/${findingId}`, { status: 'remediating' }, admin);
    check('finding lifecycle transitions', r.status === 200 && r.json.finding.status === 'remediating' && r.json.finding.history.length >= 2, r.json.finding);
    r = await upload(admin, { module: 'vapt-finding', recordId: findingId }, [bf('evidence.zip', zipBytes)]);
    check('finding evidence ZIP upload allowed', r.status === 201 && r.json.results?.[0]?.ok === true, r.json);

    const soon = new Date(Date.now() + 10 * 86400000).toISOString().slice(0, 10);
    r = await api('POST', '/api/hosting', { name: 'attachments-test.example.com', type: 'domain', expiryDate: soon, provider: 'Test Registrar' }, admin);
    check('hosting record created', r.status === 201, r.json);
    r = await api('GET', '/api/hosting', null, admin);
    check('expiry within 30d flagged', r.json.records.some(x => x.name.includes('attachments-test') && x.expiringSoon), r.json.records?.filter(x => x.expiringSoon).map(x => x.name));
    r = await api('GET', '/api/hosting', null, viewerCookie);
    check('hosting register denied for viewer', r.status === 403, r.status);

    console.log('\n== Regression spot checks ==');
    r = await api('GET', '/api/dashboard/summary?period=year', null, admin);
    check('dashboard summary with period filter', r.status === 200 && r.json.extra?.period?.kind === 'year' && Array.isArray(r.json.extra?.recentDocuments), r.json.extra?.period);
    r = await api('GET', '/api/attachments/record/crm-customer/' + customerId, null, null);
    check('unauthenticated attachment list blocked', r.status === 401, r.status);
    r = await api('GET', '/api/crm/customers', null, admin);
    check('existing CRM still works', r.status === 200 && r.json.customers.length >= 1, r.status);
  } catch (error) {
    failed++;
    console.error('FATAL', error);
  } finally {
    console.log(`\n=== Results: ${passed} passed, ${failed} failed ===`);
    try { fs.rmSync(process.env.DATA_DIR, { recursive: true, force: true }); } catch (_) {}
    process.exit(failed ? 1 : 0);
  }
})();
