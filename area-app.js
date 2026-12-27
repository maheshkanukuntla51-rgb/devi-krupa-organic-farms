import {supabase,$,esc,err,session,setBusy} from "./farm-core.js";
import {pointPicker,parsePoint,rememberPoint,takePoint} from "./area-map.js?v=20261227g";
const pin=$("#areaPin"),link=$("#areaLink"),area=$("#waitArea"),phone=$("#waitPhone"),join=$("#joinWait");
let user,entry,busy=false,checked=false;
function status(text,bad=false){
 const el=$("#areaStatus");el.className=bad?"error":"success";el.textContent=text;
}
function reset(){
 $("#areaIntro").classList.remove("hide");
 checked=false;$("#subscribe").classList.add("hide");$("#eligible").classList.add("hide");
 $("#consent").checked=false;$("#areaStatus").classList.add("hide");
}
function result(state,focus=false){
 $("#areaIntro").classList.toggle("hide",state==="covered");
 checked=state==="pending"||state==="outside";
 $("#eligible").classList.toggle("hide",state!=="covered");
 $("#subscribe").classList.toggle("hide",!checked);
 if(focus)$("#areaCard").scrollIntoView({behavior:"smooth",block:"center"});
}
function render(){
 const el=$("#currentWait");el.classList.toggle("hide",!entry);
 join.textContent=entry?"Update waiting list location":"Notify Me When Available";
 if(!entry){el.replaceChildren();return;}
 el.innerHTML='<div class="notice"><b>'+esc(entry.area)+' · '+esc(entry.pin_code)+'</b><p>'+
  (entry.covered?"Your location is now on a delivery route. Check your address in My Account.":"You’re on the waiting list. We’ll use the number ending in "+esc(entry.phone.slice(-4))+" for delivery updates.")+
  '</p><button type="button" class="button secondary">Leave waiting list</button></div>';
 el.querySelector("button").onclick=()=>{if(confirm("Remove your location and mobile number from the waiting list?"))update("leave");};
}
async function readEntry(){
 const {data,error}=await supabase.from("delivery_waiting").select("*").eq("user_id",user.id).maybeSingle();
 if(error)throw error;entry=data;render();
}
async function update(action){
 if(busy||!user)return;
 const args={p_action:action,p_revision:entry?.revision||null};
 if(action==="join"){
  if(!checked||!$("#consent").checked||!parsePoint(link.value))return status("Set a delivery pin, check the location and consent to updates.",true);
  const mobile=phone.value.replace(/[\s+-]/g,"").replace(/^91(?=\d{10}$)/,"");
  if(!/^[6-9]\d{9}$/.test(mobile)||area.value.trim().length<2)return status("Enter your area and a valid 10-digit Indian mobile number.",true);
  Object.assign(args,{p_phone:mobile,p_pin:pin.value,p_link:link.value,p_area:area.value.trim()});
  if(entry&&!confirm("Replace your existing waiting list location and phone number?"))return;
 }
 busy=true;setBusy(join,true);
 try{
  const {error}=await supabase.rpc("delivery_interest",args);if(error)throw error;
  if(action==="join")reset();
  status(action==="join"?"Saved to the waiting list. No order or payment was created.":"You have left the waiting list.");
  try{await readEntry();}catch{status("Change saved. Refresh to view your status.");}
 }catch(e){status(err(e),true);}
 finally{busy=false;setBusy(join,false);render();}
}
$("#waitForm").onsubmit=e=>{e.preventDefault();update("join");};
$("#loginWait").onclick=$("#usePoint").onclick=()=>rememberPoint(pin.value,link.value,area.value);
async function start(){
 const pick=takePoint();let profile={};
 try{
  user=await session();
  if(user){
   const {data}=await supabase.from("profiles").select("area,phone,pin_code,maps_url").eq("id",user.id).maybeSingle();
   profile=data||{};await readEntry();
  }
 }catch(e){status("Could not read your saved location. "+err(e),true);}
 $("#loginWait").classList.toggle("hide",!!user);$("#waitForm").classList.toggle("hide",!user);
 pin.value=pick?.pin||entry?.pin_code||profile.pin_code||"";
 link.value=pick?.link||entry?.maps_url||profile.maps_url||"";
 area.value=pick?.area||entry?.area||profile.area||"";phone.value=entry?.phone||profile.phone||"";
 const picker=pointPicker($("#picker"),pin,link,area,{expanded:true,onChange:reset,onResult:result});
 if(pin.value&&parsePoint(link.value))await picker.check(false);
}
start();
