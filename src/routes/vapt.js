'use strict';
/**
 * VAPT (Vulnerability Assessment & Penetration Testing) workflow — /api/vapt
 * Assessments with scoped findings lifecycle, severity tracking and evidence
 * attachments (via the universal attachment system, module vapt-assessment /
 * vapt-finding). Permission module: service (security services team).
 */
const express = require('express');
const store = require('../../db/store');
const { requireAuth, requirePerm } = require('../middleware');
const { audit, notify } = require('../util');

const router = express.Router();
router.use(requireAuth);
const clean = (v, m = 500) => String(v == null ? '' : v).trim().slice(0, m);
const SEVERITIES = ['critical', 'high', 'medium', 'low', 'info'];
const FINDING_STATUSES = ['open', 'confirmed', 'remediating', 'verified', 'closed', 'risk_accepted'];
const ASSESSMENT_STATUSES = ['planned', 'in_progress', 'review', 'completed', 'on_hold', 'cancelled'];

function findingsOf(assessmentId, orgId) {
  return store.find('vaptFindings', f => f.orgId === orgId && f.assessmentId === assessmentId)
    .sort((a, b) => SEVERITIES.indexOf(a.severity) - SEVERITIES.indexOf(b.severity) || String(a.createdAt).localeCompare(String(b.createdAt)));
}
function enrich(assessment) {
  const findings = findingsOf(assessment.id, assessment.orgId);
  const bySeverity = Object.fromEntries(SEVERITIES.map(s => [s, findings.filter(f => f.severity === s).length]));
  const byStatus = Object.fromEntries(FINDING_STATUSES.map(s => [s, findings.filter(f => f.status === s).length]));
  return { ...assessment, findings: undefined, findingCounts: { total: findings.length, bySeverity, byStatus, open: byStatus.open + byStatus.confirmed + byStatus.remediating } };
}
function findAssessment(req) {
  return store.findOne('vaptAssessments', a => a.id === req.params.id && a.orgId === req.org.id);
}

router.get('/summary', requirePerm('service', 'view'), (req, res) => {
  const assessments = store.find('vaptAssessments', a => a.orgId === req.org.id);
  const findings = store.find('vaptFindings', f => f.orgId === req.org.id);
  res.json({
    assessments: assessments.length,
    findings: findings.length,
    openFindings: findings.filter(f => !['verified', 'closed', 'risk_accepted'].includes(f.status)).length,
    criticalOpen: findings.filter(f => f.severity === 'critical' && !['verified', 'closed'].includes(f.status)).length,
    bySeverity: Object.fromEntries(SEVERITIES.map(s => [s, findings.filter(f => f.severity === s).length])),
    byStatus: Object.fromEntries(FINDING_STATUSES.map(s => [s, findings.filter(f => f.status === s).length]))
  });
});

router.get('/assessments', requirePerm('service', 'view'), (req, res) => {
  const list = store.find('vaptAssessments', a => a.orgId === req.org.id)
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
    .map(a => ({ ...enrich(a), customerName: (store.byId('customers', a.customerId) || {}).name || '' }));
  res.json({ assessments: list });
});

router.post('/assessments', requirePerm('service', 'create'), (req, res) => {
  const name = clean(req.body?.name || req.body?.title, 200);
  if (!name) return res.status(400).json({ error: 'Assessment name is required' });
  const customerId = clean(req.body?.customerId, 100) || null;
  if (customerId && !store.findOne('customers', c => c.id === customerId && c.orgId === req.org.id)) {
    return res.status(400).json({ error: 'Valid customer is required' });
  }
  const status = ASSESSMENT_STATUSES.includes(req.body?.status) ? req.body.status : 'planned';
  const assessment = store.insert('vaptAssessments', {
    orgId: req.org.id, name, customerId, type: clean(req.body?.type, 60) || 'VAPT',
    scope: clean(req.body?.scope, 1000), status,
    startDate: clean(req.body?.startDate, 20) || null, endDate: clean(req.body?.endDate, 20) || null,
    leadAuditorId: clean(req.body?.leadAuditorId, 100) || null, notes: clean(req.body?.notes, 2000),
    createdBy: req.user.id
  });
  audit(req.org.id, req.user.id, 'create', 'vapt_assessment', assessment.id, { name, status });
  res.status(201).json({ assessment: enrich(assessment) });
});

router.get('/assessments/:id', requirePerm('service', 'view'), (req, res) => {
  const assessment = findAssessment(req);
  if (!assessment) return res.status(404).json({ error: 'Assessment not found' });
  res.json({ assessment: { ...enrich(assessment), customerName: (store.byId('customers', assessment.customerId) || {}).name || '' }, findings: findingsOf(assessment.id, req.org.id) });
});

