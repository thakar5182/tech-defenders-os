'use strict';
/**
 * Document Center E2E test against a REAL spawned `node server.js` process
 * with an isolated temporary DATA_DIR (real user data is never touched).
 * Reproduces the reported bug path (frontend -> GET /api/attachments) and
 * verifies upload/list/persist/preview/download/search/filter/delete,
 * unauthenticated + cross-organization denial, and legacy CRM documents.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { spawn } = require('child_process');

const PORT = 4191;
const BASE = `http://127.0.0.1:${PORT}`;
const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'tdos-doccenter-'));

let passed = 0, failed = 0;
const check = (name, cond, extra) => {
  if (cond) { passed++; console.log(`  PASS  ${name}`); }
  else { failed++; console.log(`  FAIL  ${name}${extra !== undefined ? ' :: ' + JSON.stringify(extra).slice(0, 400) : ''}`); }
};

function raw(method, urlPath, { cookie, body, contentType } = {}) {
  return new Promise((resolve, reject) => {
    const data = body == null ? null : (Buffer.isBuffer(body) ? body : Buffer.from(JSON.stringify(body)));
    const headers = {};
    if (cookie) headers.cookie = cookie;
    if (data) { headers['content-type'] = contentType || 'application/json'; headers['content-length'] = data.length; }
    const req = http.request(BASE + urlPath, { method, headers }, res => {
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
const api = (method, p, body, cookie) => raw(method, p, { cookie, body });
const cookieOf = res => {
  const set = res.headers['set-cookie'];
  if (!set) return null;
  const list = Array.isArray(set) ? set : [set];
  const c = list.map(x => x.split(';')[0]).filter(x => x.startsWith('td_token='));
  return c.length ? c.join('; ') : list[0].split(';')[0];
};
function multipartFile(field, name, buffer, type = 'application/pdf') {
  const boundary = '----tde2e' + Date.now();
  const body = Buffer.concat([
    Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${field}"; filename="${name}"\r\nContent-Type: ${type}\r\n\r\n`),
    buffer, Buffer.from(`\r\n--${boundary}--\r\n`)
  ]);
  return { body, contentType: `multipart/form-data; boundary=${boundary}` };
}
function multipartUpload(fields, files) {
  const boundary = '----tde2e' + Date.now();
  const parts = [];
  for (const [k, v] of Object.entries(fields)) parts.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`));
  for (const f of files) {
    parts.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="files"; filename="${f.name}"\r\nContent-Type: application/octet-stream\r\n\r\n`));
    parts.push(f.buffer); parts.push(Buffer.from('\r\n'));
  }
  parts.push(Buffer.from(`--${boundary}--\r\n`));
  return { body: Buffer.concat(parts), contentType: `multipart/form-data; boundary=${boundary}` };
}
const pdf = label => Buffer.from(`%PDF-1.4\n1 0 obj\n<< /Title (${label}) >>\nendobj\n%%EOF\n`);

async function waitForApp() {
  const deadline = Date.now() + 45000;
  while (Date.now() < deadline) {
    try { const r = await raw('GET', '/app.html'); if (r.status === 200) return true; } catch (_) {}
    await new Promise(r => setTimeout(r, 500));
  }
  return false;
}

(async () => {
  const child = spawn(process.execPath, ['server.js'], {
    cwd: __dirname,
    env: {
      ...process.env,
      PORT: String(PORT), DATA_DIR,
      AUTO_SEED: 'true', NODE_ENV: 'test',
      JWT_SECRET: 'doccenter-e2e-secret-that-is-longer-than-32-characters',
      ALLOW_DEV_RESET_TOKEN: 'false', AUTH_TEST_OTP_DELIVERY: 'capture',
      INITIAL_SUPERADMIN_PASSWORD: 'TestSuperAdmin@123',
      INITIAL_STAFF_PASSWORD: 'TestStaffAccount@123'
    },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  let childLog = '';
  child.stdout.on('data', d => { childLog += d; });
  child.stderr.on('data', d => { childLog += d; });
  try {
    check('spawned server process boots and serves app.html', await waitForApp(), childLog.slice(-500));

    console.log('\n== Route registration (the reported failure) ==');
    let r = await raw('GET', '/api/attachments/modules');
    check('GET /api/attachments/modules is registered (401 unauth, not 404)', r.status === 401, r.json);
    r = await api('POST', '/api/auth/login', { email: 'admin@techdefenders.in', password: 'TestStaffAccount@123' });
    check('login works on running app', r.status === 200, r.json);
    const admin = cookieOf(r);
    r = await api('GET', '/api/attachments/modules', null, admin);
    check('modules endpoint returns attachment modules', r.status === 200 && (r.json.modules || []).some(m => m.key === 'crm-customer'), r.json);

    console.log('\n== Document Center flow (temporary test data) ==');
    const custRes = await api('POST', '/api/crm/customers', { name: 'E2E Doc Customer', contactPerson: 'E2E', stateCode: '24' }, admin);
    check('test customer created', custRes.status === 200 && custRes.json.customer?.id, custRes.json);
    const customerId = custRes.json.customer.id;

    const up = multipartUpload({ module: 'crm-customer', recordId: customerId }, [{ name: 'e2e-agreement.pdf', buffer: pdf('E2E Agreement') }]);
    r = await raw('POST', '/api/attachments/upload', { cookie: admin, body: up.body, contentType: up.contentType });
    check('upload test PDF', r.status === 201 && r.json.results?.[0]?.ok === true, r.json);
    const att = r.json.results[0].attachment;

    r = await api('GET', '/api/attachments?module=crm-customer&q=e2e-agreement', null, admin);
    check('Document Center list contains uploaded PDF', r.status === 200 && r.json.attachments.some(a => a.id === att.id), r.json.attachments?.map(a => a.originalName));
    r = await api('GET', `/api/attachments/record/crm-customer/${customerId}`, null, admin);
    check('persists after refresh (record list)', r.json.attachments.some(a => a.id === att.id), r.json.attachments?.length);
    r = await api('GET', '/api/attachments?ext=pdf&module=crm-customer', null, admin);
    check('filter by module + type', r.json.attachments.length >= 1 && r.json.attachments.every(a => a.ext === 'pdf' && a.module === 'crm-customer'), r.json.attachments?.length);

    r = await raw('GET', `/api/attachments/${att.id}/download?inline=1`, { cookie: admin });
    check('preview PDF inline', r.status === 200 && String(r.headers['content-disposition']).startsWith('inline') && r.body.subarray(0, 5).toString() === '%PDF-', r.status);
    r = await raw('GET', `/api/attachments/${att.id}/download`, { cookie: admin });
    check('download PDF', r.status === 200 && String(r.headers['content-disposition']).startsWith('attachment') && r.body.toString().includes('E2E Agreement'), r.status);

    const rep = multipartFile('file', 'e2e-agreement-v2.pdf', pdf('E2E Agreement v2'));
    r = await raw('POST', `/api/attachments/${att.id}/replace`, { cookie: admin, body: rep.body, contentType: rep.contentType });
    check('replace document', r.status === 200 && r.json.attachment.version === 2, r.json);

    console.log('\n== Security ==');
    r = await raw('GET', '/api/attachments?limit=5');
    check('unauthenticated list rejected (401)', r.status === 401, r.status);
    r = await raw('GET', `/api/attachments/${att.id}/download`);
    check('unauthenticated download rejected (401)', r.status === 401, r.status);

    const otp = await api('POST', '/api/auth/register/request-otp', { name: 'E2E Other', email: 'e2e-other@doccenter.test', password: 'Str0ng@Pass123', company: 'E2E Other Org' });
    const other = await api('POST', '/api/auth/register/verify-otp', { challengeId: otp.json.challengeId, otp: otp.json.testOtp });
    const otherCookie = cookieOf(other);
    check('second organization registered', other.status === 200 && otherCookie, other.json);
    r = await raw('GET', `/api/attachments/${att.id}/download`, { cookie: otherCookie });
    check('cross-organization download rejected (404)', r.status === 404, r.status);
    const up2 = multipartUpload({ module: 'crm-customer', recordId: customerId }, [{ name: 'foreign.pdf', buffer: pdf('Foreign') }]);
    r = await raw('POST', '/api/attachments/upload', { cookie: otherCookie, body: up2.body, contentType: up2.contentType });
    check('cross-organization upload rejected', [400, 403, 404].includes(r.status) && !r.json.results?.[0]?.ok, r.json);
    r = await api('GET', '/api/attachments?q=e2e-agreement', null, otherCookie);
    check('cross-organization document invisible in list', !(r.json.attachments || []).some(a => a.id === att.id), r.json.attachments?.length);

    console.log('\n== Legacy CRM documents regression ==');
    const legacyData = 'data:application/pdf;base64,' + pdf('Legacy E2E').toString('base64');
    r = await api('POST', `/api/crm/customers/${customerId}/documents`, { title: 'legacy-e2e.pdf', contentData: legacyData }, admin);
    check('legacy customer document upload still works', r.status === 200, r.json);
    const legacyId = r.json.document?.id;
    r = await raw('GET', `/api/crm/customers/${customerId}/documents/${legacyId}/download`, { cookie: admin });
    check('legacy document download still works', r.status === 200 && r.body.subarray(0, 5).toString() === '%PDF-', r.status);
    r = await api('GET', '/api/attachments?q=legacy-e2e', null, admin);
    check('legacy document appears in Document Center', (r.json.attachments || []).some(a => a.legacy === true), r.json.attachments?.map(a => a.filename));

    console.log('\n== Delete test document ==');
    r = await api('DELETE', `/api/attachments/${att.id}`, null, admin);
    check('delete test document', r.status === 200, r.json);
    r = await api('GET', `/api/attachments/${att.id}`, null, admin);
    check('deleted document no longer retrievable', r.status === 404, r.status);

    r = await api('GET', '/api/dashboard/summary', null, admin);
    check('dashboard summary still works', r.status === 200 && r.json.kpis, r.status);
    r = await api('GET', '/api/crm/customers', null, admin);
    check('CRM list still works', r.status === 200 && r.json.customers.length >= 1, r.status);
  } catch (error) {
    failed++;
    console.error('FATAL', error);
  } finally {
    child.kill();
    await new Promise(r => setTimeout(r, 800));
    try { fs.rmSync(DATA_DIR, { recursive: true, force: true }); } catch (_) {}
    console.log(`\n=== Results: ${passed} passed, ${failed} failed ===`);
    process.exit(failed ? 1 : 0);
  }
})();
