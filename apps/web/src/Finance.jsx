import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { formatINRPaise as money } from './format.js';

export default function Finance({api}) {
  const [range,setRange]=useState({from:'',to:''}),[filters,setFilters]=useState({});
  const q=useQuery({queryKey:['finance',filters],queryFn:async()=>(await api.get('/finance/overview',{params:filters})).data});
  const d=q.data;
  return <><div className="page-heading"><div className="eyebrow">FINANCIAL REPORTING</div><h1>Cash flow & balances</h1><p>Recorded cash movements and outstanding obligations.</p></div>
    <section className="panel"><form className="inline-form" onSubmit={e=>{e.preventDefault();setFilters(range);}}><label>From <input type="date" value={range.from} onChange={e=>setRange({...range,from:e.target.value})}/></label><label>To <input type="date" value={range.to} onChange={e=>setRange({...range,to:e.target.value})}/></label><button className="btn primary">Apply dates</button><button type="button" className="btn secondary" onClick={()=>{setRange({from:'',to:''});setFilters({});}}>Clear</button></form></section>
    {q.isLoading?<div className="loading">Loading financial records…</div>:q.isError?<div className="error-box">Financial records are unavailable for this account or date range.</div>:<>
      <div className="metric-grid">{[['Cash in',d.cashInPaise],['Cash out',d.cashOutPaise],['Net cash',d.netCashPaise],['Client receivables',d.clientReceivablesPaise],['Supplier payables',d.supplierPayablesPaise],['Labour balance',d.labourPayablesPaise],['Approved expenses',d.approvedExpensesPaise]].map(([label,v])=><article className="metric-card" key={label}><div className="metric-label">{label}</div><strong>{money(v)}</strong></article>)}</div>
      <section className="panel"><div className="panel-title"><div><h2>Monthly cash movements</h2><p>{d.note}</p></div></div><div className="chart-box"><ResponsiveContainer width="100%" height="100%"><AreaChart data={d.months.map(m=>({month:m.month,inflow:Number(m.inflowPaise)/100,outflow:Number(m.outflowPaise)/100}))}><CartesianGrid stroke="#edf1ed"/><XAxis dataKey="month"/><YAxis/><Tooltip/><Area dataKey="inflow" stroke="#378260" fill="#dceee2"/><Area dataKey="outflow" stroke="#c47b4e" fill="#f8e8d8"/></AreaChart></ResponsiveContainer></div></section>
    </>}
  </>;
}