router.patch('/assessments/:id', requirePerm('service', 'edit'), (req, res) => {
  const assessment = findAssessment(req);
  if (!assessment) return res.status(404).json({ error: 'Assessment not found' });
  const patch = {};
  for (const key of ['type', 'scope', 'startDate', 'endDate', 'leadAuditorId', 'notes']) {
    if (key in (req.body || {})) patch[key] = clean(req.body[key], key === 'scope' || key === 'notes' ? 2000 : 200) || null;
  }
  if (req.body?.name) patch.name = clean(req.body.name, 200);
  if (req.body?.status) {
    if (!ASSESSMENT_STATUSES.includes(req.body.status)) return res.status(400).json({ error: 'Invalid assessment status' });
    patch.status = req.body.status;
  }
  if ('customerId' in (req.body || {})) {
    const customerId = clean(req.body.customerId, 100) || null;
    if (customerId && !store.findOne('customers', c => c.id === customerId && c.orgId === req.org.id)) return res.status(400).json({ error: 'Valid customer is required' });
    patch.customerId = customerId;
  }
  const updated = store.update('vaptAssessments', assessment.id, patch);
  audit(req.org.id, req.user.id, 'update', 'vapt_assessment', assessment.id, patch);
  res.json({ assessment: enrich(updated) });
});

router.post('/assessments/:id/findings', requirePerm('service', 'create'), (req, res) => {
  const assessment = findAssessment(req);
  if (!assessment) return res.status(404).json({ error: 'Assessment not found' });
  const title = clean(req.body?.title, 200);
  const severity = SEVERITIES.includes(req.body?.severity) ? req.body.severity : 'medium';
  if (!title) return res.status(400).json({ error: 'Finding title is required' });
  const finding = store.insert('vaptFindings', {
    orgId: req.org.id, assessmentId: assessment.id, title, severity,
    status: FINDING_STATUSES.includes(req.body?.status) ? req.body.status : 'open',
    description: clean(req.body?.description, 4000), recommendation: clean(req.body?.recommendation, 4000),
    affectedAsset: clean(req.body?.affectedAsset, 300), cvss: clean(req.body?.cvss, 20),
    remediationDueDate: clean(req.body?.remediationDueDate, 20) || null,
    createdBy: req.user.id, history: [{ action: 'created', at: new Date().toISOString(), by: req.user.id }]
  });
  audit(req.org.id, req.user.id, 'create', 'vapt_finding', finding.id, { assessmentId: assessment.id, severity });
  store.insert('activities', { orgId: req.org.id, entityType: 'vapt-finding', entityId: finding.id, type: 'finding', text: `Finding (${severity}) recorded: ${title}`, userId: req.user.id });
  if (severity === 'critical' || severity === 'high') {
    notify(req.org.id, {
      title: `${severity === 'critical' ? 'Critical' : 'High'} VAPT finding`, body: `${title} — ${assessment.name}`,
      type: severity === 'critical' ? 'danger' : 'warning', category: 'general', link: '#/service/vapt',
      dedupeKey: `vapt-finding:${finding.id}`
    });
  }
  res.status(201).json({ finding });
});

router.patch('/findings/:id', requirePerm('service', 'edit'), (req, res) => {
  const finding = store.findOne('vaptFindings', f => f.id === req.params.id && f.orgId === req.org.id);
  if (!finding) return res.status(404).json({ error: 'Finding not found' });
  const patch = {};
  if (req.body?.title) patch.title = clean(req.body.title, 200);
  if (req.body?.severity) {
    if (!SEVERITIES.includes(req.body.severity)) return res.status(400).json({ error: 'Invalid severity' });
    patch.severity = req.body.severity;
  }
  let statusChange = null;
  if (req.body?.status) {
    if (!FINDING_STATUSES.includes(req.body.status)) return res.status(400).json({ error: 'Invalid finding status' });
    if (req.body.status !== finding.status) statusChange = { from: finding.status, to: req.body.status };
    patch.status = req.body.status;
  }
  for (const key of ['description', 'recommendation', 'affectedAsset', 'cvss', 'remediationDueDate']) {
    if (key in (req.body || {})) patch[key] = clean(req.body[key], key.endsWith('Date') ? 20 : 4000) || null;
  }
  patch.history = [...(finding.history || []), { action: 'updated', at: new Date().toISOString(), by: req.user.id, ...(statusChange || {}) }];
  const updated = store.update('vaptFindings', finding.id, patch);
  audit(req.org.id, req.user.id, 'update', 'vapt_finding', finding.id, patch);
  res.json({ finding: updated });
});

router.delete('/findings/:id', requirePerm('service', 'edit'), (req, res) => {
  const finding = store.findOne('vaptFindings', f => f.id === req.params.id && f.orgId === req.org.id);
  if (!finding) return res.status(404).json({ error: 'Finding not found' });
  store.remove('vaptFindings', finding.id);
  audit(req.org.id, req.user.id, 'delete', 'vapt_finding', finding.id, { title: finding.title });
  res.json({ message: 'Finding deleted' });
});

module.exports = router;
