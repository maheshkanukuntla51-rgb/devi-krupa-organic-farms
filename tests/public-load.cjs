// Bounded, read-only local smoke test. No external traffic or real sessions.
const assert=require("node:assert/strict"),fs=require("node:fs"),http=require("node:http"),path=require("node:path"),{createHash}=require("node:crypto");
const paths=["index.html","register.html","account.html","catalog-live.js","owner.html","delivery.html","service-owner.js","services.css","assets/install/icon-512.png","assets/village-products/gongura-pachadi.webp"];
const read=file=>fs.readFileSync(path.resolve(__dirname,"../dist",file));
const hash=b=>createHash("sha256").update(b).digest("hex");
const sums=paths.map(p=>hash(read(p)));
const server=http.createServer((req,res)=>{
 const file=paths.find(p=>"/"+p===req.url);
 if(!file){res.writeHead(404);res.end();return}
 fs.createReadStream(path.resolve(__dirname,"../dist",file)).pipe(res);
});
server.listen(0,"127.0.0.1",async()=>{
 let total=0;
 try{
  await Promise.all(Array.from({length:12},async(_,i)=>{
   for(let j=0;j<20;j++){
    const k=(i+j)%paths.length;
    const r=await fetch("http://127.0.0.1:"+server.address().port+"/"+paths[k],{signal:AbortSignal.timeout(10000)});
    assert.equal(r.status,200);assert.equal(hash(Buffer.from(await r.arrayBuffer())),sums[k]);total++;
   }
  }));
  assert.equal(total,240);console.log("PASS 240 local public file reads, 12 clients, byte-for-byte matches");
 }finally{server.close()}
});
