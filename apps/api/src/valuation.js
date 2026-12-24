import { milli } from './stock-transfers.js';
// Values are stored during calculation in millionths of a paise.
const scale=1_000_000n;
const round=(n,d)=>(n+d/2n)/d;
export function inventoryValuation(movements){
  let quantity=0n,value=0n,known=true,purchased=0n,consumed=0n,wasted=0n;
  for(const m of [...movements].sort((a,b)=>new Date(a.createdAt)-new Date(b.createdAt)||String(a.id).localeCompare(String(b.id)))){
    const q=milli(m.quantity);
    if(m.type==='RECEIPT'||m.type==='ADJUSTMENT'){
      if(m.type==='RECEIPT')purchased+=q;
      if(m.unitCostPaise==null)known=false;
      else value+=round(BigInt(m.unitCostPaise)*q*scale,1000n);
      quantity+=q;
    }else{
      if(m.type==='CONSUMPTION')consumed+=q;
      if(m.type==='DAMAGE')wasted+=q;
      if(known&&quantity>0n)value-=q>=quantity?value:round(value*q,quantity);
      quantity-=q;
      if(quantity<=0n){quantity=0n;value=0n;known=true;}
    }
  }
  return {quantity,purchased,consumed,wasted,value:known?value:null};
}
export function averageUnitCost(movements){
  const v=inventoryValuation(movements);
  return v.value==null||v.quantity<=0n?null:round(v.value*1000n,v.quantity*scale);
}
export function installValuation(app,protect,prisma){
  app.get('/api/materials/:id/valuation',protect,async(req,res)=>{
    if(!['OWNER','STORE_MANAGER','ACCOUNTANT'].includes(req.auth.role))return res.sendStatus(403);
    const m=await prisma.material.findFirst({where:{id:req.params.id,organizationId:req.auth.organizationId},include:{movements:true}});
    if(!m)return res.sendStatus(404);
    const v=inventoryValuation(m.movements),qty=n=>String(n/1000n)+'.'+String(n%1000n).padStart(3,'0');
    res.json({name:m.name,unit:m.unit,stock:qty(v.quantity),purchased:qty(v.purchased),consumed:qty(v.consumed),wasted:qty(v.wasted),valuePaise:v.value==null?null:String(round(v.value,scale)),averageUnitCostPaise:averageUnitCost(m.movements)?.toString()??null,method:'Weighted average across the organization. Unpriced receipts make value unknown until stock is exhausted.'});
  });
}
