import {supabase,err,esc,todayIndia,readableDate,setBusy} from "./farm-core.js";
import {documentBucket,documentKinds,documentStatus,canPublish,publicCertificate,inspectDocument,saveDocumentBlob} from "./document-rules.js?v=20261229a";
const el=id=>document.getElementById(id);
const val=id=>el(id).value.trim();
const fmt=d=>d?readableDate(d):"Not recorded";
let records=[],pub=null,events=[],busy=false,ready=false,replace=null,uploadAttempt=null,copyAttempt=null,privateUrl=null,selectedUrl=null,copyUrl=null,epoch=0;
function state(id,text,failed=false){const n=el(id);n.textContent=text;n.className=failed?"error":"muted sm";}
function statusTag(d){const s=documentStatus(d,todayIndia());return '<span class="doc-tag '+s.tone+'">'+esc(s.label)+'</span>';}
async function all(query){const rows=[];for(let i=0;;i+=200){const {data,error}=await query().range(i,i+199);if(error)throw error;rows.push(...(data||[]));if((data||[]).length<200)return rows;}}
async function rpc(name,args){const r=await supabase.rpc(name,args);if(r.error)throw r.error;return r.data;}
function lock(on){
 busy=on;el("documentFields").disabled=on||!ready;el("publicationFields").disabled=on||!ready;
 el("documentRefresh").disabled=on;el("docRecords").inert=on;el("docSearch").disabled=on;el("docFilter").disabled=on;
 if(!on&&ready)formMode();
}
function updateAlert(rows){
 const active=rows.filter(d=>!d.archived_at),fssai=active.filter(d=>d.kind==="fssai");
 const needs=active.filter(d=>["warn","danger"].includes(documentStatus(d,todayIndia()).tone));
 const box=el("documentAlert"),n=el("documentAlertText");
 if(!fssai.length)n.textContent="No FSSAI certificate on file. Add the actual certificate when available.";
 else if(needs.length)n.textContent=needs.length+" active business document"+(needs.length===1?" needs":"s need")+" attention. Review expiry and renewal dates.";
 else n.textContent="Business documents: no recorded renewals due within 60 days.";
 box.classList.remove("hide");
}
export async function refreshDocumentAlert(){
 try{const rows=await all(()=>supabase.from("business_documents").select("id,kind,expires_on,archived_at").is("archived_at",null).order("id"));updateAlert(rows);}
 catch{el("documentAlert").classList.add("hide");} // An old schema must not block the rest of the Owner Desk.
}
function clearPrivatePreview(){
 epoch++;if(privateUrl)URL.revokeObjectURL(privateUrl);privateUrl=null;
 el("privateDocImage").removeAttribute("src");el("privateDocPreview").classList.add("hide");
}
function filePreview(input,image,kind){
 let url=kind==="copy"?copyUrl:selectedUrl;if(url)URL.revokeObjectURL(url);
 image.removeAttribute("src");image.classList.add("hide");
 const file=input.files?.[0];
 if(file&&["image/jpeg","image/png","image/webp"].includes(file.type)&&file.size<=10*1024*1024){
  url=URL.createObjectURL(file);image.src=url;image.classList.remove("hide");
 }else url=null;
 if(kind==="copy")copyUrl=url;else selectedUrl=url;
}
function formMode(){
 const fssai=val("docKind")==="fssai",organic=val("docKind")==="organic";
 el("docExpires").required=el("docIssued").required=organic;
 el("docReference").required=fssai||organic;el("docReference").pattern=fssai?"[0-9]{14}":".*";
 el("docReferenceLabel").textContent=fssai?"FSSAI licence/registration number (14 digits)":organic?"Organic certificate reference":"Reference number (optional)";
 el("docKind").disabled=!!replace||busy||!ready;
 el("docReplacement").classList.toggle("hide",!replace);el("docSave").textContent=replace?"Save renewed / replacement version":"Save private document";
}
function resetDocument(){
 replace=null;uploadAttempt=null;el("documentForm").reset();filePreview(el("docFile"),el("docSelectedImage"),"original");formMode();
}
function startReplacement(d){
 resetDocument();replace=d;el("docKind").value=d.kind;el("docTitle").value=d.title;el("docReference").value=d.reference_number||"";
 el("docNotes").value=d.notes||"";el("docReplacementText").textContent="Replacing "+d.title+". The old version is retained in history; any public display of it will be hidden.";
 formMode();el("documentForm").scrollIntoView({behavior:"smooth",block:"start"});el("docTitle").focus();
}
function render(){
 const filter=val("docFilter"),search=val("docSearch").toLowerCase();
 const list=records.filter(d=>(filter==="all"||filter==="archived"&&!!d.archived_at||filter==="active"&&!d.archived_at||filter==="attention"&&!d.archived_at&&["warn","danger"].includes(documentStatus(d,todayIndia()).tone))&&
  [d.title,d.reference_number,documentKinds[d.kind]].some(x=>String(x||"").toLowerCase().includes(search)));
 const active=records.filter(d=>!d.archived_at);
 el("docStats").innerHTML=[["Active documents",active.length],["Renewal attention",active.filter(d=>["warn","danger"].includes(documentStatus(d,todayIndia()).tone)).length],["Archived versions",records.length-active.length]].map(([k,v])=>'<div class="stat"><span>'+esc(k)+'</span><b>'+v+'</b></div>').join("");
 el("docRecords").innerHTML=list.map(d=>'<article class="doc-record"><div class="doc-record-head"><div><span class="muted sm">'+esc(documentKinds[d.kind]||"Document")+'</span><h3>'+esc(d.title)+'</h3></div>'+statusTag(d)+'</div>'+
  '<dl class="doc-details"><div><dt>Reference</dt><dd>'+esc(d.reference_number||"—")+'</dd></div><div><dt>Issued</dt><dd>'+esc(fmt(d.issued_on))+'</dd></div><div><dt>Expires</dt><dd>'+esc(fmt(d.expires_on))+'</dd></div></dl>'+
  (d.notes?'<p class="muted sm doc-note">'+esc(d.notes)+'</p>':"")+
  (d.supersedes_id?'<p class="muted sm">Renewed version · previous document kept in archive</p>':"")+
  '<div class="actions"><button type="button" class="button secondary" data-doc-download="'+esc(d.id)+'">Download</button>'+
  (d.extension!=="pdf"?'<button type="button" class="button secondary" data-doc-preview="'+esc(d.id)+'">View image</button>':"")+
  (!d.archived_at?'<button type="button" class="button secondary" data-doc-replace="'+esc(d.id)+'">Renew / replace</button><button type="button" class="button secondary" data-doc-archive="'+esc(d.id)+'">Archive</button>':"")+'</div></article>').join("")||'<p class="muted">No documents match this view.</p>';
 el("docEvents").innerHTML=events.map(e=>'<div class="item"><span><b>'+esc(({registered:"Document saved",replaced:"Replacement saved",archived:"Version archived",published:"FSSAI published",hidden:"FSSAI hidden"})[e.action]||e.action)+'</b><br>'+esc(records.find(d=>d.id===e.document_id)?.title||"Document")+'</span><span class="muted sm">'+esc(new Date(e.occurred_at).toLocaleString("en-IN",{timeZone:"Asia/Kolkata"}))+'</span></div>').join("")||'<p class="muted">No changes recorded.</p>';
 updateAlert(records);
}
function renderPublication(){
 const today=todayIndia(),certificate=publicCertificate(pub,today),valid=records.filter(d=>canPublish(d,today)),pick=val("publicationDocument");
 el("publicationDocument").replaceChildren(new Option("Select an eligible FSSAI certificate",""),...valid.map(d=>new Option(d.title+" · "+d.reference_number+" · until "+d.expires_on,d.id)));
 if(valid.some(d=>d.id===pick))el("publicationDocument").value=pick;
 else if(valid.some(d=>d.id===pub?.document_id))el("publicationDocument").value=pub.document_id;
 el("publicationCurrent").textContent=certificate?"Public display enabled · "+certificate.number+" · through "+fmt(certificate.expires)+(certificate.copy?" · includes a reviewed copy":" · details only"):
  !pub?"Publication status unavailable. Refresh before making changes.":pub.visible?"Hidden automatically: recorded validity ended or has not started.":"Public display is off.";
 el("publicationHide").disabled=busy||!ready||!pub?.visible;
 el("publicationSave").disabled=busy||!ready||!valid.length;
 el("publicationOldCopy").classList.toggle("hide",!certificate?.copy);
}
export async function refreshDocuments(){
 if(busy)return;ready=false;clearPrivatePreview();lock(true);state("docStatus","Loading private document records…");state("publicationStatus","Checking publication…");
 try{
  const [docs,pubRes,logRes]=await Promise.all([
   all(()=>supabase.from("business_documents").select("*").order("created_at",{ascending:false}).order("id")),
   supabase.from("fssai_publication").select("*").eq("id",1).maybeSingle(),
   supabase.from("business_document_events").select("id,document_id,action,occurred_at").order("id",{ascending:false}).limit(25)]);
  if(pubRes.error)throw pubRes.error;if(logRes.error)throw logRes.error;if(!pubRes.data?.revision)throw Error("Document database upgrade is not available.");
  records=docs;pub=pubRes.data;events=logRes.data||[];ready=true;render();state("docStatus","Private records loaded.");state("publicationStatus","Saved publication status loaded.");
 }catch(e){records=[];events=[];pub=null;el("docStats").replaceChildren();el("docRecords").replaceChildren();el("docEvents").replaceChildren();el("publicationCurrent").textContent="Publication could not be checked.";state("docStatus",err(e),true);state("publicationStatus","Unable to check saved publication. Refresh before changing it.",true);}
 finally{lock(false);renderPublication();void loadOrigins();}
}
async function upload(path,file,mime){
 const {error}=await supabase.storage.from(documentBucket).upload(path,file,{contentType:mime,cacheControl:"0",upsert:false});
 if(error)throw error;
}
function sameAttempt(attempt,file,fingerprint){return attempt&&attempt.file===file&&attempt.fingerprint===fingerprint;}
async function save(e){
 e.preventDefault();if(!ready||busy)return;
 const file=el("docFile").files?.[0],kind=val("docKind"),title=val("docTitle"),reference=val("docReference"),issued=val("docIssued")||null,expires=val("docExpires")||null,notes=val("docNotes");
 if(!title||kind==="organic"&&(!reference||!issued||!expires)||kind==="fssai"&&!/^\d{14}$/.test(reference)||issued&&expires&&expires<issued){state("docStatus","Check the title, certificate number and date order.",true);return;}
 if(replace&&!confirm("Save a replacement and archive the previous version? Any public display of the previous certificate will be hidden."))return;
 lock(true);state("docStatus","Checking file…");
 let success=false;
 try{
  const {ext,mime}=await inspectDocument(file);
  const args={p_kind:kind,p_title:title,p_reference:reference||null,p_issued:issued,p_expires:expires,p_notes:notes,p_extension:ext,p_supersedes:replace?.id||null};
  const fingerprint=JSON.stringify(args);
  if(!sameAttempt(uploadAttempt,file,fingerprint))uploadAttempt={id:crypto.randomUUID(),file,fingerprint,uploaded:false};
  const a=uploadAttempt,path="private/"+a.id+"."+ext;
  let uploadError=null;
  if(!a.uploaded){state("docStatus","Uploading to private storage…");try{await upload(path,file,mime);a.uploaded=true;}catch(e){uploadError=e;}}
  state("docStatus","Confirming saved record…");
  // If the upload response was lost, the database can still confirm the immutable uploaded object.
  try{await rpc("register_business_document",{p_id:a.id,...args});}catch(e){throw Error((uploadError?err(uploadError)+". ":"")+err(e));}
  success=true;resetDocument();
 }catch(e){state("docStatus",err(e)+" Retry with the same file and details, or refresh to check if it was saved.",true);}
 finally{lock(false);}
 if(success){await refreshDocuments();if(ready)state("docStatus","Private document saved and confirmed.");}
}
async function archive(d){
 if(!ready||busy||!confirm("Archive "+d.title+"? The original file and history remain available to you. A public display of this version will be hidden."))return;
 lock(true);let ok=false;try{await rpc("archive_business_document",{p_id:d.id});ok=true;if(replace?.id===d.id)resetDocument();}
 catch(e){state("docStatus",err(e)+" Refresh to check saved status.",true);}finally{lock(false);}
 if(ok){await refreshDocuments();if(ready)state("docStatus","Document archived. Original retained.");}
}
async function download(path,filename,preview=false){
 if(!ready||busy)return;
 const ticket=++epoch;lock(true);state("docStatus",preview?"Loading private image…":"Preparing download…");
 try{
  const {data,error}=await supabase.storage.from(documentBucket).download(path);
  if(error)throw error;const {ext,mime}=await inspectDocument(data);
  if(ticket!==epoch||el("dashboard").classList.contains("hide"))return;
  const blob=data.slice(0,data.size,mime);
  if(preview&&ext!=="pdf"){
   if(privateUrl)URL.revokeObjectURL(privateUrl);privateUrl=URL.createObjectURL(blob);
   el("privateDocImage").src=privateUrl;el("privateDocTitle").textContent=filename;el("privateDocPreview").classList.remove("hide");el("privateDocPreview").scrollIntoView({behavior:"smooth",block:"start"});
  }else saveDocumentBlob(blob,filename+"."+ext);
  state("docStatus",preview?"Private image loaded.":"Download prepared.");
 }catch(e){state("docStatus",err(e),true);}finally{lock(false);}
}
async function publish(e){
 e.preventDefault();if(!ready||busy)return;
 const doc=records.find(d=>d.id===val("publicationDocument")),file=el("publicationCopy").files?.[0];
 if(!canPublish(doc,todayIndia())||!el("publicationConfirm").checked){state("publicationStatus","Select an eligible certificate and confirm the public details.",true);return;}
 if(!confirm("Publish the recorded FSSAI number and dates"+(file?" and this separately selected review copy":" (no file)")+" for everyone to see? Do not publish private addresses, personal identifiers or other sensitive information. Public copies can be saved by visitors."))return;
 lock(true);let ok=false;
 try{
  let path=null,uploadError=null;
  if(file){
   const {ext,mime}=await inspectDocument(file),fingerprint=doc.id;
   if(!sameAttempt(copyAttempt,file,fingerprint))copyAttempt={file,fingerprint,path:"certificate-copy/"+doc.id+"/"+crypto.randomUUID()+"."+ext,uploaded:false};
   path=copyAttempt.path;
   if(!copyAttempt.uploaded){state("publicationStatus","Uploading reviewed copy privately…");try{await upload(path,file,mime);copyAttempt.uploaded=true;}catch(e){uploadError=e;}}
  }
  state("publicationStatus","Confirming publication…");
  try{await rpc("set_fssai_publication",{p_document:doc.id,p_visible:true,p_copy_path:path,p_revision:pub.revision});}catch(e){throw Error((uploadError?err(uploadError)+". ":"")+err(e));}
  ok=true;copyAttempt=null;el("publicationForm").reset();filePreview(el("publicationCopy"),el("publicationSelectedImage"),"copy");
 }catch(e){state("publicationStatus",err(e)+" No new public visibility is assumed. Refresh to confirm before retrying.",true);pub=null;ready=false;}
 finally{lock(false);renderPublication();}
 if(ok){await refreshDocuments();if(ready)state("publicationStatus","Publication saved and confirmed.");}
}
async function hide(){
 if(!ready||busy||!pub?.visible||!confirm("Hide the FSSAI details and public copy? Visitors will no longer be able to start a new download. Copies already saved by visitors cannot be recalled."))return;
 lock(true);let ok=false;
 try{await rpc("set_fssai_publication",{p_document:null,p_visible:false,p_copy_path:null,p_revision:pub.revision});ok=true;}
 catch(e){ready=false;pub=null;state("publicationStatus",err(e)+" Refresh to verify the saved status.",true);}
 finally{lock(false);renderPublication();}
 if(ok){await refreshDocuments();if(ready)state("publicationStatus","Public display hidden.");}
}
export function initDocuments(){
 el("originForm").onsubmit=saveOrigin;
 el("originProduct").onchange=selectOrigin;
 el("originKind").onchange=proofMode;
 el("documentAlertOpen").onclick=()=>document.querySelector('[data-tab="documents"]').click();
 el("documentRefresh").onclick=refreshDocuments;el("documentForm").onsubmit=save;el("docCancelReplacement").onclick=resetDocument;
 el("docKind").onchange=formMode;el("docSearch").oninput=render;el("docFilter").onchange=render;
 el("docFile").onchange=()=>{uploadAttempt=null;filePreview(el("docFile"),el("docSelectedImage"),"original");};
 el("publicationCopy").onchange=()=>{copyAttempt=null;el("publicationConfirm").checked=false;filePreview(el("publicationCopy"),el("publicationSelectedImage"),"copy");};
 el("publicationDocument").onchange=()=>{el("publicationConfirm").checked=false;el("publicationCopy").value="";copyAttempt=null;filePreview(el("publicationCopy"),el("publicationSelectedImage"),"copy");};
 el("publicationForm").onsubmit=publish;el("publicationHide").onclick=hide;
 el("publicationOldCopy").onclick=()=>{if(pub?.copy_path)void download(pub.copy_path,"Published-FSSAI-copy");};
 el("privateDocClose").onclick=clearPrivatePreview;
 el("docRecords").onclick=e=>{
  const b=e.target.closest("button");if(!b||busy||!ready)return;
  const id=b.dataset.docDownload||b.dataset.docPreview||b.dataset.docReplace||b.dataset.docArchive,d=records.find(x=>x.id===id);
  if(!d)return;
  if(b.dataset.docReplace)startReplacement(d);else if(b.dataset.docArchive)void archive(d);else void download(d.object_path,d.title,!!b.dataset.docPreview);
 };
 window.addEventListener("pagehide",()=>{clearPrivatePreview();if(selectedUrl)URL.revokeObjectURL(selectedUrl);if(copyUrl)URL.revokeObjectURL(copyUrl);});
 supabase.auth.onAuthStateChange(event=>{if(event==="SIGNED_OUT"){ready=false;records=[];pub=null;clearPrivatePreview();resetDocument();el("publicationForm").reset();filePreview(el("publicationCopy"),el("publicationSelectedImage"),"copy");el("docRecords").replaceChildren();}});
}

