// Public offline fallback only. No customer, staff, owner, payment or API caching.
const scope=new URL(self.registration.scope);
const PREFIX="dko-offline:"+scope.pathname+":";
const CACHE=PREFIX+"20261228l";
const offline=new URL("offline.html",scope).href;
const icons=["assets/install/icon-192.png","assets/install/icon-512.png","assets/install/icon-maskable-512.png"].map(p=>new URL(p,scope).href);
const allowed=new Set([offline,...icons]);
self.addEventListener("install",event=>{
 event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll([...allowed].map(url=>new Request(url,{cache:"reload",credentials:"omit"})))));
 // Wait for existing tabs to close. Never interrupt checkout or a staff workflow.
});
self.addEventListener("activate",event=>{
 event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key.startsWith(PREFIX)&&key!==CACHE).map(key=>caches.delete(key)))));
});
self.addEventListener("fetch",event=>{
 const request=event.request;
 if(request.method!=="GET")return;
 const url=new URL(request.url);
 if(url.origin!==scope.origin||!url.pathname.startsWith(scope.pathname))return;
 if(request.mode==="navigate"){
  event.respondWith(fetch(request,{cache:"no-store"}).catch(async()=>{
   // Cache contains only a generic offline page and icons, never the requested page.
   return (await (await caches.open(CACHE)).match(offline))||new Response("Offline. Reconnect and retry.",{status:503,headers:{"Content-Type":"text/plain; charset=utf-8"}});
  }));return;
 }
 if(allowed.has(url.href)){
  event.respondWith(fetch(request).catch(async()=> (await (await caches.open(CACHE)).match(url.href))||Response.error()));
 }
 // All other requests bypass this worker including Supabase auth, data and uploads.
});
