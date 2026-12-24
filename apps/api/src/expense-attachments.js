import multer from 'multer';
const upload=multer({storage:multer.memoryStorage(),limits:{fileSize:5_000_000,files:1,fields:0}}).single('file');
function mime(b){
  if(b.length>=3&&b[0]===255&&b[1]===216&&b[2]===255)return 'image/jpeg';
  if(b.length>=8&&b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))return 'image/png';
  if(b.toString('ascii',0,5)==='%PDF-')return 'application/pdf';
  return null;
}
export function installExpenseAttachments(app,protect,prisma){
  async function find(req){
    if(!['OWNER','ACCOUNTANT','PROJECT_MANAGER','SUPERVISOR'].includes(req.auth.role))return null;
    const scoped=['PROJECT_MANAGER','SUPERVISOR'].includes(req.auth.role);
    return prisma.expense.findFirst({where:{id:req.params.id,organizationId:req.auth.organizationId,...(scoped?{project:{members:{some:{userId:req.auth.sub}}}}:{})}});
  }
  app.get('/api/expenses/:id/attachments',protect,async(req,res)=>{
    if(!await find(req))return res.sendStatus(404);
    res.json(await prisma.expenseAttachment.findMany({where:{expenseId:req.params.id},select:{id:true,filename:true,mimeType:true,createdAt:true}}));
  });
  app.post('/api/expenses/:id/attachments',protect,upload,async(req,res)=>{
    const expense=await find(req);
    if(!expense)return res.sendStatus(404);
    if(!['OWNER','ACCOUNTANT','SUPERVISOR'].includes(req.auth.role)||expense.status!=='PENDING')return res.sendStatus(403);
    const file=req.file,type=file&&mime(file.buffer);
    if(!type)return res.status(400).json({error:'Choose a PDF, JPEG or PNG up to 5 MB'});
    const filename=file.originalname.replace(/[^a-zA-Z0-9._-]/g,'_').slice(0,120)||'receipt';
    res.status(201).json(await prisma.expenseAttachment.create({data:{expenseId:expense.id,uploadedBy:req.auth.sub,filename,mimeType:type,content:file.buffer},select:{id:true,filename:true}}));
  });
  app.get('/api/expenses/:id/attachments/:attachmentId',protect,async(req,res)=>{
    if(!await find(req))return res.sendStatus(404);
    const file=await prisma.expenseAttachment.findFirst({where:{id:req.params.attachmentId,expenseId:req.params.id}});
    if(!file)return res.sendStatus(404);
    res.setHeader('Cache-Control','private, no-store');res.setHeader('Content-Type',file.mimeType);
    res.setHeader('Content-Disposition','attachment; filename="'+file.filename+'"');
    res.send(Buffer.from(file.content));
  });
}
