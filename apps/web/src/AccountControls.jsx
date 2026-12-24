import { useState } from 'react';
import { toast } from 'sonner';
import { useQuery } from '@tanstack/react-query';
export function AuditHistory({api}){
  const role=JSON.parse(localStorage.getItem('cq-user')||'{}').role;
  const q=useQuery({queryKey:['audit-events'],queryFn:async()=>(await api.get('/audit-events')).data,enabled:role==='OWNER'});
  if(role!=='OWNER')return null;
  return <section className="panel"><h2>Recent activity log</h2>{q.isLoading?'Loading…':q.isError?'Could not load activity.':q.data?.length?q.data.map(e=><div className="record" key={e.id}>{e.action} · {new Date(e.createdAt).toLocaleString('en-IN')}</div>):'No activity recorded.'}</section>;
}
export function InvoiceDownload({api,id}){
  async function download(){try{const r=await api.get('/invoices/'+id+'/pdf',{responseType:'blob'});const url=URL.createObjectURL(r.data),a=document.createElement('a');a.href=url;a.download='invoice.pdf';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}catch{toast.error('Invoice download unavailable');}}
  return ['OWNER','ACCOUNTANT'].includes(JSON.parse(localStorage.getItem('cq-user')||'{}').role)&&<button className="mini-btn" onClick={download}>Download invoice PDF</button>;
}
export function ProfileSettings({api}){
  const [name,setName]=useState(()=>JSON.parse(localStorage.getItem('cq-user')||'{}').name||''),[current,setCurrent]=useState(''),[password,setPassword]=useState('');
  const [theme,setTheme]=useState(()=>localStorage.getItem('cq-theme')||'light');
  async function save(e){e.preventDefault();try{await api.patch('/profile',{name});const user=JSON.parse(localStorage.getItem('cq-user')||'{}');localStorage.setItem('cq-user',JSON.stringify({...user,name}));toast.success('Profile saved');}catch{toast.error('Could not save profile');}}
  async function change(e){e.preventDefault();try{await api.post('/profile/password',{current,password});setCurrent('');setPassword('');toast.success('Password changed. Sign in again when your session expires.');}catch(err){toast.error(err.response?.data?.error||'Could not change password');}}
  return <section className="panel"><h2>Profile</h2><label>Theme<select value={theme} onChange={e=>{setTheme(e.target.value);localStorage.setItem('cq-theme',e.target.value);document.documentElement.dataset.theme=e.target.value;}}><option value="light">Light</option><option value="dark">Dark</option></select></label><form className="form-stack" onSubmit={save}><label>Display name<input required minLength={2} value={name} onChange={e=>setName(e.target.value)}/></label><button className="btn secondary">Save profile</button></form>
    <details><summary>Change password</summary><form className="form-stack" onSubmit={change}><label>Current password<input required type="password" autoComplete="current-password" value={current} onChange={e=>setCurrent(e.target.value)}/></label><label>New password<input required type="password" minLength={12} maxLength={72} autoComplete="new-password" value={password} onChange={e=>setPassword(e.target.value)}/></label><button className="btn primary">Change password</button></form></details>
  </section>;
}
