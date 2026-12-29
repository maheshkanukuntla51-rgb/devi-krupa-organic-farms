// Isolated SQL integration tests. No network or production contacts.
import {PGlite} from '@electric-sql/pglite';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const db=new PGlite(),id=i=>'00000000-0000-4000-8000-'+String(i).padStart(12,'0');
const run=s=>db.exec(s),q=async(s,a=[])=>(await db.query(s,a)).rows;
await run(`
 create role anon;create role authenticated;create schema auth;create schema app_private;
 create table auth.users(id uuid primary key);
 create table user_roles(user_id uuid,role text);
 insert into auth.users values('${id(1)}'),('${id(2)}'),('${id(3)}');
 insert into user_roles values('${id(1)}','owner'),('${id(3)}','delivery');
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 create function app_private.has_role(p_role text) returns boolean language sql security definer stable set search_path='' as
 $$select exists(select 1 from public.user_roles where user_id=auth.uid() and role=p_role)$$;
 grant usage on schema app_private,auth,public to authenticated,anon;
 create table products(id uuid primary key,name_en text);
 insert into products values('${id(4)}','Cow Milk');
 create table owner_control_audit(actor_id uuid,section text,previous_state jsonb,new_state jsonb);
`);
const dir=new URL('../supabase/migrations/',import.meta.url);
await run(fs.readFileSync(new URL(fs.readdirSync(dir).find(n=>n.endsWith('_private_supplier_directory.sql')),dir),'utf8'));
const who=i=>run("reset role;set role "+(i?"authenticated":"anon")+";set request.jwt.claim.sub='"+(i?id(i):"")+"'");
const read=async()=> (await q("select * from supplier_settings"))[0];
const supplier=async(n=5)=>(await q('select * from suppliers where id=$1',[id(n)]))[0];
const post=(op,row)=>q("select public.manage_supplier($1,$2) sid",[op,JSON.stringify(row)]);
const update=async(op,data={},n=5)=>post(op,{id:id(n),revision:(await supplier(n)).revision,...data});
const rev=async()=>({id:id(5),revision:(await supplier()).revision});
const getBills=async()=>q('select * from supplier_payables where supplier_id=$1 order by entry_date,reference',[id(5)]);
await who(1);
const off=await read();assert.equal(off.enabled,false);
const details={name:"Test farm",contact:"Sample contact",phone:"+91 90000-00001",email:"SAMPLE@EXAMPLE.TEST",terms_days:14,
 quotes:[{product_id:id(4),item:"Ignored",unit:"litre",price:"43.55"},{item:"Baskets",unit:"crate",price:null}]};
const create=async(n,data=details)=>post('create',{revision:(await read()).revision,id:id(n),...data});
await assert.rejects(create(5),/paused/);
await post('toggle',{revision:off.revision,enabled:true});
await assert.rejects(post('toggle',{revision:off.revision,enabled:false}),/changed/);
await assert.rejects(create(5,{...details,quotes:[{product_id:id(7),unit:'L'}]}),/current product/);
await assert.rejects(create(5,{...details,quotes:[{item:"Milk",unit:"L",price:1.222}]}),/price/);
await create(5);const old=await supplier();assert.equal(old.quotes[0].item,"Cow Milk");assert.equal(old.phone,"9000000001");
assert.equal(old.quotes[1].price,null);
await assert.rejects(create(6,{...details,phone:"9000000001",name:"  TEST    FARM "}),/duplicate/);
await create(6,{...details,name:"Another supplier"});
await update("edit",{...details,terms_days:30});
await assert.rejects(post('status',{id:id(5),revision:old.revision,active:false}),/changed/);
const bill={entry_date:'2025-01-02',due_date:'2025-02-01',reference:'DK 23',amount:"124.95"};
await update("bill",bill);const first=(await getBills())[0];
await assert.rejects(update("bill",bill),/duplicate/);
await assert.rejects(update("opening",{...bill,amount:"0"}),/positive amount/);
await assert.rejects(update("bill",{...bill,due_date:'2024-10-01'}),/due date/);
await update("opening",{...bill,reference:"",amount:30});
await assert.rejects(update("opening",{...bill,reference:"",amount:30}),/duplicate/);
const payment={bill_id:first.id,amount:"99.80",entry_date:'2025-01-18',reference:"BANK-1",method:"bank"};
await assert.rejects(update("payment",payment,6),/valid supplier bill/);
const stale=await rev();
await update("payment",payment);
await assert.rejects(post("payment",{...stale,...payment}),/changed/);
await assert.rejects(update("payment",{...payment,reference:"BAD",amount:25.16}),/exceeds/);
await assert.rejects(update("payment",{...payment,amount:5}),/duplicate/);
await assert.rejects(update('void',{entry_id:first.id,reason:'Posted twice'}),/Reverse/);
await update('status',{active:false});
await assert.rejects(update('bill',{...bill,reference:'NEW'}),/Reactivate/);
await update('payment',{...payment,reference:'BANK-2',amount:25.15});
const remaining=async()=>Number((await getBills()).find(b=>b.id===first.id)?.outstanding);
assert.equal(await remaining(),0);
const row=(await q("select id from supplier_entries where reference='BANK-2'"))[0];
await assert.rejects(update("void",{entry_id:row.id,reason:" "}),/reason/);
await update("void",{entry_id:row.id,reason:"Wrong bill"});
assert.equal(await remaining(),25.15);
await assert.rejects(update('void',{entry_id:row.id,reason:"Repeated"}),/current entry/);
await update('status',{active:true});
const beforeOff=await rev();
await post('toggle',{revision:(await read()).revision,enabled:false});
await assert.rejects(post("payment",{...beforeOff,...payment}),/paused/);
assert.equal(await remaining(),25.15);
for(const table of ['suppliers','supplier_entries','supplier_settings','supplier_payables']){
 await assert.rejects(q('delete from '+table),/permission denied|cannot delete/);
 await who(0);await assert.rejects(q("select * from "+table),/permission denied/);
 for(const i of [2,3]){await who(i);assert.deepEqual(await q("select * from "+table),[]);}
 await who(1);
}
await who(0);await assert.rejects(post("edit",{}),/permission denied/);
for(const i of [2,3]){
 await who(i);await assert.rejects(post('toggle',{revision:off.revision,enabled:true}),/Owner access/);
 await assert.rejects(post('payment',{...beforeOff,...payment}),/Owner access/);
 await assert.rejects(q("update suppliers set active=false"),/permission denied/);
}
await run("reset role");
const history=await q('select * from owner_control_audit');
assert(history.length>8);assert(!JSON.stringify(history).includes('Test farm'));
assert.equal((await q("select count(*) n from supplier_entries where voided_at is not null"))[0].n,1);
console.log("PASS private supplier permissions, normalization, price validation, revisions, duplicate protection, paused accounts, partial payments, settlement, reversals and history");
await db.close();
