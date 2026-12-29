const fs=require("node:fs"),os=require("node:os"),path=require("node:path");
const assert=require("node:assert/strict");
const {build}=require("../scripts/build-store.cjs");
const temp=fs.mkdtempSync(path.join(os.tmpdir(),"farm-build-"));
const read=(file)=>fs.readFileSync(path.join(temp,file),"utf8");
const sha="a".repeat(40);
try{
 const url="https://devikrupaorganicfarm.in";
 for(const ctx of ["production","deploy-preview","branch-deploy"]){
  build({CONTEXT:ctx,URL:url,COMMIT_REF:sha},temp);
  assert.ok(read("store-host.js").includes('export const storeOrigin = "'+(ctx==="production"?url:"")+'";'));
  assert.deepEqual(JSON.parse(read("release.json")),{contract:"farm-v5",sha});
  const headers=read("_headers");
  assert.match(headers,/script-src 'self' https:\/\/esm.sh 'sha256-/);
  assert.doesNotMatch(headers.match(/script-src [^;]+/)[0],/unsafe-inline|unsafe-eval/);
  for(const rule of ["frame-ancestors 'none'","object-src 'none'","script-src-attr 'none'","Strict-Transport-Security","form-action 'none'"])assert.ok(headers.includes(rule));
  for(const name of ["account","register","owner","delivery","payment","checkout","invoice","area"]){
   for(const suffix of ["",".html","/"])assert.ok(headers.includes("/"+name+suffix+"\n  Cache-Control: private, no-store"));
  }
  assert.ok(headers.split("\n").every(line=>line.length<2000));
  for(const file of fs.readdirSync(temp,{recursive:true})){
   assert.doesNotMatch(file,/(^|[/\\])(supabase|scripts|tests|docs|node_modules|\.git|\.env)([/\\.]|$)|\.(?:sql|zip|bak|key|pem)$/);
   if(/\.(html|js|json|txt)$/i.test(file))assert.doesNotMatch(read(file),/sb_secret_|SUPABASE_SERVICE_ROLE_KEY|BEGIN PRIVATE KEY/);
  }
 }
 console.log("PASS production, branch and preview isolation, security headers, sensitive paths and public build contents");
}finally{fs.rmSync(temp,{recursive:true,force:true});}
