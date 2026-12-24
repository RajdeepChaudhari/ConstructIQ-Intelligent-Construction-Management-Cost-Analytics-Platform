import { z } from 'zod';
import { rupeesToPaise } from './money.js';
import bcrypt from 'bcrypt';

const date=z.iso.date().nullable().optional();
const asDate=v=>v?new Date(v+'T00:00:00Z'):null;
const projectScope=auth=>({organizationId:auth.organizationId,...(auth.role==='PROJECT_MANAGER'?{members:{some:{userId:auth.sub}}}:{})});
export function installBusinessSettings(app,protect,prisma){
  app.patch('/api/workers/:id',protect,async(req,res)=>{
    if(!['OWNER','ACCOUNTANT','PROJECT_MANAGER'].includes(req.auth.role))return res.sendStatus(403);
    const v=z.object({name:z.string().trim().min(2).max(100).optional(),trade:z.string().trim().min(2).max(60).optional(),phone:z.string().max(40).nullable().optional(),joinedAt:date,active:z.boolean().optional(),dailyWageRupees:z.number().positive().optional(),hourlyWageRupees:z.number().positive().nullable().optional(),projectId:z.string().nullable().optional()}).parse(req.body);
    const scoped=req.auth.role==='PROJECT_MANAGER';
    const worker=await prisma.worker.findFirst({where:{id:req.params.id,organizationId:req.auth.organizationId,...(scoped?{project:{members:{some:{userId:req.auth.sub}}}}:{})}});
    if(!worker)return res.sendStatus(404);
    if(v.projectId&&!await prisma.project.findFirst({where:{id:v.projectId,...projectScope(req.auth)}}))return res.sendStatus(404);
    if(scoped&&v.projectId===null)return res.sendStatus(403);
    const {dailyWageRupees,hourlyWageRupees,joinedAt,...rest}=v;
    const row=await prisma.worker.update({where:{id:worker.id},data:{...rest,...(dailyWageRupees!==undefined?{dailyWagePaise:rupeesToPaise(dailyWageRupees)}:{}),...(hourlyWageRupees!==undefined?{hourlyWagePaise:hourlyWageRupees===null?null:rupeesToPaise(hourlyWageRupees)}:{}),...(joinedAt!==undefined?{joinedAt:asDate(joinedAt)}:{})}});
    res.json({...row,dailyWagePaise:String(row.dailyWagePaise),hourlyWagePaise:row.hourlyWagePaise==null?null:String(row.hourlyWagePaise)});
  });
  app.get('/api/projects/:id/allocations',protect,async(req,res)=>{
    if(!['OWNER','ACCOUNTANT','PROJECT_MANAGER'].includes(req.auth.role))return res.sendStatus(403);
    const p=await prisma.project.findFirst({where:{id:req.params.id,...projectScope(req.auth)}});
    if(!p)return res.sendStatus(404);
    const [allocations,billing]=await Promise.all([prisma.budgetAllocation.findMany({where:{projectId:p.id}}),prisma.billingMilestone.findMany({where:{projectId:p.id}})]);
    res.json({allocations:allocations.map(a=>({...a,amountPaise:String(a.amountPaise)})),billing:billing.map(b=>({...b,amountPaise:String(b.amountPaise)}))});
  });
  app.post('/api/projects/:id/allocations',protect,async(req,res)=>{
    if(!['OWNER','ACCOUNTANT'].includes(req.auth.role))return res.sendStatus(403);
    const v=z.object({category:z.string().trim().min(2).max(60),amountRupees:z.number().positive()}).parse(req.body);
    const amount=rupeesToPaise(v.amountRupees);
    const row=await prisma.$transaction(async tx=>{
      const p=await tx.project.findFirst({where:{id:req.params.id,...projectScope(req.auth)}});
      if(!p)return null;
      const sum=await tx.budgetAllocation.aggregate({where:{projectId:p.id},_sum:{amountPaise:true}});
      if((sum._sum.amountPaise||0n)+amount>p.budgetPaise)throw Object.assign(Error('Allocations exceed project budget'),{status:400});
      return tx.budgetAllocation.create({data:{projectId:p.id,category:v.category,amountPaise:amount,actorId:req.auth.sub}});
    },{isolationLevel:'Serializable'});
    if(!row)return res.sendStatus(404);
    res.status(201).json({...row,amountPaise:String(row.amountPaise)});
  });
  app.post('/api/projects/:id/billing-milestones',protect,async(req,res)=>{
    if(!['OWNER','ACCOUNTANT'].includes(req.auth.role))return res.sendStatus(403);
    const v=z.object({title:z.string().trim().min(2).max(100),amountRupees:z.number().positive(),dueDate:date,invoiceId:z.string().nullable().optional()}).parse(req.body);
    const p=await prisma.project.findFirst({where:{id:req.params.id,...projectScope(req.auth)}});
    if(!p)return res.sendStatus(404);
    if(v.invoiceId&&!await prisma.invoice.findFirst({where:{id:v.invoiceId,organizationId:req.auth.organizationId,projectId:p.id}}))return res.sendStatus(404);
    const row=await prisma.billingMilestone.create({data:{projectId:p.id,title:v.title,amountPaise:rupeesToPaise(v.amountRupees),dueDate:asDate(v.dueDate),invoiceId:v.invoiceId||null}});
    res.status(201).json({...row,amountPaise:String(row.amountPaise)});
  });
  app.get('/api/invoices/:id/pdf',protect,async(req,res)=>{
    if(!['OWNER','ACCOUNTANT'].includes(req.auth.role))return res.sendStatus(403);
    const i=await prisma.invoice.findFirst({where:{id:req.params.id,organizationId:req.auth.organizationId},include:{client:true,project:true}});
    if(!i)return res.sendStatus(404);
    const org=await prisma.organization.findUnique({where:{id:req.auth.organizationId}});
    const base=process.env.ANALYTICS_SERVICE_URL,token=process.env.ANALYTICS_SERVICE_TOKEN;
    if(!base||!token)return res.sendStatus(503);
    const payload={organization:org.name,title:'Invoice '+i.number,generated_at:new Date().toISOString(),columns:['Field','Value'],rows:[['Client',i.client.name],['Project',i.project?.name||''],['Due date',i.dueDate?.toISOString().slice(0,10)||''],['Total (paise)',String(i.totalPaise)],['Received (paise)',String(i.paidPaise)],['Outstanding (paise)',String(i.totalPaise-i.paidPaise)]]};
    const r=await fetch(base.replace(/\/$/,'')+'/internal/v1/table-report?format=pdf',{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+token},body:JSON.stringify(payload),signal:AbortSignal.timeout(15000)});
    if(!r.ok)return res.sendStatus(503);
    res.type('application/pdf').attachment('invoice.pdf').send(Buffer.from(await r.arrayBuffer()));
  });
  app.post('/api/purchase-orders/:id/approve',protect,async(req,res)=>{
    if(req.auth.role!=='OWNER')return res.sendStatus(403);
    const updated=await prisma.purchaseOrder.updateMany({where:{id:req.params.id,organizationId:req.auth.organizationId,status:'PENDING_APPROVAL'},data:{status:'APPROVED'}});
    if(!updated.count)return res.status(409).json({error:'Order is missing or is not awaiting approval'});
    res.json({status:'APPROVED'});
  });
  app.post('/api/purchase-orders/:id/order',protect,async(req,res)=>{
    if(!['OWNER','STORE_MANAGER'].includes(req.auth.role))return res.sendStatus(403);
    const updated=await prisma.purchaseOrder.updateMany({where:{id:req.params.id,organizationId:req.auth.organizationId,status:'APPROVED'},data:{status:'ORDERED'}});
    if(!updated.count)return res.status(409).json({error:'Order is missing or is not approved'});
    res.json({status:'ORDERED'});
  });
  app.get('/api/business-settings',protect,async(req,res)=>{
    if(req.auth.role!=='OWNER')return res.sendStatus(403);
    res.json(await prisma.organization.findUnique({where:{id:req.auth.organizationId},select:{name:true,address:true,financialYearStartMonth:true,brandColor:true,timezone:true,currency:true}}));
  });
  app.patch('/api/business-settings',protect,async(req,res)=>{
    if(req.auth.role!=='OWNER')return res.sendStatus(403);
    const value=z.object({name:z.string().trim().min(2).max(120),address:z.string().max(500).nullable().optional(),financialYearStartMonth:z.number().int().min(1).max(12),brandColor:z.string().regex(/^#[0-9a-fA-F]{6}$/).nullable().optional()}).parse(req.body);
    res.json(await prisma.organization.update({where:{id:req.auth.organizationId},data:value,select:{name:true,address:true,financialYearStartMonth:true,brandColor:true}}));
  });
  app.patch('/api/profile',protect,async(req,res)=>{
    const value=z.object({name:z.string().trim().min(2).max(100)}).parse(req.body);
    res.json(await prisma.user.update({where:{id:req.auth.sub},data:value,select:{id:true,name:true,email:true,role:true}}));
  });
  app.post('/api/profile/password',protect,async(req,res)=>{
    const v=z.object({current:z.string().min(1).max(200),password:z.string().min(12).max(72)}).parse(req.body);
    const user=await prisma.user.findUnique({where:{id:req.auth.sub}});
    if(!await bcrypt.compare(v.current,user.passwordHash))return res.status(400).json({error:'Current password is incorrect'});
    await prisma.user.update({where:{id:user.id},data:{passwordHash:await bcrypt.hash(v.password,12),refreshTokenHash:null}});
    res.json({ok:true});
  });
  app.patch('/api/projects/:id',protect,async(req,res)=>{
    if(!['OWNER','PROJECT_MANAGER'].includes(req.auth.role))return res.sendStatus(403);
    const v=z.object({name:z.string().trim().min(2).max(120).optional(),clientName:z.string().max(120).nullable().optional(),address:z.string().max(500).nullable().optional(),projectType:z.string().max(80).nullable().optional(),description:z.string().max(2000).nullable().optional(),startDate:date,expectedEnd:date,actualEnd:date,status:z.enum(['PLANNED','ACTIVE','ON_HOLD','COMPLETED','CANCELLED']).optional(),archived:z.boolean().optional()}).parse(req.body);
    if(v.archived!==undefined&&req.auth.role!=='OWNER')return res.sendStatus(403);
    const p=await prisma.project.findFirst({where:{id:req.params.id,...projectScope(req.auth)}});
    if(!p)return res.sendStatus(404);
    const {archived,startDate,expectedEnd,actualEnd,...rest}=v;
    const data={...rest,...(archived!==undefined?{archivedAt:archived?new Date():null}:{}),...(startDate!==undefined?{startDate:asDate(startDate)}:{}),...(expectedEnd!==undefined?{expectedEnd:asDate(expectedEnd)}:{}),...(actualEnd!==undefined?{actualEnd:asDate(actualEnd)}:{})};
    const updated=await prisma.project.update({where:{id:p.id},data});
    res.json({...updated,budgetPaise:String(updated.budgetPaise),contractValuePaise:String(updated.contractValuePaise)});
  });
  app.post('/api/projects/:id/budget-revisions',protect,async(req,res)=>{
    if(!['OWNER','ACCOUNTANT'].includes(req.auth.role))return res.sendStatus(403);
    const v=z.object({amountRupees:z.number().nonnegative(),reason:z.string().trim().min(5).max(500)}).parse(req.body);
    const revised=rupeesToPaise(v.amountRupees);
    const result=await prisma.$transaction(async tx=>{
      const p=await tx.project.findFirst({where:{id:req.params.id,...projectScope(req.auth)}});
      if(!p)return null;
      const allocations=await tx.budgetAllocation.aggregate({where:{projectId:p.id},_sum:{amountPaise:true}});
      if((allocations._sum.amountPaise||0n)>revised)throw Object.assign(Error('Budget is below existing allocations'),{status:400});
      const revision=await tx.budgetRevision.create({data:{projectId:p.id,actorId:req.auth.sub,previousPaise:p.budgetPaise,revisedPaise:revised,reason:v.reason}});
      await tx.project.update({where:{id:p.id},data:{budgetPaise:revised}});
      return revision;
    },{isolationLevel:'Serializable'});
    if(!result)return res.sendStatus(404);
    res.status(201).json({...result,previousPaise:String(result.previousPaise),revisedPaise:String(result.revisedPaise)});
  });
  app.get('/api/projects/:id/budget-revisions',protect,async(req,res)=>{
    if(!['OWNER','ACCOUNTANT','PROJECT_MANAGER'].includes(req.auth.role))return res.sendStatus(403);
    const p=await prisma.project.findFirst({where:{id:req.params.id,...projectScope(req.auth)}});
    if(!p)return res.sendStatus(404);
    const rows=await prisma.budgetRevision.findMany({where:{projectId:p.id},orderBy:{createdAt:'desc'}});
    res.json(rows.map(r=>({...r,previousPaise:String(r.previousPaise),revisedPaise:String(r.revisedPaise)})));
  });
  app.get('/api/equipment/:id/events',protect,async(req,res)=>{
    if(!['OWNER','ACCOUNTANT','PROJECT_MANAGER','SUPERVISOR'].includes(req.auth.role))return res.sendStatus(403);
    const scoped=['PROJECT_MANAGER','SUPERVISOR'].includes(req.auth.role);
    const e=await prisma.equipment.findFirst({where:{id:req.params.id,organizationId:req.auth.organizationId,...(scoped?{project:{members:{some:{userId:req.auth.sub}}}}:{})}});
    if(!e)return res.sendStatus(404);
    res.json(await prisma.equipmentEvent.findMany({where:{equipmentId:e.id},orderBy:{eventDate:'desc'},take:200}));
  });
  app.patch('/api/equipment/:id/details',protect,async(req,res)=>{
    if(!['OWNER','ACCOUNTANT'].includes(req.auth.role))return res.sendStatus(403);
    const v=z.object({ownership:z.enum(['OWNED','RENTED']),rentalStart:date,rentalEnd:date,rentalRateRupees:z.number().nonnegative().nullable().optional()})
      .refine(x=>!x.rentalStart||!x.rentalEnd||x.rentalStart<=x.rentalEnd,'Rental end must follow start').parse(req.body);
    const e=await prisma.equipment.findFirst({where:{id:req.params.id,organizationId:req.auth.organizationId}});
    if(!e)return res.sendStatus(404);
    const updated=await prisma.equipment.update({where:{id:e.id},data:{ownership:v.ownership,rentalStart:asDate(v.rentalStart),rentalEnd:asDate(v.rentalEnd),rentalRatePaise:v.rentalRateRupees==null?null:rupeesToPaise(v.rentalRateRupees)}});
    res.json({...updated,purchaseCostPaise:updated.purchaseCostPaise==null?null:String(updated.purchaseCostPaise),rentalRatePaise:updated.rentalRatePaise==null?null:String(updated.rentalRatePaise)});
  });
  app.post('/api/equipment/:id/events',protect,async(req,res)=>{
    if(!['OWNER','ACCOUNTANT','PROJECT_MANAGER'].includes(req.auth.role))return res.sendStatus(403);
    const v=z.object({type:z.enum(['USAGE','MAINTENANCE','RENTAL']),note:z.string().trim().min(3).max(500),eventDate:z.iso.date(),projectId:z.string().nullable().optional(),expenseId:z.string().nullable().optional()}).parse(req.body);
    const scoped=req.auth.role==='PROJECT_MANAGER';
    const e=await prisma.equipment.findFirst({where:{id:req.params.id,organizationId:req.auth.organizationId,...(scoped?{project:{members:{some:{userId:req.auth.sub}}}}:{})}});
    if(!e)return res.sendStatus(404);
    if(v.projectId&&!await prisma.project.findFirst({where:{id:v.projectId,...projectScope(req.auth)}}))return res.sendStatus(404);
    if(v.expenseId&&!await prisma.expense.findFirst({where:{id:v.expenseId,organizationId:req.auth.organizationId,...(scoped?{project:{members:{some:{userId:req.auth.sub}}}}:{})}}))return res.sendStatus(404);
    res.status(201).json(await prisma.equipmentEvent.create({data:{...v,equipmentId:e.id,actorId:req.auth.sub,eventDate:asDate(v.eventDate)}}));
  });
}
