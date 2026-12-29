import {supabase} from "./farm-core.js";
const el=id=>document.getElementById(id);
let te=false,record=null,loading=true;
const t=(en,local)=>te?local:en;
function render(){
 document.documentElement.lang=te?"te":"en";
 el("language").textContent=te?"English":"తెలుగు";
 el("home").textContent=t("Visit the farm shop","వ్యవసాయ దుకాణం");
 const facts=el("facts"),safety=el("safety");
 facts.replaceChildren();
 if(!record){
  el("product").textContent=loading?t("Checking batch…","బ్యాచ్ తనిఖీ చేస్తున్నాం…"):t("Batch unavailable","బ్యాచ్ వివరాలు అందుబాటులో లేవు");
  safety.className="warn";
  safety.textContent=t("Check the printed expiry date. If in doubt, contact the farm before use.","గడువు తేదీ చూడండి. సందేహం ఉంటే వాడే ముందు ఫారాన్ని సంప్రదించండి.");
  return;
 }
 const r=record;
 el("product").textContent=r.item+" · "+r.unit;
 const date=d=>new Date(d+"T12:00:00+05:30").toLocaleDateString(te?"te-IN":"en-IN",{dateStyle:"long",timeZone:"Asia/Kolkata"});
 safety.className=r.expires_on<=r.local_day?"warn":"";
 safety.textContent=r.expires_on<r.local_day?t("Expired. Do not consume.","గడువు ముగిసింది. తినవద్దు."):
  r.expires_on===r.local_day?t("Expiry date is today. Check the pack before use.","నేడు గడువు తేదీ. వాడే ముందు ప్యాక్ చూడండి."):
  t("Match the batch and dates to the printed pack. Follow its storage instructions.","బ్యాచ్, తేదీలు ప్యాక్‌తో సరిపోల్చి నిల్వ సూచనలు పాటించండి.");
 for(const [k,v] of [[t("Batch","బ్యాచ్"),r.batch],[t("Origin","మూలం"),r.origin],[t("Packed on","ప్యాక్ చేసిన తేదీ"),date(r.packed_on)],[t("Expiry date","గడువు తేదీ"),date(r.expires_on)]]){
  const dt=document.createElement("dt"),dd=document.createElement("dd");
  dt.textContent=k;dd.textContent=v;facts.append(dt,dd);
 }
}
let request=0;
async function load(){
 const token=location.hash.slice(1),stamp=++request;
 loading=true;record=null;render();
 try{
  if(/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(token)){
   const result=await supabase.rpc("read_farm_label",{p_token:token});
   if(stamp===request&&!result.error&&result.data?.batch)record=result.data;
  }
 }catch{}finally{if(stamp===request){loading=false;render();}}
}
el("language").onclick=()=>{te=!te;render();};
window.addEventListener("hashchange",load);
window.addEventListener("pageshow",e=>{if(e.persisted)load();});
document.addEventListener("visibilitychange",()=>{if(!document.hidden)load();});
load();
