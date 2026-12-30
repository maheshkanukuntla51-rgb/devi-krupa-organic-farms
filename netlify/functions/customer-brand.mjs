// Provide a stable, first-party manifest even when the installer never executes JS.
// Only the already-public branding path is read. No visitor headers or sessions are forwarded.
import {readFileSync} from "node:fs";
const origin="https://vtvephfhepofkqvvsjwz.supabase.co";
const apikey="sb_publishable_GtL74j1CsJ-emUoriwEvsQ_LsDP75Gn";
const original=JSON.parse(readFileSync("manifest.webmanifest","utf8"));
const originalIcon=readFileSync("assets/install/icon-192.png");
const validPath=/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/;
async function prefix(signal){
 const response=await fetch(origin+"/rest/v1/rpc/farm_public",{method:"POST",signal,redirect:"error",
  headers:{apikey,"Content-Type":"application/json"},body:"{}"});
 if(!response.ok)return "";
 const path=(await response.json())?.branding?.path;
 return validPath.test(path)?origin+"/storage/v1/object/public/product-images/branding/"+path+"-":"";
}
export default async function customerBrand(request){
 const png=new URL(request.url).pathname==="/apple-touch-icon.png";
 const headers={"Content-Type":png?"image/png":"application/manifest+json; charset=utf-8",
  "X-Content-Type-Options":"nosniff","X-Frame-Options":"DENY","Content-Security-Policy":"default-src 'none'; frame-ancestors 'none'",
  "Strict-Transport-Security":"max-age=31536000","Referrer-Policy":"strict-origin",
  "Cache-Control":"public, max-age=0, must-revalidate","Netlify-CDN-Cache-Control":"public, s-maxage=30"};
 const signal=AbortSignal.timeout(4200);
 let path="",icon=originalIcon;
 try{
  path=await prefix(signal);
  if(png&&path){
   const response=await fetch(path+"192.png",{signal,redirect:"error"});
   if(response.ok&&response.headers.get("content-type")?.split(";")[0]==="image/png"){
    const data=Buffer.from(await response.arrayBuffer());
    if(data.length>32&&data.length<=512*1024&&data.subarray(0,8).equals(originalIcon.subarray(0,8))
      &&data.readUInt32BE(16)===192&&data.readUInt32BE(20)===192)icon=data;
   }
  }
 }catch{headers["Netlify-CDN-Cache-Control"]="no-store";}
 const manifest={...original,icons:original.icons.map(i=>({...i,src:path?
  path+(i.purpose==="maskable"?"mask":parseInt(i.sizes,10))+".png":i.src+"?v=dk2"}))};
 headers["X-Farm-Icon"]=(png?icon!==originalIcon:path)?"published":"original";
 return new Response(request.method==="HEAD"?null:png?icon:JSON.stringify(manifest),{headers});
}
export const config={path:["/farm-app.webmanifest","/apple-touch-icon.png"],method:["GET","HEAD"],preferStatic:false};
