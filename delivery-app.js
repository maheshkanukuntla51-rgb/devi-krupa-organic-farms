import {startDesk} from "./team-desk.js?v=20261231e";
import {mountStaffAccess,watchPortalSession} from "./staff-access.js";
import {cashDue,routeClock,stopOrder,lateStop,dutyTotals,dutyReport} from "./dispatch.js?v=20261227k";
import {bindPhoto,proofFor} from "./delivery-photo.js?v=20261227h";
import {mountAreaDesk} from "./area-desk.js?v=20261227g";
import {supabase,$,esc,requireRole,message,err,registerLogout,validUpload,setBusy,downloadPrivate,money,readableDate,todayIndia} from "./farm-core.js";

let updateDesk;
let currentUser=null,orders=[],customers=new Map(),vehicles=new Map(),items=new Map(),giftItems=new Map(),giftsUnavailable=false,busy=false;
const active=o=>["assigned","out_for_delivery"].includes(o.status);
const label=s=>String(s||"").replaceAll("_"," ");
const name=o=>{const p=customers.get(o.user_id)||{};return [p.first_name,p.last_name].filter(Boolean).join(" ")||"Customer";};
const options={assigned:[["out_for_delivery","Start delivery"],["not_delivered","Not delivered"]],out_for_delivery:[["delivered","Delivered"],["not_delivered","Not delivered"]]};
async function all(query){const rows=[];for(let start=0;;start+=200){const r=await query().range(start,start+199);if(r.error)throw r.error;rows.push(...(r.data||[]));if((r.data||[]).length<200)return rows;}}
async function related(table,fields,key,ids){const result=[];const unique=[...new Set(ids.filter(Boolean))];for(let i=0;i<unique.length;i+=100){const chunk=unique.slice(i,i+100);result.push(...await all(()=>supabase.from(table).select(fields).in(key,chunk).order("id")));}return result;}
function maps(o){try{const url=new URL(o.maps_url);if(url.protocol==="https:"&&["maps.google.com","maps.app.goo.gl"].includes(url.hostname))return url.href;if(url.protocol==="https:"&&["www.google.com","goo.gl"].includes(url.hostname)&&/^\/maps(?:\/|$)/.test(url.pathname))return url.href;}catch{}return "https://www.google.com/maps/search/?api=1&query="+encodeURIComponent([o.delivery_address,o.area,o.pin_code,"India"].join(", "));}
function phoneLink(phone){const safe=String(phone||"").replace(/[^\d+]/g,"");return /^\+?\d{7,15}$/.test(safe)?'<a class="button secondary" href="tel:'+esc(safe)+'">Call customer</a>':"";}
let duty=null,dutyDay="",stale=false,checking=false,revision=0;
const dueToday=o=>o.delivery_date<=todayIndia();
function showDuty(){
 const clock=routeClock(),live=dutyTotals(orders,clock);
 const summary=dutyReport(live,!live.left&&dutyDay===clock.day?duty:null);
 const closed=summary.closed,n=summary.delivered+summary.missed+summary.left;
 $("#dutyDay").textContent=readableDate(clock.day)+" · India time";
 $("#dutyTitle").textContent=closed?"Duty finished":n?summary.left+" stops remaining":"No stops due today";
 $("#dutyDetails").textContent=summary.delivered+" delivered · "+summary.missed+" missed"+(closed?" at finish":" · "+summary.late+" past slot");
 $("#dutyProgress").max=n||1;$("#dutyProgress").value=summary.delivered+summary.missed;
 $("#dutyPast").disabled=busy||!summary.late;
 $("#finishDuty").disabled=busy||closed||!n||!!summary.left||stale||clock.day!==dutyDay;
 $("#dutyHint").textContent=closed?"Finished at "+new Date(duty.finished_at).toLocaleTimeString("en-IN",{timeZone:"Asia/Kolkata",hour:"numeric",minute:"2-digit"})+" IST. New assignments can reopen duty.":
  summary.left?"Record delivery with a parcel photo or give a reason for every missed stop. Earlier unfinished stops count too.":
  n?"Check the totals and finish duty. Missed stops stay visible to the owner for retry.":"Future assignments are excluded from today’s duty.";
 const reminders=[];
 const handover=orders.filter(o=>cashDue(o)&&o.status==="delivered");
 if(handover.length)reminders.push("Cash awaiting handover confirmation · "+money(handover.reduce((sum,o)=>sum+Math.round(Number(o.total_amount)*100),0)/100)+" across "+handover.length+" deliveries.");
 if(stale||clock.day!==dutyDay)reminders.push("Your route may have changed. Refresh deliveries before finishing duty.");
 if(summary.late)reminders.push(summary.late+" open "+(summary.late===1?"stop is":"stops are")+" past the delivery window.");
 if(live.missed)reminders.push(live.missed+" missed "+(live.missed===1?"attempt":"attempts")+" recorded in duty history.");
 const text=reminders.join(" "),alert=$("#dutyAlert");
 if(alert.textContent!==text)alert.textContent=text;
 alert.classList.toggle("hide",!text);
 const byId=new Map(orders.map(o=>[o.id,o]));
 for(const el of document.querySelectorAll("[data-late]")){
  const o=byId.get(el.dataset.late);
  el.classList.toggle("hide",!o||!active(o)||!lateStop(o,clock));
 }
}
async function finishDuty(){
 if(busy||stale||$("#finishDuty").disabled)return;
 const clock=routeClock(),summary=dutyTotals(orders,clock);
 if(clock.day!==dutyDay||summary.left||!summary.stops.length){showDuty();return;}
 if(!confirm("Finish duty for "+readableDate(clock.day)+"? "+summary.delivered+" delivered and "+summary.missed+" missed. Missed stops remain available for owner review."))return;
 lock(true);
 try{
  const r=await supabase.rpc("finish_delivery_duty",{p_day:clock.day,p_expected:summary.stops.map(o=>o.id)});
  if(r.error)throw r.error;
  message("Duty finished for today.");await load();
 }catch(e){stale=true;message(err(e),"error");}finally{lock(false);}
}
function giftSignature(list){return list.map(g=>[g.id,g.fulfillment_order,g.fulfilled_at].join("|")).sort().join(",");}
function signature(list){
 return list.map(o=>[o.id,o.status,o.delivery_updated_at].join("|")).sort().join(",");
}
async function checkReminders(){
 if(!currentUser||busy||checking||document.hidden||!dutyDay)return;
 showDuty();const seq=revision;checking=true;
 try{
  const next=await all(()=>supabase.from("dispatch_stops").select("id,status,delivery_updated_at")
   .eq("driver_id",currentUser.id).lte("delivery_date",todayIndia()).order("id"));
  const gifts=await related("reward_awards","id,fulfillment_order,fulfilled_at","fulfillment_order",orders.map(o=>o.id)).catch(()=>null);
  if(seq!==revision||busy)return;
  stale=signature(next)!==signature(orders.filter(dueToday))||gifts!==null&&(giftsUnavailable||giftSignature(gifts)!==giftSignature([...giftItems.values()].flat()));
 }catch{if(seq===revision)stale=true;}
 finally{checking=false;if(!busy){showDuty();if(stale)updateDesk?.([]);}}
}