let origins=[],originEpoch=0;
function proofMode(){
 const on=val("originKind")==="organic";
 el("originProof").classList.toggle("hide",!on);el("originCertificate").required=on;
}
function selectOrigin(){
 const selection=origins.find(x=>x.product_id===val("originProduct"));
 el("originKind").value=selection?.classification||"none";
 el("originCertificate").value=selection?.certificate_id||"";
 proofMode();
 const missing=selection?.classification==="organic"&&!val("originCertificate");
 state("originStatus",missing?"The linked certificate is no longer current. This label is hidden. Select an eligible certificate or remove the label.":"Choose a label or select No label to remove it.",missing);
}
async function loadOrigins(){
 const batch=++originEpoch;
 el("originFields").disabled=true;
 if(!ready)return;
 const product=val("originProduct"),today=todayIndia();
 try{
  const [items,labels]=await Promise.all([
   all(()=>supabase.from("products").select("id,name_en").order("name_en").order("id")),
   all(()=>supabase.from("product_origin_labels").select("product_id,classification,certificate_id,revision").order("product_id"))
  ]);
  if(batch!==originEpoch)return;
  origins=labels;
  const certs=records.filter(d=>d.kind==="organic"&&!d.archived_at&&d.issued_on&&d.issued_on<=today&&d.expires_on>=today);
  el("originProduct").replaceChildren(new Option("Choose a product",""),...items.map(p=>new Option(p.name_en,p.id)));
  el("originProduct").value=product;
  el("originCertificate").replaceChildren(new Option(certs.length?"Choose a certificate":"Upload a current organic certificate first",""),...certs.map(d=>new Option(d.title+" · "+d.reference_number+" · expires "+d.expires_on,d.id)));
  selectOrigin();el("originFields").disabled=false;
 }catch{if(batch===originEpoch)state("originStatus","Product labels unavailable. Refresh documents to retry.",true);}
}
async function saveOrigin(e){
 e.preventDefault();
 const product_id=val("originProduct"),classification=val("originKind");
 if(!ready||busy||!product_id||el("originFields").disabled)return;
 const previous=origins.find(x=>x.product_id===product_id),certificate_id=classification==="organic"?val("originCertificate"):null;
 if(classification==="organic"&&(!certificate_id||!confirm("Have you verified that this certificate covers the selected product? The label and expiry will be public.")))return;
 const batch=originEpoch,patch={classification,certificate_id};
 el("originFields").disabled=true;
 try{
  const table=supabase.from("product_origin_labels");
  const request=previous?table.update(patch).eq("product_id",product_id).eq("revision",previous.revision):table.insert({product_id,...patch});
  const {data,error}=await request.select("product_id,classification,certificate_id,revision").maybeSingle();
  if(batch!==originEpoch)return;
  if(error||!data)throw Error("Unable to save. Check certificate dates and refresh documents before trying again.");
  origins=origins.filter(x=>x.product_id!==product_id).concat(data);
  state("originStatus",classification==="none"?"Product label removed.":"Product label saved.");
 }catch(e){state("originStatus",err(e),true);}
 finally{if(batch===originEpoch)el("originFields").disabled=false;}
}
