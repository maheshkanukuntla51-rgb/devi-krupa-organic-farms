import fs from 'node:fs';
import assert from 'node:assert/strict';
import {db,q,one,who} from './fixtures/home-db.mjs';
import './fixtures/faq-db.mjs';
const read=async()=>(await one('select public.customer_faq() as entries')).entries;
const edit=async(op='read',rev=null,items=null)=>(await one('select public.owner_faq($1,$2,$3) as result',[op,rev,JSON.stringify(items)])).result;
for(const role of [0,2,3]){
 await who(role);
 assert.equal((await read()).length,14);
 await assert.rejects(edit(),/permission denied|Owner access/);
 await assert.rejects(edit('publish'),/permission denied|Owner access/);
 await assert.rejects(q('select * from app_private.faq_workspace'),/permission denied/);
}
await who(1);
const s=await edit();
const original=structuredClone(s.draft);
s.draft[0].a='Private draft';
s.draft[1].show=false;
s.draft[1].a='Hidden answer';
s.draft.reverse();
let next=await edit('save',s.revision,s.draft);
assert.deepEqual(await read(),original);
await assert.rejects(edit('publish',s.revision,s.draft),/changed/);
for(const item of [{qt:' '},{q:'100% Organic'},{a:'No Chemicals'},{group:'secret'},{secret:'leak'}]){
 await assert.rejects(edit('publish',next.revision,[{...original[0],...item}]));
}
next=await edit('publish',next.revision,s.draft);
await who(0);
assert.deepEqual(await read(),s.draft.filter(x=>x.show));
await who(1);
next=await edit('hide',next.revision);
assert.deepEqual(await read(),[]);
next=await edit('save',next.revision,original);
next=await edit('show',next.revision);
assert.deepEqual(await read(),s.draft.filter(x=>x.show));
await edit('publish',next.revision,[]);
assert.deepEqual(await read(),[]);
console.log('PASS 14 bilingual FAQs, role boundaries, validation, draft privacy, publishing, hiding and stale updates');
await db.close();

const code=fs.readFileSync(new URL("../village-photos.js",import.meta.url),"utf8");
const {checkProductText,photoFor,packagingNames}=await import("data:text/javascript;base64,"+Buffer.from(code).toString("base64"));
assert.equal(packagingNames.length,49);
for(const name of packagingNames){
 const src=photoFor(name,true);
 assert.match(src,/^\.\/assets\/packaging\//);
 assert.equal(fs.readFileSync(new URL("../"+src,import.meta.url)).toString("ascii",8,12),"WEBP");
}
for(const name of ["Chicken Pickle","Mutton","Eggs","Fish","Spinach","Live Chicken","Brinjal"])
 assert.equal(photoFor(name,true),photoFor(name));
checkProductText("Devi Krupa Organic Farms");
for(const text of ["100 % Organic","NO chemicals","Chemical-free","100% సేంద్రీయ"])
 assert.throws(()=>checkProductText(text),/unsupported/);
console.log("PASS 49 alternate photos, exclusions and product copy controls");
