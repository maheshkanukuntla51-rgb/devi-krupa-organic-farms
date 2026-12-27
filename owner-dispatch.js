import {supabase,$,esc,err,todayIndia,readableDate,money} from "./farm-core.js";
import {isStoreHost} from "./store-host.js";
import {areaGroups,routeClock,onRoad,lateStop,readyStop,dutyTotals,dutyReport} from "./dispatch.js?v=20261227k";

let stops=[],drivers=[],vehicles=[],duties=[],day="",busy=false,loaded=false,ready=false;
const driverName=id=>drivers.find(d=>d.id===id)?.name||"Unassigned";
const fields="id,delivery_date,delivery_slot,plan_day,status,area,pin_code,driver_id,payment_method,total_amount,payment_status,delivery_updated_at,delivery_failure_reason,delivery_proof_path,delivered_at";
const label=o=>o.status==="not_delivered"?"Retry needed":readyStop(o)?"Ready":o.status.replaceAll("_"," ");
async function rows(query){
 const all=[];
 for(let n=0;;n+=200){
  const {data,error}=await query().range(n,n+199);
  if(error)throw error;
  all.push(...data);if(data.length<200)return all;
 }
}
function status(text,failed=false){
 const el=$("#dispatchResult");el.className=text?(failed?"error":"success"):"";el.textContent=text;
}
function lock(value){
 busy=value;
 $("#dispatchControls").disabled=value;
 $("#dispatchAreas").inert=value;
 $("#dispatchAreas").setAttribute("aria-busy",String(value));
}
function groupMatches(g){
 const q=$("#dispatchSearch").value.trim().toLowerCase(),mode=$("#dispatchFilter").value;
 return (!q||(g.area+" "+g.pin).toLowerCase().includes(q))&&g.stops.some(o=>
   !mode||(mode==="ready"&&readyStop(o))||(mode==="missed"&&o.status==="not_delivered")||
   (mode==="late"&&lateStop(o,routeClock())&&o.status!=="not_delivered"));
}
function progress(){
 const today=day===todayIndia(),clock=routeClock();
 const eligible=stops.filter(readyStop).length,missed=stops.filter(o=>o.status==="not_delivered").length;
 const late=stops.filter(o=>lateStop(o,clock)&&o.status!=="not_delivered").length;
 $("#dispatchMetrics").innerHTML=[["Scheduled stops",stops.length],["Ready to assign",eligible-missed],["Past slot",late],["Retry needed",missed]].map(([title,n])=>
  '<div class="stat"><span>'+title+'</span><b>'+n+'</b></div>').join("");
 $("#dispatchDrivers").replaceChildren();
 for(const driver of drivers){
  const tasks=stops.filter(o=>o.driver_id===driver.id);
  const report=duties.find(d=>d.driver_id===driver.id);
  if(!tasks.length&&!report)continue;
  const live=today?dutyTotals(tasks,clock):{left:tasks.filter(onRoad).length,missed:tasks.filter(o=>o.status==="not_delivered").length,delivered:tasks.filter(o=>o.status==="delivered").length};
  const s=dutyReport(live,today&&live.left?null:report);
  const line=document.createElement("div");line.className="dispatch-driver";
  const state=s.closed?"Finished at "+new Date(report.finished_at).toLocaleTimeString("en-IN",{timeZone:"Asia/Kolkata",hour:"numeric",minute:"2-digit"})+" IST":
    s.left?s.left+" open":today?"Ready to finish":"No open stops";
  line.innerHTML='<div><b>'+esc(driver.name)+'</b><p>'+s.delivered+' delivered · '+s.missed+' missed'+(s.late?' · '+s.late+' past slot':'')+'</p></div><span class="tag">'+esc(state)+'</span>';
  $("#dispatchDrivers").append(line);
 }
 if(!$("#dispatchDrivers").children.length)$("#dispatchDrivers").textContent="No drivers assigned for this date.";
}
function groupCard(g){
 const section=document.createElement("section");section.className="card dispatch-group";
 const eligible=g.stops.filter(readyStop),clock=routeClock();
 const names=drivers.map(d=>'<option value="'+esc(d.id)+'">'+esc(d.name)+'</option>').join("");
 const plates=vehicles.map(v=>'<option value="'+esc(v.id)+'">'+esc(v.plate_number)+'</option>').join("");
 const enabled=ready&&isStoreHost()&&drivers.length&&vehicles.length&&eligible.length;
 const header='<div class="delivery-heading"><div><h3>'+esc(g.area)+' · '+esc(g.pin)+'</h3><p>'+esc(readableDate(g.day))+' · '+g.stops.length+' stops</p></div><span class="tag">'+eligible.length+' available for assignment</span></div>';
 section.innerHTML=header+(enabled?'<label class="dispatch-all"><input type="checkbox" data-all> Select all new stops · choose retries individually</label>':'')+
  g.stops.map((o,i)=>{
   const late=lateStop(o,clock)&&o.status!=="not_delivered";
   return '<label class="dispatch-row">'+(enabled&&readyStop(o)?'<input type="checkbox" data-stop="'+i+'">':'<span></span>')+
    '<span><b>'+esc(o.delivery_slot)+'</b> · '+(o.plan_day?'Prepaid morning':o.payment_method==="cash"?'Cash · '+esc(money(o.total_amount)):'One-time')+
    '<small>Order '+esc(o.id.slice(0,8))+' · '+esc(driverName(o.driver_id))+'</small>'+
    (o.delivery_failure_reason?'<small>'+esc(o.delivery_failure_reason)+'</small>':'')+'</span>'+
    '<span class="tag '+(late||o.status==="not_delivered"?"dispatch-warn":"")+'">'+esc(label(o))+(late?" · past slot":"")+'</span></label>';
  }).join("")+(enabled?
   '<div class="dispatch-assign"><label class="field">Delivery agent<select data-person><option value="">Choose agent</option>'+names+'</select></label>'+
    '<label class="field">Vehicle<select data-plate><option value="">Choose vehicle</option>'+plates+'</select></label>'+
    '<button class="button" data-batch disabled>Assign stops</button></div><div data-problem role="status"></div>':"");
 if(!enabled)return section;
 const all=section.querySelector("[data-all]"),boxes=[...section.querySelectorAll("[data-stop]")],person=section.querySelector("[data-person]"),plate=section.querySelector("[data-plate]"),submit=section.querySelector("[data-batch]");
 const fresh=boxes.filter(b=>g.stops[Number(b.dataset.stop)].status!=="not_delivered");
 const selected=()=>boxes.filter(b=>b.checked).map(b=>g.stops[Number(b.dataset.stop)]);
 all.disabled=!fresh.length;
 all.onchange=()=>fresh.forEach(b=>b.checked=all.checked);
 section.onchange=()=>{
  const n=selected().length;
  submit.textContent=n?"Assign "+n+" stop"+(n===1?"":"s"):"Assign stops";
  submit.disabled=!n||n>200||!person.value||!plate.value;
  all.checked=fresh.length>0&&fresh.every(b=>b.checked);all.indeterminate=!all.checked&&fresh.some(b=>b.checked);
  section.querySelector("[data-problem]").textContent=n>200?"Choose up to 200 stops at a time.":"";
 };
 submit.onclick=async()=>{
  const list=selected();if(busy||!ready||submit.disabled||!list.length||!isStoreHost())return;
  const retry=list.filter(o=>o.status==="not_delivered").length;
  if(!confirm("Assign "+list.length+" stops in "+g.area+" · "+g.pin+" on "+readableDate(g.day)+" to "+driverName(person.value)+" with "+plate.selectedOptions[0].textContent+"?"+(retry?" Includes "+retry+" retries.":"")))return;
  lock(true);
  try{
   const {error,data}=await supabase.rpc("assign_delivery_area",{p_day:g.day,p_pin:g.pin,p_area:g.area,p_driver:person.value,p_vehicle:plate.value,
    p_stops:list.map(o=>({id:o.id,status:o.status,updated_at:o.delivery_updated_at}))});
   if(error)throw error;
   if(data!==list.length)throw Error("Refresh dispatch to check the assigned stops.");
   lock(false);await refreshDispatch(data+" stops assigned in "+g.area+".");
  }catch(e){lock(false);const el=section.querySelector("[data-problem]");el.className="error";el.textContent=err(e)+" Review the latest assignments before retrying.";}
 };
 return section;
}
function render(){
 const root=$("#dispatchAreas");root.replaceChildren();
 if(!ready)return;
 progress();
 const groups=areaGroups(stops).filter(groupMatches);
 for(const g of groups)root.append(groupCard(g));
 if(!groups.length)root.textContent=stops.length?"No areas match these filters.":"No eligible stops for this date.";
}
export async function refreshDispatch(saved=""){
 if(busy)return;
 if(!loaded){
  $("#dispatchDate").value=todayIndia();
  $("#dispatchRefresh").onclick=()=>refreshDispatch();
  $("#dispatchDate").onchange=()=>refreshDispatch();
  $("#dispatchToday").onclick=()=>{$("#dispatchDate").value=todayIndia();refreshDispatch();};
  $("#dispatchSearch").oninput=render;$("#dispatchFilter").onchange=render;
  loaded=true;
 }
 day=$("#dispatchDate").value;ready=false;lock(true);
 for(const id of ["dispatchAreas","dispatchMetrics","dispatchDrivers","dispatchSetup"])$("#"+id).replaceChildren();
 try{
  if(!/^\d{4}-\d{2}-\d{2}$/.test(day))throw Error("Choose a delivery date.");
  status("Loading dispatch…");
  const today=day===todayIndia();
  const [orders,team,cars,finished]=await Promise.all([
   rows(()=>{
    let q=supabase.from("dispatch_stops").select(fields);
    q=today?q.or("delivery_date.eq."+day+",and(delivery_date.lt."+day+",status.in.(accepted,payment_verified,assigned,out_for_delivery,not_delivered)),and(delivery_date.lt."+day+",delivery_updated_at.gte."+day+"T00:00:00+05:30)"):q.eq("delivery_date",day);
    return q.order("delivery_date").order("id");
   }),
   rows(()=>supabase.from("user_roles").select("user_id").eq("role","delivery").order("user_id")),
   rows(()=>supabase.from("vehicles").select("id,plate_number").eq("active",true).order("plate_number").order("id")),
   rows(()=>supabase.from("delivery_duties").select("*").eq("duty_date",day).order("driver_id"))
  ]);
  const users=new Map();
  for(let i=0;i<team.length;i+=75){
   const {data,error}=await supabase.from("profiles").select("id,first_name,last_name,email").in("id",team.slice(i,i+75).map(d=>d.user_id));
   if(error)throw error;
   data.forEach(p=>users.set(p.id,p));
  }
  drivers=team.map(({user_id:id})=>{
   const p=users.get(id);
   return {id,name:([p?.first_name,p?.last_name].filter(Boolean).join(" ")||"Delivery agent")+" · "+(p?.email||id.slice(0,8))};
  });
  stops=orders;vehicles=cars;duties=finished;ready=true;
  $("#dispatchSetup").innerHTML=(!isStoreHost()?'<p class="notice">Preview only. Assignments are available on the production storefront.</p>':"")+
    (!drivers.length||!vehicles.length?'<p>Add a verified delivery agent and an active vehicle in <a href="owner.html#staff" data-team>Staff &amp; Vehicles</a>.</p>':"")+
    (today?'<p class="muted sm">Today includes earlier unfinished stops and retries. Morning plans appear first within each area and date.</p>':"");
  const teamLink=$("#dispatchSetup [data-team]");if(teamLink)teamLink.onclick=e=>{e.preventDefault();document.querySelector('[data-tab="staff"]').click();};
  render();status(saved);
 }catch(e){status((saved?saved+" ":"")+err(e)+" Refresh to load the latest route.",true);}
 finally{lock(false);}
}
