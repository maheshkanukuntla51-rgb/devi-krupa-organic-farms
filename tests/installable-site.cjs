const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),vm=require("node:vm");
const root=path.resolve(__dirname,".."),read=x=>fs.readFileSync(path.join(root,x),"utf8");
const manifest=JSON.parse(read("manifest.webmanifest"));
assert.equal(manifest.scope,"./");assert.equal(manifest.start_url,"./");assert.equal(manifest.display,"standalone");
for(const icon of manifest.icons){const size=Number(icon.sizes.split("x")[0]),data=fs.readFileSync(path.join(root,icon.src));assert.equal(data.readUInt32BE(16),size);assert.equal(data.readUInt32BE(20),size)}
const ownerManifest=JSON.parse(read("owner.webmanifest"));
assert.equal(ownerManifest.id,"./owner.html");
assert.equal(ownerManifest.display,"standalone");
assert.equal(ownerManifest.scope,"./owner.html");
assert.equal(ownerManifest.start_url,"./owner.html?launch=owner");
const ownerPage=read("owner.html");
assert.match(ownerPage,/rel="manifest" href="\.\/owner\.webmanifest\?v=\w+"/);
assert.match(ownerPage,/name="apple-mobile-web-app-capable" content="yes"/);
assert.match(ownerPage,/name="apple-mobile-web-app-title" content="Owner Desk"/);
assert.match(ownerPage,/rel="apple-touch-icon" href="\.\/assets\/install\/owner-192\.png"/);
assert.match(ownerPage,/href="\.\/" target="_blank" rel="noopener noreferrer">View Website/);
for(const icon of ownerManifest.icons){
 const size=Number(icon.sizes.split("x")[0]),data=fs.readFileSync(path.join(root,icon.src));
 assert.equal(data.readUInt32BE(16),size);assert.equal(data.readUInt32BE(20),size);
 assert(!manifest.icons.some(x=>x.src===icon.src));
}
for(const page of ["index","account","checkout","payment","invoice","register","area"]){
 assert.match(read(page+".html"),/rel="manifest" href="\.\/manifest\.webmanifest"/);
 assert.match(read(page+".html"),/src="\.\/pwa.js(?:\?v=\w+)?"/);
}
(async()=>{
 for(const scope of ["https://farm.example/","https://farm.example/preview/"]){
  const ownerScope=new URL(ownerManifest.scope,scope).href;
  assert(new URL(ownerManifest.start_url,scope).href.startsWith(ownerScope));
  for(const file of ["","index.html","account.html","delivery.html"])assert(!new URL(file,scope).href.startsWith(ownerScope));
  const handlers={},cache=new Map(),deleted=[],network=[],foreign="some-other-app";
  const ownPrefix="dko-offline:"+new URL(scope).pathname+":";
  const caches={
   keys:async()=>[foreign,ownPrefix+"old",ownPrefix+"20261228a",ownPrefix+"20261230a"],
   delete:async key=>deleted.push(key),
   open:async()=>({addAll:async requests=>{for(const req of requests){assert.equal(req.credentials,"omit");cache.set(req.url,new Response(req.url));}},match:async key=>cache.get(key)?.clone()})
  };
  vm.runInNewContext(read("sw.js"),{self:{registration:{scope},addEventListener:(name,fn)=>handlers[name]=fn},URL,Request,Response,caches,Set,Promise,fetch:async(req,options)=>{network.push([req,options]);throw Error("offline")}});
  const event=(name,params={})=>{let response;handlers[name]({...params,waitUntil:p=>response=p,respondWith:p=>response=p});return response};
  await event("install");
  assert.deepEqual([...cache.keys()].sort(),["offline.html","assets/install/icon-192.png","assets/install/icon-512.png","assets/install/icon-maskable-512.png"].map(x=>new URL(x,scope).href).sort());
  await event("activate");assert.deepEqual(deleted,[ownPrefix+"old",ownPrefix+"20261228a"]);
  for(const name of ["owner.html?secret=test","delivery.html","checkout.html","payment.html?order=example","account.html","invoice.html?invoice=example",""]){
   const response=await event("fetch",{request:{url:new URL(name,scope).href,method:"GET",mode:"navigate"}});
   assert.equal(await response.text(),new URL("offline.html",scope).href);assert.equal(network.at(-1)[1].cache,"no-store");
  }
  for(const request of [
   {url:new URL("owner-app.js",scope).href,method:"GET",mode:"cors"},
   {url:new URL("checkout.html",scope).href,method:"POST",mode:"navigate"},
   {url:"https://database.example/auth/v1/token",method:"GET",mode:"cors"},
   {url:"https://database.example/rest/v1/orders",method:"POST",mode:"cors"},
  ])assert.equal(event("fetch",{request}),undefined);
  assert.equal(cache.size,4);
 }
 console.log("PASS installable website: root and subpath, PNG dimensions, scoped caches, offline fallback, no private/API caching, no queued writes");
})().catch(e=>{console.error(e);process.exitCode=1;});

const delivery=JSON.parse(read("delivery.webmanifest"));
assert.equal(delivery.id,"./delivery.html");
assert.equal(delivery.scope,"./delivery.html");
assert.equal(delivery.start_url,"./delivery.html?launch=delivery");
assert.equal(delivery.display,"standalone");
assert(read("delivery.html").includes('rel="manifest" href="./delivery.webmanifest?'));
assert(read("delivery.html").includes('src="./pwa.js?'));
for(const icon of delivery.icons){
 const size=Number(icon.sizes.split('x')[0]),img=fs.readFileSync(path.join(root,icon.src));
 assert.equal(img.readUInt32BE(16),size);assert.equal(img.readUInt32BE(20),size);
 assert(![...manifest.icons,...ownerManifest.icons].some(i=>i.src===icon.src));
}
