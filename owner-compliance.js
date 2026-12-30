import {esc,supabase,readableDate} from "./farm-core.js";
import {documentStatus} from "./document-rules.js?v=20261230a";
import {api,area,btn,choose,values} from "./service-ui.js?v=20261230g";

const categories=["FSSAI","GST","Trade licence","Shops and Establishments","Organic certification","Udyam / MSME","Trademark","Legal Metrology","Weighing verification","Meat and fish permissions","Lab reports","EPF","ESI","Pollution permissions","Other"];
const options=["Check","Required","Exempt","Not applicable"];
const suitable=(doc,type)=>doc.kind!=="farm_photo"&&(type!=="FSSAI"||doc.kind==="fssai")&&(type!=="Organic certification"||doc.kind==="organic");
const fileName=d=>[d.title,d.ref].filter(Boolean).join(" · ")||d.kind;
const validity=(d,day)=>documentStatus({expires_on:d.expiry,kind:d.kind},day);
const canConfirm=r=>r.fssai===true&&r.gst==="documented"&&r.unresolved===0;
const control=(label,key,extra="")=>'<button type="button" class="button secondary" data-cr="'+key+'" '+extra+'>'+esc(label)+'</button>';
const statusLine=(title,text,ok)=>'<div class="cr-check '+(ok?"cr-good":"")+'"><b>'+esc(title)+'</b><p>'+esc(text)+'</p></div>';

function assessment(type,entry,doc,day){
 if(!entry)return {label:"Not reviewed",note:"Check applicability with your adviser."};
 const choice=entry.applies,needed=choice==="Required";
 if(choice==="Check")return {label:"Needs review",note:"Decide whether this registration applies."};
 if(type==="GST"){
  if(needed)return {label:"Taxable sales locked",note:"GST marked required. Keep sales closed until taxable checkout is supported."};
  if(!entry.note?.trim())return {label:"Basis missing",note:"Record why the GST decision applies."};
 }
 if(!needed)return {label:choice,note:"Decision recorded.",ok:true};
 if(!doc)return {label:entry.document?"File archived or missing":"File needed",note:"Link a current document."};
 if(!suitable(doc,type))return {label:"Wrong document",note:"Link a matching certificate."};
 if(doc.issue&&doc.issue>day)return {label:"Not yet valid",note:"Issued from "+readableDate(doc.issue)+"."};
 if(type==="FSSAI"&&(!doc.issue||!doc.expiry))return {label:"Dates missing",note:"Issue and expiry dates are needed for FSSAI."};
 const validityNow=validity(doc,day);
 return {label:doc.expiry&&doc.expiry<day?"Expired":"On file",note:validityNow.label,
  ok:!!doc.expiry&&validityNow.tone==="good"};
}

