import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';

export default function RecordActions({api,type,record:r}) {
  const role = (() => {try{return JSON.parse(localStorage.getItem('cq-user'))?.role;}catch{return '';}})();
  const qc=useQueryClient(), [open,setOpen]=useState(false), [value,setValue]=useState(''), [kind,setKind]=useState(''), [project,setProject]=useState(''), [file,setFile]=useState(null),[unitCost,setUnitCost]=useState('');
  const projects=useQuery({queryKey:['projects'],queryFn:async()=>(await api.get('/projects')).data,enabled:open&&type==='materials'});
  const history=useQuery({queryKey:['site-history',r.id],queryFn:async()=>(await api.get(`/site-reports/${r.id}/history`)).data,enabled:open&&type==='site-reports'});
  async function save() {
    try {
      if(type==='materials') await api.post(`/materials/${r.id}/movements`,{type:kind||'CONSUMPTION',quantity:Number(value),projectId:project||null,unitCostRupees:unitCost===''?undefined:Number(unitCost)});
      if(type==='workers') await api.post(`/workers/${r.id}/payments`,{kind:kind||'WAGE_PAYMENT',amountRupees:Number(value),reference:`CQ-${crypto.randomUUID()}`});
      if(type==='expenses') await api.post(`/expenses/${r.id}/payments`,{amountRupees:Number(value),reference:kind});
      if(type==='site-reports' && file){const data=new FormData();data.append('photo',file);await api.post(`/site-reports/${r.id}/photos`,data);setFile(null);await history.refetch();toast.success('Photo uploaded');return;}
      else if(type==='site-reports') await api.post(`/site-reports/${r.id}/review`,{note:value||undefined});
      await qc.invalidateQueries({queryKey:[type]}); await qc.invalidateQueries({queryKey:['dashboard']}); setOpen(false);setValue('');toast.success('Record updated');
    } catch(err){toast.error(err.response?.data?.error||'Could not update record');}
  }
  if(type==='materials'&&!['OWNER','STORE_MANAGER','SUPERVISOR'].includes(role)) return null;
  if(type==='workers'&&!['OWNER','ACCOUNTANT'].includes(role)) return null;
  if(type==='expenses'&&(!['OWNER','ACCOUNTANT'].includes(role)||r.status!=='APPROVED')) return null;
  if(type==='site-reports'&&!['OWNER','PROJECT_MANAGER','SUPERVISOR'].includes(role)) return null;
  if(!['materials','workers','site-reports','expenses'].includes(type)) return null;
  async function download(photo){try{const response=await api.get(`/site-reports/${r.id}/photos/${photo.id}`,{responseType:'blob'});const url=URL.createObjectURL(response.data),a=document.createElement('a');a.href=url;a.download=photo.filename;a.click();URL.revokeObjectURL(url);}catch{toast.error('Could not download photo');}}
  return <div className="record-actions"><button className="mini-btn" onClick={()=>setOpen(!open)}>{open?'Close':type==='materials'?'Stock movement':type==='site-reports'?'History & review':'Record payment'}</button>
    {open&&<div className="action-form form-stack">
      {type==='materials'&&<><label>Movement<select value={kind||'CONSUMPTION'} onChange={e=>setKind(e.target.value)}>{(role==='SUPERVISOR'?['CONSUMPTION']:['CONSUMPTION','RECEIPT','ADJUSTMENT','DAMAGE']).map(x=><option key={x}>{x}</option>)}</select></label><label>Location<select value={project} onChange={e=>setProject(e.target.value)}><option value="">Central stock</option>{(projects.data||[]).map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label><label>Quantity<input type="number" min="0.001" step="0.001" value={value} onChange={e=>setValue(e.target.value)}/></label>{['RECEIPT','ADJUSTMENT'].includes(kind)&&<label>Unit cost (INR, optional)<input type="number" min="0" step="0.01" value={unitCost} onChange={e=>setUnitCost(e.target.value)}/></label>}<button className="btn primary" disabled={!(Number(value)>0)} onClick={save}>Save movement</button></>}
      {type==='workers'&&<><label>Payment type<select value={kind||'WAGE_PAYMENT'} onChange={e=>setKind(e.target.value)}><option>WAGE_PAYMENT</option><option>ADVANCE</option></select></label><label>Amount (INR)<input type="number" min="0.01" step="0.01" value={value} onChange={e=>setValue(e.target.value)}/></label><button className="btn primary" disabled={!(Number(value)>0)} onClick={save}>Record payment</button></>}
      {type==='expenses'&&<><label>Payment reference<input value={kind} onChange={e=>setKind(e.target.value)}/></label><label>Amount (INR)<input type="number" min="0.01" step="0.01" value={value} onChange={e=>setValue(e.target.value)}/></label><button className="btn primary" disabled={!(Number(value)>0)||kind.length<3} onClick={save}>Record payment</button></>}
      {type==='site-reports'&&<>
        {history.isLoading&&<small>Loading history…</small>}
        {history.data?.events.map(e=><small key={e.id}>{e.action} · {new Date(e.createdAt).toLocaleString('en-IN')} {e.note}</small>)}
        {history.data?.attachments.map(p=><button className="mini-btn" key={p.id} onClick={()=>download(p)}>{p.filename}</button>)}
        {history.data?.references?.map(p=><small key={p.id}>{p.type} · {p.label}</small>)}
        {r.status==='DRAFT'&&<EditSiteDraft api={api} report={r}/>}
        {r.status==='DRAFT'&&<ReportReferences api={api} id={r.id}/>}
        {r.status!=='REVIEWED'&&<><label>Site photo<input type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>setFile(e.target.files?.[0]||null)}/></label><button className="btn secondary" disabled={!file} onClick={save}>Upload photo</button></>}
        {r.status==='SUBMITTED'&&['OWNER','PROJECT_MANAGER'].includes(role)&&<><label>Review note<input value={value} onChange={e=>setValue(e.target.value)}/></label><button className="btn primary" onClick={save}>Mark reviewed</button></>}
      </>}
    </div>}
  </div>;
}

