// Read only the currently published projection. Never query the private document vault.
import {supabase,todayIndia,readableDate} from "./farm-core.js";
import {documentBucket,publicCertificate,inspectDocument,saveDocumentBlob} from "./document-rules.js?v=20261228d";
const el=id=>document.getElementById(id),section=el("fssaiSection"),nav=el("fssaiNav"),footer=el("fssaiFooter"),button=el("fssaiDownload");
let current=null,checking=false,sequence=0;
function showDates(){
 if(!current)return;
 const farm=window.farmLanguage;
 el("fssaiDates").textContent=farm?.current==="te"?
  "జారీ తేదీ "+farm.date(current.issued,true)+" · గడువు తేదీ "+farm.date(current.expires,true):
  "Issued "+readableDate(current.issued)+" · recorded expiry "+readableDate(current.expires);
}
window.addEventListener("farm:language",showDates);
function hide(){
 current=null;section.hidden=true;nav.hidden=true;footer.hidden=true;button.hidden=true;
 el("fssaiNumber").textContent="";el("fssaiDates").textContent="";el("fssaiDownloadState").textContent="";
}
async function read(){
 const today=todayIndia();
 const {data,error}=await supabase.from("fssai_publication").select("visible,document_id,license_number,issued_on,expires_on,copy_path").eq("id",1).eq("visible",true).lte("issued_on",today).gte("expires_on",today).maybeSingle();
 if(error)throw error;return publicCertificate(data,today);
}
async function refresh(){
 if(checking)return;checking=true;const ticket=++sequence;
 try{
  const result=await read();if(ticket!==sequence)return;
  if(!result){hide();return;}
  current=result;el("fssaiNumber").textContent=result.number;
  showDates();
  button.hidden=!result.copy;section.hidden=false;nav.hidden=false;footer.hidden=false;
 }catch{if(ticket===sequence)hide();}finally{checking=false;}
}
button.onclick=async()=>{
 const seen=current;button.disabled=true;const status=el("fssaiDownloadState");status.textContent="Checking current publication…";
 try{
  const latest=await read();
  if(!seen?.copy||latest?.copy!==seen.copy){hide();await refresh();throw Error("Publication changed. Refresh to check the current document.");}
  const {data,error}=await supabase.storage.from(documentBucket).download(latest.copy);
  if(error)throw error;
  const {ext,mime}=await inspectDocument(data);
  // Recheck before creating a local file when the certificate might have been withdrawn.
  const still=await read();if(still?.copy!==latest.copy){hide();throw Error("Publication is no longer available.");}
  saveDocumentBlob(data.slice(0,data.size,mime),"Devi-Krupa-FSSAI-public-copy."+ext);status.textContent="Download prepared.";
 }catch(e){status.textContent=e?.message||"Certificate copy is unavailable.";}finally{button.disabled=false;}
};
window.addEventListener("focus",refresh);window.addEventListener("pageshow",refresh);
document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="visible")void refresh();});
window.addEventListener("offline",()=>{sequence++;hide();});
window.addEventListener("online",refresh);
setInterval(()=>{if(document.visibilityState==="visible"&&current)void refresh();},60000);
void refresh();
