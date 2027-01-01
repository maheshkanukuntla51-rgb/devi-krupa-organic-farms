import {supabase,esc,err,readableDate} from "./farm-core.js";
import {areaState,createMap,parsePoint,pointLink} from "./area-map.js?v=20261227g";

export async function mountAreaDesk(root,owner){
 if(root.dataset.started)return;
 root.dataset.started="yes";
 root.innerHTML='<div class="team-toolbar"><div><h2>Mancherial delivery area</h2><p>Only addresses inside the approved route and Mancherial district with a listed PIN code qualify.</p></div><button type="button" class="button secondary" data-refresh>Refresh area</button></div>'+
  '<div class="zone-grid"><div class="card"><div class="zone-key"><span>Approved route</span><span>Editing</span><span>District limit</span></div>'+
  '<div class="zone-map" aria-label="Mancherial delivery boundary map"></div><div class="actions"><button type="button" data-fit class="button secondary">Show route</button><button type="button" class="button secondary" data-district>Show district</button></div>'+
  '<p class="muted sm">District outline from <a href="assets/mancherial.geojson">geoBoundaries gbOpen</a> · Pathways Data and lgdirectory.gov.in, 2021 · <a href="https://opendatacommons.org/licenses/odbl/1-0/">ODbL 1.0</a></p></div>'+
  '<div class="card"><div data-current></div><h3>Mark a route</h3><p>Tap at least three corners in order. The last point connects to the first automatically. To replace the route, clear the drawing first.</p>'+
  '<div class="actions"><button type="button" data-undo class="button secondary">Undo point</button><button type="button" data-clear class="button secondary">Clear drawing</button><button type="button" data-restore class="button secondary">Use approved route</button></div>'+
  '<div class="zone-entry"><label class="field">Latitude, longitude<input data-coordinate placeholder="Paste coordinates"></label><button type="button" data-add class="button secondary">Add point</button></div>'+
  '<details><summary data-count>0 corners</summary><ol data-coords></ol></details>'+
  '<label class="field">PIN codes served inside this route<input data-pins placeholder="Separate PIN codes with commas"></label>'+
  '<p class="sm">'+(owner?'Approval updates coverage immediately. Existing paid deliveries keep their schedule.':'The owner reviews your proposed boundary before it applies to customers.')+'</p>'+
  '<div class="actions"><button type="button" class="button secondary" data-propose>Save proposal</button>'+
  (owner?'<button type="button" class="button" data-approve>Approve route</button><button type="button" class="button secondary hide" data-discard>Discard proposal</button>':'')+
  '</div><div data-feedback role="status"></div></div></div>'+
  (owner?'<section class="card"><div class="team-toolbar"><div><h2>Customer waiting list</h2><p>Only customers who requested updates appear here. Opening a message prepares a draft for you to review and send.</p></div><button type="button" class="button secondary" data-reload>Refresh list</button></div>'+
    '<div class="form cols"><label class="field">Filter by area or PIN<input type="search" data-search></label><label class="field">Status<select data-filter><option value="">All requests</option><option value="ready">Ready to contact</option><option value="waiting">Waiting for coverage</option><option value="contacted">Contacted</option></select></label></div>'+
    '<p data-stats role="status"></p><div data-list></div></section>':'');
 const find=x=>root.querySelector("[data-"+x+"]");
 let state,points=[],map,district,busy=false,dirty=false,people=[],listing=false;
 function status(text,bad=false){
  const el=find("feedback");el.textContent=text;el.className=text?(bad?"error":"success"):"";
 }
 function lock(flag){
  busy=flag;
  for(const b of root.querySelectorAll(".zone-grid button,.zone-grid input"))b.disabled=flag||!state;
  find("refresh").disabled=flag;
 }
 function draw(fit=false){
  map?.draw(points);
  find("count").textContent=points.length+" of 80 corners";
  find("coords").innerHTML=points.map(p=>"<li>"+esc(p.join(", "))+"</li>").join("");
  if(fit&&map&&points.length)map.map.fitBounds(points,{padding:[24,24],maxZoom:16});
 }
 function replace(coords,pins){
  points=coords.slice();find("pins").value=pins.join(", ");draw(true);
 }
 function add(pt){
  if(!state||busy)return;
  if(!pt||points.length>=80)return status("Enter valid coordinates. Each route can have up to 80 corners.",true);
  points.push(pt.map(v=>Number(v.toFixed(6))));dirty=true;draw();status("");
 }
 function render(next){
  state=next;dirty=false;
  find("current").innerHTML=(state.points.length?'<span class="tag">Approved</span><p>PIN codes · '+esc(state.pins.join(", "))+'</p>':'<p class="notice">No approved route yet. New orders stay blocked.</p>')+
   (state.draft?'<p class="notice">Proposal by '+esc(state.proposed_by)+'. Review before approval.</p>':"");
  const pinsOnly=!state.draft?.length && !!state.draft_pins?.length;
  if(pinsOnly){
   const hint=document.createElement("p");
   hint.textContent="Draft PIN codes · "+state.draft_pins.join(", ")+". Mark at least three corners, then review the route before approval.";
   find("current").append(hint);
  }
  if(owner){
   find("discard").classList.toggle("hide",!state.draft && !pinsOnly);
   find("discard").textContent=pinsOnly?"Discard draft PIN codes":"Discard proposal";
  }
  map?.route(state.points);replace(state.draft||state.points,state.draft_pins||state.pins);
 }
 async function refresh(){
  if(busy||dirty&&!confirm("Discard unsaved drawing changes and refresh?"))return;
  lock(true);
  try{const next=await areaState();if(!next.revision)throw Error("Sign in with your staff account.");render(next);status("");}
  catch(e){state=null;status(err(e),true);}
  finally{lock(false);}
 }
 async function save(action){
  if(busy||!state)return;
  const pins=[...new Set(find("pins").value.trim().split(/[,\s]+/))];
  if(action!=="discard"&&(points.length<3||!pins.every(p=>/^50\d{4}$/.test(p)))){
   return status("Mark at least three corners and enter the local six-digit PIN codes.",true);
  }
  const msg=action==="discard"?"Discard the saved draft and its PIN codes? The approved route stays unchanged.":action==="approve"?
   "Approve the displayed route for "+pins.join(", ")+"? This changes delivery eligibility immediately.":"Save this drawing for owner review? It replaces any current proposal.";
  if(!confirm(msg))return;
  lock(true);
  try{
   const {error}=await supabase.rpc("save_delivery_area",{p_action:action,p_revision:state.revision,p_points:points,p_pins:pins});
   if(error)throw error;
   dirty=false;
   try{render(await areaState());status(action==="approve"?"Route approved. Checkout settings are unchanged.":action==="discard"?"Proposal discarded.":"Proposal saved for owner review.");}
   catch{state=null;status("Saved. Refresh the area to see the latest boundary.");}
   if(owner)await loadPeople();
  }catch(e){status(err(e),true);}
  finally{lock(false);}
 }
 find("refresh").onclick=refresh;find("pins").oninput=()=>{dirty=true;};
 find("clear").onclick=()=>{points=[];dirty=true;draw();};
 find("undo").onclick=()=>{points.pop();dirty=true;draw();};
 find("restore").onclick=()=>{replace(state.points,state.pins);dirty=true;};
 find("add").onclick=()=>{const pt=parsePoint(find("coordinate").value);add(pt);if(pt){find("coordinate").value="";map?.map.panTo(pt);}};
 find("fit").onclick=()=>{if(points.length)draw(true);else if(state.points.length)map?.route(state.points,true);else map?.map.setView([18.871,79.444],13);};
 find("district").onclick=()=>{if(district)map.map.fitBounds(district.getBounds());else status("District map unavailable. The database still checks the district limit.",true);};
 for(const action of ["propose","approve","discard"])if(find(action))find(action).onclick=()=>save(action);

 const stage=p=>!p.covered?"waiting":p.contacted_at?"contacted":"ready";
 async function contacted(p,btn){
  if(!confirm("Have you sent the delivery update to the number ending in "+p.phone.slice(-4)+"?"))return;
  btn.disabled=true;
  try{
   const {error}=await supabase.rpc("delivery_interest",{p_action:"contacted",p_revision:p.revision});
   if(error)throw error;await loadPeople();
  }catch(e){find("stats").textContent=err(e);btn.disabled=false;}
 }
 function showPeople(){
  const filter=find("filter").value,q=find("search").value.trim().toLowerCase(),groups=new Map();
  const visible=people.filter(p=>(!filter||filter===stage(p))&&(p.area+" "+p.pin_code).toLowerCase().includes(q));
  for(const p of visible){
   const key=p.area.trim().toLowerCase().replace(/\s+/g," ")+" "+p.pin_code;
   if(!groups.has(key))groups.set(key,[]);
   groups.get(key).push(p);
  }
  find("stats").textContent=visible.length+" of "+people.length+" requests · "+groups.size+" areas · "+visible.filter(p=>stage(p)==="ready").length+" ready to contact";
  const list=find("list");list.replaceChildren();
  if(!visible.length)list.textContent=people.length?"No matching requests.":"Nobody has joined the waiting list yet.";
  for(const rows of [...groups.values()].sort((a,b)=>b.length-a.length)){
   const group=document.createElement("details");group.className="zone-group";group.open=groups.size<5;
   const title=document.createElement("summary");title.textContent=rows[0].area+" · "+rows[0].pin_code+" ("+rows.length+")";group.append(title);
   for(const p of rows){
    const row=document.createElement("div"),stageName={ready:"Ready to contact",waiting:"Waiting for coverage",contacted:"Contacted"}[stage(p)];
    row.className="item";row.innerHTML='<div><strong>'+esc(p.phone)+'</strong> · '+esc(readableDate(p.joined_at.slice(0,10)))+'<p><span class="tag">'+stageName+'</span></p></div><div class="actions"><button type="button" class="button secondary">Show pin</button></div>';
    row.querySelector("button").onclick=()=>{map?.marker(parsePoint(p.maps_url));root.querySelector(".zone-map").scrollIntoView({block:"center"});};
    if(stage(p)==="ready"){
     const line="Devi Krupa Organic Farms now covers your location in "+p.area+". Please check delivery and ordering availability in My Account. "+new URL("area.html",location.href).href;
     const actions=row.querySelector(".actions");
     for(const [label,href] of [["WhatsApp","https://wa.me/91"+p.phone+"?text="],["SMS","sms:+91"+p.phone+"?body="]]){
      const a=document.createElement("a");a.className="button secondary";a.textContent=label;a.href=href+encodeURIComponent(line);a.target="_blank";a.rel="noopener noreferrer";actions.append(a);
     }
     const b=document.createElement("button");b.type="button";b.className="button";b.textContent="Mark contacted";b.onclick=()=>contacted(p,b);actions.append(b);
    }
    group.append(row);
   }
   list.append(group);
  }
 }
 async function loadPeople(){
  if(listing)return;
  listing=true;find("reload").disabled=true;find("stats").textContent="Checking requests…";find("list").replaceChildren();
  try{
   const next=[];
   for(let i=0;;i+=100){
    const {data,error}=await supabase.from("delivery_waiting").select("*").order("joined_at").order("user_id").range(i,i+99);
    if(error)throw error;next.push(...data);if(data.length<100)break;
   }
   people=next;showPeople();
  }catch(e){people=[];find("stats").textContent=err(e);}
  finally{listing=false;find("reload").disabled=false;}
 }
 if(owner){
  find("search").oninput=showPeople;find("filter").onchange=showPeople;find("reload").onclick=loadPeople;
  void loadPeople();
 }
 await refresh();
 try{
  map=await createMap(root.querySelector(".zone-map"),add);
  if(state){map.route(state.points);draw(true);}
  const resp=await fetch("./assets/mancherial.geojson");
  if(!resp.ok)throw Error();
  district=map.L.geoJSON(await resp.json(),{interactive:false,style:{weight:2,fill:false,color:"#526483",dashArray:"5 5"}}).addTo(map.map);
 }catch{if(state)status("Some map layers could not load. Coordinates still work and the district limit is enforced.",true);}
}
