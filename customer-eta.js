import {supabase} from "./farm-core.js";
let generation=0,interval,expire,onReturn;
function clear(){document.querySelectorAll("#orders .travel-estimate").forEach(el=>el.remove());}
export function startEta(uid){
 const current=++generation;
 clearInterval(interval);clearTimeout(expire);onReturn=null;clear();
 if(!uid)return;
 let loading=false;
 async function refresh(){
  if(current!==generation||loading||document.hidden)return;
  loading=true;
  try{
   const {data,error}=await supabase.rpc("route_share",{p_action:"eta",p_data:{}});
   if(current!==generation||document.hidden)return;
   clear();
   if(error||!Array.isArray(data))return;
   let ttl=120000;
   for(const x of data){
    const left=Date.parse(x.expires)-Date.now();
    const row=document.getElementById("record-"+x.order_id);
    if(!row||!row.closest("#orders")||!(left>0)||!(x.minutes>=1&&x.minutes<=360))continue;
    const label=document.createElement("p");
    label.className="travel-estimate notice";
    label.dataset.enLabel="About "+x.minutes+" min away on the suggested route. Traffic may change this.";
    label.dataset.teLabel="సుమారు "+x.minutes+" నిమిషాల్లో చేరవచ్చు. ట్రాఫిక్ వల్ల సమయం మారవచ్చు.";
    label.textContent=document.documentElement.lang==="te"?label.dataset.teLabel:label.dataset.enLabel;
    row.prepend(label);ttl=Math.min(ttl,left);
   }
   clearTimeout(expire);expire=setTimeout(clear,ttl);
  }catch{if(current===generation)clear();}
  finally{loading=false;}
 }
 if(document.querySelector("#orders .delivery-account")){onReturn=refresh;void refresh();interval=setInterval(refresh,45000);}
}
document.addEventListener("visibilitychange",()=>{if(document.hidden)clear();else void onReturn?.();});
