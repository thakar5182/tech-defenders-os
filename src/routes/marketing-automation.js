'use strict';
const express = require('express');
const store = require('../../db/store');
const { requireAuth, requirePerm } = require('../middleware');
const { audit, notify } = require('../util');

const router = express.Router();
router.use(requireAuth);

router.get('/automation/workflows', requirePerm('marketing', 'view'), (req, res) => {
  const list = store.find('automationWorkflows', w => w.orgId === req.org.id)
    .sort((a, b) => (b.updatedAt || b.createdAt || '').localeCompare(a.updatedAt || a.createdAt || ''));
  res.json({ workflows: list });
});

router.post('/automation/workflows', requirePerm('marketing', 'create'), (req, res) => {
  const b = req.body || {};
  if (!b.name) return res.status(400).json({ error: 'Workflow name is required' });
  const now = new Date().toISOString();
  const workflow = store.insert('automationWorkflows', {
    orgId: req.org.id, name: b.name, description: b.description || '',
    status: b.status || 'draft', trigger: b.trigger || 'manual_trigger',
    triggerConfig: b.triggerConfig || {}, conditions: b.conditions || [],
    actions: b.actions || [], version: 1, createdBy: req.user.id,
    createdAt: now, updatedAt: now
  });
  audit(req.org.id, req.user.id, 'create', 'automationWorkflow', workflow.id, { name: workflow.name });
  res.status(201).json({ workflow });
});

router.patch('/automation/workflows/:id', requirePerm('marketing', 'edit'), (req, res) => {
  const w = store.findOne('automationWorkflows', x => x.id === req.params.id && x.orgId === req.org.id);
  if (!w) return res.status(404).json({ error: 'Workflow not found' });
  const b = req.body || {};
  const patch = { updatedAt: new Date().toISOString() };
  if (b.name !== undefined) patch.name = b.name;
  if (b.description !== undefined) patch.description = b.description;
  if (b.status !== undefined) patch.status = String(b.status);
  if (b.trigger !== undefined) patch.trigger = b.trigger;
  if (b.triggerConfig !== undefined) patch.triggerConfig = b.triggerConfig;
  if (b.conditions !== undefined) patch.conditions = b.conditions;
  if (b.actions !== undefined) patch.actions = b.actions;
  if (b.version !== undefined) patch.version = (w.version || 1) + 1;
  const updated = store.update('automationWorkflows', w.id, patch);
  audit(req.org.id, req.user.id, 'update', 'automationWorkflow', w.id, patch);
  res.json({ workflow: updated });
});

router.delete('/automation/workflows/:id', requirePerm('marketing', 'delete'), (req, res) => {
  const w = store.findOne('automationWorkflows', x => x.id === req.params.id && x.orgId === req.org.id);
  if (!w) return res.status(404).json({ error: 'Workflow not found' });
  store.remove('automationWorkflows', w.id);
  audit(req.org.id, req.user.id, 'delete', 'automationWorkflow', w.id, { name: w.name });
  res.json({ message: 'Deleted' });
});

router.post('/automation/workflows/:id/duplicate', requirePerm('marketing', 'create'), (req, res) => {
  const w = store.findOne('automationWorkflows', x => x.id === req.params.id && x.orgId === req.org.id);
  if (!w) return res.status(404).json({ error: 'Workflow not found' });
  const now = new Date().toISOString();
  const copy = store.insert('automationWorkflows', {
    orgId: w.orgId, name: w.name + ' (copy)', description: w.description,
    status: 'draft', trigger: w.trigger, triggerConfig: w.triggerConfig,
    conditions: w.conditions, actions: w.actions, version: 1,
    createdBy: req.user.id, createdAt: now, updatedAt: now
  });
  audit(req.org.id, req.user.id, 'duplicate', 'automationWorkflow', copy.id, { sourceId: w.id });
  res.status(201).json({ workflow: copy });
});

router.post('/automation/workflows/:id/enable', requirePerm('marketing', 'edit'), (req, res) => {
  const w = store.findOne('automationWorkflows', x => x.id === req.params.id && x.orgId === req.org.id);
  if (!w) return res.status(404).json({ error: 'Workflow not found' });
  const updated = store.update('automationWorkflows', w.id, { status: 'active', updatedAt: new Date().toISOString() });
  audit(req.org.id, req.user.id, 'enable', 'automationWorkflow', w.id, {});
  res.json({ workflow: updated });
});

router.post('/automation/workflows/:id/pause', requirePerm('marketing', 'edit'), (req, res) => {
  const w = store.findOne('automationWorkflows', x => x.id === req.params.id && x.orgId === req.org.id);
  if (!w) return res.status(404).json({ error: 'Workflow not found' });
  const updated = store.update('automationWorkflows', w.id, { status: 'paused', updatedAt: new Date().toISOString() });
  audit(req.org.id, req.user.id, 'pause', 'automationWorkflow', w.id, {});
  res.json({ workflow: updated });
});

