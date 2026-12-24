import { z } from 'zod';
export function installDashboardInsights(app,protect,prisma){
  app.get('/api/dashboard/portfolio',protect,async(req,res)=>{
    if(!['OWNER','ACCOUNTANT','PROJECT_MANAGER'].includes(req.auth.role))return res.sendStatus(403);
    const v=z.object({projectId:z.string().optional(),from:z.iso.date().optional(),to:z.iso.date().optional()}).refine(x=>!x.from||!x.to||x.from<=x.to,'Invalid date range').parse(req.query);
    const org=req.auth.organizationId,scoped=req.auth.role==='PROJECT_MANAGER';
    const projects=await prisma.project.findMany({where:{organizationId:org,...(v.projectId?{id:v.projectId}:{}),...(scoped?{members:{some:{userId:req.auth.sub}}}:{})},include:{milestones:true}});
    if(v.projectId&&!projects.length)return res.sendStatus(404);
    const ids=projects.map(p=>p.id),range={...(v.from?{gte:new Date(v.from+'T00:00:00+05:30')}:{}),...(v.to?{lte:new Date(v.to+'T23:59:59.999+05:30')}:{} )};
    const [expenses,payments,invoices]=await Promise.all([
      prisma.expense.findMany({where:{organizationId:org,projectId:{in:ids},status:'APPROVED',incurredAt:range},select:{projectId:true,amountPaise:true,category:true,incurredAt:true}}),
      prisma.invoicePayment.findMany({where:{organizationId:org,invoice:{projectId:{in:ids}},receivedAt:range},select:{amountPaise:true,receivedAt:true}}),
      prisma.invoice.findMany({where:{organizationId:org,projectId:{in:ids}},select:{totalPaise:true,paidPaise:true}})
    ]);
    const sum=(xs,k)=>xs.reduce((a,x)=>a+x[k],0n);
    const categories=Object.create(null);for(const e of expenses)categories[e.category]=(categories[e.category]||0n)+e.amountPaise;
    const months={};for(const [rows,key,field] of [[expenses,'incurredAt','cost'],[payments,'receivedAt','received']]){
      for(const x of rows){const parts=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit'}).formatToParts(x[key]).map(p=>[p.type,p.value]));const month=parts.year+'-'+parts.month;const b=months[month]||={cost:0n,received:0n};b[field]+=x.amountPaise;}
    }
    res.json({projects:projects.map(p=>{const cost=sum(expenses.filter(e=>e.projectId===p.id),'amountPaise');const weight=p.milestones.reduce((a,m)=>a+Number(m.weight),0),done=p.milestones.filter(m=>m.status==='COMPLETED').reduce((a,m)=>a+Number(m.weight),0);return {id:p.id,name:p.name,status:p.status,budgetPaise:String(p.budgetPaise),costPaise:String(cost),marginPaise:String(p.contractValuePaise-cost),progress:weight?Math.round(done/weight*100):null};}),
      categories:Object.entries(categories).map(([name,value])=>({name,amountPaise:String(value)})),
      months:Object.entries(months).sort().map(([month,v])=>({month,costPaise:String(v.cost),receivedPaise:String(v.received)})),
      outstandingPaise:String(sum(invoices,'totalPaise')-sum(invoices,'paidPaise')),
      note:'Costs and receipts use the selected dates. Outstanding balances and budgets use all dates.'});
  });
}
