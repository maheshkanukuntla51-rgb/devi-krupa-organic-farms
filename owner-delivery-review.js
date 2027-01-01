// Read-only owner rehearsal. Keep all address inputs in this form only.
import {supabase,$,money,todayIndia} from "./farm-core.js";
import {areaState,checkLocation,parsePoint,pointLink} from "./area-map.js?v=20261227g";
import {deliveryCharge,orderExtras,upcomingSlots,morningWindow,shiftDate} from "./plan-billing.js?v=20261229e";

export function initDeliveryReview(){
 const panel=$("#deliveryReview"),body=$("#drBody"),form=$("#drAddress"),test=$("#drTest");
 const amount=$("#drAmount"),date=$("#drDate");
 let snapshot=null,version=0,request=0,loaded=false;
 function set(id,text){$("#dr"+id).textContent=text;}
 function invalidate(){
  request++;
  test.disabled=false;
  set("Result","");
 }
 function reset(){
  version++;snapshot=null;loaded=false;body.hidden=true;
  form.reset();invalidate();
  for(const field of ["Area","Fee","Slots","Cost","Plans","Team"])set(field,"");
  set("State","Refresh checks to load saved settings.");
 }
 function preview(){
  if(!snapshot)return;
  const {r,s}=snapshot,day=date.value;
  set("Slots","");set("Cost","");
  if(!day||day<todayIndia()||!date.validity.valid){
   set("Cost","Choose today or a future delivery date.");return;
  }
  try{
   const slots=upcomingSlots(s,day);
   set("Slots",slots.length?"Scheduled slots for this example (IST) · "+slots.map(x=>x.label).join(" · "):"No slots remain on this date. Choose another day.");
  }catch{set("Slots","Check the saved delivery windows in Delivery rules.");}
  if(r.fee==null){set("Cost","Set the base fee before estimating charges. Enter 0 to offer free delivery.");return;}
  if(!amount.value||!amount.validity.valid||!/^\d+(?:\.\d{1,2})?$/.test(amount.value)){
   set("Cost","Enter a positive subtotal with up to two decimal places.");return;
  }
  try{
   const subtotal=Math.round(Number(amount.value)*100);
   const {fee,remaining}=deliveryCharge("once",subtotal,Math.round(r.fee*100),s,day);
   const {handling,surge}=orderExtras("once",s,day);
   const add=remaining>0?" Add "+money(remaining/100)+" more for free delivery.":"";
   set("Cost","Delivery "+money(fee/100)+" · Handling "+money(handling/100)+" · Surge "+money(surge/100)+
    ". Estimated total "+money((subtotal+fee+handling+surge)/100)+" before coupons or donations."+add);
  }catch{set("Cost","Check the saved charge settings before estimating a bill.");}
 }
 async function review(){
  if(!panel.open||!snapshot||loaded)return;
  const generation=version,{r,s}=snapshot;
  loaded=true;
  set("State","Checking approved coverage…");
  try{
   const area=await areaState();
   if(generation!==version)return;
   if(!Array.isArray(area.points)||!Array.isArray(area.pins))throw Error();
   const covered=area.points.length>=3&&area.pins.length>0;
   if(covered!==r.area_ready)throw Error();
   set("Area",(covered?"Approved PIN codes · "+area.pins.join(", ")+". The map pin must also fall inside the approved boundary.":"No approved route. Approve the boundary and its postal PIN codes before taking orders.")+
    (area.draft?.length?" A proposed boundary is waiting for review.":
     Array.isArray(area.draft_pins)&&area.draft_pins.length?" Draft PIN codes · "+area.draft_pins.join(", ")+". Draw the route in Delivery areas.":""));
   if(!covered&&!area.draft?.length&&area.draft_pins?.length===1&&/^50[0-9]{4}$/.test(area.draft_pins[0]))
    $("#drPin").value=area.draft_pins[0];
   const base=r.fee==null?"Base fee unset.":s.delivery_fee_enabled===false?"Delivery charge switched off. Saved base fee "+money(r.fee)+".":r.fee===0?"Free delivery for every subtotal.":"Base fee "+money(r.fee)+".";
   const offer=s.free_delivery_minimum>0?" Free delivery from "+money(s.free_delivery_minimum)+
    (s.free_delivery_from?" starting "+s.free_delivery_from:"")+(s.free_delivery_until?" through "+s.free_delivery_until:"")+".":" No free delivery threshold set.";
   set("Fee",base+(s.delivery_fee_enabled!==false&&r.fee>0?offer:""));
   set("Team",r.drivers+" verified delivery "+(r.drivers===1?"account":"accounts")+" · "+r.vehicles+" active "+(r.vehicles===1?"vehicle.":"vehicles.")+
    (!r.drivers?" Grant delivery access to a verified account.":"")+(!r.vehicles?" Add an active vehicle.":""));
   try{set("Plans","Prepaid trials and subscriptions include free delivery · "+morningWindow(s)+" IST.");}
   catch{set("Plans","Check the prepaid morning window in Delivery rules.");}
   const missing=[!covered&&"coverage",r.fee==null&&"base fee",!r.scheduleValid&&"delivery times",!r.drivers&&"driver",!r.vehicles&&"vehicle"].filter(Boolean);
   set("State",(missing.length?"Still needed · "+missing.join(", ")+".":"Delivery settings complete. Confirm the route with your team.")+
    " Preview only. No orders or assignments are created.");
   body.hidden=false;
   date.min=todayIndia();
   if(!date.value||date.value<date.min)date.value=shiftDate(date.min,1);
   preview();
  }catch{
   if(generation===version)set("State","Coverage could not be confirmed. Refresh checks before relying on delivery settings.");
  }
 }
 form.addEventListener("input",invalidate);
 form.addEventListener("submit",async e=>{
  e.preventDefault();
  if(!snapshot||body.hidden||test.disabled)return;
  const pin=$("#drPin").value.trim(),point=parsePoint($("#drPoint").value);
  if(!/^[1-9]\d{5}$/.test(pin)||!point){set("Result","Enter a six-digit PIN and valid coordinates.");return;}
  const id=++request;
  set("Result","Checking location…");test.disabled=true;
  try{
   const result=await checkLocation(pin,pointLink(point));
   if(id!==request)return;
   set("Result",{
    covered:"Covered by the approved route. All checkout and payment checks still apply.",
    outside:"Outside the current service area. Customers can join the waiting list.",
    pending:"No route approved here yet. Registration can continue while ordering stays closed.",
    missing:"Check both the PIN and map coordinates."
   }[result]);
  }catch{if(id===request)set("Result","Location check unavailable. Try again.");}
  finally{if(id===request)test.disabled=false;}
 });
 amount.addEventListener("input",preview);date.addEventListener("input",preview);
 panel.addEventListener("toggle",()=>{
  if(panel.open)void review();
  else{form.reset();invalidate();version++;loaded=false;body.hidden=true;}
 });
 supabase.auth.onAuthStateChange(event=>{
  if(event==="SIGNED_OUT"){reset();panel.open=false;amount.value="";date.value="";}
 });
 return {reset,load(r,s){snapshot={r,s};void review();}};
}
