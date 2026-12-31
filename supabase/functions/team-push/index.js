import webpush from "npm:web-push@3.6.7";

// The scheduled database job issues single-use tickets. No browser may call the worker RPC.
const provider = /^https:\/\/(fcm\.googleapis\.com|([a-z0-9-]+\.)?push\.services\.mozilla\.com|([a-z0-9-]+\.)?web\.push\.apple\.com|([a-z0-9-]+\.)?notify\.windows\.com)\/[a-zA-Z0-9._~%+/=?:&-]+$/;
async function worker(p_action,p_data) {
 const key=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
 const res=await fetch(Deno.env.get("SUPABASE_URL")+"/rest/v1/rpc/team_worker",{
  method:"POST",headers:{apikey:key,Authorization:"Bearer "+key,"Content-Type":"application/json"},
  body:JSON.stringify({p_action,p_data}),redirect:"error",signal:AbortSignal.timeout(7000)
 });
 if(!res.ok)throw Error("Worker rejected");
 return res.json();
}
async function send({lease,role,endpoint,keys,test},vapidDetails){
 if(!provider.test(endpoint))return {lease,status:410};
 try{
  const r=webpush.generateRequestDetails({endpoint,keys},JSON.stringify(test===true?{role,test:true}:{role}),{TTL:60,vapidDetails});
  const reply=await fetch(endpoint,{method:"POST",body:new Uint8Array(r.body),headers:r.headers,
   redirect:"error",signal:AbortSignal.timeout(8000)});
  await reply.body?.cancel();
  return {lease,status:reply.status};
 }catch{return {lease,status:0};}
}
Deno.serve(async req=>{
 const ticket=req.headers.get("x-team-ticket");
 if(req.method!=="POST"||!ticket||!/^[a-f0-9-]{36}$/.test(ticket))return new Response(null,{status:403});
 try{
  const {jobs,publicKey,privateKey}=await worker("claim",{ticket,...webpush.generateVAPIDKeys()});
  if(jobs?.length){
   const keys={subject:"https://maheshkanukuntla51-rgb.github.io/devi-krupa-organic-farms/",publicKey,privateKey};
   await worker("result",await Promise.all(jobs.map(job=>send(job,keys))));
  }
  return new Response(null,{status:204});
 }catch{return new Response(null,{status:403});}
});
