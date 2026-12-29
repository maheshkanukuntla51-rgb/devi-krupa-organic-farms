// All inputs are in whole packs. Pending requests are displayed separately.
export function productionRows(packs,demand,plans,forecast){
 const orders=new Map(demand.map(d=>[d.variant_id,d]));
 const saved=new Map(plans.map(p=>[p.variant_id,p]));
 return packs.map(pack=>{
  const d=orders.get(pack.id)||{},plan=saved.get(pack.id);
  const subs=Number(d.subscriptions||0),direct=Number(d.direct||0);
  const baseline=forecast&&Number(d.samples)>0?Math.ceil(Number(d.past)/4):null;
  const committed=subs+direct;
  const suggested=subs+Math.max(direct,baseline||0);
  return {...pack,plan,subs,direct,committed,baseline,suggested,samples:Number(d.samples||0),
   delivered:Number(d.delivered||0),pending:Number(d.pending||0)};
 }).filter(r=>r.plan||r.suggested||r.pending).sort((a,b)=>b.committed-a.committed||b.suggested-a.suggested||a.name.localeCompare(b.name));
}
export function lossSummary(rows){
 let paise=0,unknown=0,count=0;
 for(const r of rows){
  if(r.voided_at||r.reason==="used"||r.reason==="supplier_return")continue;
  count++;
  if(r.estimated_loss==null)unknown++;
  else paise+=Math.round(Number(r.estimated_loss)*100);
 }
 return {count,unknown,amount:paise/100};
}
export function movementSheet(events,batches){
 const map=new Map(batches.map(b=>[b.id,b]));
 return [["Date","Product","Unit","Batch","Reason","Quantity","Estimated loss (INR)","Packs removed","Packs restored","Free before","State","Note","Correction"],
 ...events.map(e=>{
  const b=map.get(e.batch_id);
  return [e.event_day,b?.item||"",b?.unit||"",e.batch,e.reason,Number(e.quantity),e.voided_at?0:e.estimated_loss==null?"":Number(e.estimated_loss),
   e.stock_taken,e.stock_restored,e.stock_before??"",e.voided_at?"Voided":"Recorded",e.note,e.void_reason||""];
 })];
}
