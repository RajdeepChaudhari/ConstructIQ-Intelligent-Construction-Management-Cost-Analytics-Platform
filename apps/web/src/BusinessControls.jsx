import { useState } from 'react';
import { useQuery,useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { formatINRPaise as money } from './format.js';

export function ProjectControls({api,project,role}){
  const qc=useQueryClient(),[form,setForm]=useState(project),[amount,setAmount]=useState(''),[reason,setReason]=useState('');
  const [category,setCategory]=useState(''),[allocation,setAllocation]=useState(''),[billing,setBilling]=useState({title:'',amountRupees:'',dueDate:''});
  const plan=useQuery({queryKey:['project-plan',project.id],queryFn:async()=>(await api.get('/projects/'+project.id+'/allocations')).data});
  async function addPlan(e,path,body){e.preventDefault();try{await api.post('/projects/'+project.id+'/'+path,body);setCategory('');setAllocation('');setBilling({title:'',amountRupees:'',dueDate:''});await qc.invalidateQueries({queryKey:['project-plan',project.id]});toast.success('Plan updated');}catch(err){toast.error(err.response?.data?.error||'Could not update plan');}}
  const history=useQuery({queryKey:['budget-revisions',project.id],queryFn:async()=>(await api.get('/projects/'+project.id+'/budget-revisions')).data,enabled:['OWNER','ACCOUNTANT','PROJECT_MANAGER'].includes(role)});
  async function update(body){try{await api.patch('/projects/'+project.id,body);await qc.invalidateQueries();toast.success('Project updated');}catch(e){toast.error(e.response?.data?.error||'Could not update project');}}
  async function revise(e){e.preventDefault();try{await api.post('/projects/'+project.id+'/budget-revisions',{amountRupees:Number(amount),reason});setAmount('');setReason('');await qc.invalidateQueries();toast.success('Budget revised');}catch(err){toast.error(err.response?.data?.error||'Could not revise budget');}}
  return <section className="panel"><h2>Project settings and budget</h2>
    {['OWNER','PROJECT_MANAGER'].includes(role)&&<details><summary>Edit project details</summary><form className="form-stack" onSubmit={e=>{e.preventDefault();update({name:form.name,clientName:form.clientName||null,address:form.address||null,projectType:form.projectType||null,description:form.description||null,status:form.status,startDate:form.startDate?.slice(0,10)||null,expectedEnd:form.expectedEnd?.slice(0,10)||null,actualEnd:form.actualEnd?.slice(0,10)||null});}}>
      {['name','clientName','address','projectType','description','startDate','expectedEnd','actualEnd'].map(k=><label key={k}>{({clientName:'Client',projectType:'Project type',startDate:'Start date',expectedEnd:'Expected end',actualEnd:'Actual end'})[k]||k}<input type={['startDate','expectedEnd','actualEnd'].includes(k)?'date':'text'} required={k==='name'} value={(form[k]||'').toString().slice(0, ['startDate','expectedEnd','actualEnd'].includes(k)?10:2000)} onChange={e=>setForm({...form,[k]:e.target.value})}/></label>)}
      <label>Status<select value={form.status} onChange={e=>setForm({...form,status:e.target.value})}>{['PLANNED','ACTIVE','ON_HOLD','COMPLETED','CANCELLED'].map(s=><option key={s}>{s}</option>)}</select></label><button className="btn primary">Save details</button></form></details>}
    {role==='OWNER'&&<button className="btn secondary" onClick={()=>{if(window.confirm(project.archivedAt?'Restore this project?':'Archive this project?'))update({archived:!project.archivedAt});}}>{project.archivedAt?'Restore project':'Archive project'}</button>}
    {['OWNER','ACCOUNTANT'].includes(role)&&<form className="form-stack" onSubmit={revise}><h3>Revise budget</h3><label>New budget in INR<input type="number" min="0" step="0.01" required value={amount} onChange={e=>setAmount(e.target.value)}/></label><label>Reason<input required minLength={5} value={reason} onChange={e=>setReason(e.target.value)}/></label><button className="btn primary">Record revision</button></form>}
    {history.data?.map(r=><div className="record" key={r.id}>{money(r.previousPaise)} → {money(r.revisedPaise)} · {r.reason}</div>)}
    <h3>Budget allocations</h3>
    {plan.data?.allocations.map(a=><div className="record" key={a.id}>{a.category} · {money(a.amountPaise)}</div>)}
    {['OWNER','ACCOUNTANT'].includes(role)&&<form className="form-stack" onSubmit={e=>addPlan(e,'allocations',{category,amountRupees:Number(allocation)})}>
      <label>Cost category<input required minLength={2} value={category} onChange={e=>setCategory(e.target.value)}/></label>
      <label>Allocation in INR<input required type="number" min="0.01" step="0.01" value={allocation} onChange={e=>setAllocation(e.target.value)}/></label><button className="btn secondary">Add allocation</button>
    </form>}
    <h3>Billing milestones</h3>
    {plan.data?.billing.map(b=><div className="record" key={b.id}>{b.title} · {money(b.amountPaise)} · {b.dueDate?.slice(0,10)}</div>)}
    {['OWNER','ACCOUNTANT'].includes(role)&&<form className="form-stack" onSubmit={e=>addPlan(e,'billing-milestones',{...billing,amountRupees:Number(billing.amountRupees),dueDate:billing.dueDate||null})}>
      <label>Milestone title<input required value={billing.title} onChange={e=>setBilling({...billing,title:e.target.value})}/></label>
      <label>Amount in INR<input required type="number" min="0.01" step="0.01" value={billing.amountRupees} onChange={e=>setBilling({...billing,amountRupees:e.target.value})}/></label>
      <label>Due date<input type="date" value={billing.dueDate} onChange={e=>setBilling({...billing,dueDate:e.target.value})}/></label><button className="btn secondary">Add billing milestone</button>
    </form>}
  </section>;
}
export function BusinessSettings({api}){
  const q=useQuery({queryKey:['business-settings'],queryFn:async()=>(await api.get('/business-settings')).data});
  if(q.isLoading)return <p>Loading settings…</p>;
  if(q.isError)return <p>Business settings are available to the owner.</p>;
  return <SettingsForm api={api} initial={q.data}/>;
}
function SettingsForm({api,initial}){
  const [f,setF]=useState(initial);
  return <section className="panel"><h2>Business settings</h2><form className="form-stack" onSubmit={async e=>{e.preventDefault();try{await api.patch('/business-settings',{name:f.name,address:f.address||null,financialYearStartMonth:Number(f.financialYearStartMonth),brandColor:f.brandColor||null});toast.success('Settings saved');}catch{toast.error('Could not save settings');}}}>
    <label>Business name<input required value={f.name} onChange={e=>setF({...f,name:e.target.value})}/></label>
    <label>Address<input value={f.address||''} onChange={e=>setF({...f,address:e.target.value})}/></label>
    <label>Financial year starts in month<input type="number" min="1" max="12" required value={f.financialYearStartMonth} onChange={e=>setF({...f,financialYearStartMonth:e.target.value})}/></label>
    <label>Brand color<input type="color" value={f.brandColor||'#276c53'} onChange={e=>setF({...f,brandColor:e.target.value})}/></label><button className="btn primary">Save settings</button>
  </form></section>;
}
export function Onboarding({api}){
  const navigate=useNavigate(),[step,setStep]=useState(0),[f,setF]=useState({});
  const steps=[
    {title:'Create your first project',path:'/projects',fields:[['name','Project name'],['code','Project code'],['budgetRupees','Budget in INR','number'],['contractRupees','Contract value in INR','number']]},
    {title:'Add a worker',path:'/workers',fields:[['name','Worker name'],['trade','Trade'],['dailyWageRupees','Daily wage in INR','number']]},
    {title:'Add a material',path:'/materials',fields:[['name','Material name'],['unit','Unit'],['minimumStock','Minimum stock','number']]}
  ];
  const current=steps[step];
  function next(){setF({});if(step===2){navigate('/');return;}setStep(step+1);}
  return <><div className="page-heading"><div className="eyebrow">BUSINESS ONBOARDING</div><h1>{current.title}</h1><p>Step {step+1} of 3</p></div><section className="panel"><form className="form-stack" onSubmit={async e=>{e.preventDefault();const body={...f};for(const [k,,t] of current.fields)if(t==='number')body[k]=Number(body[k]||0);try{await api.post(current.path,body);toast.success('Record created');next();}catch(err){toast.error(err.response?.data?.error||'Could not save');}}}>
    {current.fields.map(([k,l,t])=><label key={k}>{l}<input required type={t||'text'} min={t==='number'?0:undefined} step={t==='number'?'0.01':undefined} value={f[k]||''} onChange={e=>setF({...f,[k]:k==='code'?e.target.value.toUpperCase():e.target.value})}/></label>)}
    <button className="btn primary">Save and continue</button><button type="button" className="btn secondary" onClick={next}>Skip for now</button>
  </form></section></>;
}
