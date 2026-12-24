import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';

const imports=['workers','materials','suppliers','expenses','opening_stock'];
const reports=['business','project','site','expenses','wages','inventory','suppliers','receivables','budget','profitability'];
const label=x=>x.replaceAll('_',' ').replace(/^./,c=>c.toUpperCase());
async function saveFile(api,path,name){
  const r=await api.get(path,{responseType:'blob'});
  const url=URL.createObjectURL(r.data),a=document.createElement('a');
  a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
export function DataImports({api}){
  const [type,setType]=useState('expenses'),[file,setFile]=useState(null),[preview,setPreview]=useState(null),[busy,setBusy]=useState(false);
  const qc=useQueryClient(),history=useQuery({queryKey:['imports'],queryFn:async()=>(await api.get('/imports')).data});
  async function send(confirm){
    if(!file)return;
    setBusy(true);
    try{
      const form=new FormData();form.append('file',file);form.append('confirm',String(confirm));
      const {data}=await api.post('/data-imports/'+type,form);
      setPreview(data);
      if(data.committed||data.replayed){toast.success('Import completed');setFile(null);await qc.invalidateQueries();}
    }catch(e){toast.error(e.response?.data?.error||'Import failed');}
    finally{setBusy(false);}
  }
  async function template(){try{await saveFile(api,'/data-imports/'+type+'/template',type+'-template.csv');}catch{toast.error('Template unavailable for your role');}}
  return <><div className="page-heading"><div className="eyebrow">DATA TOOLS</div><h1>Data imports</h1><p>Preview CSV or Excel records before confirming an import.</p></div>
    <section className="panel"><h2>Import records</h2><div className="form-stack">
      <label>Record type<select value={type} onChange={e=>{setType(e.target.value);setPreview(null);setFile(null);}}>{imports.map(t=><option value={t} key={t}>{label(t)}</option>)}</select></label>
      <button className="btn secondary" onClick={template}>Download CSV template</button>
      <label>CSV or XLSX file, up to 5 MB<input type="file" accept=".csv,.xlsx" onChange={e=>{setFile(e.target.files?.[0]||null);setPreview(null);}}/></label>
      <button className="btn primary" disabled={!file||busy} onClick={()=>send(false)}>Preview import</button>
      {preview&&<div><p>{preview.committed||preview.replayed?'Import completed':preview.recordCount+' valid rows'}</p>
        {preview.errors?.map((e,i)=><p className="error-box" key={i}>Row {e.row} · {e.error}</p>)}
        {preview.preview?.map((r,i)=><div className="record" key={i}>{Object.entries(r).map(([k,v])=>k+': '+v).join(' · ')}</div>)}
        {!preview.committed&&!preview.replayed&&!preview.errors?.length&&<button className="btn primary" disabled={busy} onClick={()=>send(true)}>Confirm import</button>}
      </div>}
    </div></section>
    <section className="panel"><h2>Import history</h2>{history.isLoading?'Loading…':history.isError?'Could not load history.':history.data?.length?history.data.map(r=><div className="record" key={r.id}>{r.source} · {r.recordCount} records · {new Date(r.createdAt).toLocaleString()}</div>):'No imports yet.'}</section>
  </>;
}
export function Reports({api}){
  const [type,setType]=useState('business'),[format,setFormat]=useState('pdf'),[projectId,setProject]=useState(''),[from,setFrom]=useState(''),[to,setTo]=useState(''),[busy,setBusy]=useState(false);
  const qc=useQueryClient(),jobs=useQuery({queryKey:['report-jobs'],queryFn:async()=>(await api.get('/report-jobs')).data,refetchInterval:5000});
  const projects=useQuery({queryKey:['projects'],queryFn:async()=>(await api.get('/projects')).data});
  async function create(e){e.preventDefault();setBusy(true);try{await api.post('/report-jobs',{type,format,projectId:projectId||undefined,from:from||undefined,to:to||undefined});await qc.invalidateQueries({queryKey:['report-jobs']});toast.success('Report queued');}catch(err){toast.error(err.response?.data?.error||'Could not create report');}finally{setBusy(false);}}
  return <><div className="page-heading"><div className="eyebrow">REPORTING</div><h1>Reports</h1><p>Generate reports from authorized records and download them when ready.</p></div>
    <section className="panel"><h2>Generate report</h2><form className="form-stack" onSubmit={create}>
      <label>Report type<select value={type} onChange={e=>{setType(e.target.value);setProject('');}}>{reports.map(t=><option key={t} value={t}>{label(t)}</option>)}</select></label>
      <label>Format<select value={format} onChange={e=>setFormat(e.target.value)}>{['pdf','xlsx','csv'].map(f=><option key={f}>{f}</option>)}</select></label>
      {!['inventory','suppliers'].includes(type)&&<label>Project<select value={projectId} required={['project','site'].includes(type)} onChange={e=>setProject(e.target.value)}><option value="">All permitted projects</option>{projects.data?.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>}
      <label>From<input type="date" value={from} onChange={e=>setFrom(e.target.value)}/></label><label>To<input type="date" min={from||undefined} value={to} onChange={e=>setTo(e.target.value)}/></label>
      <button className="btn primary" disabled={busy}>Generate report</button>
    </form></section>
    <section className="panel"><h2>Report history</h2>{jobs.isLoading?'Loading…':jobs.isError?'Could not load reports.':jobs.data?.length?jobs.data.map(j=><div className="record" key={j.id}><span className="record-main"><strong>{j.title}</strong><small>{j.status} · {new Date(j.createdAt).toLocaleString()}</small>{j.error&&<small>{j.error}</small>}</span>{j.status==='COMPLETE'&&<button className="btn secondary" onClick={async()=>{try{await saveFile(api,'/report-jobs/'+j.id+'/download','constructiq-report.'+j.format);}catch{toast.error('Download unavailable');}}}>Download</button>}</div>):'No reports yet.'}</section>
  </>;
}
