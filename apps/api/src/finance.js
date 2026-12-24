import { z } from 'zod';
import { rupeesToPaise } from './money.js';
import { milli } from './stock-transfers.js';

export const receivedValue = items => items.reduce((a,i) => a + (BigInt(i.unitCostPaise) * milli(i.receivedQuantity) + 500n) / 1000n, 0n);
const total = rows => rows.reduce((a,r) => a + r.amountPaise,0n);
const payment = z.object({ amountRupees:z.number().positive(), reference:z.string().min(3).max(80) });
export function installFinance(app,protect,prisma) {
  const permitted = req => ['OWNER','ACCOUNTANT'].includes(req.auth.role);
  for (const type of ['expense','supplier']) {
    app.post(`/api/${type === 'expense' ? 'expenses' : 'purchase-orders'}/:id/payments`,protect,async (req,res) => {
      if (!permitted(req)) return res.sendStatus(403);
      const v=payment.parse(req.body), amount=rupeesToPaise(v.amountRupees), org=req.auth.organizationId;
      try {
        const result=await prisma.$transaction(async tx => {
          const model=type==='expense'?tx.expensePayment:tx.supplierPayment;
          const prior=await model.findUnique({where:{organizationId_reference:{organizationId:org,reference:v.reference}}});
          const field=type==='expense'?'expenseId':'purchaseOrderId';
          if(prior) return prior[field]===req.params.id&&prior.amountPaise===amount?{row:prior,replayed:true}:{error:'Reference already used'};
          const record=type==='expense'?await tx.expense.findFirst({where:{id:req.params.id,organizationId:org,status:'APPROVED'}}):await tx.purchaseOrder.findFirst({where:{id:req.params.id,organizationId:org},include:{items:true}});
          if(!record)return {error:'Approved expense or purchase order not found'};
          const due=type==='expense'?record.amountPaise:receivedValue(record.items);
          const paid=await model.aggregate({where:{organizationId:org,[field]:record.id},_sum:{amountPaise:true}});
          if((paid._sum.amountPaise||0n)+amount>due)return {error:'Payment exceeds outstanding balance'};
          return {row:await model.create({data:{organizationId:org,[field]:record.id,amountPaise:amount,reference:v.reference}})};
        },{isolationLevel:'Serializable'});
        if(result.error)return res.status(409).json(result);
        res.status(result.replayed?200:201).json({...result.row,amountPaise:String(result.row.amountPaise)});
      } catch(error) { if(['P2002','P2034'].includes(error.code))return res.status(409).json({error:'Payment changed concurrently. Retry with the same reference.'}); throw error; }
    });
  }
  app.get('/api/finance/overview',protect,async (req,res) => {
    if(!permitted(req))return res.sendStatus(403);
    const org=req.auth.organizationId;
    const dates=z.object({from:z.iso.date().optional(),to:z.iso.date().optional()}).parse(req.query);
    if(dates.from&&dates.to&&dates.from>dates.to)return res.status(400).json({error:'Invalid date range'});
    const range={...(dates.from?{gte:new Date(`${dates.from}T00:00:00+05:30`)}:{}),...(dates.to?{lte:new Date(`${dates.to}T23:59:59.999+05:30`)}:{})};
    const [expenses,invoices,orders,workers,receipts,expensePaid,supplierPaid,wages]=await Promise.all([
      prisma.expense.findMany({where:{organizationId:org,status:'APPROVED'},select:{amountPaise:true}}),
      prisma.invoice.findMany({where:{organizationId:org},select:{totalPaise:true,paidPaise:true}}),
      prisma.purchaseOrder.findMany({where:{organizationId:org},include:{items:true,payments:true}}),
      prisma.attendance.aggregate({where:{organizationId:org},_sum:{payablePaise:true}}),
      prisma.invoicePayment.findMany({where:{organizationId:org,receivedAt:range},select:{amountPaise:true,receivedAt:true}}),
      prisma.expensePayment.findMany({where:{organizationId:org,paidAt:range},select:{amountPaise:true,paidAt:true}}),
      prisma.supplierPayment.findMany({where:{organizationId:org,paidAt:range},select:{amountPaise:true,paidAt:true}}),
      prisma.workerPayment.findMany({where:{organizationId:org,paidAt:range},select:{amountPaise:true,paidAt:true}}),
    ]);
    const allWages=await prisma.workerPayment.aggregate({where:{organizationId:org},_sum:{amountPaise:true}});
    const months={};
    for(const [rows,date,field] of [[receipts,'receivedAt','inflow'],[expensePaid,'paidAt','outflow'],[supplierPaid,'paidAt','outflow'],[wages,'paidAt','outflow']]) {
      for(const row of rows){const parts=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit'}).formatToParts(row[date]).map(p=>[p.type,p.value]));const month=parts.year+'-'+parts.month;const bucket=months[month]||={inflow:0n,outflow:0n};bucket[field]+=row.amountPaise;}
    }
    const inflow=total(receipts),outflow=total(expensePaid)+total(supplierPaid)+total(wages);
    res.json({approvedExpensesPaise:String(total(expenses)),clientReceivablesPaise:String(invoices.reduce((a,i)=>a+i.totalPaise-i.paidPaise,0n)),supplierPayablesPaise:String(orders.reduce((a,o)=>a+receivedValue(o.items)-total(o.payments),0n)),labourPayablesPaise:String((workers._sum.payablePaise||0n)-(allWages._sum.amountPaise||0n)),cashInPaise:String(inflow),cashOutPaise:String(outflow),netCashPaise:String(inflow-outflow),months:Object.entries(months).sort().map(([month,v])=>({month,inflowPaise:String(v.inflow),outflowPaise:String(v.outflow)})),note:'Cash flow uses recorded payment ledgers. Outstanding balances use all dates. Supplier liabilities use received order quantities.'});
  });
}
