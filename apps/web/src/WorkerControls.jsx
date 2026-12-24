import { useState } from 'react';
import { useQuery,useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
export default function WorkerControls({api}){
  const role=JSON.parse(localStorage.getItem('cq-user')||'{}').role;
  const workers=useQuery({queryKey:['workers'],queryFn:async()=>(await api.get('/workers')).data});
  const projects=useQuery({queryKey:['projects'],queryFn:async()=>(await api.get('/projects')).data});
  const [id,setId]=useState(''),[f,setF]=useState({}),qc=useQueryClient();
  if(!['OWNER','ACCOUNTANT','PROJECT_MANAGER'].includes(role))return null;
  async function save(e){e.preventDefault();try{await api.patch('/workers/'+id,{...f,dailyWageRupees:Number(f.dailyWageRupees),hourlyWageRupees:f.hourlyWageRupees?Number(f.hourlyWageRupees):null,joinedAt:f.joinedAt||null,projectId:f.projectId||null});await qc.invalidateQueries({queryKey:['workers']});toast.success('Worker updated. Previous attendance rates are unchanged.');}catch(e){toast.error(e.response?.data?.error||'Could not update worker');}}
  return <section className="panel"><h2>Worker settings</h2><label>Worker<select value={id} onChange={e=>{setId(e.target.value);const w=workers.data?.find(x=>x.id===e.target.value);if(w)setF({name:w.name,trade:w.trade,phone:w.phone||'',joinedAt:w.joinedAt?.slice(0,10)||'',active:w.active,projectId:w.projectId||'',dailyWageRupees:String(Number(w.dailyWagePaise)/100),hourlyWageRupees:w.hourlyWagePaise==null?'':String(Number(w.hourlyWagePaise)/100)});}}><option value="">Choose worker</option>{workers.data?.map(w=><option key={w.id} value={w.id}>{w.name}</option>)}</select></label>
    {id&&<form className="form-stack" onSubmit={save}>
      {['name','trade','phone','joinedAt','dailyWageRupees','hourlyWageRupees'].map(k=><label key={k}>{{name:'Name',trade:'Trade',phone:'Phone',joinedAt:'Joining date',dailyWageRupees:'Daily wage in INR',hourlyWageRupees:'Hourly wage in INR'}[k]}<input required={['name','trade','dailyWageRupees'].includes(k)} type={k==='joinedAt'?'date':k.includes('Rupees')?'number':'text'} min={k.includes('Rupees')?'0.01':undefined} step={k.includes('Rupees')?'0.01':undefined} value={f[k]||''} onChange={e=>setF({...f,[k]:e.target.value})}/></label>)}
      <label>Project<select value={f.projectId} onChange={e=>setF({...f,projectId:e.target.value})}><option value="">Unassigned</option>{projects.data?.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
      <label><input type="checkbox" checked={!!f.active} onChange={e=>setF({...f,active:e.target.checked})}/> Active worker</label>
      <button className="btn primary">Save worker</button>
    </form>}
  </section>;
}
