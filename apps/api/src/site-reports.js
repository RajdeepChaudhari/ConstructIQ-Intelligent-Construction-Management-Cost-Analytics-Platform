import multer from 'multer';
import { z } from 'zod';

const upload = multer({ storage:multer.memoryStorage(), limits:{ fileSize:5 * 1024 * 1024, files:1, fields:0 } }).single('photo');
const types = [
  ['image/jpeg', b => b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff],
  ['image/png', b => b.length >= 8 && b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))],
  ['image/webp', b => b.length >= 12 && b.toString('ascii',0,4) === 'RIFF' && b.toString('ascii',8,12) === 'WEBP'],
];
export function installSiteReports(app, protect, prisma) {
  async function find(req, id) {
    const scoped = ['PROJECT_MANAGER','SUPERVISOR'].includes(req.auth.role);
    return prisma.dailySiteReport.findFirst({ where:{id, organizationId:req.auth.organizationId, ...(scoped ? {project:{members:{some:{userId:req.auth.sub}}}} : {})} });
  }
  async function candidates(report){
    const org=report.organizationId,projectId=report.projectId;
    const [attendance,expenses,movements,equipment]=await Promise.all([
      prisma.attendance.findMany({where:{organizationId:org,projectId},include:{worker:{select:{name:true}}},take:100,orderBy:{workDate:'desc'}}),
      prisma.expense.findMany({where:{organizationId:org,projectId},take:100,orderBy:{incurredAt:'desc'}}),
      prisma.stockMovement.findMany({where:{projectId,material:{organizationId:org}},include:{material:{select:{name:true}}},take:100,orderBy:{createdAt:'desc'}}),
      prisma.equipmentEvent.findMany({where:{projectId,equipment:{organizationId:org}},include:{equipment:{select:{name:true}}},take:100,orderBy:{eventDate:'desc'}})
    ]);
    return [
      ...attendance.map(x=>({type:'ATTENDANCE',recordId:x.id,label:x.worker.name+' · '+x.status})),
      ...expenses.map(x=>({type:'EXPENSE',recordId:x.id,label:x.description+' · '+x.status})),
      ...movements.map(x=>({type:'STOCK',recordId:x.id,label:x.material.name+' · '+x.type+' '+x.quantity})),
      ...equipment.map(x=>({type:'EQUIPMENT',recordId:x.id,label:x.equipment.name+' · '+x.type}))
    ];
  }
  app.get('/api/site-reports/:id/reference-options',protect,async(req,res)=>{
    if(!['OWNER','PROJECT_MANAGER','SUPERVISOR'].includes(req.auth.role))return res.sendStatus(403);
    const report=await find(req,req.params.id);
    if(!report)return res.sendStatus(404);
    res.json(await candidates(report));
  });
  app.post('/api/site-reports/:id/references',protect,async(req,res)=>{
    if(!['OWNER','PROJECT_MANAGER','SUPERVISOR'].includes(req.auth.role))return res.sendStatus(403);
    const report=await find(req,req.params.id);
    if(!report)return res.sendStatus(404);
    if(report.status!=='DRAFT')return res.status(409).json({error:'Only drafts can be linked'});
    const v=z.object({type:z.enum(['ATTENDANCE','EXPENSE','STOCK','EQUIPMENT']),recordId:z.string()}).parse(req.body);
    const match=(await candidates(report)).find(x=>x.type===v.type&&x.recordId===v.recordId);
    if(!match)return res.sendStatus(404);
    const row=await prisma.siteReportReference.upsert({where:{reportId_type_recordId:{reportId:report.id,...v}},create:{reportId:report.id,...match},update:{}});
    res.status(201).json(row);
  });
  app.get('/api/site-reports/:id/history',protect,async (req,res) => {
    if (!['OWNER','PROJECT_MANAGER','SUPERVISOR'].includes(req.auth.role)) return res.sendStatus(403);
    if (!await find(req,req.params.id)) return res.sendStatus(404);
    const [events,attachments,references] = await Promise.all([
      prisma.siteReportEvent.findMany({where:{reportId:req.params.id},orderBy:{createdAt:'asc'}}),
      prisma.siteAttachment.findMany({where:{reportId:req.params.id},select:{id:true,filename:true,mimeType:true,createdAt:true}}),
      prisma.siteReportReference.findMany({where:{reportId:req.params.id},orderBy:{createdAt:'asc'}}),
    ]);
    res.json({events,attachments,references});
  });
  app.post('/api/site-reports/:id/photos',protect,upload,async (req,res) => {
    if (!['OWNER','PROJECT_MANAGER','SUPERVISOR'].includes(req.auth.role)) return res.sendStatus(403);
    const report = await find(req,req.params.id);
    if (!report) return res.sendStatus(404);
    if (report.status === 'REVIEWED') return res.status(409).json({error:'Reviewed reports cannot be changed'});
    const file = req.file, type = file && types.find(([,match]) => match(file.buffer));
    if (!type) return res.status(400).json({error:'Upload a JPEG, PNG or WebP image up to 5 MB'});
    const attachment = await prisma.siteAttachment.create({data:{reportId:report.id,uploadedBy:req.auth.sub,filename:file.originalname.replace(/[^a-zA-Z0-9._-]/g,'_').slice(0,120)||'photo',mimeType:type[0],content:file.buffer},select:{id:true,filename:true,mimeType:true,createdAt:true}});
    res.status(201).json(attachment);
  });
  app.get('/api/site-reports/:id/photos/:photoId',protect,async (req,res) => {
    if (!['OWNER','PROJECT_MANAGER','SUPERVISOR'].includes(req.auth.role)) return res.sendStatus(403);
    if (!await find(req,req.params.id)) return res.sendStatus(404);
    const file = await prisma.siteAttachment.findFirst({where:{id:req.params.photoId,reportId:req.params.id}});
    if (!file) return res.sendStatus(404);
    res.setHeader('Content-Type',file.mimeType); res.setHeader('Cache-Control','private, no-store'); res.setHeader('Content-Disposition',`attachment; filename="${file.filename}"`); res.send(Buffer.from(file.content));
  });
  app.post('/api/site-reports/:id/review',protect,async (req,res) => {
    if (!['OWNER','PROJECT_MANAGER'].includes(req.auth.role)) return res.sendStatus(403);
    const {note} = z.object({note:z.string().max(2000).optional()}).parse(req.body || {});
    const report = await find(req,req.params.id);
    if (!report) return res.sendStatus(404);
    const result = await prisma.$transaction(async tx => {
      const changed = await tx.dailySiteReport.updateMany({where:{id:report.id,status:'SUBMITTED'},data:{status:'REVIEWED'}});
      if (changed.count) await tx.siteReportEvent.create({data:{reportId:report.id,actorId:req.auth.sub,action:'REVIEWED',note}});
      return changed.count;
    });
    if (!result) return res.status(409).json({error:'Only submitted reports can be reviewed'});
    res.json({ok:true,status:'REVIEWED'});
  });
}
