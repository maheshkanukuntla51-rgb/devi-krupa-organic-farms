import {minuteOfDay} from "./plan-billing.js?v=20261229d";
import {parsePoint,pointLink} from "./area-map.js?v=20261227g";
import {esc} from "./farm-core.js";

function distance(a,b){
 const rad=Math.PI/180;
 const x=Math.sin((a[0]-b[0])*rad/2)**2+
  Math.cos(a[0]*rad)*Math.cos(b[0]*rad)*Math.sin((a[1]-b[1])*rad/2)**2;
 return 12742*Math.asin(Math.sqrt(Math.min(1,x)));
}
function minute(o){
 try{return minuteOfDay(o.delivery_slot.split(" - ")[0]);}catch{return 1440;}
}
// Keep work in date and slot order, then choose the nearest known pin in that slot.
// Missing pins remain visible. Do not project arrival beyond an unknown leg.
export function planRoute(stops,today,start){
 const groups=new Map(),plan=[],estimates={};
 for(const o of stops){
  if(!["assigned","out_for_delivery"].includes(o.status)||!o.delivery_date||o.delivery_date>today)continue;
  const key=o.delivery_date+" "+String(minute(o)).padStart(4,"0");
  if(!groups.has(key))groups.set(key,[]);
  groups.get(key).push({o,pin:parsePoint(o.maps_url)});
 }
 let here=start,elapsed=0,known=!!start;
 for(const key of [...groups.keys()].sort()){
  const todo=groups.get(key);
  while(todo.length){
   const score=({pin})=>pin?(here?distance(here,pin):0):Infinity;
   let best=0;
   for(let i=1;i<todo.length;i++)if(score(todo[i])<score(todo[best]))best=i;
   const [item]=todo.splice(best,1);
   const {o,pin}=item;
   if(!pin||o.status!=="out_for_delivery")known=false;
   if(known){
    elapsed+=distance(here,pin)*60/18;
    if(elapsed<=360)estimates[o.id]=Math.max(1,Math.ceil(elapsed));
    elapsed+=4;
   }
   if(pin)here=pin;
   plan.push(item);
  }
 }
 return {plan,estimates};
}

export function routePanel(root,owner,rpc,stops,focus){
 let rules={},day,session,watch,timer,latest,lastSent=0,sending=false,revision=0;
 const call=(action,data)=>rpc("route_share",action,data);
 const info=root.querySelector(".team-geoinfo"),toggle=root.querySelector("[data-share]");
 const list=root.querySelector(".team-plan"),note=root.querySelector(".team-route-note");
 function render(){
  const path=planRoute(stops(),day,latest?.coords);
  list.hidden=!rules.routes;
  list.innerHTML=rules.routes?path.plan.map(({o,pin})=>`<li><button type="button" data-open="${esc(o.id)}">${esc(o.area)} · ${esc(o.id.slice(0,8))}</button>
   ${esc(o.delivery_date)} · ${esc(o.delivery_slot)} ${pin?`<a rel="noopener noreferrer" target="_blank" href="${pointLink(pin)}">Map</a>`:" · Check address"}</li>`).join(""):"";
  note.textContent=rules.routes?(path.plan.length?
   "Suggested stops by date, time and nearest pin. "+(latest?"Starting from your location.":"Starting at the first mapped stop."):"No open stops due. "):"";
  return path;
 }
 list.onclick=e=>{const id=e.target.closest("[data-open]")?.dataset.open;if(id)focus(id);};
 function stop(reason="Sharing stopped."){
  revision++;
  if(watch!=null)navigator.geolocation.clearWatch(watch);
  clearInterval(timer);
  const id=session;
  latest=null;watch=null;session=null;lastSent=0;
  if(id)void call("stop",{session:id}).catch(()=>{});
  if(!owner){
   toggle.textContent="Share my location";
   info.textContent=reason;
   render();
  }
 }
 async function publish(){
  if(!session||!latest||sending||document.hidden)return;
  if(Date.now()-latest.time>65000){stop("Location expired. Start again when a signal is available.");return;}
  if(Date.now()-lastSent<25000)return;
  const id=session;
  sending=true;lastSent=Date.now();
  try{
   const {coords:[lat,lng],accuracy}=latest;
   const {estimates}=render();
   await call("point",{session:id,lat,lng,accuracy,estimates:rules.eta?estimates:{}});
   if(session===id)info.textContent="Sharing with owner · accurate to about "+accuracy+" m";
  }catch{if(session===id)stop("Location unavailable or duty ended. Sharing stopped.");}
  finally{sending=false;}
 }
 toggle.onclick=async()=>{
  if(session){stop();return;}
  if(!navigator.geolocation){info.textContent="This browser does not support location.";return;}
  if(!confirm("Share your precise location with the owner while this desk is visible on duty? Only your latest point is kept. Customers may see estimated minutes if enabled. Stop at any time."))return;
  if(!crypto.randomUUID){info.textContent="Location sharing requires a supported secure browser.";return;}
  const id=crypto.randomUUID();session=id;
  toggle.textContent="Stop sharing";
  info.textContent="Waiting for location permission…";
  try{
   await call("begin",{session:id,consent:true});
   if(session!==id||document.hidden){await call("stop",{session:id});return;}
   watch=navigator.geolocation.watchPosition(({coords,timestamp})=>{
    if(id!==session)return;
    if(coords.accuracy>500){info.textContent="Waiting for a closer location fix…";return;}
    latest={coords:[coords.latitude,coords.longitude],accuracy:Math.ceil(coords.accuracy),time:timestamp};
    void publish();
   },()=>{if(id===session)stop("Check your location permission and GPS signal.");},
   {enableHighAccuracy:true,timeout:30000,maximumAge:10000});
   timer=setInterval(publish,30000);
  }catch{if(session===id)stop("Sharing requires an open delivery and active duty.");}
 };
 function pause(){
  if(owner){revision++;info.replaceChildren();}
  else if(session)stop("Sharing paused. Choose Share my location to restart.");
 }
 document.addEventListener("visibilitychange",()=>{if(document.hidden)pause();});
 window.addEventListener("pagehide",pause);
 async function update(next,today){
  rules=next;day=today;
  root.hidden=owner?!rules.gps:!(rules.routes||rules.gps);
  if(owner){
   const rev=++revision;
   if(!rules.gps){info.replaceChildren();return;}
   const rows=await call("positions").catch(()=>null);
   if(rev!==revision||document.hidden)return;
   info.innerHTML=rows?.length?rows.map(r=>`<p><a target="_blank" rel="noopener noreferrer" href="${pointLink([+r.lat,+r.lng])}">${esc(r.name||r.driver.slice(0,8))} · Map</a> · ±${esc(r.accuracy)} m · ${esc(new Date(r.updated_at).toLocaleTimeString())}</p>`).join(""):rows?"No active location shares.":"Unable to refresh locations.";
   clearTimeout(timer);
   if(rows?.length)timer=setTimeout(()=>{info.textContent="Refresh to check current locations.";},
    Math.max(0,Math.min(...rows.map(r=>new Date(r.updated_at).getTime()+120000-Date.now()))));
  }else{
   const {plan}=render();
   toggle.hidden=!rules.gps||!plan.length;
   if(!rules.gps&&!session)info.replaceChildren();
   if(session&&toggle.hidden)stop("Sharing ended.");
  }
 }
 return {update,pause};
}
