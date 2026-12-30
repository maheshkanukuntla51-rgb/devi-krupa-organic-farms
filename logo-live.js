// Applies the owner's uploaded brand logo across the public site and all portal pages.
import {readSettings} from "./farm-core.js";
const LOGO_PREFIX="https://vtvephfhepofkqvvsjwz.supabase.co/storage/v1/object/public/product-images/branding/";
function validLogo(url){
 try{const u=new URL(String(url||""));
  return u.protocol==="https:"&&!u.username&&!u.password&&String(url).startsWith(LOGO_PREFIX);
 }catch(e){return false;}
}
function imgLogo(url,alt){
 const img=document.createElement("img");
 img.src=url;img.alt=alt;
 img.decoding="async";
 img.style.cssText="width:100%;height:100%;max-width:48px;max-height:48px;object-fit:contain;border-radius:8px";
 return img;
}
async function applyBranding(){
 try{
  const s=await readSettings();
  const url=s?.logo_url;
  if(!validLogo(url))return;
  const header=document.querySelector(".identity .mark");
  if(header){const img=imgLogo(url,"Devi Krupa Organic Farms logo");header.replaceChildren(img);}
  const portal=document.querySelector(".top strong");
  if(portal){
   const words=(portal.textContent||"DEVI KRUPA ORGANIC FARMS").replace(/^🌱\s*/u,"");
   const icon=imgLogo(url,"");
   icon.style.cssText+=";width:34px;height:34px;vertical-align:middle;margin-right:7px";
   portal.replaceChildren(icon,document.createTextNode(words));
  }
  const foot=document.querySelector(".footer h3");
  if(foot){
   const words=(foot.textContent||"DEVI KRUPA").replace(/^🌱\s*/u,"");
   const icon=imgLogo(url,"");
   icon.style.cssText+=";width:32px;height:32px;vertical-align:middle;margin-right:8px";
   foot.replaceChildren(icon,document.createTextNode(words));
  }
  // The customer browser tab and installed app share an icon. The page header is separate.
  if(document.querySelector('link[rel=manifest][href*="farm-app.webmanifest"]')||document.querySelector('link[rel=manifest][href^="blob:"]'))return;
  let favicon=document.querySelector('link[rel="icon"]');
  if(!favicon){favicon=document.createElement("link");favicon.rel="icon";document.head.append(favicon);}
  favicon.href=url;
 }catch(e){console.warn("Farm logo unavailable; using the default mark",e);}
}
applyBranding();
