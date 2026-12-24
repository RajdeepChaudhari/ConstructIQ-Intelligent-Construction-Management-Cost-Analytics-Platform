import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { BarChart,Bar,XAxis,YAxis,Tooltip,ResponsiveContainer,CartesianGrid } from 'recharts';
import { formatINRPaise as money } from './format.js';
export default function PortfolioInsights({api,role}){
  const [projectId,setProject]=useState(''),[from,setFrom]=useState(''),[to,setTo]=useState('');
  const enabled=['OWNER','ACCOUNTANT','PROJECT_MANAGER'].includes(role);
  const q=useQuery({queryKey:['portfolio',projectId,from,to],queryFn:async()=>(await api.get('/dashboard/portfolio',{params:{projectId:projectId||undefined,from:from||undefined,to:to||undefined}})).data,enabled});
  const projects=useQuery({queryKey:['projects'],queryFn:async()=>(await api.get('/projects')).data,enabled});
  if(!enabled)return null;
  const data=q.data;
  return <section className="panel"><h2>Portfolio performance</h2><div className="inline-form">
    <label>Project<select value={projectId} onChange={e=>setProject(e.target.value)}><option value="">All permitted projects</option>{projects.data?.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
    <label>From<input type="date" value={from} onChange={e=>setFrom(e.target.value)}/></label>
    <label>To<input type="date" min={from||undefined} value={to} onChange={e=>setTo(e.target.value)}/></label>
    {(projectId||from||to)&&<button className="btn secondary" onClick={()=>{setProject('');setFrom('');setTo('');}}>Clear filters</button>}
  </div>
    {q.isLoading?'Loading portfolio…':q.isError?'Could not load portfolio. Check the selected dates.':data&&<>
      <p>Outstanding client invoices {money(data.outstandingPaise)}</p><small>{data.note}</small>
      {data.months.length>0&&<div className="chart-box"><ResponsiveContainer width="100%" height="100%"><BarChart data={data.months.map(m=>({month:m.month,Costs:Number(m.costPaise)/100,Receipts:Number(m.receivedPaise)/100}))}>
        <CartesianGrid strokeDasharray="3 3"/><XAxis dataKey="month"/><YAxis/><Tooltip formatter={v=>'₹'+Number(v).toLocaleString('en-IN')}/><Bar dataKey="Costs" fill="#d89c42"/><Bar dataKey="Receipts" fill="#48876a"/>
      </BarChart></ResponsiveContainer></div>}
      {data.projects.map(p=><div className="record" key={p.id}><span className="record-main"><Link to={'/projects/'+p.id}><strong>{p.name}</strong></Link><small>Budget {money(p.budgetPaise)} · Costs {money(p.costPaise)} · Recorded margin {money(p.marginPaise)}</small><small>Milestone progress {p.progress==null?'Unavailable':p.progress+'%'}</small></span></div>)}
      {data.categories.map(c=><div className="record" key={c.name}>{c.name} · {money(c.amountPaise)}</div>)}
    </>}
  </section>;
}
