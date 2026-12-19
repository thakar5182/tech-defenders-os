'use strict';
const express = require('express');
const PDFDocument = require('pdfkit');
const store = require('../../db/store');
const { requireAuth, requirePerm } = require('../middleware');
const { audit, notify, nextNumber, r2 } = require('../util');
const { sendSystemEmail } = require('../services/integrations');
const { assertOpen } = require('../services/finance-periods');
const router = express.Router();
router.use(requireAuth);

const clean = (value, max = 300) => String(value == null ? '' : value).trim().slice(0, max);
const dateOnly = value => /^\d{4}-\d{2}-\d{2}$/.test(String(value || '')) ? String(value) : new Date().toISOString().slice(0, 10);
const employees = orgId => store.find('employees', row => row.orgId === orgId && row.status !== 'inactive' && row.active !== false);
const policyFor = orgId => store.findOne('payrollPolicies', row => row.orgId === orgId) || { enablePf: true, pfEmployeeRate: 12, pfEmployerRate: 12, pfWageCeiling: 15000, enableEsi: true, esiEmployeeRate: 0.75, esiEmployerRate: 3.25, esiEligibility: 21000, enableProfessionalTax: true, defaultProfessionalTax: 0 };

function calculatePay(employee, components, policy, context = {}) {
  const basic = Math.max(0, Number(employee.basicSalary || employee.monthlySalary || 0));
  const payableFactor = Math.max(0, Math.min(1, Number(context.payableFactor ?? 1)));
  const proratedBasic = r2(basic * payableFactor);
  const earnings = [{ name: 'Basic salary', amount: proratedBasic }];
  const deductions = [];
  components.filter(row => row.active !== false).forEach(row => {
    const basis = (row.basis === 'ctc' ? Math.max(0, Number(employee.annualCtc || basic * 12)) / 12 : basic) * payableFactor;
    const amount = r2(row.calculation === 'percent' ? basis * (Number(row.value) || 0) / 100 : Number(row.value) || 0);
    if (amount > 0) (row.kind === 'deduction' ? deductions : earnings).push({ componentId: row.id, name: row.name, amount, statutory: !!row.statutory });
  });
  const gross = r2(earnings.reduce((sum, row) => sum + row.amount, 0));
  (context.adjustments || []).forEach(row => { const item = { name: row.label, amount: r2(Number(row.amount) || 0), adjustmentId: row.id }; if (item.amount > 0) (row.kind === 'deduction' || row.kind === 'advance' ? deductions : earnings).push(item); });
  const adjustedGross = r2(earnings.reduce((sum, row) => sum + row.amount, 0));
  const pfBase = Math.min(proratedBasic, Number(policy.pfWageCeiling || 15000));
  const pf = policy.enablePf === false ? 0 : r2(pfBase * (Number(policy.pfEmployeeRate) || 12) / 100);
  const employerPf = policy.enablePf === false ? 0 : r2(pfBase * (Number(policy.pfEmployerRate) || 12) / 100);
  const esiEligible = adjustedGross <= (Number(policy.esiEligibility) || 21000);
  const esi = policy.enableEsi === false || !esiEligible ? 0 : r2(adjustedGross * (Number(policy.esiEmployeeRate) || 0.75) / 100);
  const employerEsi = policy.enableEsi === false || !esiEligible ? 0 : r2(adjustedGross * (Number(policy.esiEmployerRate) || 3.25) / 100);
  const pt = policy.enableProfessionalTax === false ? 0 : r2(Number(employee.professionalTax ?? policy.defaultProfessionalTax) || 0);
  const tds = r2(Number(employee.tdsMonthly) || 0);
  [[pf, 'Provident Fund'], [esi, 'ESI'], [pt, 'Professional Tax'], [tds, 'TDS']].forEach(([amount, name]) => { if (amount) deductions.push({ name, amount, statutory: true }); });
  const totalDeductions = r2(deductions.reduce((sum, row) => sum + row.amount, 0));
  return { basic, gross: adjustedGross, earnings, deductions, totalDeductions, netPay: r2(Math.max(0, adjustedGross - totalDeductions)), payableDays: context.payableDays, calendarDays: context.calendarDays, employerContributions: [{ name: 'Employer PF', amount: employerPf }, { name: 'Employer ESI', amount: employerEsi }].filter(row => row.amount), totalEmployerCost: r2(adjustedGross + employerPf + employerEsi) };
}

