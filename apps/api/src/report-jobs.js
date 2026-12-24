import { Queue, Worker } from 'bullmq';
import { z } from 'zod';
import { connection } from './notifications.js';
import { receivedValue } from './finance.js';

const types=['business','project','site','expenses','wages','inventory','suppliers','receivables','budget','profitability'];
const rupees=n=>String(n);
const sum=(xs,k)=>xs.reduce((a,x)=>a+x[k],0n);
const queueName='constructiq-reports';
export function reportQueue(){return new Queue(queueName,{connection:connection()});}
async function snapshot(prisma,auth,input) {
  const org=auth.organizationId, scoped=auth.role==='PROJECT_MANAGER';
  if(['project','site'].includes(input.type)&&!input.projectId)throw Object.assign(Error('Choose a project'),{status:400});
  if(input.projectId&&['inventory','suppliers'].includes(input.type))throw Object.assign(Error('This report does not support project filtering'),{status:400});
  if(!['OWNER','ACCOUNTANT','PROJECT_MANAGER'].includes(auth.role))throw Object.assign(Error('Access denied'),{status:403});
  if(scoped&&!['project','site','budget','profitability','expenses'].includes(input.type))throw Object.assign(Error('Access denied'),{status:403});
  const projects=await prisma.project.findMany({where:{organizationId:org,...(input.projectId?{id:input.projectId}:{}),...(scoped?{members:{some:{userId:auth.sub}}}:{})}});
  if(input.projectId&&!projects.length)throw Object.assign(Error('Project not found'),{status:404});
  const ids=projects.map(p=>p.id);
  const projectNames=new Map(projects.map(p=>[p.id,p.name]));
  const orgRow=await prisma.organization.findUnique({where:{id:org},select:{name:true}});
  const range={...(input.from?{gte:new Date(input.from+'T00:00:00+05:30')}:{}),...(input.to?{lte:new Date(input.to+'T23:59:59.999+05:30')}:{} )};
  const dateWhere=Object.keys(range).length?range:undefined;
  const scope=scoped||input.projectId?{projectId:{in:ids}}:{};
  let columns=[],rows=[];
  if(['business','project','budget','profitability'].includes(input.type)){
    const expenses=await prisma.expense.findMany({where:{organizationId:org,status:'APPROVED',projectId:{in:ids},incurredAt:dateWhere}});
    const invoices=await prisma.invoice.findMany({where:{organizationId:org,projectId:{in:ids}}});
    columns=['Project','Contract (paise)','Budget (paise)','Approved costs (paise)','Budget remaining (paise)','Recorded margin (paise)','Outstanding invoices (paise)'];
    rows=projects.map(p=>{const cost=sum(expenses.filter(e=>e.projectId===p.id),'amountPaise'),inv=invoices.filter(i=>i.projectId===p.id);return [p.name,rupees(p.contractValuePaise),rupees(p.budgetPaise),rupees(cost),rupees(p.budgetPaise-cost),rupees(p.contractValuePaise-cost),rupees(sum(inv,'totalPaise')-sum(inv,'paidPaise'))];});
  } else if(input.type==='expenses'){
    columns=['Date','Project','Category','Description','Amount (paise)','Status'];
    const data=await prisma.expense.findMany({where:{organizationId:org,...scope,incurredAt:dateWhere},orderBy:{incurredAt:'desc'},take:5001});
    rows=data.map(e=>[e.incurredAt.toISOString().slice(0,10),projectNames.get(e.projectId)||'Unassigned',e.category,e.description,rupees(e.amountPaise),e.status]);
  } else if(input.type==='site'){
    columns=['Date','Project','Work completed','Issues','Delays','Safety','Status'];
    const data=await prisma.dailySiteReport.findMany({where:{organizationId:org,projectId:{in:ids},reportDate:dateWhere},orderBy:{reportDate:'desc'},take:5001});
    rows=data.map(r=>[r.reportDate.toISOString().slice(0,10),projectNames.get(r.projectId)||'',r.workCompleted,r.issues||'',r.delays||'',r.safetyNotes||'',r.status]);
  } else if(input.type==='wages'){
    columns=['Date','Worker','Project','Status','Wage rate (paise)','Payable (paise)'];
    const data=await prisma.attendance.findMany({where:{organizationId:org,...scope,workDate:dateWhere},include:{worker:{select:{name:true}}},take:5001});
    rows=data.map(a=>[a.workDate.toISOString().slice(0,10),a.worker.name,projectNames.get(a.projectId)||'',a.status,rupees(a.wageRatePaise),rupees(a.payablePaise)]);
  } else if(input.type==='inventory'){
    columns=['Material','Unit','Net stock','Minimum'];
    const data=await prisma.material.findMany({where:{organizationId:org},include:{movements:true},take:5001});
    rows=data.map(m=>[m.name,m.unit,String(m.movements.filter(x=>!dateWhere||(!range.gte||x.createdAt>=range.gte)&&(!range.lte||x.createdAt<=range.lte)).reduce((a,x)=>a+(['RECEIPT','ADJUSTMENT'].includes(x.type)?1:-1)*Number(x.quantity),0)),String(m.minimumStock)]);
  } else if(input.type==='suppliers'){
    columns=['Order','Supplier','Received value (paise)','Paid (paise)','Outstanding (paise)'];
    const data=await prisma.purchaseOrder.findMany({where:{organizationId:org,createdAt:dateWhere},include:{supplier:true,items:true,payments:true},take:5001});
    rows=data.map(o=>[o.number,o.supplier.name,rupees(receivedValue(o.items)),rupees(sum(o.payments,'amountPaise')),rupees(receivedValue(o.items)-sum(o.payments,'amountPaise'))]);
  } else if(input.type==='receivables'){
    columns=['Invoice','Client','Due date','Invoiced (paise)','Received (paise)','Outstanding (paise)'];
    const data=await prisma.invoice.findMany({where:{organizationId:org,...scope,createdAt:dateWhere},include:{client:true},take:5001});
    rows=data.map(i=>[i.number,i.client.name,i.dueDate?.toISOString().slice(0,10)||'',rupees(i.totalPaise),rupees(i.paidPaise),rupees(i.totalPaise-i.paidPaise)]);
  }
  if(rows.length>5000)throw Object.assign(Error('Report exceeds 5000 rows. Narrow the date range.'),{status:400});
  return {organization:orgRow.name,title:input.type+' report',generated_at:new Date().toISOString(),columns,rows,access_role:auth.role,project_ids:ids};
}
export function installReportJobs(app,protect,prisma) {
  app.post('/api/report-jobs',protect,async(req,res)=>{
    const v=z.object({type:z.enum(types),format:z.enum(['pdf','xlsx','csv']),projectId:z.string().optional(),from:z.iso.date().optional(),to:z.iso.date().optional()}).refine(x=>!x.from||!x.to||x.from<=x.to,'Invalid date range').parse(req.body);
    const data=await snapshot(prisma,req.auth,v);
    const job=await prisma.reportJob.create({data:{organizationId:req.auth.organizationId,requestedBy:req.auth.sub,title:data.title,format:v.format,snapshot:data}});
    res.status(201).json({id:job.id,status:job.status});
  });
  const own=req=>({organizationId:req.auth.organizationId,requestedBy:req.auth.sub});
  app.get('/api/report-jobs',protect,async(req,res)=>{
    const jobs=await prisma.reportJob.findMany({where:own(req),select:{id:true,title:true,format:true,status:true,error:true,createdAt:true},orderBy:{createdAt:'desc'},take:100});
    res.json(jobs);
  });
  app.get('/api/report-jobs/:id/download',protect,async(req,res)=>{
    const job=await prisma.reportJob.findFirst({where:{id:req.params.id,...own(req)}});
    if(!job)return res.sendStatus(404);
    if(job.snapshot.access_role!==req.auth.role)return res.sendStatus(403);
    if(req.auth.role==='PROJECT_MANAGER'){
      const ids=job.snapshot.project_ids||[];
      const count=await prisma.project.count({where:{organizationId:req.auth.organizationId,id:{in:ids},members:{some:{userId:req.auth.sub}}}});
      if(count!==ids.length)return res.sendStatus(403);
    }
    if(job.status!=='COMPLETE')return res.status(409).json({error:'Report is not ready'});
    const media={pdf:'application/pdf',xlsx:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',csv:'text/csv'};
    res.type(media[job.format]).attachment('constructiq-report.'+job.format).send(Buffer.from(job.content));
  });
}
export function startReportWorker(prisma){
  const queue=reportQueue();
  const recover=async()=>{
    const jobs=await prisma.reportJob.findMany({where:{status:'QUEUED'},select:{id:true},take:100});
    for(const j of jobs)await queue.add('generate',{id:j.id},{jobId:j.id,attempts:3,backoff:{type:'exponential',delay:5000},removeOnComplete:true,removeOnFail:true});
  };
  const worker=new Worker(queueName,async task=>{
    const job=await prisma.reportJob.findUnique({where:{id:task.data.id}});
    if(!job||job.status==='COMPLETE')return;
    const base=process.env.ANALYTICS_SERVICE_URL,token=process.env.ANALYTICS_SERVICE_TOKEN;
    if(!base||!token)throw Error('Analytics service not configured');
    const response=await fetch(base.replace(/\/$/,'')+'/internal/v1/table-report?format='+job.format,{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+token},body:JSON.stringify(job.snapshot),signal:AbortSignal.timeout(60000)});
    if(!response.ok)throw Error('Report generation failed');
    const content=Buffer.from(await response.arrayBuffer());
    await prisma.$transaction(async tx=>{
      await tx.reportJob.update({where:{id:job.id},data:{status:'COMPLETE',content,error:null}});
      const user=await tx.user.findUnique({where:{id:job.requestedBy},select:{notificationPreferences:true}});
      if(user&&user.notificationPreferences?.report!==false)await tx.notification.upsert({where:{userId_key:{userId:job.requestedBy,key:'report:'+job.id}},create:{userId:job.requestedBy,key:'report:'+job.id,kind:'report',title:'Report ready',message:job.title,path:'/reports'},update:{resolvedAt:null,readAt:null}});
    });
  },{connection:connection(),concurrency:2});
  worker.on('failed',async(task,error)=>{
    console.error('Report job failed',task?.id,error.message);
    if(task&&task.attemptsMade>=3)try{await prisma.reportJob.update({where:{id:task.data.id},data:{status:'FAILED',error:'Report generation failed. Create a new report to retry.'}});}catch(e){console.error(e.message);}
  });
  const run=()=>recover().catch(e=>console.error('Report recovery failed',e.message));
  void run();
  const timer=setInterval(run,15000);
  return {queue,worker,close:async()=>{clearInterval(timer);await worker.close();await queue.close();}};
}
