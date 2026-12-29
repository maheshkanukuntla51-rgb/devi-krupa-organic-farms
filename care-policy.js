import {supabase,esc} from "./farm-core.js";
export const t=(en,te)=>document.documentElement.lang==="te"?te:en;
export function policyHtml(p){
 if(!p?.en)return "";
 return `<details class="care-policy"><summary>${t("Freshness policy","తాజాదనం హామీ నిబంధనలు")}</summary>
  <p class="care-terms">${esc(t(p.en,p.te))}</p>
  <p>${t("Report a problem within","సమస్యను తెలియజేయాల్సిన గడువు")} <b>${Number(p.hours)} ${t("hours after delivery.","గంటలు (డెలివరీ తర్వాత).")}</b>
  ${p.refunds||p.replacements?t("The owner reviews each request. Refunds are never automatic.","ప్రతి అభ్యర్థనను యజమాని పరిశీలిస్తారు. డబ్బు స్వయంగా తిరిగి చెల్లించబడదు."):t("New requests are paused.","కొత్త అభ్యర్థనలు నిలిపివేశాము.")}</p></details>`;
}
const host=document.getElementById("farmFreshness");
if(host)void (async()=>{
 try{
  const {data,error}=await supabase.rpc("care_policy");
  if(error||!data?.en)return;
  function draw(){
   host.innerHTML=policyHtml(data)+`<a href="./account.html#care">${t("Customer care","వినియోగదారుల సహాయం")} →</a>`;
   host.hidden=false;
  }
  draw();window.addEventListener("farm:language",draw);
 }catch{/* The rest of the catalogue stays available. */}
})();
