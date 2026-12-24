import { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';
import { readFileSync,readdirSync } from 'node:fs';
import { createServer } from 'node:net';
import { spawn } from 'node:child_process';
import assert from 'node:assert/strict';

async function freePort(){
  const s=createServer();await new Promise(r=>s.listen(0,'127.0.0.1',r));
  const port=s.address().port;await new Promise(r=>s.close(r));return port;
}
const db=await PGlite.create();
let socket,api;
try{
  const root='apps/api/prisma/migrations';
  for(const d of readdirSync(root,{withFileTypes:true}).filter(x=>x.isDirectory()).sort((a,b)=>a.name.localeCompare(b.name)))
    await db.exec(readFileSync(root+'/'+d.name+'/migration.sql','utf8'));
  const dbPort=await freePort(),port=await freePort();
  socket=new PGLiteSocketServer({db,host:'127.0.0.1',port:dbPort});await socket.start();
  api=spawn(process.execPath,['apps/api/src/server.js'],{env:{...process.env,NODE_ENV:'test',PORT:String(port),DATABASE_URL:'postgresql://postgres:postgres@127.0.0.1:'+dbPort+'/postgres?schema=public&connection_limit=1',JWT_ACCESS_SECRET:'test-access-secret-12345678901234567890',JWT_REFRESH_SECRET:'test-refresh-secret-1234567890123456789'},stdio:['ignore','pipe','pipe']});
  let logs='';api.stdout.on('data',d=>logs+=d);api.stderr.on('data',d=>logs+=d);
  const base='http://127.0.0.1:'+port;
  let ready=false;
  for(let i=0;i<100;i++){try{if((await fetch(base+'/health')).ok){ready=true;break;}}catch{}await new Promise(r=>setTimeout(r,200));}
  assert.ok(ready,'API failed to start: '+logs);
  async function call(path,body,token,method='POST',cookie){
    const r=await fetch(base+'/api'+path,{method,headers:{...(body?{'content-type':'application/json'}:{}),...(token?{authorization:'Bearer '+token}:{}),...(cookie?{cookie}:{})},body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(30000)});
    const text=await r.text();let data;try{data=JSON.parse(text);}catch{data=text;}
    return {status:r.status,data,cookie:r.headers.get('set-cookie')?.split(';')[0]};
  }
  async function ok(path,body,token,method){const r=await call(path,body,token,method);assert.ok(r.status>=200&&r.status<300,path+' '+r.status+' '+JSON.stringify(r.data));return r.data;}
  const owner=await call('/auth/register',{name:'Test Owner',business:'Test Builder',email:'owner@example.test',password:'Test-password-123!'});
  assert.equal(owner.status,201);
  const token=owner.data.token;
  const refreshed=await call('/auth/refresh',{},null,'POST',owner.cookie);
  assert.equal(refreshed.status,200);
  assert.equal((await call('/auth/refresh',{},null,'POST',owner.cookie)).status,401);
  const p=await ok('/projects',{name:'Test Site',code:'SITE-01',budgetRupees:100000,contractRupees:120000},token);
  const w=await ok('/workers',{name:'Test Worker',trade:'Mason',dailyWageRupees:900,projectId:p.id},token);
  await ok('/attendance/bulk',{projectId:p.id,date:'2026-01-01',entries:[{workerId:w.id,status:'HALF_DAY'}]},token);
  const wages=await ok('/wages/summary',null,token,'GET');
  assert.ok(JSON.stringify(wages).includes('45000'));
  await ok('/workers/'+w.id,{dailyWageRupees:1000,hourlyWageRupees:125},token,'PATCH');
  const attendance=await ok('/attendance',null,token,'GET');
  assert.equal(attendance[0].wageRatePaise,'90000');
  await ok('/attendance/bulk',{projectId:p.id,date:'2026-01-02',entries:[{workerId:w.id,status:'PRESENT',overtimeMinutes:60}]},token);
  const m=await ok('/materials',{name:'Cement',unit:'bags',minimumStock:5},token);
  await ok('/materials/'+m.id+'/movements',{type:'RECEIPT',quantity:10,unitCostRupees:400},token);
  await ok('/stock-transfers',{materialId:m.id,fromProjectId:null,toProjectId:p.id,quantity:4,reference:'TRANSFER-001'},token);
  await ok('/materials/'+m.id+'/movements',{type:'CONSUMPTION',quantity:2,projectId:p.id},token);
  const valuation=await ok('/materials/'+m.id+'/valuation',null,token,'GET');
  assert.equal(valuation.valuePaise,'320000');
  assert.equal((await call('/materials/'+m.id+'/movements',{type:'CONSUMPTION',quantity:99,projectId:p.id},token)).status,409);
  const e=await ok('/expenses',{projectId:p.id,category:'Transport',description:'Delivery',amountRupees:100},token);
  await ok('/expenses/'+e.id+'/decision',{decision:'APPROVED'},token,'PATCH');
  await ok('/expenses/'+e.id+'/payments',{amountRupees:50,reference:'EXP-001'},token);
  await ok('/projects/'+p.id+'/allocations',{category:'Materials',amountRupees:5000},token);
  await ok('/projects/'+p.id+'/budget-revisions',{amountRupees:110000,reason:'Approved scope change'},token);
  const supplier=await ok('/suppliers',{name:'Test Supplier'},token);
  const order=await ok('/purchase-orders',{supplierId:supplier.id,number:'PO-001',items:[{materialId:m.id,quantity:5,unitCostRupees:400}]},token);
  assert.equal(order.status,'PENDING_APPROVAL');
  await ok('/purchase-orders/'+order.id+'/approve',{},token);
  await ok('/purchase-orders/'+order.id+'/order',{},token);
  const c=await ok('/clients',{name:'Test Client'},token);
  const inv=await ok('/invoices',{clientId:c.id,projectId:p.id,number:'INV-001',totalRupees:1000},token);
  await ok('/invoices/'+inv.id+'/payments',{amountRupees:250,method:'UPI',reference:'PAY-001'},token);
  const portfolio=await ok('/dashboard/portfolio',null,token,'GET');
  assert.equal(portfolio.outstandingPaise,'75000');
  const duplicate=await call('/invoices/'+inv.id+'/payments',{amountRupees:250,method:'UPI',reference:'PAY-001'},token);
  assert.equal(duplicate.status,409);
  const report=await ok('/site-reports',{projectId:p.id,reportDate:'2026-01-01',workCompleted:'Foundation completed'},token);
  await ok('/site-reports/'+report.id+'/submit',{},token);
  const other=await call('/auth/register',{name:'Other Owner',business:'Other Builder',email:'other@example.test',password:'Test-password-456!'});
  assert.equal(other.status,201);
  assert.equal((await call('/projects/'+p.id+'/workspace',null,other.data.token,'GET')).status,404);
  const user=await ok('/users',{name:'Supervisor',email:'super@example.test',password:'Test-password-789!',role:'SUPERVISOR',projectIds:[p.id]},token);
  assert.ok(user.id);
  const supervisor=await call('/auth/login',{email:'super@example.test',password:'Test-password-789!'});
  assert.equal(supervisor.status,200);
  assert.equal((await call('/finance/overview',null,supervisor.data.token,'GET')).status,403);
  console.log('Isolated API workflow passed, including refresh, wages, inventory, payments, reports and tenant isolation.');
}finally{
  if(api)api.kill();
  if(socket)await socket.stop();
  await db.close();
}