/* Attendance & shifts */
router.get('/attendance', requirePerm('hr', 'view'), (req, res) => {
  const attendance = store.find('attendanceRecords', row => row.orgId === req.org.id)
    .sort((a, b) => String(b.workDate).localeCompare(String(a.workDate)))
    .slice(0, 500)
    .map(row => {
      const emp = store.byId('employees', row.employeeId) || store.findOne('employees', e => e.orgId === req.org.id && e.userId === row.userId);
      const user = row.userId ? store.byId('users', row.userId) : null;
      return { ...row, employeeName: (emp && emp.name) || (user && user.name) || row.employeeId };
    });
  res.json({ attendance });
});
router.post('/attendance/clock-in', requirePerm('hr', 'create'), (req, res) => {
  const b = req.body || {}, employeeId = clean(b.employeeId, 80) || req.user.employeeId || req.user.id, workDate = dateOnly(b.workDate);
  const existing = store.findOne('attendanceRecords', row => row.orgId === req.org.id && row.employeeId === employeeId && row.workDate === workDate);
  if (existing && existing.clockInAt) return res.status(409).json({ error: 'Clock-in is already recorded for this date' });
  const payload = { orgId: req.org.id, employeeId, userId: req.user.id, workDate, status: 'present', clockInAt: new Date().toISOString(), source: clean(b.source || 'web', 30), note: clean(b.note, 300) };
  const attendance = existing ? store.update('attendanceRecords', existing.id, payload) : store.insert('attendanceRecords', payload);
  audit(req.org.id, req.user.id, 'clock_in', 'attendance', attendance.id, { employeeId, workDate });
  res.status(201).json({ attendance });
});
router.post('/attendance/:id/clock-out', requirePerm('hr', 'edit'), (req, res) => {
  const record = store.findOne('attendanceRecords', row => row.id === req.params.id && row.orgId === req.org.id);
  if (!record) return res.status(404).json({ error: 'Attendance record not found' });
  if (!['admin','super_admin'].includes(req.user.role) && record.userId !== req.user.id) return res.status(403).json({ error: 'You may only close your own attendance record' });
  if (record.clockOutAt) return res.status(409).json({ error: 'Clock-out is already recorded' });
  const workedMinutes = Math.max(0, Math.round((Date.now() - new Date(record.clockInAt).getTime()) / 60000));
  const attendance = store.update('attendanceRecords', record.id, { clockOutAt: new Date().toISOString(), workedMinutes, note: clean(req.body?.note || record.note, 300) });
  audit(req.org.id, req.user.id, 'clock_out', 'attendance', record.id, { workedMinutes });
  res.json({ attendance });
});
router.get('/shifts', requirePerm('hr', 'view'), (req, res) => res.json({ shifts: store.find('shifts', row => row.orgId === req.org.id) }));
router.post('/shifts', requirePerm('hr', 'create'), (req, res) => {
  const b = req.body || {};
  if (!clean(b.name) || !/^\d{2}:\d{2}$/.test(clean(b.startTime)) || !/^\d{2}:\d{2}$/.test(clean(b.endTime))) return res.status(400).json({ error: 'Shift name and 24-hour start/end times are required' });
  const shift = store.insert('shifts', { orgId: req.org.id, name: clean(b.name), startTime: clean(b.startTime,5), endTime: clean(b.endTime,5), graceMinutes: Math.max(0, Number(b.graceMinutes) || 0), active: b.active !== false });
  audit(req.org.id, req.user.id, 'create', 'shift', shift.id, { name: shift.name }); res.status(201).json({ shift });
});

