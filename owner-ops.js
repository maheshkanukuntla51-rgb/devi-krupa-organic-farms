import {supabase,esc,err,session} from "./farm-core.js";
const labels={monitor:"Check the website about every 10 minutes",logs:"Log issue types for signed-in users",reports:"Allow signed-in users to report a bug",alerts:"Send incidents to Owner alerts",recover:"Retry catalogue reads and local images once",backups:"Keep daily recovery points and allow private exports"};
const issues={loading:"Page loading",missing:"Missing content",payment:"Payment issue",totals:"Incorrect total","sign-in":"Sign-in issue",navigation:"Navigation",other:"Other",asset:"Asset failed",script:"Page error",request:"Request failed",offline:"Offline",probe:"Page unavailable",methods:"No active payment method",stale:"Verified export overdue",archive:"Daily recovery copy failed",receipt:"Missing receipt",deployment:"Deployment check failed"};
const clock=v=>v?new Date(v).toLocaleString("en-IN",{timeZone:"Asia/Kolkata",day:"numeric",month:"short",hour:"numeric",minute:"2-digit"}):"No check yet";
const badge=(label,ok=false)=>`<span class="ops-badge ${ok?"ok":""}">${esc(label)}</span>`;
const button=(label,key)=>`<button type="button" class="button secondary" data-op="${key}">${label}</button>`;
const repo="maheshkanukuntla51-rgb/devi-krupa-organic-farms";
const pages="https://github.com/"+repo+"/actions/workflows/pages.yml";
const sha=x=>esc(x?.slice(0,9)||"Unverified");
function recent(now,at,minutes){
 const age=Date.parse(now)-Date.parse(at);
 return Number.isFinite(age)&&age>=0&&age<=minutes*60000;
}
function recovery(d){
 const latest=d.daily?.latest,scheduled=d.daily?.scheduled===true;
 const enabled=d.rules.backups,active=enabled&&scheduled;
 const valid=active&&recent(d.now,latest?.at,26*60);
 const state=!enabled?"Paused":!scheduled?"Check schedule":!latest?"First copy pending":!valid?"Overdue":"Current";
 const copies=Number(d.daily?.retained||0);
 const files=d.files.filter(f=>f.checked_at).sort((a,b)=>Date.parse(b.created_at)-Date.parse(a.created_at));
 const saved=files[0],fresh=recent(d.now,saved?.created_at,7*24*60);
 return `<section class="card" id="recoveryStatus">
 <div class="ops-heading"><h3>Daily recovery points</h3>${badge(state,valid)}</div>
 <p>${latest?"Last copy "+clock(latest.at)+" IST · "+Number(latest.tables)+" tables · "+Math.ceil(Number(latest.bytes)/1024)+" KiB":"No daily copy recorded."} · ${copies} of 7 retained</p>
 <p>Supabase keeps up to seven successful daily copies in this project. Checks start at 12:35 am IST and retry hourly if needed. An administrator can recover selected records in a separate database.</p>
 <div class="ops-line"><strong>Separate business export</strong>${badge(fresh?"Verified within 7 days":saved?"New export due":"Verification needed",fresh)}</div>
 <p>${saved?"Last verified file created "+clock(saved.created_at)+" IST. ":""}Download and verify a fresh export every week and before major changes. Save the uploaded files separately. Keep all copies private.</p>
 <details><summary>What to do during an outage</summary><ol>
 <li>Pause new orders if necessary. Keep existing payments and deliveries intact.</li>
 <li>Check the hosting and database dashboards from another connection. Record the time and affected page.</li>
 <li>Recover into a private test database first. Compare orders, stock, receipts and access permissions before making any live change.</li>
 <li>Reopen only after the owner has reviewed the results. A website rollback leaves database records unchanged.</li>
 </ol></details></section>`;
}
function panel(d,r){
 const s=d.rules,open=d.cases.filter(x=>x.state!=="resolved"),total=s.target==="preview"?9:10;
 const current=x=>x.ok===true&&!x.pending&&recent(d.now,x.checked,15);
 const healthy=d.checks.filter(current).length;
 const stalled=s.monitor&&!recent(d.now,d.scheduler,3);
 const active=r.history.find(x=>["queued","checking"].includes(x.state));
 return `<section class="card"><div class="ops-heading"><h2>Website health</h2>${button("Refresh","refresh")}</div>
 <div class="ops-metrics"><div>Pages and files<b>${d.checks.length?healthy+" / "+total:"Unchecked"}</b></div><div>Open incidents<b>${open.length}</b></div>
 <div>Unverified payments<b>${Number(d.awaiting)}</b></div><div>Ordering<b>${d.orders?"Open":"Closed"}</b></div></div>
 <p>Target · ${s.target==="netlify"?"devikrupaorganicfarm.netlify.app":s.target==="preview"?"GitHub Pages preview":"devikrupaorganicfarm.in"} · Monitoring ${s.monitor?"on":"off"} · Last scheduler run ${clock(d.scheduler)} IST</p>
 <div class="actions">${button("Check now","check")}${button("Check this browser","diagnose")}${button("Emergency controls","controls")}${button("Website complaints ("+Number(d.problems)+")","support")}</div>
 ${stalled?'<p role="alert">The scheduler has no recent successful run. Check Supabase before relying on these results.</p>':""}
 <p>Checks request public pages without signing in or placing orders. A failed check is retried on the next monitoring cycle. Two consecutive failures open an incident.</p>
 <div class="ops-checks">${d.checks.map(x=>`<div><strong>${esc(x.screen)}</strong> ${badge(x.pending?"Checking":current(x)?"Passed":x.ok?"Outdated":x.code?"Check failed · "+x.code:"No response",current(x))}
 <small>${clock(x.checked)}${x.healed?" · Recovered "+clock(x.healed):""}</small></div>`).join("")}</div>
 <details><summary>Monitoring and recovery settings</summary>
 <form id="ops-settings"><label>Site to check<select name="target"><option value="preview">GitHub Pages preview</option><option value="netlify" ${s.target==="netlify"?"selected":""}>devikrupaorganicfarm.netlify.app · Netlify</option><option value="domain" ${s.target==="domain"?"selected":""}>devikrupaorganicfarm.in · after launch</option></select></label>
 <p>Choose the site serving your customers. Changing sites resets the previous check results and closes its monitoring incidents. Use the GitHub Pages target for managed preview releases.</p>
 <div class="ops-checks">${Object.entries(labels).map(([key,title])=>`<label><input type="checkbox" name="${key}" ${s[key]?"checked":""}>${title}</label>`).join("")}</div>
 <p>Automatic recovery retries eligible public reads once. It never repeats a checkout or a payment. Only page names and issue types are logged. Push also needs device permission under Alerts & routes.</p>
 <button class="button">Save settings</button></form></details></section>
 <section class="card"><h3>Incident log</h3>
 ${d.cases.length?d.cases.map(x=>`<div class="ops-line"><div><strong>${esc(issues[x.code]||x.code)}</strong> · ${esc(x.screen)} · ${esc(x.source)}
 <small>${clock(x.last_at)} IST · ${Number(x.occurrences)} reports · ${esc(x.state)}</small></div>
 <div class="actions" data-case="${esc(x.id)}">${x.state==="open"?button("Investigate","investigating"):""}${x.state!=="resolved"?button("Resolve","resolved"):""}</div></div>`).join(""):"<p>No recorded incidents.</p>"}
 <details><summary>Recovery options</summary><p>For a checkout or payment problem, pause new orders in Emergency controls and check the invoice and payment journal before taking further action. For missing images or outdated files, check this browser and refresh the public offline files. This keeps signed-in sessions and baskets.</p>
 <div class="actions">${button("Refresh offline files","repair")}${button("Business accounts","reports")}${button("Order review","orders")}</div></details></section>
 ${recovery(d)}
 <section class="card"><h3>Recovery exports</h3>
 <p>Download selected business records, then reselect the file to verify it locally. Files include delivery addresses and financial records. Keep them on a trusted encrypted device. No file contents are sent back.</p>
 <p>These exports exclude account credentials, private uploads and several settings. Keep a separate full database and storage backup. The site never restores business data automatically.</p>
 ${s.backups?`<div class="ops-row">${button("Export records","snapshot")}<label>Verify a saved file<input type="file" id="ops-file" accept=".json,application/json"></label></div>`:"<p>Enable recovery exports in settings first.</p>"}
 ${d.files.map(f=>`<div class="ops-line"><span>${clock(f.created_at)} IST · ${f.origin==="operator"?"Operator export":"Owner export"} · ${Object.keys(f.counts).length} tables · ${Number(f.counts.orders)} orders</span>${badge(f.checked_at?"File verified "+clock(f.checked_at):"Awaiting verification",!!f.checked_at)}</div>`).join("")}</section>
 <section class="card"><div class="ops-heading"><h3>Website upgrades</h3>${badge(r.rules.managed?"Approval required":"Standard publishing",r.rules.managed)}</div>
 <p>GitHub Pages preview · Release ${sha(r.rules.live)}</p>
 <div class="actions">${badge(r.preflight?"Monitoring checks passed":"Enable monitoring and exports, then check the preview",r.preflight)}
 ${badge(r.backup?"Verified export within 7 days":"Verify a recent export",r.backup)}</div>
 <p>With approval enabled, new main-branch builds are tested first. Only an approved compatible version can be published. Rollback changes the site code and preserves business records.</p>
 ${button(r.rules.managed?"Use standard publishing":"Require owner approval","managed")}
 ${r.rules.managed&&!active?`<form id="ops-release"><label>Tested upgrade or previous healthy release
 <select name="candidate" required><option value="">Select version</option>${r.history.filter(x=>x.state==="healthy"&&x.sha!==r.rules.live).map(x=>`<option value="rollback-${esc(x.sha)}">Rollback · ${sha(x.sha)} · ${clock(x.completed)}</option>`).join("")}</select></label>
 ${button("Load successful builds","builds")}
 <label>Scheduled date and time in India · optional<input type="datetime-local" name="at"></label>
 <p>Leave blank for the next publishing run. Runs are requested twice an hour and GitHub can delay them. Verify your full backup and compatibility before approval.</p>
 <label><input type="checkbox" required>I checked the build, backup and database compatibility.</label>
 <button class="button">Approve selected release</button></form>`:""}
 ${active&&active.state==="queued"&&new Date(active.planned)>new Date(d.now)?button("Cancel scheduled release","cancel"):""}
 <p><a href="${pages}" target="_blank" rel="noopener noreferrer">Open build and deployment history</a></p>
 ${r.history.map(x=>`<div class="ops-line"><span>${sha(x.sha)} · ${esc(x.kind)} · ${clock(x.planned)} IST</span>${badge(x.state,x.state==="healthy")}</div>`).join("")}</section>`;
}

