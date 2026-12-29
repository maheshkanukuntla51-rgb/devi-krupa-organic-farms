// Trusted runner only. The public gate has no ability to approve a change.
const fs=require("node:fs"),{execFileSync}=require("node:child_process");
const repo="maheshkanukuntla51-rgb/devi-krupa-organic-farms";
const publicBase="https://maheshkanukuntla51-rgb.github.io/devi-krupa-organic-farms/";
const valid=sha=>/^[a-f0-9]{40}$/.test(sha);
const contract="farm-v5";
const git=(...args)=>execFileSync("git",args,{encoding:"utf8"}).trim();
async function json(url,opts={}){
 const res=await fetch(url,{...opts,signal:AbortSignal.timeout(18000),redirect:"error"});
 if(!res.ok)throw Error("Preflight unavailable ("+res.status+")");
 return res.json();
}
async function gate(){
 const core=fs.readFileSync("farm-core.js","utf8");
 const key=core.match(/sb_publishable_[\w-]+/)?.[0];if(!key)throw Error("Public configuration missing");
 const state=await json("https://vtvephfhepofkqvvsjwz.supabase.co/rest/v1/rpc/release_gate",
  {method:"POST",headers:{apikey:key,"Content-Type":"application/json"},body:"{}"});
 if(typeof state?.managed!=="boolean")throw Error("Missing release policy");
 return state;
}
function approved(state,event,head){
 if(!valid(head))throw Error("Invalid source revision");
 if(state.managed===false)return event==="schedule"?"":head;
 if(state.managed!==true)throw Error("Missing policy");
 if(event==="push"||!state.sha)return "";
 if(!valid(state.sha)||!valid(state.baseline)||state.sha===state.baseline||!["upgrade","rollback"].includes(state.kind))
  throw Error("Invalid release selection");
 return state.sha;
}
async function verify(state,sha,head){
 if(!state.managed)return;
 const marker=await json(publicBase+"release.json?v="+Date.now());
 if(marker.contract!==contract||marker.sha!==state.baseline)throw Error("Live baseline changed");
 if(git("rev-parse",sha)!==sha)throw Error("Unknown revision");
 git("merge-base","--is-ancestor",sha,head);
 if(state.kind==="upgrade")git("merge-base","--is-ancestor",state.baseline,sha);
 const api="https://api.github.com/repos/"+repo+"/actions/workflows/pages.yml/runs?branch=main&event=push&status=success&head_sha="+sha;
 const workflows=await json(api,{headers:{Accept:"application/vnd.github+json"}});
 if(!workflows.workflow_runs.some(r=>r.head_sha===sha&&r.conclusion==="success"&&r.head_branch==="main"&&r.event==="push"))
   throw Error("Missing successful preflight for that revision");
}
async function main(){
 if(process.env.GITHUB_REPOSITORY!==repo||process.env.GITHUB_REF!=="refs/heads/main")throw Error("Run on the approved main branch");
 const event=process.env.GITHUB_EVENT_NAME,head=process.env.GITHUB_SHA;
 const state=await gate(),sha=approved(state,event,head);
 if(process.argv[2]==="recheck"){
  if(!sha||sha!==process.env.RELEASE_SHA)throw Error("Release permission changed");
  await verify(state,sha,head);return;
 }
 if(sha)await verify(state,sha,head);
 fs.appendFileSync(process.env.GITHUB_OUTPUT,"sha="+sha+"\n");
}
if(require.main===module)main().catch(e=>{console.error(e.message);process.exitCode=1;});
module.exports={approved,contract};
