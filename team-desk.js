import {supabase,esc,err} from "./farm-core.js";
import {routePanel} from "./route-plan.js?v=20261229k";

const topics={order:"New orders",milk:"Extra milk",payment:"Payment submissions",registration:"Registrations",
 subscription:"New subscriptions",cancellation:"Cancellations & skips",complaint:"Complaints",stock:"Low stock",expiry:"Expiry",delay:"Delayed & missed stops"};
const tabs={health:"ops",order:"orders",milk:"orders",payment:"payments",registration:"registrations",subscription:"orders",
 cancellation:"orders",complaint:"support",stock:"products",expiry:"purchases",delay:"orders"};
async function rpc(name,p_action,p_data={}){
 const {data,error}=await supabase.rpc(name,{p_action,p_data});
 if(error)throw error;
 return data;
}
const panel=(action,data)=>rpc("team_panel",action,data);
const check=(name,label,enabled)=>`<label><input type="checkbox" name="${name}" ${enabled?"checked":""}>${label}</label>`;
const number=(name,label,value,min,max)=>`<label>${label}<input name="${name}" type="number" min="${min}" max="${max}" value="${Number(value)}" required></label>`;
function settings(r){
 return `<h2>Alert settings</h2>
 <fieldset><legend>Notify owners about</legend><div class="team-options">${Object.keys(topics).map(k=>check(k,topics[k],r.topics.includes(k))).join("")}</div></fieldset>
 <fieldset><legend>Delivery follow-up</legend>${check("reminders","Repeat reminders for each overdue stop",r.reminders)}
 <div class="team-numbers">${number("repeat_min","Repeat every (min)",r.repeat_min,2,180)}${number("escalate_min","Escalate after (min)",r.escalate_min,0,360)}
 ${number("low_units","Low stock at (packs)",r.low_units,0,10000)}</div>
 <p>Times use India time. A reported miss alerts the owner immediately. Other delays count from the end of the slot. Driver reminders include owner escalation.</p></fieldset>
 <fieldset><legend>Delivery tools</legend>
 ${check("routes","Suggest stop order",r.routes)}${check("gps","Allow drivers to share location on duty",r.gps)}
 ${check("eta","Show estimated minutes to the customer",r.eta)}
 <p>Arrival estimates require routes and voluntary location sharing. They use distance, 18 km/h and four minutes per stop. They exclude traffic and trips with a missing pin.</p>
 </fieldset><fieldset><legend>Device notifications</legend>${check("push","Allow staff to enable push on their own devices",r.push)}
 <p>Only signed-in staff can opt in. Lock screens show a generic message. Browser delivery may be delayed.</p></fieldset>
 <p class="team-save-status" role="status"></p><div class="actions"><button class="button" type="submit">Save alert settings</button>
 <button class="button secondary" type="button" data-reset>Discard edits</button></div>`;
}
function beep(audio){
 if(audio?.state!=="running")return;
 const osc=audio.createOscillator(),gain=audio.createGain();
 osc.connect(gain);gain.connect(audio.destination);
 gain.gain.setValueAtTime(0.07,audio.currentTime);
 gain.gain.exponentialRampToValueAtTime(0.001,audio.currentTime+0.23);
 osc.frequency.value=740;osc.start();osc.stop(audio.currentTime+0.24);
}
function deviceAlerts(section,note){
 const button=section.querySelector("[data-push]"),sound=section.querySelector("[data-sound]"),hint=section.querySelector("small");
 const test=section.querySelector("[data-test-push]"),result=section.querySelector("[data-test-result]");
 const messages={
  queued:"Test queued. Allow up to two minutes for a notification on this device.",
  accepted:"The push service accepted the test. Check this device’s notifications. If nothing appeared, check browser permissions and Do Not Disturb.",
  failed:"The push service rejected this test. Check your connection and notification settings.",
  expired:"The test timed out without confirmation. Check your connection and try again later.",
  busy:"An alert is already processing. Try again shortly.",
  unregistered:"Enable push on this device to run a test.",
  unavailable:"Could not check this device. Refresh to see its current status."
 };
 let audio,sub,enabled=false,rules={},working=false,state="",generation=0;
 const supported=window.isSecureContext&&"serviceWorker" in navigator&&"PushManager" in window&&"Notification" in window;
 sound.onclick=async()=>{
  try{
   if(audio){await audio.close();audio=null;sound.textContent="Enable sound in this tab";return;}
   audio=new (window.AudioContext||window.webkitAudioContext)();
   await audio.resume();beep(audio);sound.textContent="Mute this tab";
  }catch{audio=null;note("Unable to play sound in this browser.");}
 };
 function show(){
  const denied=supported&&Notification.permission==="denied";
  button.textContent=enabled?"Turn off this device":"Enable push on this device";
  button.disabled=working||(!enabled&&(!supported||denied||!rules.push||!rules.public_key));
  const cooling=["accepted","queued","failed","expired"].includes(state);
  test.disabled=working||!enabled||!rules.push||!rules.public_key||!supported||Notification.permission!=="granted"||cooling;
  result.textContent=(messages[state]||"")+(cooling?" Tests are limited to one every five minutes.":"");
  hint.textContent=!supported?"Push requires a supported browser. On iPhone use iOS 16.4 or later and open this desk from the Home Screen.":
   !rules.push?"Device alerts are paused by the owner.":denied?"Allow notifications in browser settings first.":
   !rules.public_key?"Preparing device notifications. Refresh in a minute.":enabled?"Push enabled for this sign-in. Test alerts go only to this device.":"Sound plays only while this tab is open.";
 }
 async function sync(next){
  rules=next;show();
  if(working||!supported)return;
  const revision=++generation;
  try{
   const reg=await navigator.serviceWorker.getRegistration();
   const current=await reg?.pushManager?.getSubscription();
   const status=current?await rpc("team_device","test_status",{endpoint:current.endpoint}):"";
   if(revision!==generation)return;
   sub=current;state=status;enabled=!!current&&!!state&&state!=="unregistered";
  }catch{if(revision!==generation)return;enabled=false;state="unavailable";}
  show();
 }
 test.onclick=async()=>{
  if(working||test.disabled||!sub)return;
  ++generation;working=true;show();
  try{
   state=await rpc("team_device","test",{endpoint:sub.endpoint});
   if(state==="unregistered")enabled=false;
  }catch{state="unavailable";}
  finally{working=false;show();}
 };
 button.onclick=async()=>{
  if(working)return;
  ++generation;state="";working=true;show();
  try{
   if(enabled){
    await rpc("team_device","off",{endpoint:sub.endpoint});
    enabled=false;await sub.unsubscribe();sub=null;note("Push turned off for this device.");
   }else{
    if(await Notification.requestPermission()!=="granted"){note("Notifications were not allowed.");return;}
    const reg=await navigator.serviceWorker.getRegistration();
    if(!reg?.active||reg.waiting)throw Error("Close the other website tabs and reopen this desk to finish updating.");
    const key=rules.public_key.replace(/-/g,"+").replace(/_/g,"/");
    const applicationServerKey=Uint8Array.from(atob(key),x=>x.charCodeAt(0));
    sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey});
    enabled=await rpc("team_device","on",sub.toJSON())===true;
    note(enabled?"Device registered. Select Send test alert to check notifications.":"Device registration failed.");
   }
  }catch(e){note(err(e));}
  finally{working=false;show();}
 };
 return {sync,notify:()=>beep(audio),close:()=>audio?.close()};
}