/* Salary and payroll */
router.get('/salary-components', requirePerm('hr', 'view'), (req,res) => res.json({ components: store.find('salaryComponents', row => row.orgId === req.org.id), policy: policyFor(req.org.id) }));
router.post('/salary-components', requirePerm('hr', 'create'), (req,res) => {
  const b=req.body||{}; if(!clean(b.name)||Number(b.value)<0)return res.status(400).json({error:'Component name and non-negative value are required'});
  const component=store.insert('salaryComponents',{orgId:req.org.id,name:clean(b.name),kind:b.kind==='deduction'?'deduction':'earning',calculation:b.calculation==='percent'?'percent':'fixed',basis:b.basis==='ctc'?'ctc':'basic',value:r2(Number(b.value)||0),statutory:!!b.statutory,active:b.active!==false});
  audit(req.org.id,req.user.id,'create','salary_component',component.id,{name:component.name});res.status(201).json({component});
});
router.put('/payroll-policy', requirePerm('hr','edit'), (req,res) => {
  const b=req.body||{}, next={enablePf:b.enablePf!==false,pfEmployeeRate:r2(Number(b.pfEmployeeRate)||12),pfEmployerRate:r2(Number(b.pfEmployerRate)||12),pfWageCeiling:r2(Number(b.pfWageCeiling)||15000),enableEsi:b.enableEsi!==false,esiEmployeeRate:r2(Number(b.esiEmployeeRate)||0.75),esiEmployerRate:r2(Number(b.esiEmployerRate)||3.25),esiEligibility:r2(Number(b.esiEligibility)||21000),enableProfessionalTax:b.enableProfessionalTax!==false,defaultProfessionalTax:r2(Number(b.defaultProfessionalTax)||0)};
  const current=store.findOne('payrollPolicies',row=>row.orgId===req.org.id), policy=current?store.update('payrollPolicies',current.id,next):store.insert('payrollPolicies',{orgId:req.org.id,...next});
  audit(req.org.id,req.user.id,'update','payroll_policy',policy.id,{});res.json({policy});
});
router.get('/salary-structures', requirePerm('hr','view'), (req,res) => res.json({structures:store.find('salaryStructures',row=>row.orgId===req.org.id),adjustments:store.find('payrollAdjustments',row=>row.orgId===req.org.id).slice(-500)}));
router.post('/salary-structures', requirePerm('hr','create'), (req,res) => { const name=clean(req.body?.name,100),componentIds=Array.isArray(req.body?.componentIds)?req.body.componentIds.filter(id=>store.findOne('salaryComponents',row=>row.id===id&&row.orgId===req.org.id)):[];if(!name)return res.status(400).json({error:'Salary structure name is required'});const structure=store.insert('salaryStructures',{orgId:req.org.id,name,componentIds,active:req.body?.active!==false,createdBy:req.user.id});audit(req.org.id,req.user.id,'create','salary_structure',structure.id,{name});res.status(201).json({structure}); });
router.post('/payroll-adjustments', requirePerm('hr','edit'), (req,res) => { const employee=store.findOne('employees',row=>row.id===clean(req.body?.employeeId,80)&&row.orgId===req.org.id),period=/^\d{4}-\d{2}$/.test(clean(req.body?.period,7))?clean(req.body.period,7):null,amount=r2(Number(req.body?.amount)||0);if(!employee||!period||amount<=0||!clean(req.body?.label))return res.status(400).json({error:'Employee, period, label and positive amount are required'});const adjustment=store.insert('payrollAdjustments',{orgId:req.org.id,employeeId:employee.id,period,label:clean(req.body.label,100),kind:['earning','deduction','overtime','bonus','arrear','advance'].includes(req.body.kind)?req.body.kind:'earning',amount,status:'pending',createdBy:req.user.id});audit(req.org.id,req.user.id,'create','payroll_adjustment',adjustment.id,{period,amount});res.status(201).json({adjustment}); });
router.get('/payroll-runs', requirePerm('hr','view'), (req,res) => res.json({runs:store.find('payrollRuns',row=>row.orgId===req.org.id).sort((a,b)=>String(b.period).localeCompare(String(a.period))),payslips:store.find('payslips',row=>row.orgId===req.org.id).slice(-500),adjustments:store.find('payrollAdjustments',row=>row.orgId===req.org.id).slice(-500)}));
router.post('/payroll-runs', requirePerm('hr','create'), (req,res) => {
  const period=/^\d{4}-\d{2}$/.test(clean(req.body?.period,7))?clean(req.body.period,7):new Date().toISOString().slice(0,7);
  if(store.findOne('payrollRuns',row=>row.orgId===req.org.id&&row.period===period&&row.status!=='void'))return res.status(409).json({error:'A payroll run already exists for this period'});
  const policy=policyFor(req.org.id), components=store.find('salaryComponents',row=>row.orgId===req.org.id), staff=employees(req.org.id), run=store.insert('payrollRuns',{orgId:req.org.id,number:nextNumber(req.org.id,'payroll'),period,status:'draft',locked:false,createdBy:req.user.id,employeeCount:staff.length,policySnapshot:policy,totals:{gross:0,deductions:0,netPay:0,employerCost:0}});
  const calendarDays=new Date(Number(period.slice(0,4)),Number(period.slice(5,7)),0).getDate();
  const payslips=staff.map(employee=>{const attendance=store.find('attendanceRecords',row=>row.orgId===req.org.id&&row.employeeId===employee.id&&String(row.workDate).startsWith(period)&&row.status!=='absent'),approvedLeave=store.find('leaveRequests',row=>row.orgId===req.org.id&&row.employeeId===employee.id&&row.status==='approved'&&String(row.fromDate||row.startDate||'').startsWith(period)),payableDays=attendance.length?Math.min(calendarDays,attendance.length+approvedLeave.reduce((sum,row)=>sum+(Number(row.days)||1),0)):calendarDays,adjustments=store.find('payrollAdjustments',row=>row.orgId===req.org.id&&row.employeeId===employee.id&&row.period===period&&row.status==='pending');return store.insert('payslips',{orgId:req.org.id,payrollRunId:run.id,number:nextNumber(req.org.id,'payslip'),employeeId:employee.id,employeeName:employee.name,employeeEmail:employee.email||'',bankAccount:employee.bankAccount||employee.accountNumber||'',ifsc:employee.ifsc||'',period,status:'draft',...calculatePay(employee,components,policy,{payableFactor:payableDays/calendarDays,payableDays,calendarDays,adjustments})});});
  const totals=payslips.reduce((a,s)=>({gross:r2(a.gross+s.gross),deductions:r2(a.deductions+s.totalDeductions),netPay:r2(a.netPay+s.netPay),employerCost:r2(a.employerCost+s.totalEmployerCost)}),{gross:0,deductions:0,netPay:0,employerCost:0});
  const payrollRun=store.update('payrollRuns',run.id,{totals});audit(req.org.id,req.user.id,'create','payroll_run',run.id,{period,employeeCount:staff.length});res.status(201).json({payrollRun,payslips});
});
router.post('/payroll-runs/:id/approve', requirePerm('hr','approve'), (req,res) => {const run=store.findOne('payrollRuns',row=>row.id===req.params.id&&row.orgId===req.org.id);if(!run||run.status!=='draft')return res.status(409).json({error:'Only a draft payroll run can be approved'});const payrollRun=store.update('payrollRuns',run.id,{status:'approved',approvedAt:new Date().toISOString(),approvedBy:req.user.id,locked:true});audit(req.org.id,req.user.id,'approve','payroll_run',run.id,{period:run.period});res.json({payrollRun});});
router.post('/payroll-runs/:id/publish', requirePerm('hr','approve'), (req,res) => {
  const run=store.findOne('payrollRuns',row=>row.id===req.params.id&&row.orgId===req.org.id);if(!run)return res.status(404).json({error:'Payroll run not found'});if(!['draft','approved'].includes(run.status))return res.status(409).json({error:'Only a draft or approved payroll run can be published'});assertOpen(req.org.id,run.period+'-01');
  const expense=store.findOne('accounts',row=>row.orgId===req.org.id&&row.type==='expense'&&/salary|payroll/i.test(row.name)),payable=store.findOne('accounts',row=>row.orgId===req.org.id&&row.type==='liability'&&/salary|payroll/i.test(row.name));
  const journal=expense&&payable&&run.totals.netPay>0?store.insert('journals',{orgId:req.org.id,number:nextNumber(req.org.id,'journal'),date:run.period+'-01',narration:'Payroll payable '+run.period,posted:true,refType:'payroll',refId:run.id,lines:[{accountId:expense.id,debit:run.totals.netPay,credit:0},{accountId:payable.id,debit:0,credit:run.totals.netPay}]}):null;
  const payrollRun=store.update('payrollRuns',run.id,{status:'published',locked:true,approvedAt:run.approvedAt||new Date().toISOString(),approvedBy:run.approvedBy||req.user.id,publishedAt:new Date().toISOString(),publishedBy:req.user.id,journalId:journal?.id||null,accountingStatus:journal?'posted':'needs_account_mapping'});
  store.find('payslips',row=>row.orgId===req.org.id&&row.payrollRunId===run.id).forEach(row=>store.update('payslips',row.id,{status:'published',publishedAt:new Date().toISOString()}));
  store.find('payrollAdjustments',row=>row.orgId===req.org.id&&row.period===run.period&&row.status==='pending').forEach(row=>store.update('payrollAdjustments',row.id,{status:'applied',payrollRunId:run.id}));
  audit(req.org.id,req.user.id,'publish','payroll_run',run.id,{journalId:journal?.id||null});res.json({payrollRun,journal});
});
router.post('/payroll-runs/:id/reverse', requirePerm('hr','approve'), (req,res) => {const run=store.findOne('payrollRuns',row=>row.id===req.params.id&&row.orgId===req.org.id);if(!run||run.status!=='published')return res.status(409).json({error:'Only a published payroll can be reversed'});const journal=run.journalId?store.findOne('journals',row=>row.id===run.journalId&&row.orgId===req.org.id):null;if(journal)assertOpen(req.org.id,journal.date);const reversal=journal?store.insert('journals',{orgId:req.org.id,number:nextNumber(req.org.id,'journal'),date:new Date().toISOString().slice(0,10),narration:'Payroll reversal '+run.number,posted:true,refType:'payroll_reversal',refId:run.id,lines:(journal.lines||[]).map(row=>({accountId:row.accountId,debit:Number(row.credit)||0,credit:Number(row.debit)||0}))}):null;const payrollRun=store.update('payrollRuns',run.id,{status:'reversed',reversedAt:new Date().toISOString(),reversedBy:req.user.id,reversalJournalId:reversal?.id||null});store.find('payslips',row=>row.payrollRunId===run.id&&row.orgId===req.org.id).forEach(row=>store.update('payslips',row.id,{status:'reversed'}));audit(req.org.id,req.user.id,'reverse','payroll_run',run.id,{reversalJournalId:reversal?.id||null,reason:clean(req.body?.reason,300)});res.json({payrollRun,reversal});});
router.get('/payroll-runs/:id/bank-sheet', requirePerm('hr','view'), (req,res) => {const run=store.findOne('payrollRuns',row=>row.id===req.params.id&&row.orgId===req.org.id);if(!run)return res.status(404).json({error:'Payroll run not found'});res.json({run,rows:store.find('payslips',row=>row.payrollRunId===run.id&&row.orgId===req.org.id).map(row=>({employeeName:row.employeeName,bankAccount:row.bankAccount,ifsc:row.ifsc,amount:row.netPay,reference:row.number}))});});
router.get('/payslips/:id/pdf', requirePerm('hr','view'), (req,res) => {const slip=store.findOne('payslips',row=>row.id===req.params.id&&row.orgId===req.org.id);if(!slip)return res.status(404).json({error:'Payslip not found'});const doc=new PDFDocument({size:'A4',margin:48});res.setHeader('Content-Type','application/pdf');res.setHeader('Content-Disposition',`attachment; filename="${slip.number}.pdf"`);doc.pipe(res);doc.fontSize(20).text(req.org.name||'Tech Defenders',{align:'center'}).fontSize(15).text('PAYSLIP',{align:'center'}).moveDown();doc.fontSize(10).text(`Employee: ${slip.employeeName}`).text(`Period: ${slip.period}`).text(`Payslip: ${slip.number}`).moveDown();doc.fontSize(12).text('Earnings');(slip.earnings||[]).forEach(row=>doc.fontSize(10).text(`${row.name}: INR ${Number(row.amount).toFixed(2)}`));doc.moveDown().fontSize(12).text('Deductions');(slip.deductions||[]).forEach(row=>doc.fontSize(10).text(`${row.name}: INR ${Number(row.amount).toFixed(2)}`));doc.moveDown().fontSize(13).text(`Net pay: INR ${Number(slip.netPay).toFixed(2)}`,{align:'right'});doc.fontSize(9).fillColor('#666').text('System generated payslip.',{align:'center'});doc.end();});
router.post('/payslips/:id/email', requirePerm('hr','approve'), async(req,res,next) => {try{const slip=store.findOne('payslips',row=>row.id===req.params.id&&row.orgId===req.org.id),employee=slip&&store.findOne('employees',row=>row.id===slip.employeeId&&row.orgId===req.org.id),to=clean(req.body?.to||employee?.email||slip?.employeeEmail,180);if(!slip||!to)return res.status(400).json({error:'Payslip and employee email are required'});const result=await sendSystemEmail({to,name:slip.employeeName,subject:`Payslip ${slip.period} · ${req.org.name}`,text:`Hello ${slip.employeeName},\n\nYour payslip for ${slip.period} is available in Tech Defenders OS. Net pay: INR ${Number(slip.netPay).toFixed(2)}.\n\nSign in securely to view or download it.`});audit(req.org.id,req.user.id,'email','payslip',slip.id,{to:to.replace(/^(.{2}).*(@.*)$/,'$1***$2')});res.json({sent:true,provider:result.provider});}catch(error){next(error);}});
router.get('/my/payslips', requirePerm('hr','view'), (req,res) => res.json({payslips:store.find('payslips',row=>row.orgId===req.org.id&&(row.employeeId===req.user.employeeId||row.employeeId===req.user.id)&&row.status==='published')}));