function EditSiteDraft({api,report}){
  const qc=useQueryClient(),[f,setF]=useState({workCompleted:report.workCompleted,issues:report.issues||'',delays:report.delays||'',safetyNotes:report.safetyNotes||'',notes:report.notes||''});
  async function save(e){e.preventDefault();try{await api.patch('/site-reports/'+report.id,f);await qc.invalidateQueries({queryKey:['site-reports']});await qc.invalidateQueries({queryKey:['site-history',report.id]});toast.success('Draft saved');}catch{toast.error('Could not save draft');}}
  return <details><summary>Edit draft</summary><form className="form-stack" onSubmit={save}>
    {Object.keys(f).map(k=><label key={k}>{({workCompleted:'Work completed',issues:'Issues',delays:'Delays',safetyNotes:'Safety notes',notes:'Additional notes'})[k]}<textarea required={k==='workCompleted'} value={f[k]} onChange={e=>setF({...f,[k]:e.target.value})}/></label>)}
    <button className="btn secondary">Save draft</button>
  </form></details>;
}

function ReportReferences({api,id}){
  const [selected,setSelected]=useState(''),qc=useQueryClient();
  const options=useQuery({queryKey:['report-options',id],queryFn:async()=>(await api.get('/site-reports/'+id+'/reference-options')).data});
  async function link(){
    const item=options.data?.find(x=>x.type+'|'+x.recordId===selected);
    if(!item)return;
    try{await api.post('/site-reports/'+id+'/references',{type:item.type,recordId:item.recordId});setSelected('');await qc.invalidateQueries({queryKey:['site-history',id]});toast.success('Existing record linked');}catch{toast.error('Could not link record');}
  }
  return <><label>Link an existing record<select value={selected} onChange={e=>setSelected(e.target.value)}><option value="">Choose record</option>{options.data?.map(x=><option key={x.type+'|'+x.recordId} value={x.type+'|'+x.recordId}>{x.type} · {x.label}</option>)}</select></label><button className="btn secondary" disabled={!selected} onClick={link}>Link record</button></>;
}