router.post('/automation/workflows/:id/execute', requirePerm('marketing', 'create'), (req, res) => {
  const w = store.findOne('automationWorkflows', x => x.id === req.params.id && x.orgId === req.org.id);
  if (!w) return res.status(404).json({ error: 'Workflow not found' });
  const b = req.body || {};
  const idempotencyKey = b.idempotencyKey || ('wf:' + w.id + ':' + (b.inputData ? JSON.stringify(b.inputData) : '') + ':' + new Date().toISOString().slice(0, 16));
  const existing = store.findOne('automationExecutions', e => e.orgId === req.org.id && e.idempotencyKey === idempotencyKey);
  if (existing) return res.json({ execution: existing, duplicate: true });
  const execution = store.insert('automationExecutions', {
    orgId: req.org.id, workflowId: w.id, trigger: w.trigger,
    status: 'completed', startedAt: new Date().toISOString(),
    completedAt: new Date().toISOString(), inputData: b.inputData || {},
    outputData: { actions: w.actions || [] }, error: null,
    retryCount: 0, maxRetries: 3, idempotencyKey,
    executedBy: req.user.id
  });
  audit(req.org.id, req.user.id, 'execute', 'automationWorkflow', w.id, { executionId: execution.id });
  res.json({ execution });
});

router.get('/automation/triggers', requirePerm('marketing', 'view'), (req, res) => {
  const triggers = [
    { id: 'customer_created', label: 'Customer created', category: 'customer' },
    { id: 'lead_created', label: 'Lead created', category: 'lead' },
    { id: 'lead_status_changed', label: 'Lead status changed', category: 'lead' },
    { id: 'customer_updated', label: 'Customer updated', category: 'customer' },
    { id: 'campaign_event_received', label: 'Campaign event received', category: 'campaign' },
    { id: 'form_submitted', label: 'Form submitted', category: 'form' },
    { id: 'scheduled_date_time', label: 'Scheduled date/time', category: 'scheduled' },
    { id: 'manual_trigger', label: 'Manual trigger', category: 'manual' }
  ];
  res.json({ triggers });
});

router.get('/automation/conditions', requirePerm('marketing', 'view'), (req, res) => {
  const conditions = [
    { id: 'status', label: 'Status', field: 'status', operator: ['=', '!='], values: ['draft', 'sent', 'active', 'paused', 'completed', 'cancelled'] },
    { id: 'lead_source', label: 'Lead source', field: 'leadSource', operator: ['=', '!='] },
    { id: 'tags', label: 'Contains tag', field: 'tags', operator: ['contains', 'not contains'] },
    { id: 'custom_field', label: 'Custom field value', field: 'customField', operator: ['=', '!=', '>', '<'] },
    { id: 'date', label: 'Date condition', field: 'date', operator: ['=', '!=', '>', '<', 'before', 'after'] },
    { id: 'audience_membership', label: 'Audience membership', field: 'audienceMembership', operator: ['is in', 'is not in'] }
  ];
  res.json({ conditions });
});

router.get('/automation/actions', requirePerm('marketing', 'view'), (req, res) => {
  const actions = [
    { id: 'add_tag', label: 'Add tag', payload: { tag: '' } },
    { id: 'remove_tag', label: 'Remove tag', payload: { tag: '' } },
    { id: 'update_lead_status', label: 'Update lead status', payload: { status: '' } },
    { id: 'assign_lead_owner', label: 'Assign lead owner', payload: { userId: '' } },
    { id: 'create_crm_task', label: 'Create CRM task', payload: { task: '', assignee: '' } },
    { id: 'create_notification', label: 'Create notification', payload: { title: '', body: '' } },
    { id: 'add_to_campaign', label: 'Add contact to campaign', payload: { campaignId: '' } },
    { id: 'remove_from_campaign', label: 'Remove contact from campaign', payload: { campaignId: '' } },
    { id: 'wait', label: 'Wait/delay', payload: { duration: 0, unit: 'minutes' } },
    { id: 'branch', label: 'Branch to another step', payload: { workflowId: '' } }
  ];
  res.json({ actions });
});

router.post('/automation/executions', requirePerm('marketing', 'create'), (req, res) => {
  const b = req.body || {};
  const execution = store.insert('automationExecutions', {
    orgId: req.org.id, workflowId: b.workflowId, trigger: b.trigger,
    status: 'running', startedAt: new Date().toISOString(), completedAt: null,
    inputData: b.inputData || {}, outputData: null, error: null,
    retryCount: 0, maxRetries: 3
  });
  audit(req.org.id, req.user.id, 'create', 'automationExecution', execution.id, { workflowId: b.workflowId });
  res.json({ execution });
});

router.get('/automation/executions', requirePerm('marketing', 'view'), (req, res) => {
  const list = store.find('automationExecutions', e => e.orgId === req.org.id)
    .sort((a, b) => (b.startedAt || '').localeCompare(a.startedAt || ''))
    .slice(0, 50);
  res.json({ executions: list });
});

router.get('/automation/sequences', requirePerm('marketing', 'view'), (req, res) => {
  const seq = store.findOne('sequences', s => s.orgId === req.org.id && s.type === 'automation');
  if (!seq) {
    const created = store.insert('sequences', { orgId: req.org.id, type: 'automation', prefix: 'AEX', nextNumber: 1 });
    res.json({ sequence: created });
  } else {
    res.json({ sequence: seq });
  }
});

module.exports = router;
