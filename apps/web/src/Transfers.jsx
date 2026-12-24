import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';

export default function Transfers({api}) {
  const qc=useQueryClient(), [form,setForm]=useState({materialId:'',fromProjectId:'',toProjectId:'',quantity:'',reference:''});
  const role=(()=>{try{return JSON.parse(localStorage.getItem('cq-user'))?.role;}catch{return '';}})();
  const materials=useQuery({queryKey:['materials'],queryFn:async()=>(await api.get('/materials')).data,enabled:['OWNER','STORE_MANAGER'].includes(role)});
  const projects=useQuery({queryKey:['projects'],queryFn:async()=>(await api.get('/projects')).data,enabled:['OWNER','STORE_MANAGER'].includes(role)});
  const transfers=useQuery({queryKey:['transfers'],queryFn:async()=>(await api.get('/stock-transfers')).data,enabled:['OWNER','STORE_MANAGER','ACCOUNTANT'].includes(role)});
  const locations=useQuery({queryKey:['locations',form.materialId],queryFn:async()=>(await api.get(`/materials/${form.materialId}/locations`)).data,enabled:!!form.materialId});
  if(!['OWNER','STORE_MANAGER','ACCOUNTANT'].includes(role))return null;
  const label=id=>id?(projects.data||[]).find(p=>p.id===id)?.name||id:'Central stock';
  const select=(key)=><select value={form[key]} onChange={e=>setForm({...form,[key]:e.target.value})}><option value="">Central stock</option>{(projects.data||[]).map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select>;
  async function save(e){e.preventDefault();try{await api.post('/stock-transfers',{...form,fromProjectId:form.fromProjectId||null,toProjectId:form.toProjectId||null,quantity:Number(form.quantity)});setForm({materialId:'',fromProjectId:'',toProjectId:'',quantity:'',reference:''});await qc.invalidateQueries({queryKey:['transfers']});await qc.invalidateQueries({queryKey:['locations']});toast.success('Stock transferred');}catch(err){toast.error(err.response?.data?.error||'Transfer failed');}}
  return <section className="panel"><div className="panel-title"><div><h2>Stock transfers</h2><p>Move stock between central storage and project sites.</p></div></div>
    {['OWNER','STORE_MANAGER'].includes(role)&&<form className="form-stack" onSubmit={save}><label>Material<select required value={form.materialId} onChange={e=>setForm({...form,materialId:e.target.value})}><option value="">Choose material</option>{(materials.data||[]).map(m=><option key={m.id} value={m.id}>{m.name} · {m.unit}</option>)}</select></label>
      {form.materialId&&<small>{locations.data?.map(l=>`${label(l.projectId)}: ${l.quantity}`).join(' · ')||'No stock recorded'}</small>}
      <label>From{select('fromProjectId')}</label><label>To{select('toProjectId')}</label><label>Quantity<input required type="number" min="0.001" step="0.001" value={form.quantity} onChange={e=>setForm({...form,quantity:e.target.value})}/></label><label>Transfer reference<input required minLength={3} value={form.reference} onChange={e=>setForm({...form,reference:e.target.value})}/></label><button className="btn primary" disabled={form.fromProjectId===form.toProjectId}>Record transfer</button></form>}
    {(transfers.data||[]).map(t=><div className="record" key={t.id}><span className="record-main"><strong>{t.reference}</strong><small>{label(t.fromProjectId)} → {label(t.toProjectId)}</small></span><strong>{String(t.quantity)}</strong></div>)}
  </section>;
}
