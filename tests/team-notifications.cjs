const assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm");
const handlers={},scope="https://example.test/farm/";
let shown,opened,handler,result,sent=0;
const self={
 registration:{scope,showNotification:(title,opts)=>{shown={title,...opts};}},
 clients:{openWindow:href=>opened=href},addEventListener:(name,fn)=>handlers[name]=fn
};
vm.runInNewContext(fs.readFileSync("sw.js","utf8"),{self,URL});
for(const role of ["owner","delivery"]){
 handlers.push({data:{json:()=>({role,name:"private customer",id:"sensitive"})},waitUntil(){}});
 assert.equal(shown.data.role,role);
 assert.equal(shown.tag,'dko-'+role);
 assert(!shown.body.includes('Test alert'));
 handlers.push({data:{json:()=>({role,test:true,name:"private customer",id:"sensitive"})},waitUntil(){}});
 assert.equal(shown.tag,'dko-test-'+role);assert.match(shown.body,/Test alert/);
 assert(!JSON.stringify(shown).match(/sensitive|private customer/));
 handlers.notificationclick({notification:{...shown,close(){}},waitUntil(){}});
 assert.equal(opened,scope+role+".html?launch="+role+(role==="owner"?"#alerts":"#reminders"));
}
const valid="https://fcm.googleapis.com/fcm/send/sample";
const push=process.env.DKO_PUSH_TEST_MODULE?require(process.env.DKO_PUSH_TEST_MODULE):{
 generateVAPIDKeys(){return {};},generateRequestDetails(sub,payload){return {body:Buffer.from(payload),headers:{}}}
};
const keys={p256dh:push.generateVAPIDKeys().publicKey,auth:Buffer.alloc(16,7).toString("base64url")};
const fakeFetch=async (url,req)=>{
 if(url.endsWith("team_worker")){
  const {p_action,p_data}=JSON.parse(req.body);
  if(p_action==="result"){result=p_data;return Response.json(true);}
  if(p_data.ticket!=="a".repeat(36))return new Response(null,{status:403});
  return Response.json({...push.generateVAPIDKeys(),jobs:[
   {lease:"ok",endpoint:valid,keys,role:"delivery",test:true},
   {lease:"invalid",endpoint:"https://example.test",keys,role:"owner"}
  ]});
 }
 assert.equal(url,valid);
 assert.equal(req.redirect,"error");
 if(process.env.DKO_PUSH_TEST_MODULE)assert(req.body.byteLength>100);
 else assert.deepEqual(JSON.parse(Buffer.from(req.body)),{role:"delivery",test:true});
 sent++;
 return new Response(null,{status:201});
};
const src=fs.readFileSync("supabase/functions/team-push/index.js","utf8").replace(/^import webpush.*$/m,"");
vm.runInNewContext(src,{webpush:push,Deno:{env:{get:()=>"mock"},serve:fn=>handler=fn},fetch:fakeFetch,Response,Uint8Array,AbortSignal});
async function main(){
 const call=t=>handler(new Request(scope,{method:"POST",headers:{"x-team-ticket":t}}));
 assert.equal((await call("")).status,403);
 assert.equal((await call("b".repeat(36))).status,403);
 assert.equal(sent,0);
 assert.equal((await call("a".repeat(36))).status,204);
 assert.equal(sent,1);assert.deepEqual(result,[{lease:"ok",status:201},{lease:"invalid",status:410}]);
 console.log("Private payload, click destinations, worker ticket, allowed provider and delivery receipts passed.");
}
main().catch(e=>{console.error(e);process.exitCode=1});
