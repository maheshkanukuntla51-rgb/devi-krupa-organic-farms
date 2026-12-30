import assert from 'node:assert/strict';
import {one,q,who,db} from './fixtures/home-db.mjs';
import './fixtures/faq-db.mjs';
const rpc=async(op='read',expected=null,slot=null,item=null)=>(await one("select owner_highlight($1,$2,$3,$4) d",[op,expected,slot,JSON.stringify(item)])).d;
const read=async()=>(await one("select daily_highlight() d")).d;
for(const role of [2,3,0]){
 await who(role);assert.deepEqual(await read(),{mode:'milk'});
 await assert.rejects(rpc(),/permission denied|Owner access/);
 await assert.rejects(rpc("show",null,'hidden'),/permission denied|Owner access/);
 await assert.rejects(q("select * from app_private.highlight_card"),/permission denied/);
}
await who(1);const {revision}=await rpc();
for(const item of [null,{alt:'100% organic'},{en:'No chemicals'},{alt:' '},{src:'data:image/svg+xml;foo'},{src:'data:image/jpeg;base64,0000'},{en:'x'.repeat(81)},{src:'a'.repeat(281000)}])
 await assert.rejects(rpc('show',revision,'quote',item&&{en:'',te:'',alt:'test',src:'',...item}));
const next=await rpc('show',revision,'hidden');assert.deepEqual(await read(),{mode:'hidden'});
await assert.rejects(rpc('show',revision,'milk'),/changed/);
await rpc('show',next.revision,'milk');
assert.deepEqual(await read(),{mode:'milk'});
console.log('PASS daily highlight visibility, invalid uploads and captions, role and concurrent edit checks');
await db.close();
