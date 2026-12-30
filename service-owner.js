import {esc,todayIndia,money,fetchCatalog,readSettings,supabase} from "./farm-core.js";
import {api,area,btn,choose,field,num,form,values,table,metrics,names,printBlock,dateField,report,saveFile} from "./service-ui.js?v=20261230g";
import {workbook} from "./workbook.js?v=20261228c";
import {taxPane,taxAction,matchAction,matchPane} from "./service-tax.js?v=20261230g";
import {studio,studioAction} from "./service-studio.js?v=20261230g";
const root=document.getElementById("tab-services"),$=s=>root.querySelector(s);
const groups={"Business":["daily","reconciliation","compliance","tax","statement","preferences"],"Brand & marketing":["branding","status","qr","labels","survey"],"Customer requests":["season","group","bulk","visit","story"],"People & travel":["attendance","salary","vehicle"]};
const docs=["FSSAI","GST","Trade licence","Shops and Establishments","Organic certification","Udyam / MSME","Trademark","Legal Metrology","Weighing verification","Meat and fish permissions","Lab reports","EPF","ESI","Pollution permissions","Other"];
const offers=["season","group","bulk","visit"],studios=["branding","status","qr","labels"];
let active="daily",state,loadId=0,busy=false;
const note=s=>'<p class="svc-note">'+esc(s)+'</p>';
const labels=(list,id)=>list.find(s=>s.id===id)?.title||id;
function config(f,d){
 if(f==="story")return area("en","Public farm story · English",d.en,'required maxlength="1800"')+area("te","తెలుగు",d.te,'required maxlength="1800"');
 if(f==="survey")return area("questions","One question per line · up to six, 160 characters each",(d.questions||[]).join("\n"),'required maxlength="965"');
 if(offers.includes(f)){
  const tomorrow=new Date(Date.parse(todayIndia())+86400000).toISOString().slice(0,10);
  return field("title",f==="group"?"Apartment or locality":"Offer or visit title","text",d.title?.split(" · ")[0],'required maxlength="120"')+
   field("te","Telugu title","text",d.te,'maxlength="120"')+field("day","Collection or visit date","date",d.day||tomorrow,'required min="'+tomorrow+'"')+
   num("capacity",f==="visit"?"Visitor capacity":"Pack limit",d.capacity,1,1,100000)+
   (f==="visit"?"":choose("pack","Available pack",state.packs.filter(v=>v.ready).map(v=>[v.id,v.title+" · "+money(v.price)]),d.pack)+
   num("min",f==="group"?"Household target":"Minimum packs",d.min||1,1,1)+num("saving","Proposed saving %",d.saving??0,0,"0.01",100));
 }
 return "";
}
function switches(f,r,content){
 return (content?form("configure",content,r.on?"Publish revised version":"Save and enable"):
  r.on?"":btn("Enable "+names[f],"enable"))+
  (r.on?btn("Pause "+names[f],"disable"):"");
}
function requests(f,logs){
 return '<h3>Requests</h3>'+note("Requests do not reserve inventory, issue a bill or collect money. Approval confirms a place on the list only. Recheck stock and terms before accepting a sale.")+
 (logs.map(x=>`<details><summary>${esc(x.day)} · ${esc(x.detail.title)} × ${esc(x.detail.qty)} · ${esc(x.state)}</summary>
 <p>${esc(x.contact)} · ${esc(x.detail.note)} ${x.detail.estimate!=null?esc(money(x.detail.estimate))+" estimate":""}</p>
 ${x.state==="requested"?'<div class="svc-actions">'+["approved","declined"].map(k=>btn(k==="approved"?"Approve request":"Decline","decision",'data-id="'+esc(x.id)+'" data-state="'+k+'"')).join("")+"</div>":""}</details>`).join("")||"<p>No requests yet.</p>");
}
function compliance(logs){
 const list=state.documents;
 const rows=docs.map(k=>{
  const d=logs.find(x=>x.detail.type===k)?.detail,doc=list.find(x=>x.id===d?.document);
  const days=doc?.expiry?Math.round((Date.parse(doc.expiry)-Date.parse(todayIndia()))/86400000):null;
  return [k,d?.applies||"Check",doc?.ref||doc?.title||(d?.document?"Replace archived file":"—"),doc?.issue,doc?.expiry,
    days==null?"Check validity":days<0?"Expired":days<=7?"Urgent · "+days+" days":days<=30?"Renew within 30 days":days<=60?"Renew within 60 days":"On file",d?.note];
 });
 return note("Confirm applicability with your adviser. Use Documents to upload or replace originals and review history. Only the separate approved FSSAI copy and approved product disclosures can appear publicly.")+
 btn("Open private documents","documents")+table(["Registration","Applicability","On file","Issued","Expiry","Review","Notes"],rows)+
 form("record",choose("type","Registration",docs)+choose("applies","Applicability",["Check","Required","Exempt","Not applicable"])+choose("document","Link a current document",list.map(x=>[x.id,x.title+" · "+(x.ref||x.kind)]),"",false)+area("note","Basis or renewal action","","maxlength=300"),"Save review")+note("Before enabling a payment method or opening orders, record the GST review and all applicable licences. A current FSSAI record is required. Registered taxable sales stay locked until GST integration is reviewed. Document any exemption or non-applicability with your adviser.")+btn("Confirm compliance review","attest");
}
function staff(f,logs){
 const vehicle=f==="vehicle",pay=f==="salary",list=vehicle?state.vehicles:state.staff,k=vehicle?"vehicle":"staff";
 const fields=choose(k,vehicle?"Vehicle":"Delivery staff",list.map(x=>[x.id,x.title||x.id.slice(0,8)]))+
  (pay?field("month","Pay month","month",todayIndia().slice(0,7),'required max="'+todayIndia().slice(0,7)+'"'):dateField())+
  (vehicle?num("km","Distance · km")+num("litres","Fuel · L")+num("fuel","Fuel cost · ₹")+num("maintenance","Maintenance · ₹",0):
  pay?num("rate","Hourly rate · ₹","",0.01)+num("adjustment","Adjustment · ₹",0,-1000000):num("hours","Hours worked",0,0,"0.25",24))+
  area("note","Note","","maxlength=250");
 return note("Private operations register. Salary is a calculation only. Record actual costs once in Accounts. Attendance and salary entries are unique per day and month respectively.")+
  (list.length?form("record",fields,pay?"Calculate and record salary":"Record entry"):btn("Set up staff or vehicles","staff"))+
  '<h3>Monthly report</h3>'+form("month",field("month","Month","month",todayIndia().slice(0,7)) +choose("subject","Filter",list.map(x=>[x.id,x.title]),"",false),"Show report")+
  '<div data-month></div>';
}
function monthly(f,month,subject){
 const vehicle=f==="vehicle",pay=f==="salary",list=vehicle?state.vehicles:state.staff,k=vehicle?"vehicle":"staff";
 const logs=state.logs.filter(x=>x.feature===f&&x.day.startsWith(month)&&(!subject||x.detail[k]===subject));
 const sum=k=>logs.reduce((s,x)=>s+Number(x.detail[k]||0),0);
 const heads=vehicle?["Day","Vehicle","Km","Litres","Fuel ₹","Service ₹","Note"]:pay?["Month","Staff","Hours","Rate ₹","Adjustment ₹","Salary ₹","Note"]:["Day","Staff","Hours","Note"];
 const rows=logs.map(({day,detail:d})=>[day,labels(list,d[k]),...(vehicle?[d.km,d.litres,d.fuel,d.maintenance]:pay?[d.hours,d.rate,d.adjustment,d.due]:[d.hours]),d.note]);
 const summary=vehicle?[["Km",sum("km").toFixed(1)],["Litres",sum("litres").toFixed(2)],["Km / litre",sum("litres")?(sum("km")/sum("litres")).toFixed(2):"—"],["Fuel",money(sum("fuel"))],["Service",money(sum("maintenance"))]]:[["Hours",sum("hours")],...(pay?[["Salary",money(sum("due"))]]:[])];
 state.sheet=[[names[f],[heads,...rows]]];$("[data-month]").innerHTML=metrics(summary)+table(heads,rows)+btn("Export Excel","excel");
}
function pane(f){
 const r=state.rules[f],d=r.data,logs=state.logs.filter(x=>x.feature===f);
 const start=f==="branding"?`<h2>Customer app logo</h2><p>${r.on?"Custom logo published":"Original Devi Krupa logo in use"}</p>`:`<h2>${esc(names[f])}</h2><p>${r.on?"Enabled":"Paused"} · revision ${r.rev}</p>`;
 if(f==="tax")return start+taxPane(state);
 if(studios.includes(f))return start+studio(f,state,switches(f,r,""));
 let out=start;
 if(f==="reconciliation")out+=note("Compare invoices with verified collections, pending cash, delivery receipts and refunds. This review cannot collect or confirm a payment.");
 if(offers.includes(f))out+=note("Each publication starts a new intake and closes the previous one. Resolve pending requests first. Only priced, available packs are eligible.");
 if(f==="preferences")out+=note("Customers can choose doorstep, ring bell or call first. The assigned driver sees the instructions saved when the stop was assigned.");
 if(f==="statement")out+=note("Each signed-in customer can view and print their own monthly purchases, savings, verified payments, credits, refunds and outstanding balance.");
 if(f==="story")out+=note("This text becomes public on the homepage. Publish only verified information.");
 out+=switches(f,r,config(f,d));
 if(offers.includes(f))out+=requests(f,logs);
 if(f==="survey")out+='<h3>Private responses</h3>'+table(["Day","Answers · out of 5","Feedback"],logs.map(x=>[x.day,x.detail.questions.map((q,i)=>q+" · "+x.detail.ratings[i]).join(" / "),x.detail.feedback]));
 if(!r.on)return out;
 if(f==="reconciliation")out+=matchPane();
 if(f==="daily")out+=form("summary",dateField(),"View day")+'<div data-result></div>';
 if(f==="compliance")out+=compliance(logs);
 if(["attendance","salary","vehicle"].includes(f))out+=staff(f,logs);
 return out;
}
async function summary(day){
 const el=$("[data-result]"),r=await api("summary",{feature:"daily",day});el.innerHTML=report(r,day,true);
}
function showStatus(msg){const s=$('[role=status]');if(s){s.textContent=msg;if(msg)s.scrollIntoView({block:"nearest"})}}
function render(msg=""){
 const f=active;
 root.innerHTML=`<div class="svc-grid"><nav class="svc-nav" aria-label="Farm services">${Object.entries(groups).map(([label,items])=>'<b>'+label+'</b>'+items.map(k=>`<button type="button" data-action="select" data-feature="${k}" aria-pressed="${f===k}">${esc(names[k])}<small>${k==="branding"?(state.rules[k].on?"Custom":"Original"):(state.rules[k].on?'On':'Off')}</small></button>`).join("")).join("")}</nav>
 <section class="card"><div role="status"></div>${pane(f)}<div class="svc-actions">${btn("Refresh","refresh")}</div><small>India time · Latest 600 register entries. Export and reconcile before closing a period.</small></section></div>`;
 const nav=$(".svc-nav");if(nav.scrollWidth>nav.clientWidth)nav.scrollLeft=$('[aria-pressed=true]').offsetLeft-nav.offsetLeft;
 showStatus(msg);
 if(f==="daily"&&state.rules.daily.on)summary(todayIndia()).catch(e=>showStatus(e.message));
 if($("[data-month]"))monthly(f,todayIndia().slice(0,7));
}
async function action(act,d,b,formEl){
 const f=active,r=state.rules[f];
 const save=(data,enabled=true)=>api("configure",{feature:f,enabled,data,rev:r.rev});
 if(act==="select"){active=b.dataset.feature;render();return}
 if(act==="refresh")return openServices(f);
 if(act==="summary")return summary(d.day);
 if(act==="print")return printBlock($(".svc-report"));
 if(act==="month")return monthly(f,d.month,d.subject);
 if(act==="excel")return saveFile(workbook(state.sheet),f+".xlsx");
 if(["documents","staff"].includes(act))return document.querySelector('[data-tab="'+act+'"]').click();
 if(act==="decision")await api("decision",{id:b.dataset.id,state:b.dataset.state});
 else if(act==="disable")await save(f==="compliance"?{}:r.data,false);
 else if(act==="attest"){
  if(!confirm("Have you checked every applicable registration, documented whether GST applies with your adviser and verified current licences? This records your review only. Payment methods and orders remain unchanged."))return;
  await save({reviewed:"yes"});
 }
 else if(act==="enable")await save(r.data);
 else if(act==="configure"){
  if(f==="survey")d.questions=d.questions.split("\n").map(x=>x.trim()).filter(Boolean);
  await save(d);
 }else if(act==="record"){
  if(f==="salary")d.day=d.month+"-01";
  await api("record",{feature:f,data:d});
 }else if(f==="reconciliation"){
  await matchAction(act,d,state,$,formEl);return;
 }else if(f==="tax"){
  if(!await taxAction(act,d,state,save,$,formEl))return;
 }else if(studios.includes(f)){
  if(!await studioAction(f,act,d,state,save,$,formEl))return;
 }else return;
 await openServices(f,"Saved. "+(f==="tax"?"GST collection remains off.":""));
}
async function interact(act,b,formEl){
 if(busy)return;busy=true;b.disabled=true;showStatus("");
 try{await action(act,formEl?values(formEl):{},b,formEl)}catch(e){showStatus(e.message)}finally{busy=false;b.disabled=false}
}
export async function openServices(f=active,msg=""){
 const id=++loadId;active=names[f]?f:"daily";
 root.innerHTML='<p role="status">Loading private registers…</p>';
 try{
  const [s,c,settings,stock,layout,harvest]=await Promise.all([api("desk"),fetchCatalog(),readSettings(),supabase.rpc("catalogue_stock"),supabase.rpc("shop_layout"),supabase.from("daily_harvest").select("*").eq("id",1).maybeSingle()]);
  if(id!==loadId)return;
  if(!s?.rules?.daily)throw Error("Owner access unavailable.");
  const products=c.products,byId=new Map(products.map(p=>[p.id,p]));
  const packs=c.variants.map(v=>{
   const p=byId.get(v.product_id);
   return {...v,p,title:(p?.name_en||"")+" · "+v.size,ready:!!(p?.active&&p.availability&&v.price>0&&v.available&&stock.data&&
    (stock.data[v.id]??1)>0&&layout.data&&!layout.data.hidden_ids?.includes(p.category_id)&&(!p.requires_preferred_date||c.dates.some(d=>d.product_id===p.id&&d.available_on>=todayIndia())))};
  });
  state={...s,packs,products,settings,harvest:harvest.data};
  root.onsubmit=e=>{e.preventDefault();interact(e.target.dataset.do,e.submitter||e.target.querySelector("button"),e.target)};
  root.onclick=e=>{const b=e.target.closest("button[data-action]");if(b)interact(b.dataset.action,b,b.dataset.form?$("#"+b.dataset.form):null)};
  root.onchange=e=>{if(e.target.name==="icon"){const out=$("[data-output]");out.replaceChildren();delete out.icons}};
  render(msg);
 }catch(e){if(id===loadId)root.textContent=e.message}
}
supabase.auth.onAuthStateChange(event=>{if(event==="SIGNED_OUT"){loadId++;state=null;root.replaceChildren()}});