export function startDesk(user,owner,focus){
 const root=document.getElementById(owner?"tab-alerts":"reminders");
 const banner=document.getElementById("teamBanner");
 root.innerHTML=`<section class="card team"><div class="team-head"><h2>${owner?"Private alerts":"Delivery reminders"}</h2>
 <button class="button secondary" type="button" data-refresh>Refresh</button></div>
 <p role="status" class="team-status">Checking alerts…</p>
 <div class="team-feed"></div>
 <section class="team-route" hidden><h3>${owner?"On-duty locations":"My route"}</h3>
 <button type="button" class="button" hidden data-share>Share my location</button>
 <div class="team-geoinfo" role="status"></div><p class="team-route-note"></p><ol class="team-plan"></ol></section>
 <details class="team-devices"><summary>Sound &amp; device alerts</summary><div class="actions">
 <button class="button secondary" type="button" data-sound>Enable sound in this tab</button>
 <button class="button secondary" type="button" data-push disabled>Enable push on this device</button>
 <button class="button secondary" type="button" data-test-push disabled>Send test alert</button></div>
 <small></small><p role="status" data-test-result></p></details>
 <p class="team-note" role="status"></p></section>${owner?'<form class="card team team-settings" hidden></form>':""}`;
 const find=sel=>root.querySelector(sel);
 const form=find("form"),feed=find(".team-feed"),status=find(".team-status");
 const note=text=>{
  const label=find(".team-note");if(!label)return;
  label.textContent=text;
 };
 const devices=deviceAlerts(find(".team-devices"),note);
 let latest,previous,closed=false,dirty=false,busy=false,pending=false,revision,stops=[];
 const routes=routePanel(find(".team-route"),owner,rpc,()=>stops,focus);
 const open=(tab,ref)=>{
  if(owner){
   document.querySelector('#tabs [data-tab="'+tab+'"]')?.click();
   if(tab==="orders"&&ref)focus(ref);
   document.getElementById("tab-"+tab)?.scrollIntoView({block:"start"});
  }else focus(ref);
 };
 function configure(r){
  if(!form||dirty||r.revision===revision)return;
  form.innerHTML=settings(r);form.hidden=false;revision=r.revision;form.onchange();
 }
 if(form){
  form.oninput=()=>{dirty=true;find(".team-save-status").textContent="Unsaved changes";};
  form.onchange=e=>{
   const f=form.elements;
   if(e?.target===f.delay&&!f.delay.checked)f.reminders.checked=false;
   if(f.reminders.checked)f.delay.checked=true;
   if(!f.gps.checked||!f.routes.checked)f.eta.checked=false;
   f.eta.disabled=!f.gps.checked||!f.routes.checked;
  };
  form.onclick=e=>{
   if(e.target.closest("[data-reset]")){dirty=false;revision=null;configure(latest.rules);note("Edits discarded.");}
  };
  form.onsubmit=async e=>{
   e.preventDefault();const f=form.elements;
   const payload={revision,topics:Object.keys(topics).filter(k=>f[k].checked)};
   for(const key of ["repeat_min","escalate_min","low_units"])payload[key]=f[key].valueAsNumber;
   for(const key of ["reminders","routes","gps","eta","push"])payload[key]=f[key].checked;
   await act("save",payload,"Alert settings saved.");
  };
 }
 function paint(data){
  const {events,due,stock,expiry,rules,today}=data;
  const inventory=["stock","expiry"].filter(k=>data[k]>0);
  const keys=[...events.map(x=>x.id),...due.map(x=>x.ref+"/"+x.attempt+"/"+x.tick),...inventory.map(k=>k+today+data[k])];
  if(previous&&keys.some(k=>!previous.has(k)))devices.notify();
  previous=new Set(keys);
  const count=events.length+due.length+inventory.length;
  const title=due.length+" overdue or missed"+(owner?" · "+events.length+" unread · "+inventory.length+" stock checks":"");
  if(banner){
   banner.hidden=!count;banner.textContent=title+" · Open alerts";
   banner.onclick=()=>open("alerts");
  }
  status.textContent=(owner&&!rules.topics.length?"Choose the alerts you need below.":!owner&&!rules.reminders?"Repeat reminders are paused.":title)+
   " · Checked "+new Date().toLocaleTimeString();
  feed.innerHTML=inventory.map(k=>`<button type="button" class="button secondary" data-tab-open="${tabs[k]}">${topics[k]} · ${Number(data[k])}</button>`).join("")+
   (due.length?`<h3>Stops needing attention</h3><ol>${due.map((x,i)=>`<li><b>${esc(x.area||"Delivery")} · ${esc(x.ref.slice(0,8))}</b>
    <span>${esc(x.day)} · ${esc(x.slot)} · ${x.state==="not_delivered"?"Missed":Number(x.late_min)+" min late"}</span>
    <button type="button" data-stop="${i}">Open stop</button>
    ${owner&&x.state==="not_delivered"?`<button type="button" data-resolve="${i}">Record resolution</button>`:""}</li>`).join("")}</ol>
    <p>Repeats every ${Number(rules.repeat_min)} min until delivered, reassigned or resolved by the owner. Refresh the delivery list if a stop has changed.</p>`:"")+
   (events.length?`<div class="team-head"><h3>New activity</h3><button type="button" data-all>Mark shown as read</button></div><ul>
    ${events.map((x,i)=>`<li><button type="button" data-event="${i}">${esc(x.kind==="health"?"Website incident":topics[x.kind])} · ${esc(x.ref.slice(0,8))}</button>
    ${esc(new Date(x.created_at).toLocaleString())} <button type="button" data-read="${i}">Mark read</button></li>`).join("")}</ul>`:"");
  configure(rules);

  void devices.sync(rules);
 }
 async function refresh(){
  if(closed||document.hidden)return;
  if(busy){pending=true;return;}
  busy=true;
  try{
   const data=await panel("feed");
   if(closed)return;
   if(data?.role!==(owner?"owner":"delivery"))throw Error("Access unavailable");
   latest=data;paint(data);
   await routes.update(data.rules,data.today);
  }catch{
   status.textContent="Unable to refresh alerts. Check your connection and sign-in.";
   feed.replaceChildren();if(banner)banner.hidden=true;routes.pause();
  }finally{busy=false;if(pending){pending=false;void refresh();}}
 }
 let updating=false;
 async function act(action,data,message){
  if(updating)return;
  updating=true;
  const disabled=[...root.querySelectorAll("form input,form button,.team-feed button")].filter(el=>!el.disabled);
  disabled.forEach(el=>el.disabled=true);
  try{
   await panel(action,data);
   if(closed)return;
   if(action==="save")dirty=false;
   await refresh();
   if(action==="save"&&find(".team-save-status"))find(".team-save-status").textContent=message;
   else note(message);
  }catch(e){
   if(action==="save"&&find(".team-save-status"))find(".team-save-status").textContent=err(e);
   else note(err(e));
   void refresh();
  }
  finally{disabled.forEach(el=>el.disabled=false);updating=false;}
 }
 feed.onclick=e=>{
  const d=e.target.closest("button")?.dataset;if(!d)return;
  if(d.tabOpen)open(d.tabOpen);
  if(d.stop!=null)open("orders",latest.due[d.stop].ref);
  if(d.resolve!=null){
   const {ref,attempt}=latest.due[d.resolve];
   const reason=prompt("How was this miss resolved? A reason is required. This closes reminders for this attempt only. The order stays undelivered and no payment changes.");
   if(reason?.trim())void act("resolve",{ref,attempt,reason:reason.trim()},"Resolution recorded.");
  }
  if(d.event!=null){
   const x=latest.events[d.event];
   open(tabs[x.kind],["order","milk"].includes(x.kind)?x.ref:null);
  }
  if(d.read!=null||d.all!=null)void act("read",{ids:d.all!=null?latest.events.map(x=>x.id):[latest.events[d.read].id]},"Marked as read.");
 };
 find("[data-refresh]").onclick=refresh;
 const interval=setInterval(refresh,30000);
 document.addEventListener("visibilitychange",refresh);
 supabase.auth.onAuthStateChange((event,value)=>{
  if(event==="SIGNED_OUT"||(value?.user&&value.user.id!==user.id)){
   closed=true;clearInterval(interval);routes.pause();devices.close();root.replaceChildren();if(banner)banner.hidden=true;
  }
 });
 void refresh();
 return list=>{stops=list;void refresh();};
}
