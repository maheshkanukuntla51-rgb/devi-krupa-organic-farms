import {minuteOfDay} from "./plan-billing.js?v=20261227f";

export function routeClock(now=Date.now()){
 const iso=new Date(now+330*60000).toISOString();
 return {day:iso.slice(0,10),minute:minuteOfDay(iso.slice(11,16))};
}
export const onRoad=o=>["assigned","out_for_delivery"].includes(o.status);
export const cashDue=o=>o.payment_method==="cash"&&o.payment_status==="cash_due"&&!o.plan_day&&!o.subscription_id;
export const readyStop=o=>(["verified","paid_cash"].includes(o.payment_status)||cashDue(o))&&
 (o.status==="not_delivered"||(!o.driver_id&&["accepted","payment_verified"].includes(o.status)));
function timeOf(o,index){
 try{return minuteOfDay(o.delivery_slot.split(" - ")[index]);}catch{return null;}
}
export function lateStop(o,clock){
 if(!onRoad(o)&&!readyStop(o))return false;
 if(o.delivery_date!==clock.day)return o.delivery_date<clock.day;
 const end=timeOf(o,1);
 return end!==null&&clock.minute>=end;
}
export function stopOrder(a,b){
 return a.delivery_date.localeCompare(b.delivery_date)||Number(!!b.plan_day)-Number(!!a.plan_day)||
  (timeOf(a,0)??1440)-(timeOf(b,0)??1440)||a.id.localeCompare(b.id);
}
export function areaGroups(stops){
 const groups=new Map();
 for(const o of stops.slice().sort(stopOrder)){
  const area=String(o.area||"").trim().replace(/\s+/g," ");
  const key=JSON.stringify([o.delivery_date,o.pin_code,area.toLowerCase()]);
  if(!groups.has(key))groups.set(key,{day:o.delivery_date,area,pin:o.pin_code,stops:[]});
  groups.get(key).stops.push(o);
 }
 return [...groups.values()];
}
export function dutyTotals(rows,clock){
 const stops=rows.filter(o=>o.driver_id&&o.delivery_date<=clock.day&&
   (o.delivery_date===clock.day||onRoad(o)||(o.delivery_updated_at&&routeClock(Date.parse(o.delivery_updated_at)).day===clock.day)));
 const delivered=stops.filter(o=>o.status==="delivered"&&o.delivery_proof_path&&o.delivered_at).length;
 const missed=stops.filter(o=>o.status==="not_delivered"&&o.delivery_failure_reason?.trim()).length;
 const late=stops.filter(o=>onRoad(o)&&lateStop(o,clock)).length;
 return {stops,delivered,missed,late,left:stops.length-delivered-missed};
}
// Reassigning a retry moves the stop but must preserve the original driver's totals at finish.
export function dutyReport(live,record){
 if(!record)return {...live,closed:false};
 return {delivered:record.delivered_count,missed:record.missed_count,left:0,late:0,closed:true};
}
