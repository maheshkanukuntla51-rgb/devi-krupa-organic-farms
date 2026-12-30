// Only a disposable PostgreSQL fixture is used here.
import {db,admin,who,one,q,id} from './fixtures/home-db.mjs';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const dir=new URL('../supabase/migrations/',import.meta.url);
const sql=fs.readFileSync(new URL(fs.readdirSync(dir).find(n=>n.endsWith('_owner_opening_stock.sql')),dir),'utf8');
const call=async counts=>(await one('select owner_opening_stock($1::jsonb) data',[counts?JSON.stringify(counts):null])).data;
try{
 await admin(`
 alter table auth.users add column banned_until timestamptz;
 alter table settings add column ordering_open boolean default false;
 alter table pack_inventory add column revision uuid default gen_random_uuid(),add column batch text default 'batch',add column source_note text default 'private';
 create table stock_reservations(variant_id uuid,released boolean);
 update products set availability=false where id<>'${id(18)}';
 update products set active=false where id='${id(17)}';
 update variants set price=null where id='${id(25)}';
 update variants set available=false where id='${id(26)}';
 update pack_inventory set remaining=null where variant_id='${id(21)}';
 insert into stock_reservations values ('${id(24)}',false);
 ${sql}`);
 await who(null);await assert.rejects(call(),/permission/);
 for(const uid of [2,3]){
  await who(uid);await assert.rejects(call(),/Verified owner/);await assert.rejects(call([{}]),/Verified owner/);
 }
 await who(1);
 const initial=await call(),find=(rows,n)=>rows.find(r=>r.pack===id(n));
 assert.equal(initial.rows.length,3);assert(!JSON.stringify(initial).match(/batch|private/));
 const a=find(initial.rows,21),b=find(initial.rows,22),c=find(initial.rows,23);
 assert.equal(a.remaining,null);
 const row=(r,units)=>({...r,units});
 for(const units of [null,-1,1.5,'4',100000001])await assert.rejects(call([row(a,units)]),/pack count/);
 await assert.rejects(call([]),/pack count/);
 await assert.rejects(call([row(a,5),row(a,10)]),/Duplicate/);
 for(const bad of [{revision:id(95)},{size:'wrong'},{name:'wrong'},{price:61},{product:id(11)}]){
  await assert.rejects(call([row(a,1),{...row(b,2),...bad}]),/changed/);
  assert.deepEqual(await call(),initial);
 }
 const ok=await call([row(a,0),row(b,13)]);
 assert.equal(ok.saved,2);assert.equal(find(ok.rows,21).remaining,0);assert.equal(find(ok.rows,22).remaining,13);
 assert.deepEqual(find(ok.rows,23),c);assert.notEqual(find(ok.rows,21).revision,a.revision);
 await assert.rejects(call([row(a,7)]),/changed/);
 await admin("insert into stock_reservations values ('"+id(23)+"',false)");
 await who(1);await assert.rejects(call([row(c,1)]),/reserved/);
 await admin("update stock_reservations set released=true;update products set availability=true where id='"+c.product+"'");
 await who(1);await assert.rejects(call([row(c,2)]),/changed/);
 await admin("update settings set ordering_open=true");
 await who(1);assert((await call()).open);await assert.rejects(call([row(find(ok.rows,21),10)]),/closed/);
 await admin("update settings set ordering_open=false;update auth.users set banned_until=now()+interval '1 hour' where id='"+id(1)+"'");
 await who(1);await assert.rejects(call(),/Verified owner/);
 await admin("select 1");
 assert.equal((await q("select * from pack_inventory where batch<>'batch' or source_note<>'private'")).length,0);
 assert.equal((await one("select count(*)::int n from products where availability")).n,2);
 console.log("PASS opening stock, verified owner, unpriced and reserved exclusions, atomic rollback, replay protection, exact counts, preserved notes and store gates");
}finally{await db.close()}
