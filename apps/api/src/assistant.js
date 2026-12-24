import { z } from 'zod';
import { receivedValue } from './finance.js';
import { providers } from './ai-providers.js';

const request = z.object({ question: z.string().trim().min(3).max(1000), history: z.array(z.object({ role: z.enum(['user','assistant']), text: z.string().max(1500) })).max(8).default([]) });
const args = z.object({ projectId: z.string().optional() }).strict();
const names = ['business_overview','project_summary','project_expenses','budget_variance','project_profitability','client_receivables','labour_payables','supplier_payables','inventory_status','low_stock','supplier_prices','project_risks','forecast_project_cost'];
const declarations = names.map(name => ({ name, description: `Read authorized ${name.replaceAll('_',' ')} records. Optionally filter by project ID.`, parameters: { type: 'OBJECT', properties: { projectId: { type: 'STRING' } } } }));
const sum = (rows, field) => rows.reduce((a, x) => a + x[field], 0n);
const inr = n => { const sign = n < 0n ? '-' : ''; const a = n < 0n ? -n : n; return `${sign}₹${(a / 100n).toLocaleString('en-IN')}.${String(a % 100n).padStart(2,'0')}`; };
const ref = (type, id, label, path) => ({ type, id, label, path });

export function selectTool(question) {
  const q = question.toLowerCase();
  if (/forecast|predict|cost.to.complete|अंदाज/.test(q)) return 'forecast_project_cost';
  if (/stock|material|inventory|साठा|सामग्री/.test(q)) return 'low_stock';
  if (/wage|labour|labor|worker|मजदूरी/.test(q)) return 'labour_payables';
  if (/(supplier|vendor).*(pay|owe|due|balance)/.test(q)) return 'supplier_payables';
  if (/supplier|vendor|supplier price/.test(q)) return 'supplier_prices';
  if (/receivable|owe|invoice|payment|बकाया/.test(q)) return 'client_receivables';
  if (/risk|overdue|जोखिम/.test(q)) return 'project_risks';
  if (/budget|बजट/.test(q)) return 'budget_variance';
  if (/profit|margin|loss|नफा|लाभ/.test(q)) return 'project_profitability';
  if (/expense|cost|spend|खर्च/.test(q)) return 'project_expenses';
  return 'business_overview';
}

