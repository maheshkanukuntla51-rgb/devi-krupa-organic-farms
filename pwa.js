// The website remains usable as a regular browser site if installation is unsupported.
const offline=document.createElement("div");
offline.className="dko-connectivity";offline.setAttribute("role","status");offline.hidden=true;
offline.textContent="No internet connection detected. Reconnect before placing orders, paying or changing business settings. Check the status of any interrupted transaction before retrying.";
document.body.prepend(offline);
function connectivity(){offline.hidden=navigator.onLine;}
window.addEventListener("online",connectivity);window.addEventListener("offline",connectivity);connectivity();

const installed=()=>window.matchMedia("(display-mode: standalone)").matches||navigator.standalone===true;
let promptEvent=null,installButton=null,guide=null;
window.addEventListener("beforeinstallprompt",event=>{event.preventDefault();promptEvent=event;if(installButton)installButton.hidden=false;});
window.addEventListener("appinstalled",()=>{promptEvent=null;if(guide)guide.hidden=true;});
const home=new URL("./",import.meta.url);
if((location.pathname===home.pathname||location.pathname===home.pathname+"index.html")&&!installed()){
 guide=document.createElement("section");guide.className="dko-install";
 guide.innerHTML='<button type="button" hidden>Install website</button><details><summary>Use this website on your mobile or computer</summary><p>Android or desktop Chrome/Edge: open the browser menu and select Install app or Add to Home screen if available.</p><p>iPhone or iPad: open in Safari, tap Share, then Add to Home Screen.</p><p>The installed website uses the same online account and data. No separate download or app-store account is required. Private business links stay separate; bookmark the private link in your browser.</p></details>';
 installButton=guide.querySelector("button");
 installButton.hidden=!promptEvent;
 if(promptEvent)guide.querySelector("details").open=false;
 installButton.addEventListener("click",async()=>{
  const event=promptEvent;if(!event)return;
  promptEvent=null;installButton.hidden=true;
  try{await event.prompt();await event.userChoice;}catch{guide.querySelector("details").open=true;}
 });
 document.body.append(guide);
}
if("serviceWorker" in navigator&&window.isSecureContext){
 navigator.serviceWorker.register(new URL("sw.js",import.meta.url),{scope:home.pathname,updateViaCache:"none"}).then(reg=>{
  const notice=()=>{if(!reg.waiting||!navigator.serviceWorker.controller)return;
   if(document.getElementById("dko-update"))return;
   const n=document.createElement("div");n.id="dko-update";n.className="dko-connectivity";n.setAttribute("role","status");
   n.textContent="Website update ready. Finish your current task, then close all website tabs and reopen to update safely.";
   document.body.prepend(n);
  };
  notice();reg.addEventListener("updatefound",()=>reg.installing?.addEventListener("statechange",notice));
 }).catch(()=>{/* Installation failure must not stop normal website use. */});
}