/* Projects, work orders, timesheets and profitability */
router.get('/projects', requirePerm('projects','view'), (req,res) => res.json({projects:store.find('projects',row=>row.orgId===req.org.id).sort((a,b)=>String(b.createdAt).localeCompare(String(a.createdAt)))}));
router.get('/project-templates', requirePerm('projects','view'), (req,res) => res.json({templates:store.find('projectTemplates',row=>row.orgId===req.org.id&&row.active!==false).sort((a,b)=>a.name.localeCompare(b.name))}));
router.post('/project-templates', requirePerm('projects','create'), (req,res) => {
 const name=clean(req.body?.name,120),milestones=Array.isArray(req.body?.milestones)?req.body.milestones.slice(0,50).map(row=>({title:clean(row?.title,160),offsetDays:Math.max(0,Number(row?.offsetDays)||0),amount:r2(Number(row?.amount)||0)})).filter(row=>row.title):[],tasks=Array.isArray(req.body?.tasks)?req.body.tasks.slice(0,100).map(row=>({title:clean(row?.title,160),offsetDays:Math.max(0,Number(row?.offsetDays)||0),plannedHours:r2(Number(row?.plannedHours)||0),plannedCost:r2(Number(row?.plannedCost)||0),priority:['low','normal','high','urgent'].includes(row?.priority)?row.priority:'normal'})).filter(row=>row.title):[];
 if(!name)return res.status(400).json({error:'Template name is required'});
 if(store.findOne('projectTemplates',row=>row.orgId===req.org.id&&row.name.toLowerCase()===name.toLowerCase()&&row.active!==false))return res.status(409).json({error:'Project template already exists'});
 const template=store.insert('projectTemplates',{orgId:req.org.id,name,description:clean(req.body?.description,1000),defaultBudget:r2(Number(req.body?.defaultBudget)||0),milestones,tasks,active:true,createdBy:req.user.id});audit(req.org.id,req.user.id,'create','project_template',template.id,{name,milestones:milestones.length,tasks:tasks.length});res.status(201).json({template});
});
router.get('/projects-workload', requirePerm('projects','view'), (req,res) => {
 const users=store.find('users',row=>row.orgId===req.org.id),orders=store.find('workOrders',row=>row.orgId===req.org.id&&!['completed','cancelled'].includes(row.status)),time=store.find('timesheets',row=>row.orgId===req.org.id);
 const workload=users.map(user=>{const assigned=orders.filter(row=>row.assignedTo===user.id),logged=r2(time.filter(row=>row.userId===user.id).reduce((sum,row)=>sum+(Number(row.hours)||0),0));return {userId:user.id,name:user.name,email:user.email,openTasks:assigned.length,plannedHours:r2(assigned.reduce((sum,row)=>sum+(Number(row.plannedHours)||0),0)),loggedHours:logged};}).filter(row=>row.openTasks||row.loggedHours).sort((a,b)=>b.plannedHours-a.plannedHours);
 res.json({workload});
});
router.post('/projects', requirePerm('projects','create'), (req,res) => {
  const b=req.body||{}, customer=store.findOne('customers',row=>row.id===clean(b.customerId,80)&&row.orgId===req.org.id);if(!clean(b.name)||!customer)return res.status(400).json({error:'Project name and valid customer are required'});
  const project=store.insert('projects',{orgId:req.org.id,number:nextNumber(req.org.id,'project'),name:clean(b.name),customerId:customer.id,customerName:customer.name,status:'planned',budget:r2(Number(b.budget)||0),startDate:dateOnly(b.startDate),endDate:clean(b.endDate,10)||null,ownerId:clean(b.ownerId,80)||req.user.id,salesOrderId:clean(b.salesOrderId,80)||null,invoiceId:clean(b.invoiceId,80)||null,createdBy:req.user.id});
  audit(req.org.id,req.user.id,'create','project',project.id,{number:project.number});notify(req.org.id,{userId:project.ownerId,title:'New project assigned',body:project.name,type:'info',link:'#/projects/board'});res.status(201).json({project});
});
router.post('/projects/from-template', requirePerm('projects','create'), (req,res) => {
 const template=store.findOne('projectTemplates',row=>row.id===clean(req.body?.templateId,80)&&row.orgId===req.org.id&&row.active!==false),customer=store.findOne('customers',row=>row.id===clean(req.body?.customerId,80)&&row.orgId===req.org.id),name=clean(req.body?.name,160);
 if(!template||!customer||!name)return res.status(400).json({error:'Template, customer and project name are required'});
 const startDate=dateOnly(req.body?.startDate),start=new Date(startDate+'T00:00:00Z'),addDays=days=>new Date(start.getTime()+Math.max(0,Number(days)||0)*86400000).toISOString().slice(0,10);
 const project=store.insert('projects',{orgId:req.org.id,number:nextNumber(req.org.id,'project'),name,customerId:customer.id,customerName:customer.name,status:'planned',budget:r2(Number(req.body?.budget)||template.defaultBudget||0),startDate,endDate:clean(req.body?.endDate,10)||null,ownerId:clean(req.body?.ownerId,80)||req.user.id,templateId:template.id,createdBy:req.user.id});
 const milestones=(template.milestones||[]).map(row=>store.insert('projectMilestones',{orgId:req.org.id,projectId:project.id,title:row.title,dueDate:addDays(row.offsetDays),amount:r2(Number(row.amount)||0),status:'planned',ownerId:project.ownerId}));
 const workOrders=(template.tasks||[]).map(row=>store.insert('workOrders',{orgId:req.org.id,projectId:project.id,number:nextNumber(req.org.id,'workOrder'),title:row.title,status:'open',assignedTo:null,parentWorkOrderId:null,dependencyIds:[],priority:row.priority||'normal',dueDate:addDays(row.offsetDays),plannedHours:r2(Number(row.plannedHours)||0),plannedCost:r2(Number(row.plannedCost)||0),createdBy:req.user.id}));
 audit(req.org.id,req.user.id,'create_from_template','project',project.id,{templateId:template.id,milestones:milestones.length,tasks:workOrders.length});notify(req.org.id,{userId:project.ownerId,title:'New project assigned',body:project.name,type:'info',link:'#/projects/board'});res.status(201).json({project,milestones,workOrders});
});
router.get('/projects/:id', requirePerm('projects','view'), (req,res) => {
 const project=store.findOne('projects',row=>row.id===req.params.id&&row.orgId===req.org.id);if(!project)return res.status(404).json({error:'Project not found'});
 const milestones=store.find('projectMilestones',row=>row.orgId===req.org.id&&row.projectId===project.id).sort((a,b)=>String(a.dueDate||'').localeCompare(String(b.dueDate||'')));
 const workOrders=store.find('workOrders',row=>row.orgId===req.org.id&&row.projectId===project.id).sort((a,b)=>String(b.createdAt).localeCompare(String(a.createdAt)));
 const timesheets=store.find('timesheets',row=>row.orgId===req.org.id&&row.projectId===project.id).sort((a,b)=>String(b.workDate).localeCompare(String(a.workDate)));
 const expenses=store.find('projectExpenses',row=>row.orgId===req.org.id&&row.projectId===project.id).sort((a,b)=>String(b.expenseDate).localeCompare(String(a.expenseDate)));
 res.json({project,milestones,workOrders,timesheets,expenses});
});
router.post('/projects/:id/milestones', requirePerm('projects','edit'), (req,res) => {
 const project=store.findOne('projects',row=>row.id===req.params.id&&row.orgId===req.org.id);if(!project||!clean(req.body?.title))return res.status(400).json({error:'Valid project and milestone title are required'});const milestone=store.insert('projectMilestones',{orgId:req.org.id,projectId:project.id,title:clean(req.body.title),dueDate:clean(req.body.dueDate,10)||null,amount:r2(Number(req.body.amount)||0),status:'planned',ownerId:clean(req.body.ownerId,80)||project.ownerId});audit(req.org.id,req.user.id,'create','project_milestone',milestone.id,{projectId:project.id});res.status(201).json({milestone});
});
router.patch('/projects/:id/milestones/:milestoneId', requirePerm('projects','edit'), (req,res) => {
 const project=store.findOne('projects',row=>row.id===req.params.id&&row.orgId===req.org.id),milestone=store.findOne('projectMilestones',row=>row.id===req.params.milestoneId&&row.projectId===req.params.id&&row.orgId===req.org.id);if(!project||!milestone)return res.status(404).json({error:'Milestone not found'});
 const patch={};if(req.body?.title!==undefined)patch.title=clean(req.body.title);if(req.body?.dueDate!==undefined)patch.dueDate=clean(req.body.dueDate,10)||null;if(req.body?.amount!==undefined)patch.amount=r2(Number(req.body.amount)||0);if(req.body?.status!==undefined){if(!['planned','in_progress','completed','blocked'].includes(req.body.status))return res.status(400).json({error:'Invalid milestone status'});patch.status=req.body.status;}const updated=store.update('projectMilestones',milestone.id,patch);audit(req.org.id,req.user.id,'update','project_milestone',milestone.id,patch);res.json({milestone:updated});
});
router.post('/projects/:id/work-orders', requirePerm('projects','create'), (req,res) => {
 const project=store.findOne('projects',row=>row.id===req.params.id&&row.orgId===req.org.id);if(!project||!clean(req.body?.title))return res.status(400).json({error:'Valid project and work order title are required'});const parentWorkOrderId=clean(req.body?.parentWorkOrderId,80)||null;if(parentWorkOrderId&&!store.findOne('workOrders',row=>row.id===parentWorkOrderId&&row.projectId===project.id&&row.orgId===req.org.id))return res.status(400).json({error:'Parent task must belong to this project'});const dependencyIds=Array.isArray(req.body?.dependencyIds)?[...new Set(req.body.dependencyIds.map(id=>clean(id,80)).filter(id=>store.findOne('workOrders',row=>row.id===id&&row.projectId===project.id&&row.orgId===req.org.id)))]:[];const assignedTo=clean(req.body.assignedTo,80)||null;if(assignedTo&&!store.findOne('users',row=>row.id===assignedTo&&row.orgId===req.org.id))return res.status(400).json({error:'Assignee must belong to this workspace'});const workOrder=store.insert('workOrders',{orgId:req.org.id,projectId:project.id,number:nextNumber(req.org.id,'workOrder'),title:clean(req.body.title),status:'open',assignedTo,parentWorkOrderId,dependencyIds,priority:['low','normal','high','urgent'].includes(req.body?.priority)?req.body.priority:'normal',dueDate:clean(req.body?.dueDate,10)||null,plannedHours:r2(Number(req.body.plannedHours)||0),plannedCost:r2(Number(req.body.plannedCost)||0),createdBy:req.user.id});audit(req.org.id,req.user.id,'create','work_order',workOrder.id,{projectId:project.id,parentWorkOrderId,dependencies:dependencyIds.length});if(assignedTo)notify(req.org.id,{userId:assignedTo,title:'Project task assigned',body:workOrder.title,type:'info',link:'#/projects/board'});res.status(201).json({workOrder});
});
router.patch('/projects/:id/work-orders/:workOrderId', requirePerm('projects','edit'), (req,res) => {
 const project=store.findOne('projects',row=>row.id===req.params.id&&row.orgId===req.org.id),order=store.findOne('workOrders',row=>row.id===req.params.workOrderId&&row.projectId===req.params.id&&row.orgId===req.org.id);if(!project||!order)return res.status(404).json({error:'Work order not found'});
 const patch={};if(req.body?.title!==undefined)patch.title=clean(req.body.title);if(req.body?.assignedTo!==undefined){patch.assignedTo=clean(req.body.assignedTo,80)||null;if(patch.assignedTo&&!store.findOne('users',row=>row.id===patch.assignedTo&&row.orgId===req.org.id))return res.status(400).json({error:'Assignee must belong to this workspace'});}if(req.body?.plannedHours!==undefined)patch.plannedHours=r2(Number(req.body.plannedHours)||0);if(req.body?.plannedCost!==undefined)patch.plannedCost=r2(Number(req.body.plannedCost)||0);if(req.body?.dueDate!==undefined)patch.dueDate=clean(req.body.dueDate,10)||null;if(req.body?.priority!==undefined){if(!['low','normal','high','urgent'].includes(req.body.priority))return res.status(400).json({error:'Invalid priority'});patch.priority=req.body.priority;}if(req.body?.dependencyIds!==undefined){if(!Array.isArray(req.body.dependencyIds))return res.status(400).json({error:'Dependencies must be an array'});patch.dependencyIds=[...new Set(req.body.dependencyIds.map(id=>clean(id,80)).filter(id=>id!==order.id&&store.findOne('workOrders',row=>row.id===id&&row.projectId===project.id&&row.orgId===req.org.id)))];}if(req.body?.status!==undefined){if(!['open','in_progress','completed','blocked','cancelled'].includes(req.body.status))return res.status(400).json({error:'Invalid work-order status'});if(req.body.status==='in_progress'&&(order.dependencyIds||[]).some(id=>store.findOne('workOrders',row=>row.id===id&&row.orgId===req.org.id)?.status!=='completed'))return res.status(409).json({error:'Complete dependent tasks before starting this task'});patch.status=req.body.status;}const updated=store.update('workOrders',order.id,patch);audit(req.org.id,req.user.id,'update','work_order',order.id,patch);res.json({workOrder:updated});
});
router.post('/projects/:id/expenses', requirePerm('projects','edit'), (req,res) => {
 const project=store.findOne('projects',row=>row.id===req.params.id&&row.orgId===req.org.id),amount=r2(Number(req.body?.amount)||0),description=clean(req.body?.description,200);if(!project||!description||amount<=0)return res.status(400).json({error:'Valid project, description and positive amount are required'});const expense=store.insert('projectExpenses',{orgId:req.org.id,projectId:project.id,description,amount,category:clean(req.body?.category,80)||'other',expenseDate:dateOnly(req.body?.expenseDate),billable:req.body?.billable!==false,createdBy:req.user.id});audit(req.org.id,req.user.id,'create','project_expense',expense.id,{projectId:project.id,amount});res.status(201).json({expense});
});
router.get('/projects/:id/timeline', requirePerm('projects','view'), (req,res) => {
 const project=store.findOne('projects',row=>row.id===req.params.id&&row.orgId===req.org.id);if(!project)return res.status(404).json({error:'Project not found'});const milestones=store.find('projectMilestones',row=>row.orgId===req.org.id&&row.projectId===project.id).map(row=>({id:row.id,type:'milestone',title:row.title,start:row.dueDate,end:row.dueDate,status:row.status})),tasks=store.find('workOrders',row=>row.orgId===req.org.id&&row.projectId===project.id).map(row=>({id:row.id,type:row.parentWorkOrderId?'subtask':'task',title:row.title,start:project.startDate,end:row.dueDate||project.endDate||project.startDate,status:row.status,parentId:row.parentWorkOrderId||null,dependencyIds:row.dependencyIds||[],priority:row.priority||'normal'}));res.json({project,items:[...milestones,...tasks].sort((a,b)=>String(a.end||'').localeCompare(String(b.end||'')))});
});
router.post('/projects/:id/timesheets', requirePerm('projects','create'), (req,res) => {
 const project=store.findOne('projects',row=>row.id===req.params.id&&row.orgId===req.org.id),hours=r2(Number(req.body?.hours)||0);if(!project||hours<=0||hours>24)return res.status(400).json({error:'A valid project and 0–24 hours are required'});const timesheet=store.insert('timesheets',{orgId:req.org.id,projectId:project.id,workOrderId:clean(req.body?.workOrderId,80)||null,userId:req.user.id,workDate:dateOnly(req.body?.workDate),hours,rate:r2(Number(req.body?.rate)||0),note:clean(req.body?.note,500),status:'submitted'});audit(req.org.id,req.user.id,'create','timesheet',timesheet.id,{projectId:project.id,hours});res.status(201).json({timesheet});
});
router.get('/projects/:id/profitability', requirePerm('projects','view'), (req,res) => {
 const project=store.findOne('projects',row=>row.id===req.params.id&&row.orgId===req.org.id);if(!project)return res.status(404).json({error:'Project not found'});const time=store.find('timesheets',row=>row.orgId===req.org.id&&row.projectId===project.id),orders=store.find('workOrders',row=>row.orgId===req.org.id&&row.projectId===project.id),expenses=store.find('projectExpenses',row=>row.orgId===req.org.id&&row.projectId===project.id),invoice=project.invoiceId?store.findOne('invoices',row=>row.id===project.invoiceId&&row.orgId===req.org.id):null,revenue=r2(Number(invoice?.totals?.grandTotal)||Number(project.budget)||0),labourCost=r2(time.reduce((s,row)=>s+(Number(row.hours)||0)*(Number(row.rate)||0),0)),plannedCost=r2(orders.reduce((s,row)=>s+(Number(row.plannedCost)||0),0)),expenseCost=r2(expenses.reduce((s,row)=>s+(Number(row.amount)||0),0)),cost=r2(labourCost+plannedCost+expenseCost);res.json({project,revenue,labourCost,plannedCost,expenseCost,cost,profit:r2(revenue-cost),marginPercent:revenue?r2((revenue-cost)/revenue*100):0,hours:r2(time.reduce((s,row)=>s+(Number(row.hours)||0),0)),budgetVariance:r2(Number(project.budget||0)-cost)});
});

