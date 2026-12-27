// Isolated unit integration of actual role checks, no real sign-ins.
const fs=require("node:fs"),assert=require("node:assert/strict"),path=require("node:path");
const read=f=>fs.readFileSync(path.resolve(__dirname,"..",f),"utf8");
(async()=>{
 const source=read("farm-core.js");
 const roleCode=source.slice(source.indexOf("export async function role("),source.indexOf("export function todayIndia")).replaceAll("export ","");
 let user=null,record=null,dbError=null,queries=0;
 const session=async()=>user;
 const supabase={from(table){assert.equal(table,"user_roles");return {select(field){assert.equal(field,"role");return {eq(key,id){assert.equal(key,"user_id");assert.equal(id,user.id);return {async maybeSingle(){queries++;return {data:record,error:dbError}}}}}}}}};
 const {role,requireRole}=new Function("session","supabase",roleCode+";return {role,requireRole};")(session,supabase);
 assert.equal(await requireRole("owner"),null);assert.equal(queries,0);
 user={id:"example"};assert.equal(await role(),"customer");
 for(const expected of ["owner","delivery"])assert.equal(await requireRole(expected),null);
 for(const actual of ["owner","delivery"]){
  record={role:actual};
  for(const expected of ["owner","delivery"])assert.equal(await requireRole(expected),actual===expected?user:null);
 }
 dbError=new Error("network");record={role:"owner"};assert.equal(await role(),null);assert.equal(await requireRole("owner"),null);
 const customer=read("account.html");
 assert.doesNotMatch(customer,/owner\.html|delivery\.html|dashLink/);
 for(const [file,roleName,content] of [["owner","owner","dashboard"],["delivery","delivery","authorized"]]){
  const page=read(file+".html"),js=read(file+"-app.js");
  assert.match(page,/name="robots" content="noindex,nofollow,noarchive"/);
  assert.match(page,new RegExp('id="'+content+'" class="hide"'));
  assert.ok(js.indexOf('requireRole("'+roleName+'")')<js.indexOf('mountStaffAccess("'+roleName+'")'));
  assert.match(js,/watchPortalSession\(/);
 }
 const login=read("staff-access.js");
 assert.match(login,/signInWithPassword/);assert.match(login,/await role\(data.user\)!==expected/);
 assert.match(login,/signOut\(\{scope:"local"\}\)/);assert.doesNotMatch(login,/signUp\(/);
 assert.doesNotMatch(login,/location.href\s*=/);
 assert.match(login,/event==="SIGNED_OUT"/);
 console.log("PASS private entry points: anonymous/customer/owner/driver role separation, lookup failure, no customer dashboard links, logout and recheck hooks");
})().catch(e=>{console.error(e);process.exitCode=1;});
