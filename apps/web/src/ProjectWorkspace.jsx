import { ProjectControls } from './BusinessControls.jsx';
import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { formatINRPaise as money } from './format.js';

export default function ProjectWorkspace({ api }) {
  const { id } = useParams(), qc = useQueryClient();
  const role = (() => { try { return JSON.parse(localStorage.getItem('cq-user'))?.role; } catch { return ''; } })();
  const edit = ['OWNER','PROJECT_MANAGER'].includes(role);
  const q = useQuery({ queryKey:['project',id], queryFn:async () => (await api.get(`/projects/${id}/workspace`)).data });
  const [title,setTitle] = useState(''), [weight,setWeight] = useState(''), [task,setTask] = useState(''), [user,setUser] = useState('');
  async function change(method,path,body) {
    try { await api[method](`/projects/${id}/${path}`,body); await qc.invalidateQueries({queryKey:['project',id]}); toast.success('Project updated'); return true; }
    catch(err) { toast.error(err.response?.data?.error || 'Could not update project'); return false; }
  }
  async function download(format) {
    try { const r = await api.get(`/reports/projects/${id}?format=${format}`,{responseType:'blob'}); const url = URL.createObjectURL(r.data); const a = document.createElement('a'); a.href=url; a.download=`project-${q.data.code}.${format}`; a.click(); URL.revokeObjectURL(url); }
    catch { toast.error('Could not generate report'); }
  }
  if (q.isLoading) return <div className="loading">Loading project…</div>;
  if (q.isError) return <div className="error-box">Could not load this project.</div>;
  const p = q.data;
  return <><div className="page-heading"><div className="eyebrow">PROJECT WORKSPACE</div><h1>{p.name}</h1><p>{p.code} · {p.status}</p></div>
    <div className="metric-grid">{[...(['OWNER','ACCOUNTANT','PROJECT_MANAGER'].includes(role)?[['Budget',money(p.budgetPaise)],['Contract value',money(p.contractValuePaise)]]:[]),['Milestone progress',p.progressPercent == null ? 'No milestones' : `${p.progressPercent}%`]].map(([label,value]) => <article className="metric-card" key={label}><div className="metric-label">{label}</div><strong>{value}</strong></article>)}</div>
    <section className="panel"><div className="panel-title"><h2>Milestones</h2></div>{(p.milestones || []).map(m => <div className="record" key={m.id}><span className="record-main"><strong>{m.title}</strong><small>Weight {String(m.weight)}%</small></span>{edit ? <select value={m.status} onChange={e => change('patch',`milestones/${m.id}`,{status:e.target.value})}>{['PLANNED','IN_PROGRESS','COMPLETED'].map(x => <option key={x}>{x}</option>)}</select> : <small>{m.status}</small>}</div>)}
      {edit && <form className="inline-form" onSubmit={async e => {e.preventDefault(); if (await change('post','milestones',{title,weight:Number(weight)})) {setTitle('');setWeight('');}}}><input aria-label="Milestone title" placeholder="Milestone title" required minLength={2} value={title} onChange={e=>setTitle(e.target.value)}/><input aria-label="Weight percent" type="number" min="0.01" max="100" step="0.01" required placeholder="Weight %" value={weight} onChange={e=>setWeight(e.target.value)}/><button className="btn primary">Add milestone</button></form>}
    </section>
    <section className="panel"><div className="panel-title"><h2>Tasks</h2></div>{(p.tasks || []).map(t => <div className="record" key={t.id}><span className="record-main"><strong>{t.title}</strong><small>{t.description}</small></span>{edit ? <select value={t.status} onChange={e => change('patch',`tasks/${t.id}`,{status:e.target.value})}>{['TODO','IN_PROGRESS','BLOCKED','DONE'].map(x => <option key={x}>{x}</option>)}</select> : <small>{t.status}</small>}</div>)}
      {edit && <form className="inline-form" onSubmit={async e => {e.preventDefault(); if (await change('post','tasks',{title:task})) setTask('');}}><input aria-label="Task title" required minLength={2} placeholder="Task title" value={task} onChange={e=>setTask(e.target.value)}/><button className="btn primary">Add task</button></form>}
    </section>
    {edit && <section className="panel"><div className="panel-title"><h2>Project members</h2></div>{(p.members || []).map(m => <div className="record" key={m.userId}><span className="record-main"><strong>{m.user?.name}</strong><small>{m.user?.role}</small></span></div>)}{role === 'OWNER' && <form className="inline-form" onSubmit={async e => {e.preventDefault(); if (await change('post','members',{userId:user})) setUser('');}}><input required aria-label="User ID" placeholder="Team member ID" value={user} onChange={e=>setUser(e.target.value)}/><button className="btn primary">Assign member</button></form>}</section>}
    {['OWNER','ACCOUNTANT','PROJECT_MANAGER'].includes(role) && <ProjectControls key={p.id} api={api} project={p} role={role}/>}
    {['OWNER','ACCOUNTANT','PROJECT_MANAGER'].includes(role) && <section className="panel"><div className="panel-title"><h2>Project reports</h2></div><div className="inline-form"><button className="btn secondary" onClick={()=>download('pdf')}>Download PDF</button><button className="btn secondary" onClick={()=>download('xlsx')}>Download Excel</button></div></section>}
  </>;
}
