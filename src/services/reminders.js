'use strict';
/**
 * Reminder runner: scans for overdue tasks/invoices, due work, pending approvals,
 * expiring AMCs/hosting and breached ticket SLAs, and creates deduplicated
 * notifications. Safe to run repeatedly (dedupe keys + windows).
 */
const store = require('../../db/store');
const { notify, can } = require('../util');

function runRemindersForOrg(orgId) {
  const today = new Date().toISOString().slice(0, 10);
  const inDays = d => { const x = new Date(today + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + d); return x.toISOString().slice(0, 10); };
  let created = 0;
  const send = opts => { if (notify(orgId, opts)) created++; };

  for (const task of store.find('tasks', t => t.orgId === orgId && !['done', 'completed', 'closed'].includes(t.status) && t.dueDate)) {
    if (task.dueDate < today) {
      send({
        title: 'Task overdue', body: `"${task.title}" was due ${task.dueDate}`,
        type: 'danger', category: 'taskOverdue', userId: task.assignee || null,
        link: '#/crm/tasks', dedupeKey: `task-overdue:${task.id}:${task.dueDate}`, dedupeWindowMs: 7 * 86400000
      });
    } else if (task.dueDate <= inDays(1)) {
      send({
        title: 'Task due soon', body: `"${task.title}" is due ${task.dueDate}`,
        type: 'warning', category: 'taskAssigned', userId: task.assignee || null,
        link: '#/crm/tasks', dedupeKey: `task-due:${task.id}:${task.dueDate}`, dedupeWindowMs: 7 * 86400000
      });
    }
  }

  for (const inv of store.find('invoices', i => i.orgId === orgId && !['paid', 'cancelled', 'credited'].includes(i.status) && i.dueDate && i.dueDate < today)) {
    const customer = store.byId('customers', inv.customerId)?.name || 'Customer';
    send({
      title: 'Payment overdue', body: `${inv.number} for ${customer} was due ${inv.dueDate}`,
      type: 'danger', category: 'paymentOverdue', link: '#/crm/late-payments',
      dedupeKey: `invoice-overdue:${inv.id}:${inv.dueDate}`, dedupeWindowMs: 7 * 86400000
    });
  }

  for (const reqRow of store.find('approvalRequests', r => r.orgId === orgId && r.status === 'pending')) {
    send({
      title: 'Approval pending', body: `${reqRow.number || 'Approval request'} (${reqRow.entityType}) is awaiting a decision`,
      type: 'warning', category: 'approvalPending', link: '#/admin/approvals',
      dedupeKey: `approval-pending:${reqRow.id}`, dedupeWindowMs: 3 * 86400000
    });
  }

  for (const amc of store.find('amcContracts', a => a.orgId === orgId && !['cancelled', 'expired', 'renewed'].includes(a.status) && a.endDate && a.endDate >= today && a.endDate <= inDays(30))) {
    send({
      title: 'AMC expiring soon', body: `AMC ${amc.number || ''} ends ${amc.endDate} — plan renewal`,
      type: 'warning', category: 'projectDeadline', link: '#/service/amc',
      dedupeKey: `amc-expiry:${amc.id}:${amc.endDate}`, dedupeWindowMs: 30 * 86400000
    });
  }

  for (const hosted of store.find('hostingRecords', h => h.orgId === orgId && h.expiryDate && h.expiryDate >= today && h.expiryDate <= inDays(30) && h.status !== 'expired')) {
    send({
      title: 'Hosting/domain expiring', body: `${hosted.name} expires ${hosted.expiryDate}`,
      type: 'warning', category: 'projectDeadline', link: '#/admin/hosting',
      dedupeKey: `hosting-expiry:${hosted.id}:${hosted.expiryDate}`, dedupeWindowMs: 30 * 86400000
    });
  }

  const now = new Date();
  for (const ticket of store.find('tickets', t => t.orgId === orgId && !['resolved', 'closed'].includes(t.status) && t.slaDueAt && new Date(t.slaDueAt) < now)) {
    send({
      title: 'Ticket SLA breached', body: `${ticket.number} — ${ticket.subject || 'service ticket'} passed its SLA time`,
      type: 'danger', category: 'ticketAssigned', userId: ticket.assignedTo || ticket.technicianId || null,
      link: '#/service/tickets', dedupeKey: `ticket-sla:${ticket.id}`, dedupeWindowMs: 3 * 86400000
    });
  }

  for (const project of store.find('projects', p => p.orgId === orgId && p.endDate && p.endDate >= today && p.endDate <= inDays(7) && !['completed', 'closed', 'cancelled'].includes(p.status))) {
    send({
      title: 'Project deadline approaching', body: `"${project.name}" targets ${project.endDate}`,
      type: 'warning', category: 'projectDeadline', userId: project.owner || project.ownerId || project.createdBy || null,
      link: '#/projects/board', dedupeKey: `project-deadline:${project.id}:${project.endDate}`, dedupeWindowMs: 14 * 86400000
    });
  }

  return { created, at: new Date().toISOString() };
}

module.exports = { runRemindersForOrg };
