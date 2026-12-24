import multer from 'multer';
import { createHash } from 'node:crypto';
import { z } from 'zod';
import { rupeesToPaise } from './money.js';

const columns = {
  workers:['name','trade','dailyWageRupees','projectCode'],
  materials:['name','unit','minimumStock'],
  suppliers:['name','email','phone'],
  expenses:['projectCode','category','description','amountRupees','incurredAt'],
  opening_stock:['materialName','projectCode','quantity']
};
const access = {
  workers:['OWNER','ACCOUNTANT'], materials:['OWNER','STORE_MANAGER'],
  suppliers:['OWNER','ACCOUNTANT'], expenses:['OWNER','ACCOUNTANT'],
  opening_stock:['OWNER','STORE_MANAGER']
};
const text = z.string().trim().min(1).max(120);
const number = z.preprocess(v=>v===''?undefined:v,z.coerce.number().finite().nonnegative().max(100000000));
const positive = number.refine(v=>v>0);
const schemas = {
  workers:z.object({name:text,trade:text,dailyWageRupees:number,projectCode:z.string().max(24)}),
  materials:z.object({name:text,unit:text,minimumStock:number}),
  suppliers:z.object({name:text,email:z.union([z.email(),z.literal('')]),phone:z.string().max(40)}),
  expenses:z.object({projectCode:text,category:text,description:text,amountRupees:positive,incurredAt:z.iso.date()}),
  opening_stock:z.object({materialName:text,projectCode:z.string().max(24),quantity:positive})
};
const hash = buffer => createHash('sha256').update(buffer).digest('hex');
const escapeCsv = s => '"' + s.replaceAll('"','""') + '"';
export function installImports(app,protect,prisma) {
  const upload=multer({storage:multer.memoryStorage(),limits:{fileSize:5_000_000,files:1,fields:4}}).single('file');
  app.get('/api/data-imports/:type/template',protect,(req,res)=>{
    const type=req.params.type;
    if(!columns[type]||!access[type].includes(req.auth.role))return res.sendStatus(403);
    res.type('text/csv').attachment(type+'-template.csv').send(columns[type].join(',')+'\n');
  });
  app.post('/api/data-imports/:type',protect,upload,async(req,res)=>{
    const type=req.params.type, org=req.auth.organizationId;
    if(!columns[type]||!access[type].includes(req.auth.role))return res.sendStatus(403);
    if(!req.file)return res.status(400).json({error:'Choose a CSV or Excel file'});
    const format=req.file.originalname.toLowerCase().split('.').pop();
    if(!['csv','xlsx'].includes(format))return res.status(400).json({error:'Only CSV and XLSX are supported'});
    const base=process.env.ANALYTICS_SERVICE_URL,token=process.env.ANALYTICS_SERVICE_TOKEN;
    if(!base||!token)return res.status(503).json({error:'Import service is not configured'});
    let parsed;
    try {
      const response=await fetch(base.replace(/\/$/,'')+'/internal/v1/parse-import',{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+token},body:JSON.stringify({format,content:req.file.buffer.toString('base64')}),signal:AbortSignal.timeout(20000)});
      if(!response.ok)return res.status(400).json({error:'The file could not be read. Check its format and limits.'});
      parsed=await response.json();
    } catch {return res.status(503).json({error:'Import service is unavailable'});}
    const rows=parsed.rows.filter(r=>r.some(c=>c.trim()));
    if(rows.length<2)return res.status(400).json({error:'The file needs a header and data rows'});
    const header=rows[0].map(c=>c.trim());
    if(new Set(header).size!==header.length||columns[type].some(c=>!header.includes(c)))return res.status(400).json({error:'Use the provided template columns'});
    const errors=[], values=[];
    for(const [i,row] of rows.slice(1).entries()){
      const raw=Object.fromEntries(columns[type].map(c=>[c,(row[header.indexOf(c)]||'').trim()]));
      const result=schemas[type].safeParse(raw);
      if(!result.success||row.length!==header.length||row.some(c=>/^[=+@]/.test(c.trim()))) {errors.push({row:i+2,error:'Invalid fields or formula'});continue;}
      try {
        const v=result.data;
        if(type==='workers')rupeesToPaise(v.dailyWageRupees);
        if(type==='expenses')rupeesToPaise(v.amountRupees);
        if(type==='materials'||type==='opening_stock'){
          const n=type==='materials'?v.minimumStock:v.quantity;
          if(Math.abs(n*1000-Math.round(n*1000))>0.00001)throw Error();
        }
        values.push({row:i+2,...v});
      } catch {errors.push({row:i+2,error:'Invalid amount or quantity precision'});}
    }
    const sourceHash=hash(req.file.buffer), key=type+':'+sourceHash;
    const result=await prisma.$transaction(async tx=>{
      const previous=await tx.importBatch.findUnique({where:{organizationId_idempotencyKey:{organizationId:org,idempotencyKey:key}}});
      if(previous)return {replayed:true,recordCount:previous.recordCount,errors:[]};
      const codes=[...new Set(values.map(v=>v.projectCode).filter(Boolean))];
      const projects=await tx.project.findMany({where:{organizationId:org,code:{in:codes}},select:{id:true,code:true}});
      const projectMap=new Map(projects.map(p=>[p.code,p.id]));
      const materials=await tx.material.findMany({where:{organizationId:org},include:{movements:{select:{id:true}}}});
      const matMap=new Map(materials.map(m=>[m.name.toLowerCase(),m]));
      let existing=[];
      if(type==='workers')existing=await tx.worker.findMany({where:{organizationId:org},select:{name:true}});
      if(type==='suppliers')existing=await tx.supplier.findMany({where:{organizationId:org},select:{name:true}});
      const seen=new Set(existing.map(x=>x.name.toLowerCase()));
      if(type==='materials')for(const m of materials)seen.add(m.name.toLowerCase());
      const valid=[];
      for(const v of values){
        if(v.projectCode&&!projectMap.has(v.projectCode)){errors.push({row:v.row,error:'Unknown project code'});continue;}
        const identity=type==='opening_stock'?v.materialName.toLowerCase():type==='expenses'?[v.projectCode,v.category,v.description,v.amountRupees,v.incurredAt].join('|').toLowerCase():v.name.toLowerCase();
        if(seen.has(identity)){errors.push({row:v.row,error:'Duplicate record in file or organization'});continue;}
        if(type==='opening_stock'&&(!matMap.has(identity)||matMap.get(identity).movements.length)){errors.push({row:v.row,error:'Material missing or already has stock history'});continue;}
        seen.add(identity);valid.push(v);
      }
      if(type==='expenses'&&valid.length){
        const old=await tx.expense.findMany({where:{organizationId:org},select:{projectId:true,category:true,description:true,amountPaise:true,incurredAt:true}});
        const prior=new Set(old.map(e=>[e.projectId||'',e.category,e.description,String(e.amountPaise),e.incurredAt.toISOString().slice(0,10)].join('|').toLowerCase()));
        for(const v of valid)if(prior.has([projectMap.get(v.projectCode)||'',v.category,v.description,String(rupeesToPaise(v.amountRupees)),v.incurredAt].join('|').toLowerCase()))errors.push({row:v.row,error:'Matching expense already exists'});
      }
      if(req.body.confirm!=='true'||errors.length)return {recordCount:valid.length,errors,preview:valid.slice(0,20),committed:false};
      const data=valid.map(v=>{
        if(type==='workers')return {organizationId:org,name:v.name,trade:v.trade,dailyWagePaise:rupeesToPaise(v.dailyWageRupees),projectId:projectMap.get(v.projectCode)||null};
        if(type==='materials')return {organizationId:org,name:v.name,unit:v.unit,minimumStock:v.minimumStock};
        if(type==='suppliers')return {organizationId:org,name:v.name,email:v.email||null,phone:v.phone||null};
        if(type==='expenses')return {organizationId:org,projectId:projectMap.get(v.projectCode),category:v.category,description:v.description,amountPaise:rupeesToPaise(v.amountRupees),incurredAt:new Date(v.incurredAt+'T00:00:00Z'),status:'PENDING'};
        return {materialId:matMap.get(v.materialName.toLowerCase()).id,projectId:projectMap.get(v.projectCode)||null,type:'RECEIPT',quantity:v.quantity,note:'Opening inventory import'};
      });
      const model={workers:tx.worker,materials:tx.material,suppliers:tx.supplier,expenses:tx.expense,opening_stock:tx.stockMovement}[type];
      await model.createMany({data});
      await tx.importBatch.create({data:{organizationId:org,idempotencyKey:key,sourceHash,source:type+'-'+format,recordCount:data.length}});
      return {recordCount:data.length,errors:[],committed:true};
    },{isolationLevel:'Serializable',timeout:30000});
    res.status(result.committed?201:result.errors.length&&req.body.confirm==='true'?400:200).json(result);
  });
}