function checklist(data){
 const r=data.review,day=data.day;
 const licence=data.documents.filter(d=>d.kind==="fssai"&&d.issue&&d.expiry&&d.issue<=day&&d.expiry>=day)
  .sort((a,b)=>b.expiry.localeCompare(a.expiry))[0];
 const licenceText=r.fssai&&licence?"Dated file on record through "+readableDate(licence.expiry)+". "+validity(licence,day).label+".":
  "Add a current FSSAI certificate with its issue and expiry dates in Documents.";
 const taxText=r.gst==="required"?"GST is marked required. Taxable checkout is unavailable. Keep sales closed.":
  r.gst==="documented"?"The basis for the GST decision is recorded. GST collection stays off.":
  "Check applicability with your adviser and record the decision and its basis.";
 const other=r.unresolved===1?"1 saved item needs attention.":r.unresolved+" saved items need attention.";
 const items=Array.from(new Set([...categories,...data.entries.map(e=>e.type)]));
 const rows=items.map((type,index)=>{
  const entry=data.entries.find(e=>e.type===type),doc=data.documents.find(d=>d.id===entry?.document);
  const a=assessment(type,entry,doc,day);
  return '<article class="cr-item"><div><h4>'+esc(type)+'</h4><b class="'+(a.ok?"cr-clear":"cr-attention")+'">'+esc(a.label)+'</b>'+
    (entry?'<span> · '+(entry.applies===a.label?'':esc(entry.applies)+' · ')+esc(entry.day)+'</span>':"")+
    '<p>'+esc(a.note)+'</p>'+(doc?'<p>'+esc(fileName(doc))+' · '+esc(doc.issue||"No issue date")+' – '+esc(doc.expiry||"No expiry date")+'</p>':"")+
    (entry?.note?'<p class="cr-notes">'+esc(entry.note)+'</p>':"")+'</div>'+
    (data.enabled?control(entry?"Edit":"Review","edit",'data-index="'+index+'" aria-label="'+esc((entry?"Edit ":"Review ")+type)+'"'):"")+'</article>';
 });
 const explanation=r.ready?"Review recorded. Verify each licence with the issuing authority. Payment methods and ordering have separate controls.":
  !data.enabled?"The register is paused. You can read the checklist and open Documents. Enable the register to save a decision.":
  !canConfirm(r)?"Resolve the highlighted launch checks before confirming. You can save unfinished reviews and return later.":
  "Review every applicable requirement before confirming. Unreviewed items have no recorded decision.";
 return {items,html:'<div class="cr-heading"><strong>'+(data.enabled?"Register enabled":"Read only · Register paused")+'</strong><span>'+esc(readableDate(day))+' · IST</span></div>'+
  '<div class="cr-grid">'+statusLine("FSSAI certificate",licenceText,r.fssai)+statusLine("GST applicability",taxText,r.gst==="documented")+
  statusLine("Saved decisions",r.unresolved?other:data.entries.length?"No unresolved saved entries. Review anything that applies to your business.":"No decisions saved yet. Review the items that apply to your business.",data.entries.length>0&&r.unresolved===0)+
  statusLine("Owner confirmation",r.confirmed?"Recorded for the latest register entries.":"Confirmation pending.",r.confirmed)+'</div>'+
  '<p>'+esc(explanation)+'</p><div class="svc-actions">'+btn("Open private documents","documents")+
  (data.enabled?control("Pause register","pause"):control("Enable compliance register","enable"))+
  (data.enabled?control("Confirm compliance review","confirm",!canConfirm(r)||r.confirmed?"disabled":""):"")+
  control("Payment settings","payments")+'</div>'+
  '<p class="svc-note">This checklist records your decisions. It cannot verify legal compliance, publish a file, enable payments or open orders.</p>'+
  '<div data-cr-edit hidden></div><h3>Registration decisions</h3>'+rows.slice(0,2).join("")+
  '<details class="cr-others" '+(r.unresolved?"open":"")+'><summary>Other registrations and permissions ('+(items.length-2)+')</summary>'+rows.slice(2).join("")+'</details>'};
}

async function request(action,version=null,entry=null){
 const {data,error}=await supabase.rpc("owner_compliance_register",{p_action:action,p_expected:version,p_entry:entry});
 if(error)throw Error(error.code==="P0001"?error.message:"Could not verify the register. Refresh before retrying.");
 return data;
}
function valid(data){
 const r=data?.review;
 return typeof data?.enabled==="boolean"&&Number.isInteger(data.revision)&&typeof data.version==="string"&&data.version&&
  /^\d{4}-\d{2}-\d{2}$/.test(data.day)&&Array.isArray(data.entries)&&Array.isArray(data.documents)&&
  data.entries.every(e=>e&&typeof e.type==="string"&&options.includes(e.applies))&&
  data.documents.every(d=>d&&typeof d.id==="string"&&typeof d.kind==="string")&&
  typeof r?.ready==="boolean"&&typeof r?.confirmed==="boolean"&&typeof r?.fssai==="boolean"&&
  ["pending","required","documented"].includes(r.gst)&&Number.isInteger(r.unresolved)&&r.unresolved>=0;
}

