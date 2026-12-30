// The website remains usable as a regular browser site if installation is unsupported.
const offline=document.createElement("div");
offline.className="dko-connectivity";offline.setAttribute("role","status");offline.hidden=true;
offline.textContent="No internet connection detected. Reconnect before placing orders, paying or changing business settings. Check the status of any interrupted transaction before retrying.";
document.body.prepend(offline);
function connectivity(){offline.hidden=navigator.onLine;}
window.addEventListener("online",connectivity);window.addEventListener("offline",connectivity);connectivity();

const installed=()=>window.matchMedia("(display-mode: standalone)").matches||navigator.standalone===true;
let promptEvent=null,installButton=null,guide=null;
const app=document.querySelector('meta[name="apple-mobile-web-app-title"]')?.content;
const isPortal=!!app&&!!document.querySelector("#dashboard,#authorized");
const home=new URL("./",import.meta.url);
const shop=[home.pathname,home.pathname+"index.html",home.pathname+"account.html"].includes(location.pathname);
if((isPortal||shop)&&!installed()){
 const title=isPortal?"Install "+app:"Install Our App";
 const steps=[
  ["ios","iPhone or iPad","Open this page in Safari. Tap Share, then Add to Home Screen. Enable Open as Web App if shown, then tap Add."],
  ["android","Android","Open this page in Chrome. Tap the three dots, then Add to Home screen or Install app. Confirm Install or Add."],
  ["windows","Windows","Open this page in Chrome or Edge. In the menu, look for Install app under Cast, save and share or Apps. Select Install."],
  ["mac","Mac","In Safari on macOS Sonoma or newer, choose File, then Add to Dock and Add. Chrome also offers Install app on supported Macs."]
 ];
 const os=/iPad|iPhone|iPod/.test(navigator.userAgent)||(/Mac/.test(navigator.platform)&&navigator.maxTouchPoints>1)?"ios":/Android/.test(navigator.userAgent)?"android":/Mac/.test(navigator.platform)?"mac":"windows";
 guide=document.createElement("section");guide.className="dko-install";guide.dataset.noTranslate="";
 guide.innerHTML=`<details><summary>${title}</summary><p>${isPortal?"Install from this private page. Check that the shortcut says "+app+". If an older shortcut opens the shop, delete that shortcut and add this page again. Staff sign-in is still required.":"Use the same account on your phone or computer. No app store is required."}</p>
 <button type="button" hidden>Install now</button>
 ${steps.sort((a,b)=>Number(b[0]===os)-Number(a[0]===os)).map(([key,label,text])=>`<details ${key===os?"open":""}><summary>${label}</summary><p>${text}</p></details>`).join("")}
 <small>Internet access is required for current data. If installation is unavailable, bookmark this page.</small></details>`;
 if(!isPortal){
  const logo=new Image(38,38);
  logo.alt="Devi Krupa app icon";logo.id="customerInstallIcon";
  logo.style.cssText="margin-right:10px;border-radius:9px;object-fit:contain";
  logo.onerror=()=>{logo.onerror=null;logo.src="./assets/install/icon-192.png"};
  logo.src=document.querySelector("link[rel=apple-touch-icon]")?.href||"./assets/install/icon-192.png";
  const heading=guide.querySelector("summary"),label=document.createElement("span");
  label.textContent=title;label.style.marginRight="auto";heading.replaceChildren(logo,label);
 }
 installButton=guide.querySelector("button");
 window.addEventListener("beforeinstallprompt",event=>{event.preventDefault();promptEvent=event;installButton.hidden=false;});
 window.addEventListener("appinstalled",()=>{promptEvent=null;guide.hidden=true;});
 installButton.onclick=async()=>{
  const event=promptEvent;if(!event)return;
  promptEvent=null;installButton.hidden=true;
  try{await event.prompt();await event.userChoice;}catch{guide.querySelector("details").open=true;}
 };
 const where=isPortal?document.querySelector("#dashboard,#authorized"):document.querySelector("#home")||document.querySelector("main");
 if(isPortal)where.prepend(guide);else if(where?.id==="home")where.after(guide);else where?.prepend(guide);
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
