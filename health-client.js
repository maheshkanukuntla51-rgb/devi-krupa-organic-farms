// Arm recovery only from the owner's current server flags. Never retry writes or signed requests.
let flags={},client,lastReport=0,authGeneration=0;
const page=location.pathname.split("/").pop().replace(/\.html$/,"")||"home";
const screen=page==="index"?"home":page;
const tried=new WeakSet(),sent=new Set();
const rpc=(op,code)=>client.rpc("client_health",{op,d:code?{screen,code}:{}});
function log(code){
 if(!client||!flags.logs||sent.has(code)||sent.size>=4)return;
 sent.add(code);
 Promise.resolve(rpc("log",code)).catch(()=>{});
}
export async function safeRead(input,init){
 const method=(init?.method||input?.method||"GET").toUpperCase();
 const url=new URL(input?.url||input,location.href);
 const eligible=flags.recover&&method==="GET"&&url.origin==="https://vtvephfhepofkqvvsjwz.supabase.co"&&
   /^\/rest\/v1\/(settings|products|categories|variants|product_available_dates)$/.test(url.pathname);
 if(!eligible)return fetch(input,init);
 let response;
 try{
  response=await fetch(input,init);
  if(![502,503,504].includes(response.status))return response;
 }catch(e){if(e.name==="AbortError")throw e;}
 if(init?.signal?.aborted||!navigator.onLine){if(response)return response;throw Error("Connection unavailable");}
 await new Promise(resolve=>setTimeout(resolve,650));
 try{
  const retry=await fetch(input,init);
  if(!retry.ok)log("request");
  return retry;
 }catch(e){if(e.name!=="AbortError")log("request");throw e;}
}
window.addEventListener("error",event=>{
 const el=event.target;
 if(el instanceof HTMLImageElement){
  if(flags.recover&&navigator.onLine&&!tried.has(el)){
   const src=el.currentSrc||el.src;
   const url=new URL(src,location.href);
   if(url.origin===location.origin&&url.pathname.includes("/assets/")&&!el.srcset){
    tried.add(el);url.searchParams.set("retry","1");
    setTimeout(()=>{if(el.isConnected&&el.src===src&&!el.naturalWidth)el.src=url.href;},950);
    return;
   }
  }
  log("asset");
 }else if(el instanceof HTMLScriptElement||event instanceof ErrorEvent)log("script");
},true);
window.addEventListener("unhandledrejection",()=>log("request"));
window.addEventListener("offline",()=>log("offline"));
async function configure(){
 const generation=++authGeneration;
 flags={};document.getElementById("siteIssue")?.remove();
 try{
  const {data,error}=await rpc("flags");
  if(error||!data||generation!==authGeneration)return;
  flags=data;
  if(!data.reports)return;
  const host=document.createElement("details");
  host.id="siteIssue";host.className="dko-issue";host.dataset.noTranslate="";
  const telugu=document.documentElement.lang==="te";
  const labels=telugu?["పేజీ తెరవడం","కనిపించని అంశం","మొత్తం","చెల్లింపు","సైన్ ఇన్","లింక్","ఇతర"]:
   ["Page loading","Missing content","Incorrect total","Payment issue","Sign-in issue","Link or navigation","Other"];
  host.innerHTML='<summary>'+(telugu?"సైట్ సమస్యను తెలపండి":"Report a website issue")+'</summary><p>'+
    (telugu?"పేజీ పేరు, సమస్య రకం మాత్రమే పంపబడతాయి.":"Only the page name and issue type are sent. For an order or refund, use Customer care.")+
    '</p><select aria-label="Issue type">'+["loading","missing","totals","payment","sign-in","navigation","other"].map((k,i)=>'<option value="'+k+'">'+labels[i]+'</option>').join("")+
    '</select> <button type="button" class="button">'+(telugu?"పంపండి":"Send report")+'</button><p role="status"></p>';
  const button=host.querySelector("button");
  button.onclick=async()=>{
   const notice=host.querySelector("[role=status]");
   if(Date.now()-lastReport<15000)return;
   button.disabled=true;
   try{
    const r=await rpc("report",host.querySelector("select").value);
    if(r.error||r.data!==true)throw Error();
    notice.textContent=telugu?"పంపబడింది":"Report received.";lastReport=Date.now();
   }catch{notice.textContent=telugu?"కొంతసేపటి తర్వాత మళ్లీ ప్రయత్నించండి":"Unable to submit. Try again later.";button.disabled=false;}
  };
  (document.querySelector("main")||document.body).append(host);
 }catch{/* A diagnostic failure cannot block the site. */}
}
export function startHealth(supabase){
 client=supabase;
 void configure();
 client.auth.onAuthStateChange?.(event=>{
  if(event==="SIGNED_IN"||event==="SIGNED_OUT")setTimeout(configure,0);
 });
}