export async function mountCompliance(panel){
 let data,items,busy=false,editing=null,disabled=false;
 const status=panel.querySelector("[data-cr-status]"),body=panel.querySelector("[data-cr-body]");
 function say(text){status.textContent=text;if(text)status.scrollIntoView({block:"nearest"});}
 function edit(type){
  const box=body.querySelector("[data-cr-edit]");
  if(!type){editing=null;box.hidden=true;box.replaceChildren();return;}
  const entry=data.entries.find(e=>e.type===type),files=data.documents.filter(d=>suitable(d,type));
  const missing=entry?.document&&!files.some(d=>d.id===entry.document);
  editing=type;box.hidden=false;
  box.innerHTML='<h3>'+esc(type)+'</h3>'+(missing?'<p>Previously linked evidence is unavailable. Choose a replacement or save as an unfinished review.</p>':"")+
   '<form data-cr-form><div class="svc-fields">'+choose("applies","Applicability",options,entry?.applies||"Check")+
   choose("document","Private document",files.map(d=>[d.id,fileName(d)+" · "+validity(d,data.day).label]),entry?.document,false)+
   area("note","Basis or renewal action",entry?.note||"",'maxlength="300"')+'</div>'+
   (type==="GST"?'<p>Record the basis for an exemption or non-applicability. If GST is required, taxable sales stay locked.</p>':"")+
   '<div class="svc-actions">'+btn("Save review")+control("Cancel","cancel")+'</div></form>';
  const form=box.querySelector("form");
  const changed=()=>{form.elements.note.required=type==="GST"&&["Exempt","Not applicable"].includes(form.elements.applies.value);};
  form.elements.applies.onchange=changed;changed();
  box.scrollIntoView({block:"nearest"});form.elements.applies.focus({preventScroll:true});
 }
 async function read(message=""){
  body.replaceChildren();editing=null;status.textContent="Checking saved decisions and private documents…";
  const result=await request("read");
  if(!panel.isConnected)return;
  if(!valid(result))throw Error("Register unavailable. Refresh to try again.");
  data=result;
  const rendered=checklist(data);items=rendered.items;body.innerHTML=rendered.html;
  const badge=document.querySelector('#tab-services [data-feature="compliance"] small');
  if(badge)badge.textContent=data.enabled?"On":"Off";
  say(message);
 }
 async function apply(action,form){
  if(!data||busy||disabled)return;
  if(action==="payments"){document.querySelector('[data-tab="payments"]').click();return;}
  if(action==="cancel"){edit(null);say("");return;}
  if(action==="edit"){
   const type=items[Number(form.dataset.index)];
   if(!type||!data.enabled)return;
   if(editing&&!confirm("Discard the open changes and review "+type+"?"))return;
   say("");edit(type);return;
  }
  if(editing&&action!=="record"){say("Save or cancel the open review first.");return;}
  if(action==="confirm"&&(!data.enabled||!canConfirm(data.review)||data.review.confirmed||
     !confirm("Have you verified current licences and reviewed all applicable registrations and GST with your adviser? This records your review only. Orders and payments stay unchanged.")))return;
  if(action==="pause"&&!confirm("Pause the register and clear its confirmation? Recorded decisions stay on file."))return;
  if(action==="record"&&(!editing||!data.enabled||!form))return;
  const entry=action==="record"?{...values(form),type:editing}:null;
  if(entry?.type==="GST"&&["Exempt","Not applicable"].includes(entry.applies)&&!entry.note){say("Enter the basis for this GST decision.");return;}
  busy=true;body.inert=true;status.textContent="Saving…";
  try{
   if(action==="enable"||action==="pause"){
    await api("configure",{feature:"compliance",enabled:action==="enable",data:{},rev:data.revision});
   }else if(action==="record"||action==="confirm"){
    if(await request(action,data.version,entry)!==true)throw Error("Could not confirm the change. Refresh and check the saved record.");
   }else return;
   if(panel.isConnected)await read("Saved. Ordering, payment methods and GST collection are unchanged.");
  }catch(e){
   if(!panel.isConnected)return;
   disabled=true;
   body.querySelectorAll("button[data-cr],button[type=submit]").forEach(b=>b.disabled=true);
   say(e.message+" Refresh the register before retrying.");
  }finally{busy=false;body.inert=false;}
 }
 panel.onclick=e=>{const b=e.target.closest("button[data-cr]");if(b){e.stopPropagation();void apply(b.dataset.cr,b);}};
 panel.onsubmit=e=>{e.preventDefault();e.stopPropagation();void apply("record",e.target);};
 try{await read();}catch{if(panel.isConnected)say("Could not load the private register. Refresh to try again.");}
}