/* Operations inbox, alerts and mentions */
router.get('/inbox', requirePerm('operations','view'), (req,res) => {
 const orgId=req.org.id,userId=req.user.id,tasks=store.find('tasks',row=>row.orgId===orgId&&row.status!=='done'&&(!row.assignedTo||row.assignedTo===userId)),approvals=store.find('approvalRequests',row=>row.orgId===orgId&&row.status==='pending'),alerts=store.find('tickets',row=>row.orgId===orgId&&!['closed','resolved'].includes(row.status)&&row.slaDueAt&&new Date(row.slaDueAt)<new Date()),notifications=store.find('notifications',row=>row.orgId===orgId&&!row.read&&(!row.userId||row.userId===userId)).slice(-50).reverse(),activity=store.find('auditEvents',row=>row.orgId===orgId).slice(-50).reverse();res.json({tasks,approvals,alerts,notifications,activity,counts:{myWork:tasks.length,pendingApprovals:approvals.length,slaAlerts:alerts.length,unreadNotifications:notifications.length}});
});
router.post('/inbox/mentions', requirePerm('operations','create'), (req,res) => {
 const user=store.findOne('users',row=>row.id===clean(req.body?.userId,80)&&row.orgId===req.org.id&&row.active);if(!user||!clean(req.body?.message))return res.status(400).json({error:'An active colleague and message are required'});const mention=store.insert('mentions',{orgId:req.org.id,userId:user.id,authorId:req.user.id,entityType:clean(req.body?.entityType,50),entityId:clean(req.body?.entityId,80),message:clean(req.body.message,1000),status:'unread'});notify(req.org.id,{userId:user.id,title:'You were mentioned',body:mention.message,type:'info',link:clean(req.body?.link,200)||'#/operations/inbox'});audit(req.org.id,req.user.id,'mention','mention',mention.id,{userId:user.id});res.status(201).json({mention});
});
module.exports = router;