export async function verifyFile(file,receipt){
 if(!file||file.size>12582912)throw Error("Choose a recovery export up to 12 MB.");
 const bytes=await file.arrayBuffer();
 const doc=JSON.parse(new TextDecoder().decode(bytes));
 if(doc?.format!=="farm-records-v1"||!doc.id||!Array.isArray(doc.records?.orders)||!Array.isArray(doc.records?.order_items))throw Error("Unexpected export format.");
 const ids=new Set(doc.records.orders.map(x=>x.id));
 if(doc.records.order_items.some(x=>!ids.has(x.order_id)))throw Error("An order line has no matching order.");
 const digest=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),b=>b.toString(16).padStart(2,"0")).join("");
 await receipt({id:doc.id,digest});
}
async function diagnose(repair){
 const files=repair?["offline.html","assets/install/icon-192.png","assets/install/icon-512.png","assets/install/icon-maskable-512.png"]:
  ["index.html","farm-core.js","catalog-live.js","checkout.html","account.html","payment.html"];
 const base=new URL("./",import.meta.url),resources=files.map(path=>new URL(path,base).href);
 const results=await Promise.all(resources.map(async url=>{
  const response=await fetch(url,{cache:"reload",credentials:"omit",redirect:"error",signal:AbortSignal.timeout(12000)});
  if(!response.ok||url.endsWith(".png")&&!response.headers.get("content-type")?.startsWith("image/"))throw Error("Could not refresh "+new URL(url).pathname.split("/").pop());
  return response;
 }));
 if(!repair)return "All six public resources loaded in this browser.";
 if(!window.caches)throw Error("Offline storage is unavailable in this browser.");
 const prefix="dko-offline:"+base.pathname+":";
 const names=(await caches.keys()).filter(name=>name.startsWith(prefix));
 if(!names.length)return "No installed offline files on this browser.";
 for(const name of names){
  const cache=await caches.open(name);
  for(const [i,url] of resources.entries())await cache.put(url,results[i].clone());
 }
 await navigator.serviceWorker?.getRegistration().then(reg=>reg?.update());
 return "Offline page and icons refreshed. Finish pending work, then reopen the site.";
}

