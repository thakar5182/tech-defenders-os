/**
 * Tech Defenders One — UI/UX Regression Test Suite
 * Verifies fixes for:
 *  1. Route-aware quotation drawer cancellation (AbortController + routeGen)
 *  2. Structured workspace shell loading state (title/tabs render immediately)
 *  3. New Lead 3-section form, phone type="tel" + inputmode="numeric", collapsible details
 *  4. Capitalized dropdown display labels while preserving lowercase DB values
 *  5. Quotation customer field starts empty when multiple customers exist
 *  6. Removal of "Right-Side Executive Workspace" wording
 *  7. Dashboard singular/plural grammar ("1 app" / "1 approval")
 *  8. Product branding standardized to "Tech Defenders One"
 *  9. WhatsApp KPI "Not set up" + mobile .grid-kpi stacking at <=640px
 * 10. Landing page hero headline immediately visible (no opacity:0 initial delay)
 */
'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');

const root = __dirname;
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');

const coreJs = read('public/js/core.js');
const commerceJs = read('public/js/pages-commerce.js');
const pagesCoreJs = read('public/js/pages-core.js');
const waJs = read('public/js/pages-whatsapp.js');
const css = read('public/css/mercio-design-system.css');
const waCss = read('public/css/whatsapp.css');
const landingGlassCss = read('public/css/landing-glass.css');
const appHtml = read('public/app.html');
const manifest = read('public/manifest.webmanifest');

let passed = 0;
function test(name, fn) {
  try {
    fn();
    console.log(`PASS  ${name}`);
    passed++;
  } catch (err) {
    console.error(`FAIL  ${name}\n      ${err.message}`);
    process.exitCode = 1;
  }
}

test('1. Core router uses _routeGen and AbortController signal', () => {
  assert(coreJs.includes('_routeGen: 0'), 'Missing _routeGen counter');
  assert(coreJs.includes('new AbortController()'), 'Missing AbortController in Core.render');
  assert(coreJs.includes('closeAllOverlays()'), 'Missing closeAllOverlays cleanup');
  assert(coreJs.includes('signal\n    });') || coreJs.includes('signal\r\n    });') || coreJs.includes(', signal'), 'Core.api must pass AbortSignal to fetch');
});

test('2. Quotation drawer cancels pending requests and guards against stale route', () => {
  assert(commerceJs.includes('Pages._qOpenAbort'), 'Missing Pages._qOpenAbort tracking');
  assert(commerceJs.includes('new AbortController()'), 'Missing AbortController in openQuotationDrawer');
  assert(commerceJs.includes('if (isStale()) return;'), 'Missing stale-route guard after await');
  assert(commerceJs.includes('routeGen: reqGen'), 'Missing routeGen guard in Core.openDrawer call');
  assert(commerceJs.includes('if (drawer.skipped) return;'), 'Missing skipped-drawer guard');
});

test('3. Workspace shell renders immediately with loading box inside .workspace-content', () => {
  assert(coreJs.includes('loadingHtml(label)'), 'Missing loadingHtml helper');
  assert(coreJs.includes('showLoadingShell('), 'Missing showLoadingShell before awaiting handler');
  assert(coreJs.includes('page-loading-box'), 'Missing page-loading-box markup');
  assert(css.includes('.page-loading-box'), 'Missing .page-loading-box CSS');
});

test('4. New Lead form uses 3 logical sections, type="tel", collapsible details, capitalized labels', () => {
  assert(pagesCoreJs.includes("label: '1. Contact'"), 'Missing section 1. Contact');
  assert(pagesCoreJs.includes("label: '2. Requirement'"), 'Missing section 2. Requirement');
  assert(pagesCoreJs.includes("label: '3. Follow-up'"), 'Missing section 3. Follow-up');
  assert(pagesCoreJs.includes("type: 'tel', inputmode: 'numeric'"), 'Phone input must use type="tel" and inputmode="numeric"');
  assert(pagesCoreJs.includes("type: 'collapsible-start'"), 'Missing collapsible section in Lead form');
  assert(pagesCoreJs.includes('label: cap(s)'), 'Dropdown display labels must be capitalized');
  assert(coreJs.includes('collapsible-start'), 'Core.formModal must support collapsible-start');
});

test('5. Quotation customer defaults empty when multiple customers exist', () => {
  assert(commerceJs.includes("customers.length === 1 ? customers[0].id : ''"), 'Must not arbitrarily pick first customer when multiple exist');
  assert(commerceJs.includes('Select a customer...'), 'Missing empty placeholder option');
  assert(commerceJs.includes('if (!payload.customerId)'), 'Missing customer selection validation on save');
});

test('6. Executive workspace wording removed from quotation header', () => {
  assert(!/Right-Side Executive Workspace/i.test(commerceJs), 'Found internal wording "Right-Side Executive Workspace"');
});

test('7. Dashboard singular/plural grammar fixed', () => {
  assert(coreJs.includes("${group.items.length === 1 ? 'app' : 'apps'}"), 'Missing singular "app" check in appLauncher');
  assert(pagesCoreJs.includes("=== 1 ? 'approval' : 'approvals'"), 'Missing singular "approval" check on dashboard');
  assert(pagesCoreJs.includes("=== 1 ? 'ticket' : 'tickets'"), 'Missing singular "ticket" check on dashboard');
  assert(pagesCoreJs.includes("=== 1 ? 'project' : 'projects'"), 'Missing singular "project" check on dashboard');
});

test('8. Product branding standardized to Tech Defenders One', () => {
  assert(appHtml.includes('<title>Tech Defenders One</title>'), 'app.html title must be Tech Defenders One');
  assert(manifest.includes('"name": "Tech Defenders One"'), 'manifest name must be Tech Defenders One');
  assert(coreJs.includes('Tech Defenders One &middot; Module Workspace'), 'workspaceShell eyebrow must be Tech Defenders One');
  assert(coreJs.includes('<span>Tech Defenders One</span>'), 'pageHead crumb must be Tech Defenders One');
  assert(coreJs.includes('<span class="rail__sub">One</span>'), 'Sidebar brand sub must be One');
});

test('9. Mobile responsive KPI overflow fixes present', () => {
  assert(waJs.includes("'Not set up'"), 'WhatsApp KPI should use shorter "Not set up" label');
  assert(css.includes('.kpi-grid, .kpis, .grid-kpi, .workspace-kpis, .line-grid { grid-template-columns: 1fr; }'), '.grid-kpi must collapse to 1 column at <=640px');
  assert(waCss.includes('overflow-wrap: anywhere'), 'WhatsApp cards must wrap long strings cleanly');
});

test('10. Landing page hero headline visible immediately on initial load', () => {
  const block = landingGlassCss.slice(landingGlassCss.indexOf('.js .landing .hero-title .line'), landingGlassCss.indexOf('.landing .hero-title .serif'));
  assert(!/from\s*\{\s*opacity:\s*0/.test(block), 'Hero headline animation must not start at opacity: 0');
  assert(block.includes('opacity: 1'), 'Hero headline must start at opacity: 1');
});

console.log(`\nCompleted: ${passed} passed${process.exitCode ? ' (with failures)' : ''}`);
