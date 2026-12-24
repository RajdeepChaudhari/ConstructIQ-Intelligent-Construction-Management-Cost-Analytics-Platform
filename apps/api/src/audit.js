// Record successful changes without storing request bodies or credentials.
export function auditRequests(prisma){
  return (req,res,next)=>{
    if(!['POST','PATCH','DELETE'].includes(req.method))return next();
    const path=req.path;
    if(!/^\/api\/(projects|expenses|invoices|workers|attendance|materials|stock-transfers|purchase-orders|site-reports|equipment|users|data-imports|report-jobs|business-settings)(\/|$)/.test(path))return next();
    res.on('finish',()=>{
      if(!req.auth||res.statusCode<200||res.statusCode>=300)return;
      const segments=path.split('/').filter(Boolean);
      const id=segments[2]&&/^[a-z0-9]{15,40}$/i.test(segments[2])?segments[2]:null;
      const action=req.method+' '+segments[1]+(segments[3]?'/'+segments[3]:'');
      void prisma.auditEvent.create({data:{organizationId:req.auth.organizationId,actorId:req.auth.sub,action,entityId:id}}).catch(e=>console.error('Audit write failed',e.code||'database error'));
    });
    next();
  };
}
export function installAudit(app,protect,prisma){
  app.get('/api/audit-events',protect,async(req,res)=>{
    if(req.auth.role!=='OWNER')return res.sendStatus(403);
    res.json(await prisma.auditEvent.findMany({where:{organizationId:req.auth.organizationId},orderBy:{createdAt:'desc'},take:200}));
  });
}