async function candidates(select,live){
 const api="https://api.github.com/repos/"+repo;
 const get=async path=>{
  const response=await fetch(api+path,{credentials:"omit",signal:AbortSignal.timeout(14000)});
  if(!response.ok)throw Error("Cannot read build history. Check GitHub and try later.");
  return response.json();
 };
 const runs=await get("/actions/workflows/pages.yml/runs?branch=main&event=push&status=success&per_page=25");
 const list=[...new Set(runs.workflow_runs.filter(x=>x.head_branch==="main"&&x.event==="push"&&x.conclusion==="success"&&/^[a-f0-9]{40}$/.test(x.head_sha)).map(x=>x.head_sha))];
 const pos=list.indexOf(live),head=list.slice(0,pos<0?5:Math.min(pos,5));
 const valid=await Promise.all(head.map(async revision=>{
  const info=await get("/compare/"+live+"..."+revision+"?per_page=1");
  if(info.status!=="ahead")return;
  const file=await get("/contents/release-contract.json?ref="+revision);
  if(file.encoding==="base64"&&JSON.parse(atob(file.content)).contract==="farm-v5")return revision;
 }));
 select.querySelectorAll('option[value^="upgrade-"]').forEach(el=>el.remove());
 for(const id of valid.filter(Boolean))select.add(new Option("Upgrade · "+sha(id),"upgrade-"+id));
 return valid.some(Boolean)?"Select a successful newer build to review.":"No newer compatible builds found.";
}
export function startOps(userId){
 const root=document.querySelector("#tab-ops"),tab=document.querySelector('#tabs [data-tab="ops"]');
 root.innerHTML='<p class="ops-message" role="status"></p><div class="ops-content"></div>';
 const message=root.firstElementChild,content=root.lastElementChild;
 let board,releases,busy=false,dirty=false,ended=false,timer;
 const call=async(name,op,d={})=>{
  if(ended)throw Error("Sign in again.");
  const {data,error}=await supabase.rpc(name,{op,d});
  if(error)throw error;
  if(ended||!data)throw Error("Reload Owner Desk.");
  return data;
 };
 const desk=(op,d)=>call("maintenance",op,d);
 const release=(op,d)=>call("owner_releases",op,{revision:releases?.rules.revision,...d});
 async function refresh(){
  const pair=await Promise.all([desk("board"),release("board")]);
  if(ended)return;
  [board,releases]=pair;
  content.innerHTML=panel(board,releases);
  dirty=false;
  clearTimeout(timer);
  if(board.rules.monitor||board.checks.some(x=>x.pending))timer=setTimeout(()=>{
   if(!dirty&&!busy&&!ended&&!root.classList.contains("hide")&&!root.querySelector("details[open],form:focus-within")&&document.visibilityState==="visible")void run("refresh");
  },65000);
 }
 async function run(op,el){
  if(busy||ended)return;
  if(["controls","support","reports","orders"].includes(op)){
   document.querySelector('#tabs [data-tab="'+op+'"]')?.click();return;
  }
  if(dirty&&!["settings","approve","builds","diagnose","repair"].includes(op)&&!confirm("Discard unsaved changes in this tab?"))return;
  busy=true;content.inert=true;message.textContent="Checking…";
  let result="";
  try{
   if(op==="refresh"){await refresh();return;}
   if((await session())?.id!==userId)throw Error("Your session changed. Reopen Owner Desk.");
   if(op==="diagnose"||op==="repair"){result=await diagnose(op==="repair");return;}
   if(op==="builds"){result=await candidates(root.querySelector('[name="candidate"]'),releases.rules.live);return;}
   if(op==="settings"){
    const form=new FormData(el),d={target:form.get("target"),revision:board.rules.revision};
    for(const key of Object.keys(labels))d[key]=form.has(key);
    if(d.target!==board.rules.target&&!confirm("Switch the site being checked? Previous check results will clear and monitoring incidents for the previous site will close."))return;
    await desk("settings",d);result="Settings saved. Open pages use the new controls after a reload.";
   }else if(op==="investigating"||op==="resolved"){
    const item=board.cases.find(x=>x.id===el.closest("[data-case]").dataset.case);
    await desk("case",{id:item.id,revision:item.revision,state:op});result="Incident updated.";
   }else if(op==="check"){
    await desk("check");result="Checks requested. Results usually arrive within a minute.";
   }else if(op==="snapshot"){
    if(!confirm("Download private business records to this trusted device?"))return;
    const data=await desk("snapshot",{confirmed:true});
    const link=document.createElement("a");
    link.href=URL.createObjectURL(new Blob([data.text],{type:"application/json"}));
    link.download="Farm-records-"+data.id+".json";document.body.append(link);link.click();link.remove();
    setTimeout(()=>URL.revokeObjectURL(link.href),60000);
    result="Download requested. Verify the saved copy below.";
   }else if(op==="verify"){
    try{await verifyFile(el.files[0],d=>desk("verify",d));}finally{el.value="";}
    result="Saved file verified against the original export.";
   }else if(op==="managed"){
    const enabled=!releases.rules.managed;
    if(!confirm(enabled?"Require owner approval before publishing upgrades?":"Resume automatic publishing on the next main branch update?"))return;
    await release("managed",{enabled});result="Publishing policy updated.";
   }else if(op==="cancel"){
    if(!confirm("Cancel this scheduled release?"))return;
    await release("cancel",{id:releases.history.find(x=>x.state==="queued").id});result="Schedule cancelled.";
   }else if(op==="approve"){
    const form=new FormData(el),[kind,id]=form.get("candidate").split("-"),when=form.get("at");
    if(!["upgrade","rollback"].includes(kind)||!/^[a-f0-9]{40}$/.test(id))throw Error("Select a build.");
    const at=when?new Date(when+":00+05:30").toISOString():null;
    if(!confirm("Approve "+kind+" to "+sha(id)+" "+(at?clock(at)+" IST":"on the next run")+"?"))return;
    await release(kind,{sha:id,at,confirm:true});result="Approval recorded. Check the release history after publishing.";
   }else return;
   await refresh();
  }catch(e){
   result=(result?result+" ":"")+(e instanceof SyntaxError?"Choose the original JSON export.":err(e));
   if(!board&&!ended)content.innerHTML=button("Try again","refresh");
  }finally{
   busy=false;content.inert=false;message.textContent=result;
   if(result&&!root.classList.contains("hide"))message.scrollIntoView({block:"nearest"});
  }
 }
 tab.addEventListener("click",()=>{if(!dirty)void run("refresh");});
 root.addEventListener("click",e=>{const el=e.target.closest("button[data-op]");if(el)void run(el.dataset.op,el);});
 root.addEventListener("submit",e=>{e.preventDefault();void run(e.target.id==="ops-settings"?"settings":"approve",e.target);});
 root.addEventListener("change",e=>{
  if(e.target.id==="ops-file"){if(e.target.files.length)void run("verify",e.target);}
  else if(e.target.form)dirty=true;
 });
 supabase.auth.onAuthStateChange?.((event,current)=>{
  if(event==="SIGNED_OUT"||(current?.user?.id&&current.user.id!==userId)){
   ended=true;clearTimeout(timer);board=releases=null;root.replaceChildren();
  }
 });
 if(tab.classList.contains("active"))void run("refresh");
}
