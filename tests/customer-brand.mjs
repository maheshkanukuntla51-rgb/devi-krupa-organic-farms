import assert from "node:assert/strict";
import fs from "node:fs";
import handler,{config} from "../netlify/functions/customer-brand.mjs";
const original=fs.readFileSync('assets/install/icon-192.png'),replacement=fs.readFileSync('assets/install/owner-192.png');
const id='abcabcab-1234-4001-b123-222222222222';
let current=null,called=0;
const get=path=>handler(new Request('https://shop.test/'+path,{headers:{cookie:'test=no-forward'}}));
globalThis.fetch=async(url,options)=>{
 assert(!options.headers?.cookie);
 if(url.endsWith('/farm_public')){
  assert(fs.readFileSync('farm-core.js','utf8').includes(options.headers.apikey));
  if(current==='offline')throw Error("offline");
  return Response.json({branding:{path:current},story:{en:"not in manifest"}});
 }
 assert(url.endsWith("/branding/"+id+"-192.png"));called++;
 return new Response(replacement,{headers:{"content-type":"image/png"}});
};
assert.deepEqual(config.path,["/farm-app.webmanifest","/apple-touch-icon.png"]);
for(current of [null,id,'../../../bogus','offline',null]){
 const manifest=await get('farm-app.webmanifest');
 assert.equal(manifest.headers.get('X-Farm-Icon'),current===id?"published":"original");
 const data=await manifest.json();assert.equal(data.start_url,"./");assert.equal(data.id,"./");
 assert(!JSON.stringify(data).includes("not in manifest"));
 assert.equal(data.icons.length,3);
 for(const icon of data.icons)assert(current===id?icon.src.endsWith(id+"-"+(icon.purpose==='maskable'?'mask':parseInt(icon.sizes))+".png"):icon.src.startsWith("assets/install/icon-"));
 const icon=await get('apple-touch-icon.png');assert.deepEqual(Buffer.from(await icon.arrayBuffer()),current===id?replacement:original);
}
assert.equal(called,1);
console.log('PASS first-party app manifest and iPhone icon, publication, offline fallback, restore, unchanged customer launch URL');
