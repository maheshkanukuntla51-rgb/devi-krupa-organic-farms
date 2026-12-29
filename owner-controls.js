import {supabase,esc,err} from "./farm-core.js";
import {updateStoreStatus,readinessRows} from "./owner-launch.js?v=20261229q";
const rules=[
 ["one_time_requests_enabled","One-time order requests","New individual orders only; approved orders and deliveries continue."],
 ["subscription_requests_enabled","Subscription requests & renewals","Pauses new paid trials and new terms. Existing plans, skips and credits continue."],
 ["registration_open","Pre-launch interest registration","Controls new and edited interest registrations, not customer sign-in."],
 ["coupons_enabled","One-time coupons","Pauses new coupon claims without deleting codes or changing existing bills."],
 ["loyalty_earning_enabled","Future loyalty earnings","Pauses new subscription reward promises. Advanced reward programs have separate controls; existing promises and earned rewards are preserved."]
];
const paymentRules=[
 ["upi_enabled","UPI transfer","New requests and approvals only; configured payee details are retained."],
 ["bank_enabled","Bank transfer","New requests and approvals only; approved receiving instructions remain unchanged."],
 ["cod_enabled","Cash on delivery","New one-time requests and approvals; existing driver cash handovers continue."]
];
let state=null,busy=false,onSaved=()=>{},diagnostics=null,noticeDirty=false;
const el=id=>document.getElementById(id);
function status(text,failed=false){const box=el("controlStatus");box.textContent=text;box.className=failed?"error":"muted";}
const localTime=t=>new Date(t).toLocaleString("en-IN",{timeZone:"Asia/Kolkata",dateStyle:"medium",timeStyle:"short"});
function row(key,label,description,isPayment=false){
 const value=state[key],line=document.createElement("div");
 line.className="control-row";
 line.innerHTML='<div><strong>'+esc(label)+'</strong><p class="muted sm">'+esc(description)+'</p></div><span class="control-state '+(value?"on":"off")+'">'+(value?"Enabled":"Paused")+'</span>';
 const button=document.createElement("button");button.type="button";button.className="button secondary";button.textContent=value?"Pause":"Enable";button.disabled=busy;
 button.setAttribute("aria-label",(value?"Pause ":"Enable ")+label);
 button.addEventListener("click",()=>mutate(key,!value,isPayment,label));
 line.append(button);return line;
}
function paint(){
 el("controlRefresh").disabled=busy;el("controlFields").disabled=!state||busy;
 el("controlExport").disabled=!state||busy;
 el("controlEmergency").disabled=!state||busy||!state.ordering_open;
 el("controlStore").textContent=state?(state.ordering_open?"Ordering open":"Ordering closed"):"Not checked";
 el("controlStore").className="control-state "+(state?.ordering_open?"on":"off");
 el("controlChecked").textContent=state?"Database response · "+localTime(state.checked_at)+" IST":"No verified status loaded";
 if(!state){el("controlSwitches").replaceChildren();el("controlPayments").replaceChildren();return;}
 el("controlSwitches").replaceChildren(...rules.map(x=>row(...x)));
 el("controlPayments").replaceChildren(...paymentRules.map(x=>row(...x,true)));
 if(!noticeDirty)el("controlNotice").value=state.maintenance_notice||"";
 el("controlPaymentWarning").textContent=!state.upi_enabled&&!state.bank_enabled?"Both prepaid payment methods are paused. New paid prepaid plans cannot be requested.": "";
}
function apply(s){
 if(!s?.revision||!s.payment_revision||typeof s.ordering_open!=="boolean"||[...rules,...paymentRules].some(([k])=>typeof s[k]!=="boolean"))throw Error("Control database upgrade is unavailable or returned incomplete data.");
 state=s;updateStoreStatus(s.ordering_open);
 el("registrationOpen").checked=s.registration_open;
 onSaved(s);paint();
}
async function history(){
 try{
  const {data,error}=await supabase.from("owner_control_audit").select("changed_at,section,previous_state,new_state").order("id",{ascending:false}).limit(25);
  if(error)throw error;
  const list=el("controlHistory");list.replaceChildren();
  for(const a of data||[]){
   const line=document.createElement("div");line.className="control-history-line";
   const changes=Object.entries(a.new_state||{}).filter(([key,value])=>a.previous_state?.[key]!==value);
   const names=Object.fromEntries([...rules,...paymentRules,["expiry_enabled","Expiry & wastage"],["expiry_days","Expiry warning days"],["expiry_date","Batch expiry"],["expiry_label","Batch name"],["qr_enabled","Batch QR"],["production_enabled","Production"],["packaging_enabled","Packaging"],["forecast_enabled","Forecast"],["plan_date","Production day"],["planned","Target"],["prepared","Prepared"],["purchases_enabled","Purchase Management"],["suppliers_enabled","Supplier Management"],["supplier_active","Supplier status"],["extra_milk_enabled","Extra milk"],["extra_milk_limit","Daily milk allowance"],["extra_milk_notice_minutes","Extra milk notice"],["vacation_resume_enabled","Vacation early returns"],["harvest_enabled","Fresh Harvest"],["harvest_count","Harvest products"],["harvest_revision","Harvest selection"],["bottles_enabled","Bottle deposits"],["bottle_rate_paise","Bottle rate"],["bottle_action","Bottle handover"],["bottle_units","Bottles"],["bottle_entry","Register entry"],["family_essentials_enabled","Family Essentials"],["family_bundle","Weekly box"],["family_publication","Box publication"],["whatsapp_enabled","WhatsApp support"],["whatsapp_contact","WhatsApp number"],["ordering_open","Global ordering"],["maintenance_notice","Public maintenance notice"],["delivery_fee_enabled","Delivery charge"],["delivery_fee","Delivery fee amount"],["free_delivery_minimum","Free-delivery minimum"],["free_delivery_from","Free-delivery start"],["free_delivery_until","Free-delivery end"],["handling_enabled","Handling charge"],["handling_fee","Handling amount"],["surge_enabled","High-demand surcharge"],["surge_fee","Surge amount"],["surge_from","Surge start"],["surge_until","Surge end"],["donation_enabled","Voluntary contributions"],["donation_amount","Contribution amount"]].map(([k,label])=>[k,label]));
   const title=document.createElement("strong");title.textContent=localTime(a.changed_at)+" IST";
   const desc=document.createElement("p");desc.className="muted sm";
   const actions={create:"Supplier added",edit:"Supplier edited",bill:"Supplier bill added",opening:"Opening balance added",payment:"Supplier payment recorded",void:"Supplier entry voided"};
   desc.textContent=changes.filter(([key])=>key!=="supplier_record"&&key!=="purchase_record"&&key!=="farm_record"&&key!=="expiry_record").map(([key,value])=>{
    if(key==="farm_action"||key==="expiry_action")return ({record:"Stock movement recorded",void:"Stock entry corrected",add:"Batch added",edit:"Batch revised",plan:"Production plan saved",publish:"Batch label published",withdraw:"Batch label withdrawn",material:"Packaging added",movement:"Packaging movement recorded",threshold:"Packaging threshold updated"})[value]||"Farm operations updated";
    if(key==="purchase_action")return value==="receive"?"Purchase received":"Purchase voided";
    if(key==="supplier_action")return actions[value]||"Supplier updated";
    return (names[key]||key)+": "+(typeof value==="boolean"?(value?"Enabled":"Paused"):"Updated");
   }).join(" · ");
   line.append(title,desc);list.append(line);
  }
  if(!(data||[]).length)list.textContent="No control changes recorded since the upgrade.";
 }catch{el("controlHistory").textContent="Control history unavailable. Refresh to retry.";}
}
async function checkReadiness(){
 diagnostics=null;el("controlHealth").textContent="Checking launch readiness…";
 try{
  const {data,error}=await supabase.rpc("owner_store_readiness");if(error)throw error;
  if(typeof data?.open!=="boolean")throw Error("Incomplete readiness");
  const rows=readinessRows(data),ready=rows.filter(r=>r[0]).length;
  diagnostics={checked_at:new Date().toISOString(),ready,checks:rows.map(([ok,title])=>({name:title,ready:!!ok}))};
  el("controlHealth").textContent="Database reachable · "+ready+" of "+rows.length+" launch checks ready. This is a point-in-time check, not external uptime monitoring.";
  el("controlHealthList").replaceChildren(...rows.map(([ok,title])=>{
   const li=document.createElement("li");li.textContent=title+" — "+(ok?"Ready":"Needs attention");return li;
  }));
 }catch{el("controlHealth").textContent="Readiness check unavailable. Review Launch or refresh. Emergency pause remains available if controls loaded.";el("controlHealthList").replaceChildren();}
}
export async function refreshControls(){
 if(busy)return;if(noticeDirty&&!confirm("Discard the unsaved public notice and refresh?"))return;noticeDirty=false;busy=true;state=null;paint();status("Loading saved controls…");
 try{const {data,error}=await supabase.rpc("owner_control_snapshot");if(error)throw error;apply(data);status("Saved controls loaded.");await Promise.all([history(),checkReadiness()]);}
 catch{state=null;status("Control Centre is unavailable. No switches were changed. Confirm the database upgrade, or use the existing Launch and Payment Settings tabs.",true);}
 finally{busy=false;paint();}
}
async function change(rpc,args,confirmation){
 if(!state||busy||!confirm(confirmation))return;
 busy=true;paint();status("Saving control…");
 try{
  const {data,error}=await supabase.rpc(rpc,args);if(error)throw error;
  if(rpc==="owner_set_maintenance_notice")noticeDirty=false;apply(data);status("Saved and confirmed by the database.");await Promise.all([history(),checkReadiness()]);
 }catch(e){
  state=null;status(err(e)+" Refresh before making another change. If the connection was interrupted, check the saved state first.",true);
 }finally{busy=false;paint();}
}
function mutate(key,enabled,payment,label){
 const prompt=(enabled?"Enable ":"Pause ")+label+"? Changes apply to future requests and approvals where applicable. Existing approved orders, bills, earned rewards and delivery records remain intact. This does not open global ordering.";
 return change(payment?"owner_set_payment_control":"owner_set_store_control",{p_key:key,p_enabled:enabled,p_revision:payment?state.payment_revision:state.revision},prompt);
}
export function initControls(sync=()=>{}){
 onSaved=sync;
 el("controlRefresh").addEventListener("click",refreshControls);
 el("controlEmergency").addEventListener("click",()=>change("owner_set_store_control",{p_key:"ordering_open",p_enabled:false,p_revision:state.revision},"Pause all new order requests and approvals immediately? Existing approved payments, deliveries, refunds and reconciliation continue. Reopening requires the Launch checks."));
 el("controlNotice").addEventListener("input",()=>{noticeDirty=true;});
 el("controlNoticeForm").addEventListener("submit",e=>{e.preventDefault();if(!state||busy)return;const notice=el("controlNotice").value.trim();if(notice.length>240)return;
  change("owner_set_maintenance_notice",{p_notice:notice,p_revision:state.revision},notice?"Publish this public notice? It does not change ordering.":"Remove the public notice?");});
 el("controlLinks").addEventListener("click",e=>{const key=e.target.closest("button[data-control-tab]")?.dataset.controlTab;if(key)document.querySelector('#tabs [data-tab="'+key+'"]')?.click();});
 el("controlExport").addEventListener("click",()=>{
  if(!state||busy)return;
  const {maintenance_notice,revision,payment_revision,...safe}=state;
  const report={generated_at:new Date().toISOString(),controls:safe,readiness:diagnostics,scope:"Point-in-time control and readiness status only. No account or payment details."};
  const url=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:"application/json"}));
  const a=document.createElement("a");a.href=url;a.download="devi-krupa-control-status.json";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
 });
}
