import { useState } from 'react';
import { useQuery,useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';

export default function EquipmentControls({api}){
  const role=(()=>{try{return JSON.parse(localStorage.getItem('cq-user'))?.role;}catch{return '';}})();
  const [id,setId]=useState(''),[event,setEvent]=useState({type:'USAGE'}),[details,setDetails]=useState({ownership:'OWNED'});
  const qc=useQueryClient(),items=useQuery({queryKey:['equipment'],queryFn:async()=>(await api.get('/equipment')).data});
  const events=useQuery({queryKey:['equipment-events',id],queryFn:async()=>(await api.get('/equipment/'+id+'/events')).data,enabled:!!id});
  async function saveEvent(e){e.preventDefault();try{await api.post('/equipment/'+id+'/events',event);setEvent({type:'USAGE'});await qc.invalidateQueries({queryKey:['equipment-events',id]});toast.success('Event recorded');}catch{toast.error('Could not record event');}}
  async function saveDetails(e){e.preventDefault();try{await api.patch('/equipment/'+id+'/details',{...details,rentalStart:details.rentalStart||null,rentalEnd:details.rentalEnd||null,rentalRateRupees:details.rentalRateRupees?Number(details.rentalRateRupees):null});await qc.invalidateQueries({queryKey:['equipment']});toast.success('Equipment details saved');}catch{toast.error('Could not save details');}}
  return <section className="panel"><h2>Equipment history and rentals</h2><div className="form-stack">
    <label>Equipment<select value={id} onChange={e=>{const item=items.data?.find(x=>x.id===e.target.value);setId(e.target.value);setDetails({ownership:item?.ownership||'OWNED',rentalStart:item?.rentalStart?.slice(0,10)||'',rentalEnd:item?.rentalEnd?.slice(0,10)||'',rentalRateRupees:item?.rentalRatePaise==null?'':String(Number(item.rentalRatePaise)/100)});}}><option value="">Choose equipment</option>{items.data?.map(x=><option key={x.id} value={x.id}>{x.name} · {x.assetTag}</option>)}</select></label>
    {id&&<>{['OWNER','ACCOUNTANT'].includes(role)&&<form className="form-stack" onSubmit={saveDetails}>
      <label>Ownership<select value={details.ownership} onChange={e=>setDetails({...details,ownership:e.target.value})}><option>OWNED</option><option>RENTED</option></select></label>
      {details.ownership==='RENTED'&&<><label>Rental start<input type="date" value={details.rentalStart||''} onChange={e=>setDetails({...details,rentalStart:e.target.value})}/></label><label>Rental end<input type="date" value={details.rentalEnd||''} onChange={e=>setDetails({...details,rentalEnd:e.target.value})}/></label><label>Rate in INR<input type="number" min="0" step="0.01" value={details.rentalRateRupees||''} onChange={e=>setDetails({...details,rentalRateRupees:e.target.value})}/></label></>}
      <button className="btn secondary">Save rental details</button></form>}
      {['OWNER','ACCOUNTANT','PROJECT_MANAGER'].includes(role)&&<form className="form-stack" onSubmit={saveEvent}>
        <label>Event type<select value={event.type} onChange={e=>setEvent({...event,type:e.target.value})}>{['USAGE','MAINTENANCE','RENTAL'].map(t=><option key={t}>{t}</option>)}</select></label>
        <label>Date<input type="date" required value={event.eventDate||''} onChange={e=>setEvent({...event,eventDate:e.target.value})}/></label>
        <label>Notes<input required minLength={3} value={event.note||''} onChange={e=>setEvent({...event,note:e.target.value})}/></label>
        <button className="btn primary">Record event</button></form>}
      {events.isLoading?'Loading history…':events.isError?'Could not load history.':events.data?.length?events.data.map(e=><div className="record" key={e.id}>{e.eventDate.slice(0,10)} · {e.type} · {e.note}</div>):'No events recorded.'}</>}
  </div></section>;
}
