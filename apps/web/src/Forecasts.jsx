import { formatINRPaise } from './format.js';
export default function Forecasts({data}){
  return <>
    <section className="panel"><h2>Cost forecasts</h2><p>Baseline estimates use completed milestone weights and recorded approved costs. Future commitments are excluded.</p>
      {data.cost_forecasts?.length?data.cost_forecasts.map(f=><div className="record" key={f.project_id}><span className="record-main"><strong>{f.name}</strong><small>{f.method} · {f.as_of}</small></span><strong>{f.estimated_total_paise==null?'Insufficient history':formatINRPaise(f.estimated_total_paise)}</strong></div>):<p>No project forecasts available.</p>}
    </section>
    <section className="panel"><h2>Material demand</h2><p>Estimates use recent recorded consumption at a constant average rate.</p>
      {data.material_demand?.length?data.material_demand.map((m,i)=><div className="record" key={i}><span className="record-main"><strong>{m.name}</strong><small>{m.available?m.next_14_days+' '+m.unit+' estimated over 14 days · '+m.days_remaining+' days of stock · '+m.as_of:m.reason}</small></span></div>):<p>No material forecasts available for this role.</p>}
    </section>
  </>;
}