function metrics(){const m=[["Assigned",orders.filter(o=>o.status==="assigned").length],["Out for delivery",orders.filter(o=>o.status==="out_for_delivery").length],["Delivered",orders.filter(o=>o.status==="delivered").length],["Not delivered",orders.filter(o=>o.status==="not_delivered").length]];$("#deliveryMetrics").innerHTML=m.map(([title,n])=>'<div class="stat"><span>'+esc(title)+'</span><b>'+n+'</b></div>').join("");}
const areaName=o=>[String(o.area||"").trim().replace(/\s+/g," ").toLowerCase(),o.pin_code].join(" · ");
function areas(){
 const el=$("#deliveryArea"),prior=el.value,values=[...new Set(orders.map(areaName))].sort();
 el.innerHTML='<option value="">All areas</option>'+values.map(a=>'<option value="'+esc(a)+'">'+esc(a)+'</option>').join("");
 if(values.includes(prior))el.value=prior;
}
function filter(){const area=$("#deliveryArea").value,clock=routeClock(),status=$("#deliveryFilter").value,date=$("#deliveryDate").value,q=$("#deliverySearch").value.trim().toLowerCase();return orders.filter(o=>(!area||areaName(o)===area)&&(status==="all"||status==="due"&&active(o)&&dueToday(o)||status==="late"&&active(o)&&lateStop(o,clock)||status==="active"&&active(o)||o.status===status)&&(!date||o.delivery_date===date)&&(!q||[o.id,name(o),customers.get(o.user_id)?.phone,o.area,o.pin_code,o.delivery_address].filter(Boolean).join(" ").toLowerCase().includes(q)));}
function render(){
 document.querySelectorAll("[data-delivery]").forEach(f=>f.releaseProof?.());
 const visible=filter().sort(stopOrder);$("#deliveryCount").textContent=visible.length+" of "+orders.length+" assigned orders";
 $("#assigned").innerHTML=visible.map(o=>{
  const p=customers.get(o.user_id)||{},v=vehicles.get(o.vehicle_id),lines=items.get(o.id)||[],id=esc(o.id),state=esc(label(o.status));
  const form=active(o)&&!dueToday(o)?'<p class="notice">Scheduled for a future date. Updates open on the delivery day.</p>':options[o.status]?'<form class="form delivery-update" data-delivery="'+id+'"><label class="field">Next step<select name="status">'+options[o.status].map(([value,title])=>'<option value="'+value+'">'+title+'</option>').join("")+'</select></label>'+
   (cashDue(o)?'<label class="field delivery-cash" hidden>Cash collected (₹)<input type="number" min="0.01" step="0.01" name="cash" inputmode="decimal" autocomplete="off"><small>Collect exactly '+esc(money(o.total_amount))+' before handing over the parcel. If unpaid, choose Not delivered.</small></label>':'')+
   '<div class="field delivery-photo"><label class="field">Parcel photo (required)<input name="photo" type="file" accept="image/jpeg,image/png,image/webp" capture="environment"></label><small class="muted">Photograph only the parcel. Keep people and private documents out of the frame. Uploads are resized to fit 5 MB.</small><img data-preview alt="Parcel proof preview" hidden><small data-photo-hint role="status"></small><button type="button" data-retake class="button secondary" hidden>Retake photo</button></div><label class="field delivery-reason">Reason for not delivering<textarea name="reason" maxlength="300" placeholder="For example: customer unavailable"></textarea><small class="muted">Shared with owner and customer. Do not include sensitive information.</small></label><button class="button" type="submit">Save delivery status</button></form>':'<p class="muted">No further updates are available for this delivery.</p>';
  return '<article class="card delivery-card"><div class="delivery-heading"><div><span class="tag">'+state+'</span> '+(o.extra_milk_units>0?'<span class="tag">Extra milk × '+esc(o.extra_milk_units)+'</span> ':"")+(o.plan_day?'<span class="tag">Morning plan</span> ':"")+'<span class="tag dispatch-warn hide" data-late="'+id+'">Past slot</span><h2>'+esc(name(o))+'</h2><span class="muted sm">Order '+id.slice(0,8)+'</span></div><div><strong>'+esc(readableDate(o.delivery_date))+'</strong><p>'+esc(o.delivery_slot)+'</p></div></div><div class="delivery-details"><div><b>Address</b><p>'+esc([o.delivery_address,o.area,o.pin_code].filter(Boolean).join(", "))+'</p><b>Customer mobile</b><p>'+esc(p.phone||"Not provided")+'</p></div><div><b>Vehicle</b><p>'+esc(v? v.plate_number+(v.description?" · "+v.description:""):"Not available")+'</p><b>Payment</b><p>'+(
  cashDue(o)?'<strong>'+(o.status==="delivered"?"Cash collected · awaiting handover":o.status==="not_delivered"?"Cash not collected":"Collect cash at delivery")+' · '+esc(money(o.total_amount))+'</strong>':o.plan_day?"Plan prepaid · day "+esc(o.plan_day):esc(label(o.payment_status))+' · '+esc(money(o.total_amount)))+'</p></div></div><b>Products</b><ul class="delivery-items">'+(lines.map(i=>'<li>'+esc(i.product_name)+' ('+esc(i.size)+') × '+esc(i.quantity)+'</li>').join("")||'<li>Products not available</li>')+'</ul>'+(giftsUnavailable?'<p class="muted sm">Gift list unavailable; check with the owner.</p>':(giftItems.get(id)||[]).map(g=>'<p class="notice"><b>Free gift to include:</b> '+esc(g.label)+(g.fulfilled_at?" · handed over":"")+'</p>').join(""))+'<p><strong>Instructions:</strong> '+esc(o.notes||"None")+'</p>'+(o.delivery_failure_reason?'<p class="notice"><b>Not delivered:</b> '+esc(o.delivery_failure_reason)+'</p>':"")+(o.delivered_at?'<p class="muted">Delivered: '+esc(new Date(o.delivered_at).toLocaleString("en-IN",{timeZone:"Asia/Kolkata"}))+'</p>':"")+'<div class="actions"><a class="button secondary" target="_blank" rel="noopener noreferrer" href="'+esc(maps(o))+'">Open Google Maps</a>'+phoneLink(p.phone)+(o.delivery_proof_path?'<button class="button secondary" data-proof="'+esc(o.delivery_proof_path)+'">View delivery proof</button>':"")+'</div>'+form+'</article>';
 }).join("")||'<div class="card"><h2>'+ (orders.length?"No matching deliveries":"No assigned deliveries") +'</h2><p class="muted">'+(orders.length?"Change the filters to see more deliveries.":"When the owner assigns an order and vehicle to you, it will appear here.")+'</p></div>';
 $("#assigned").querySelectorAll("[data-proof]").forEach(b=>b.addEventListener("click",async()=>{try{await downloadPrivate("delivery-proofs",b.dataset.proof)}catch(e){message(err(e),"error")}}));
 $("#assigned").querySelectorAll("form[data-delivery]").forEach(f=>{bindPhoto(f);const sync=()=>{const next=f.elements.status.value;if(f.elements.cash){
  const due=next==="delivered";f.querySelector(".delivery-cash").hidden=!due;f.elements.cash.required=due;
  if(!due)f.elements.cash.value="";
 }if(next!=="delivered")f.releaseProof();f.querySelector(".delivery-photo").hidden=next!=="delivered";f.elements.photo.required=next==="delivered";f.querySelector(".delivery-reason").hidden=next!=="not_delivered";f.elements.reason.required=next==="not_delivered";};f.elements.status.addEventListener("change",sync);sync();f.addEventListener("submit",save);});showDuty();
}
function lock(next){
 busy=next;
 $("#authorized").querySelectorAll(".delivery-tools button,.delivery-tools input,.delivery-tools select,#assigned button,#assigned input,#assigned select,#assigned textarea,.duty-card button").forEach(el=>el.disabled=next);
 showDuty();
}
async function load(){
 revision++;const current=todayIndia();
 try{const result=await supabase.from("delivery_duties").select("finished_at,delivered_count,missed_count").eq("driver_id",currentUser.id).eq("duty_date",current).maybeSingle();
 if(result.error)throw result.error;
 const list=await all(()=>supabase.from("dispatch_stops").select("id,user_id,driver_id,plan_day,extra_milk_units,delivery_address,area,pin_code,maps_url,delivery_date,delivery_slot,notes,total_amount,payment_method,payment_status,status,vehicle_id,delivery_proof_path,delivered_at,delivery_failure_reason,delivery_updated_at").eq("driver_id",currentUser.id).order("delivery_date").order("delivery_slot").order("id"));
 const [ps,vs,ls,gs]=await Promise.all([related("profiles","id,first_name,last_name,phone","id",list.map(o=>o.user_id)),related("vehicles","id,plate_number,description","id",list.map(o=>o.vehicle_id)),related("packing_items","id,order_id,product_name,size,quantity","order_id",list.map(o=>o.id)),related("reward_awards","id,label,fulfillment_order,fulfilled_at","fulfillment_order",list.map(o=>o.id)).then(rows=>({rows,failed:false})).catch(()=>({rows:[],failed:true}))]);
 try{
  const {data}=await supabase.rpc("farm_service",{action:"stops",payload:{}});
  for(const stop of list){const pref=data?.[stop.id];if(pref)stop.notes=[pref.mode,pref.note,stop.notes].filter(Boolean).join(" · ");}
 }catch{/* Existing stops remain available during a service upgrade. */}
 duty=result.data;dutyDay=current;stale=false;orders=list;areas();customers=new Map(ps.map(p=>[p.id,p]));vehicles=new Map(vs.map(v=>[v.id,v]));items=new Map();giftItems=new Map();giftsUnavailable=gs.failed;for(const gift of gs.rows){if(!giftItems.has(gift.fulfillment_order))giftItems.set(gift.fulfillment_order,[]);giftItems.get(gift.fulfillment_order).push(gift);}for(const line of ls){if(line.quantity===0)continue;if(!items.has(line.order_id))items.set(line.order_id,[]);items.get(line.order_id).push(line);}metrics();render();
 }catch(e){duty=null;dutyDay="";stale=true;orders=[];areas();customers.clear();vehicles.clear();items.clear();giftItems.clear();metrics();$("#assigned").textContent="Could not load deliveries. Please refresh.";message(err(e),"error");}
 updateDesk?.(orders);
}
async function reload(){if(busy)return;lock(true);try{await load();}finally{lock(false);}}
async function save(e){
 e.preventDefault();if(busy)return;const f=e.currentTarget,o=orders.find(x=>x.id===f.dataset.delivery);if(!o)return;
 const next=f.elements.status.value,reason=f.elements.reason.value.trim(),photo=proofFor(f),btn=f.querySelector("[type=submit]");
 const cash=cashDue(o)&&next==="delivered",amount=f.elements.cash?.value;
 if(cash&&(!amount||Number(amount)!==Number(o.total_amount))){message("Enter the exact amount collected · "+money(o.total_amount),"error");return;}
 if(next==="not_delivered"&&!reason){message("Enter the reason for not delivering.","error");return;}
 if(next==="delivered"){if(!photo){message("Wait for a valid parcel photo preview before saving.","error");return;}try{validUpload(photo,["image/jpeg","image/png","image/webp"]);}catch(e){message(err(e),"error");return;}}
 if(!confirm(cash?"Confirm you collected "+money(o.total_amount)+" in cash and delivered this parcel?":"Save status as "+label(next)+" for this order?"))return;
 lock(true);setBusy(btn,true);
 try{
  if(o.plan_day){
   // A tomorrow edit can arrive while this desk is open overnight.
   const current=await related("packing_items","id,order_id,quantity","order_id",[o.id]);
   const signature=rows=>rows.filter(x=>x.quantity>0).map(x=>x.id+"|"+x.quantity).sort().join(",");
   if(!current.length||signature(current)!==signature(items.get(o.id)||[])){
    stale=true;throw Error("Packing changed. Refresh your deliveries and check the quantities before handing over the parcel.");
   }
  }
  let proof=null;if(next==="delivered"){const ext={"image/jpeg":"jpg","image/png":"png","image/webp":"webp"}[photo.type];proof=o.id+"/"+crypto.randomUUID()+"."+ext;const u=await supabase.storage.from("delivery-proofs").upload(proof,photo,{contentType:photo.type,upsert:false});if(u.error)throw u.error;}
  const r=cash?await supabase.rpc("complete_cash_delivery",{p_order:o.id,p_expected_updated_at:o.delivery_updated_at,p_amount:amount,p_proof:proof}):
    await supabase.rpc("update_assigned_delivery",{p_order:o.id,p_expected_status:o.status,p_expected_updated_at:o.delivery_updated_at,p_status:next,p_proof:proof,p_reason:next==="not_delivered"?reason:null});if(r.error)throw r.error;
  message("Delivery status saved.");await load();
 }catch(e){message(err(e)+" If the connection failed after saving, refresh before retrying.","error");}finally{setBusy(btn,false);lock(false);}
}
async function init(){try{currentUser=await requireRole("delivery");if(!currentUser){await mountStaffAccess("delivery");return;}$("#loading").classList.add("hide");$("#authorized").classList.remove("hide");watchPortalSession(currentUser,"delivery",$("#authorized"));
 updateDesk=startDesk(currentUser,false,async id=>{
  if(busy)return;
  const target=[...document.querySelectorAll("[data-late]")].find(el=>el.dataset.late===id);
  const draft=[...document.querySelectorAll("form[data-delivery]")].some(f=>
   f.elements.photo?.files?.length||f.elements.reason?.value.trim()||f.elements.cash?.value||f.elements.status.selectedIndex>0);
  if(draft){
   if(target&&!stale){target.closest("article")?.scrollIntoView({block:"start"});return;}
   message("Finish your current delivery update before switching stops.","error");return;
  }
  if(stale||!orders.some(o=>o.id===id))await reload();
  if(stale||!orders.some(o=>o.id===id)){message("This stop is no longer on the current list. Refresh your deliveries.","error");return;}
  $("#deliveryFilter").value="all";$("#deliveryArea").value="";$("#deliveryDate").value="";$("#deliverySearch").value=id;
  render();$("#assigned").scrollIntoView({block:"start"});
 });
 await reload();}catch(e){message(err(e),"error");}}
$("#refresh").addEventListener("click",reload);
$("#clearFilters").addEventListener("click",()=>{if(busy)return;$("#deliveryFilter").value="all";$("#deliveryArea").value="";$("#deliveryDate").value="";$("#deliverySearch").value="";render();});
for(const id of ["deliveryDate","deliveryFilter","deliveryArea","deliverySearch"])$("#"+id).addEventListener(id==="deliverySearch"?"input":"change",()=>{if(!busy)render();});
$("#teamArea").addEventListener("toggle",()=>{if(currentUser&&$("#teamArea").open)void mountAreaDesk($("#teamAreaEditor"),false);});
$("#finishDuty").onclick=finishDuty;
for(const [id,status] of [["dutyOpen","due"],["dutyPast","late"],["dutyMissed","not_delivered"]]){
 $("#"+id).onclick=()=>{if(busy)return;$("#deliveryArea").value="";$("#deliverySearch").value="";$("#deliveryDate").value="";$("#deliveryFilter").value=status;render();$("#deliveryCount").scrollIntoView({block:"center"});};
}
setInterval(checkReminders,60000);
document.addEventListener("visibilitychange",checkReminders);
registerLogout();init();