export async function runTool(name, input, auth, prisma) {
  const { projectId } = args.parse(input);
  if (!names.includes(name)) throw Error('Unknown tool');
  const financial = ['OWNER','ACCOUNTANT','PROJECT_MANAGER'].includes(auth.role);
  const inventory = ['OWNER','ACCOUNTANT','STORE_MANAGER'].includes(auth.role);
  if (['inventory_status','low_stock','supplier_prices'].includes(name) ? !inventory : !financial) throw Error('Your role cannot access this information');
  const scoped = ['PROJECT_MANAGER','SUPERVISOR'].includes(auth.role);
  const projectWhere = { organizationId: auth.organizationId, ...(projectId ? { id: projectId } : {}), ...(scoped ? { members: { some: { userId: auth.sub } } } : {}) };
  const projects = await prisma.project.findMany({ where: projectWhere, take: 501 });
  if(projects.length>500)throw Error('Too many projects. Choose a project first');
  if (projectId && !projects.length) throw Error('Project not found or access denied');
  const ids = projects.map(p => p.id), org = auth.organizationId;
  if (name === 'supplier_payables') {
    if (!['OWNER','ACCOUNTANT'].includes(auth.role)) throw Error('Supplier balances require owner or accountant access');
    const orders=await prisma.purchaseOrder.findMany({where:{organizationId:org},include:{items:true,payments:true,supplier:true}});
    const rows=orders.map(o=>({number:o.number,supplier:o.supplier.name,balancePaise:String(receivedValue(o.items)-sum(o.payments,'amountPaise'))}));
    return {answer:`Recorded supplier payables total ${inr(rows.reduce((a,r)=>a+BigInt(r.balancePaise),0n))}.`,rows,sources:orders.map(o=>ref('purchase_order',o.id,o.number,'/purchase-orders'))};
  }
  if (name === 'inventory_status' || name === 'low_stock') {
    const materials = await prisma.material.findMany({ where: { organizationId: org }, include: { movements: true }, take: 500 });
    const rows = materials.map(m => ({ id: m.id, name: m.name, unit: m.unit, stock: m.movements.reduce((a,x) => a + (['RECEIPT','ADJUSTMENT'].includes(x.type) ? 1 : -1) * Number(x.quantity), 0), minimum: Number(m.minimumStock) })).filter(m => name !== 'low_stock' || m.stock <= m.minimum);
    return { answer: rows.length ? rows.map(m => `${m.name}: ${m.stock} ${m.unit} (minimum ${m.minimum}).`).join('\n') : 'No matching material records.', rows, sources: rows.map(m => ref('material',m.id,m.name,'/inventory')) };
  }
  if (name === 'labour_payables') {
    if (!['OWNER','ACCOUNTANT'].includes(auth.role)) throw Error('Labour balances require owner or accountant access');
    const workers = await prisma.worker.findMany({ where: { organizationId: org }, include: { attendance: true, payments: true }, take: 500 });
    const rows = workers.map(w => ({ id:w.id, name:w.name, balancePaise:String(sum(w.attendance,'payablePaise') - sum(w.payments,'amountPaise')) }));
    return { answer: `Recorded net labour balance is ${inr(rows.reduce((a,w) => a + BigInt(w.balancePaise),0n))}.`, rows, sources: rows.map(w => ref('worker',w.id,w.name,'/workforce')) };
  }
  if (name === 'supplier_prices') {
    const lines = await prisma.purchaseOrderItem.findMany({ where: { purchaseOrder: { organizationId: org } }, include: { material:true, purchaseOrder: { include: { supplier:true } } }, take: 1000 });
    const rows = lines.map(x => ({ material:x.material.name, supplier:x.purchaseOrder.supplier.name, unitCostPaise:String(x.unitCostPaise), order:x.purchaseOrder.number }));
    return { answer: rows.length ? rows.map(x => `${x.material}: ${x.supplier}, ${inr(BigInt(x.unitCostPaise))} per unit (${x.order}).`).join('\n') : 'No purchase order prices are recorded.', rows, sources: rows.map(x => ref('purchase_order',x.order,x.order,'/purchase-orders')) };
  }
  const [expenses, invoices, milestones] = await Promise.all([
    prisma.expense.findMany({ where: { organizationId: org, status:'APPROVED', ...(scoped || projectId ? { projectId: { in:ids } } : {}) }, orderBy: { incurredAt:'desc' }, take:5001 }),
    prisma.invoice.findMany({ where: { organizationId: org, ...(scoped || projectId ? { projectId: { in:ids } } : {}) }, take:5001 }),
    prisma.milestone.findMany({ where: { projectId: { in:ids } }, take:5001 }),
  ]);
  if(expenses.length>5000||invoices.length>5000||milestones.length>5000)throw Error('Too many records. Choose a project first');
  const rows = projects.map(p => {
    const spent = sum(expenses.filter(e => e.projectId === p.id),'amountPaise');
    const ms = milestones.filter(m => m.projectId === p.id), weight = ms.reduce((a,m) => a + Number(m.weight),0), done = ms.filter(m => m.status === 'COMPLETED').reduce((a,m) => a + Number(m.weight),0);
    return { id:p.id, name:p.name, budgetPaise:String(p.budgetPaise), contractPaise:String(p.contractValuePaise), spentPaise:String(spent), variancePaise:String(p.budgetPaise-spent), marginPaise:String(p.contractValuePaise-spent), progress:weight ? done/weight : null };
  });
  const sources = rows.map(p => ref('project',p.id,p.name,`/projects/${p.id}`));
  if (name === 'client_receivables') {
    const balance = sum(invoices,'totalPaise') - sum(invoices,'paidPaise');
    return { answer:`Outstanding client invoices total ${inr(balance)}.`, rows:invoices.map(i => ({ number:i.number, outstandingPaise:String(i.totalPaise-i.paidPaise) })), sources:invoices.map(i => ref('invoice',i.id,i.number,'/invoices')) };
  }
  if (name === 'project_expenses') return { answer:`Approved recorded expenses total ${inr(sum(expenses,'amountPaise'))}.`, rows:expenses.slice(0,100).map(e => ({ description:e.description, amountPaise:String(e.amountPaise), date:e.incurredAt })), sources:expenses.slice(0,20).map(e => ref('expense',e.id,e.description,'/expenses')) };
  if (name === 'forecast_project_cost') {
    const forecasts = rows.map(p => ({ project:p.name, estimatePaise:p.progress && p.progress >= .2 ? String((BigInt(p.spentPaise)*1000000n+BigInt(Math.round(p.progress*1000000))/2n)/BigInt(Math.round(p.progress*1000000))) : null, assumption:'Constant spending rate per unit of completed milestone weight; excludes future commitments.' }));
    return { answer: forecasts.length ? forecasts.map(f => `${f.project}: ${f.estimatePaise === null ? 'insufficient completed milestone weight for an estimate' : `baseline estimated total ${inr(BigInt(f.estimatePaise))}`}.`).join('\n') : 'No projects available.', rows:forecasts, sources };
  }
  const detail = name === 'budget_variance' || name === 'project_risks' ? p => `budget remaining ${inr(BigInt(p.variancePaise))}` : name === 'project_profitability' ? p => `recorded contract margin ${inr(BigInt(p.marginPaise))}` : p => `approved expenses ${inr(BigInt(p.spentPaise))}`;
  return { answer: rows.length ? rows.map(p => `${p.name}: ${detail(p)}.`).join('\n') : 'No authorized projects found.', rows, sources };
}

export function installAssistant(app, protect, prisma) {
  app.post('/api/assistant', protect, async (req,res) => {
    const body = request.parse(req.body);
    const previous=body.history.filter(h=>h.role==='user').at(-1)?.text||'';
    const question=/^(and |what about |how about |उसका|त्याचे)/i.test(body.question)?previous+' '+body.question:body.question;
    let selection=await providers.local.select({question,selectTool});
    if(process.env.GEMINI_API_KEY){
      try{selection=await providers.gemini.select({body,declarations,allowed:names,parseArgs:v=>args.parse(v)});}catch{}
    }
    const {tool,input,provider}=selection;
    try { const result = await runTool(tool,input,req.auth,prisma); res.json({ ...result, tool, provider, asOf:new Date().toISOString() }); }
    catch (error) { res.status(403).json({ error:error.message }); }
  });
}
