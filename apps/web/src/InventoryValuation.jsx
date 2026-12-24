import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { formatINRPaise as money } from './format.js';
export default function InventoryValuation({api}){
  const [id,setId]=useState('');
  const materials=useQuery({queryKey:['materials'],queryFn:async()=>(await api.get('/materials')).data});
  const valuation=useQuery({queryKey:['valuation',id],queryFn:async()=>(await api.get('/materials/'+id+'/valuation')).data,enabled:!!id});
  const v=valuation.data;
  return <section className="panel"><h2>Inventory valuation</h2><label>Material<select value={id} onChange={e=>setId(e.target.value)}><option value="">Choose material</option>{materials.data?.map(m=><option key={m.id} value={m.id}>{m.name}</option>)}</select></label>
    {id&&(valuation.isLoading?'Loading…':valuation.isError?'Valuation unavailable for your role.':v&&<>
      <p>Available {v.stock} {v.unit} · Purchased {v.purchased} · Consumed {v.consumed} · Wasted {v.wasted}</p>
      <p>Inventory value {v.valuePaise==null?'Unknown':money(v.valuePaise)} · Average unit cost {v.averageUnitCostPaise==null?'Unknown':money(v.averageUnitCostPaise)}</p><small>{v.method}</small>
    </>)}
  </section>;
}
