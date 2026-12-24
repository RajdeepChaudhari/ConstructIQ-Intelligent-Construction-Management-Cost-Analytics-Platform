import { useState } from 'react';
import { useQuery,useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
export default function ExpenseReceipts({api,expense}){
  const [open,setOpen]=useState(false),[file,setFile]=useState(null),qc=useQueryClient();
  const list=useQuery({queryKey:['expense-attachments',expense.id],queryFn:async()=>(await api.get('/expenses/'+expense.id+'/attachments')).data,enabled:open});
  async function upload(){try{const f=new FormData();f.append('file',file);await api.post('/expenses/'+expense.id+'/attachments',f);setFile(null);await qc.invalidateQueries({queryKey:['expense-attachments',expense.id]});toast.success('Receipt uploaded');}catch(e){toast.error(e.response?.data?.error||'Could not upload receipt');}}
  async function download(a){try{const r=await api.get('/expenses/'+expense.id+'/attachments/'+a.id,{responseType:'blob'});const url=URL.createObjectURL(r.data),link=document.createElement('a');link.href=url;link.download=a.filename;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}catch{toast.error('Could not download receipt');}}
  return <div className="record-actions"><button className="mini-btn" onClick={()=>setOpen(!open)}>{open?'Close receipts':'Receipts'}</button>
    {open&&<div className="form-stack">{list.isLoading?'Loading…':list.isError?'Could not load receipts.':list.data?.map(a=><button className="mini-btn" key={a.id} onClick={()=>download(a)}>{a.filename}</button>)}
      {expense.status==='PENDING'&&<><label>Receipt PDF or image<input type="file" accept="application/pdf,image/jpeg,image/png" onChange={e=>setFile(e.target.files?.[0]||null)}/></label><button className="btn secondary" disabled={!file} onClick={upload}>Upload receipt</button></>}
    </div>}
  </div>;
}
