import { describe,it,expect } from 'vitest';
import express from 'express';
import request from 'supertest';
import { milli,locationBalances,installTransfers } from '../src/stock-transfers.js';
import { receivedValue,installFinance } from '../src/finance.js';
import { selectTool,runTool } from '../src/assistant.js';
import { installReportJobs } from '../src/report-jobs.js';

describe('inventory accounting',()=>{
  it('conserves stock across transfers and handles thousandths',()=>{
    const result=locationBalances([
      {type:'RECEIPT',quantity:'10.250'},
      {type:'CONSUMPTION',quantity:'1.125',projectId:'site'}
    ],[{fromProjectId:null,toProjectId:'site',quantity:'3.500'}]);
    expect(result.get('central')).toBe(6750n);
    expect(result.get('site')).toBe(2375n);
    expect(milli('0.125')).toBe(125n);
  });
  it('rounds received value to paise',()=>expect(receivedValue([{unitCostPaise:101n,receivedQuantity:'0.500'}])).toBe(51n));
});
describe('authorization',()=>{
  const appFor=role=>{
    const app=express();app.use(express.json());
    const protect=(req,_res,next)=>{req.auth={sub:'u',organizationId:'org',role};next();};
    installTransfers(app,protect,{});installFinance(app,protect,{});installReportJobs(app,protect,{});
    app.use((e,_q,s,_n)=>s.status(e.status||500).json({error:e.message}));
    return app;
  };
  it('blocks supervisors from finance and transfers',async()=>{
    const app=appFor('SUPERVISOR');
    expect((await request(app).get('/api/finance/overview')).status).toBe(403);
    expect((await request(app).post('/api/stock-transfers').send({})).status).toBe(403);
  });
  it('blocks unauthorized reports before querying data',async()=>{
    const r=await request(appFor('SUPERVISOR')).post('/api/report-jobs').send({type:'business',format:'pdf'});
    expect(r.status).toBe(403);
  });
  it('scopes assistant projects to the organization and assignment',async()=>{
    let where;
    const prisma={project:{findMany:async q=>{where=q.where;return [];}}};
    await expect(runTool('project_expenses',{projectId:'foreign'},{sub:'u',organizationId:'org',role:'PROJECT_MANAGER'},prisma)).rejects.toThrow('access denied');
    expect(where).toEqual({organizationId:'org',id:'foreign',members:{some:{userId:'u'}}});
  });
  it('selects read-only tools and refuses financial access for supervisors',async()=>{
    expect(selectTool('Which materials are running low?')).toBe('low_stock');
    await expect(runTool('business_overview',{}, {role:'SUPERVISOR'},{})).rejects.toThrow('cannot access');
  });
});
