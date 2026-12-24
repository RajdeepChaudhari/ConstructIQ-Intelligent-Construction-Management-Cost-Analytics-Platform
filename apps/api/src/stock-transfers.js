import { z } from 'zod';
import { rupeesToPaise } from './money.js';
import { averageUnitCost } from './valuation.js';

export function milli(value) {
  const text = typeof value === 'object' && value?.toFixed ? value.toFixed(3) : Number(value).toFixed(3);
  const [whole, fraction] = text.split('.');
  return BigInt(whole) * 1000n + BigInt(fraction);
}
export function locationBalances(movements, transfers) {
  const balances = new Map();
  const add = (location, amount) => balances.set(location || 'central', (balances.get(location || 'central') || 0n) + amount);
  for (const m of movements) add(m.projectId, (['RECEIPT','ADJUSTMENT'].includes(m.type) ? 1n : -1n) * milli(m.quantity));
  for (const t of transfers) { add(t.fromProjectId,-milli(t.quantity)); add(t.toProjectId,milli(t.quantity)); }
  return balances;
}
export function installTransfers(app, protect, prisma) {
  app.post('/api/materials/:id/movements',protect,async (req,res) => {
    if (!['OWNER','STORE_MANAGER','SUPERVISOR'].includes(req.auth.role)) return res.sendStatus(403);
    const v = z.object({type:z.enum(['RECEIPT','CONSUMPTION','ADJUSTMENT','DAMAGE']),quantity:z.number().positive().max(100000000).refine(x=>Math.abs(x*1000-Math.round(x*1000))<0.00001),projectId:z.string().nullable().optional(),note:z.string().max(240).optional(),unitCostRupees:z.number().nonnegative().optional()}).parse(req.body);
    if (req.auth.role === 'SUPERVISOR' && (v.type !== 'CONSUMPTION' || !v.projectId)) return res.status(403).json({error:'Supervisors can record consumption at assigned sites'});
    const result = await prisma.$transaction(async tx => {
      const org = req.auth.organizationId;
      const material = await tx.material.findFirst({where:{id:req.params.id,organizationId:org}});
      if (!material) return {error:'Material not found'};
      if (v.projectId && !await tx.project.findFirst({where:{id:v.projectId,organizationId:org,...(req.auth.role === 'SUPERVISOR' ? {members:{some:{userId:req.auth.sub}}} : {})}})) return {error:'Project not found or access denied'};
      const [moves,transfers] = await Promise.all([tx.stockMovement.findMany({where:{materialId:material.id}}),tx.stockTransfer.findMany({where:{organizationId:org,materialId:material.id}})]);
      const balance = locationBalances(moves,transfers).get(v.projectId || 'central') || 0n;
      if (!['RECEIPT','ADJUSTMENT'].includes(v.type) && balance < milli(v.quantity)) return {error:'Insufficient stock at this location'};
      const {unitCostRupees,...data}=v;
      const unitCostPaise=['CONSUMPTION','DAMAGE'].includes(v.type)?averageUnitCost(moves):unitCostRupees==null?null:rupeesToPaise(unitCostRupees);
      return {row:await tx.stockMovement.create({data:{materialId:material.id,...data,unitCostPaise}})};
    },{isolationLevel:'Serializable'}).catch(error => { if(error.code === 'P2034') return {error:'Stock changed concurrently. Retry the transfer.'}; throw error; });
    if (result.error) return res.status(409).json(result);
    res.status(201).json({...result.row,unitCostPaise:req.auth.role==='SUPERVISOR'||result.row.unitCostPaise==null?null:String(result.row.unitCostPaise)});
  });
  app.get('/api/stock-transfers',protect,async (req,res) => {
    if (!['OWNER','STORE_MANAGER','ACCOUNTANT'].includes(req.auth.role)) return res.sendStatus(403);
    const rows = await prisma.stockTransfer.findMany({where:{organizationId:req.auth.organizationId},orderBy:{createdAt:'desc'},take:200});
    res.json(rows);
  });
  app.get('/api/materials/:id/locations',protect,async (req,res) => {
    if (!['OWNER','STORE_MANAGER','ACCOUNTANT'].includes(req.auth.role)) return res.sendStatus(403);
    const material = await prisma.material.findFirst({where:{id:req.params.id,organizationId:req.auth.organizationId},include:{movements:true}});
    if (!material) return res.sendStatus(404);
    const transfers = await prisma.stockTransfer.findMany({where:{organizationId:req.auth.organizationId,materialId:material.id}});
    res.json([...locationBalances(material.movements,transfers)].map(([location,amount]) => ({projectId:location === 'central' ? null : location,quantity:Number(amount)/1000})));
  });
  app.post('/api/stock-transfers',protect,async (req,res) => {
    if (!['OWNER','STORE_MANAGER'].includes(req.auth.role)) return res.sendStatus(403);
    const v = z.object({materialId:z.string(),fromProjectId:z.string().nullable().default(null),toProjectId:z.string().nullable().default(null),quantity:z.number().positive().max(100000000).refine(x=>Math.abs(x*1000-Math.round(x*1000))<0.00001),reference:z.string().min(3).max(80)}).parse(req.body);
    if (v.fromProjectId === v.toProjectId) return res.status(400).json({error:'Choose different locations'});
    const org = req.auth.organizationId;
    const result = await prisma.$transaction(async tx => {
      const previous = await tx.stockTransfer.findUnique({where:{organizationId_reference:{organizationId:org,reference:v.reference}}});
      if (previous) return previous.materialId === v.materialId && previous.fromProjectId === v.fromProjectId && previous.toProjectId === v.toProjectId && milli(previous.quantity) === milli(v.quantity) ? {row:previous,replayed:true} : {error:'Reference is already used'};
      const ids = [v.fromProjectId,v.toProjectId].filter(Boolean);
      const [material,projects,transfers] = await Promise.all([
        tx.material.findFirst({where:{id:v.materialId,organizationId:org},include:{movements:true}}),
        tx.project.findMany({where:{id:{in:ids},organizationId:org},select:{id:true}}),
        tx.stockTransfer.findMany({where:{organizationId:org,materialId:v.materialId}}),
      ]);
      if (!material || projects.length !== ids.length) return {error:'Material or project not found'};
      const available = locationBalances(material.movements,transfers).get(v.fromProjectId || 'central') || 0n;
      if (available < milli(v.quantity)) return {error:'Insufficient stock at the source location'};
      return {row:await tx.stockTransfer.create({data:{...v,organizationId:org}})};
    },{isolationLevel:'Serializable'});
    if (result.error) return res.status(409).json({error:result.error});
    res.status(result.replayed ? 200 : 201).json(result.row);
  });
}
