// Local-only integration tests with @electric-sql/pglite. No project credentials required.
import {PGlite} from "@electric-sql/pglite";
import {readFileSync,readdirSync} from "node:fs";
import assert from "node:assert/strict";
const db=new PGlite();
const run=sql=>db.exec(sql);
const rows=async sql=>(await db.query(sql)).rows;
const id=n=>"'00000000-0000-4000-8000-"+String(n).padStart(12,"0")+"'";
const owner=id(1),customer=id(2),other=id(3),today="(now() at time zone 'Asia/Kolkata')::date";
const login=uid=>run("reset role;set role authenticated;set request.jwt.claim.sub="+uid);
await run(`
 create role authenticated;create role anon;create schema app_private;create schema auth;
 grant usage on schema auth,app_private to authenticated;
 create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
 create function app_private.has_role(text) returns boolean language sql stable as $$ select auth.uid()=${owner} and $1='owner' $$;
 create table auth.users(id uuid primary key);insert into auth.users values(${customer}),(${owner}),(${other});
 create table profiles(id uuid,first_name text,last_name text);insert into profiles values(${customer},'A','Test');
 create table settings(id int,business_name text,phone text,email text);insert into settings values(1,'Farm',null,null);
 create table subscriptions(id uuid,user_id uuid,invoice_id uuid,plan text,deliveries int,discount_amount numeric,
   interval_days smallint,applied_credit numeric,reward_used numeric);
 create table orders(id uuid primary key,user_id uuid default ${customer},delivery_date date default current_date,
   payment_method text default 'manual_upi',payment_status text default 'unverified',status text default 'pending_review',
   coupon_discount numeric default 0, coupon_code text, total_amount numeric,delivery_fee numeric default 0,delivered_at timestamptz,
   area text default 'North',delivery_address text default '1',pin_code text default '504208',subscription_id uuid,plan_day smallint);
 create table payments(order_id uuid,status text,verified_at timestamptz);
 create table order_items(id uuid default gen_random_uuid(),order_id uuid,product_name text,size text,quantity int,unit_price numeric);
`);
const dir=new URL("../supabase/migrations/",import.meta.url);
await run(readFileSync(new URL(readdirSync(dir).find(n=>n.endsWith("_invoices_and_business_accounts.sql")),dir),"utf8"));
const docs="select * from billing_documents order by serial_no";
const post=(key,cat,amount,bill="null",date=today)=>"select book_entry("+id(key)+","+date+",'"+cat+"',"+amount+",'test',"+bill+",false)";
const undo=key=>"select book_entry("+id(key)+",null,null,null,null,null,true)";
await run(`
 insert into orders(id,total_amount,delivery_fee,coupon_discount,coupon_code) values(${id(10)},95,5,10,'TEN'),(${id(11)},100,0,0,null);
 insert into order_items(order_id,product_name,size,quantity,unit_price) values(${id(10)},'Milk','1 L',2,50);
 update orders set status='rejected' where id=${id(11)};update orders set status='accepted' where id=${id(10)};
 update profiles set first_name='Changed';update order_items set product_name='Changed';
`);
let d=await rows(docs);assert.equal(d.length,1);assert.equal(d[0].settled_at,null);
assert.equal(d[0].customer,'A Test');assert.equal(d[0].lines[0].product,'Milk');
assert.equal(+d[0].amount,95);assert.equal(+d[0].discount,10);
await run("set role anon");await assert.rejects(rows(docs),/permission/);
await login(other);assert.equal((await rows(docs)).length,0);
await login(customer);assert.equal((await rows(docs)).length,1);
await assert.rejects(run("update billing_documents set refunded=90"),/permission/);
await assert.rejects(run(post(80,"goods",5)),/Owner/);
await login(owner);await assert.rejects(run(post(81,"refund",10,id(10))),/paid/);
await run(`reset role; insert into payments values(${id(10)},'verified',now());
 update orders set status='payment_verified',payment_status='verified' where id=${id(10)};
 update orders set status='not_delivered' where id=${id(10)};`);
assert.equal((await rows(docs)).length,1);
await login(owner);await assert.rejects(run(post(81,"refund",10,id(10))),/delivered/);
await run(`reset role;update orders set delivered_at=now(),status='delivered' where id=${id(10)};
 update orders set status='delivered' where id=${id(10)};`);
d=await rows(docs);assert.equal(d.length,2);assert.equal(d[1].kind,'receipt');
assert.equal(+d[1].amount,95);assert.equal(d[1].lines[0].product,'Milk');
console.log("PASS approval, snapshot prices, rejected and missed orders, one receipt per completion, customer isolation");
await login(owner);
for(const [n,key] of ['goods','delivery','other'].entries())await run(post(70+n,key,3.25));
await assert.rejects(run(post(74,'goods',-1)),/date/);
await assert.rejects(run(post(75,'other',3.135)),/amount/);
await assert.rejects(run(post(76,'goods',1,'null',today+'+1')),/date/);
await run(post(81,'refund',25,id(10)));await assert.rejects(run(post(81,'refund',25,id(10))),/duplicate/);
await assert.rejects(run(post(82,'refund',71,id(10))),/exceed/);
assert.equal(+(await rows(docs))[0].refunded,25);
await run(undo(81));await assert.rejects(run(undo(81)),/voided/);assert.equal(+(await rows(docs))[0].refunded,0);
await login(customer);assert.equal((await rows("select * from business_entries")).length,0);
console.log("PASS expense privacy, date and amount limits, duplicate refund rollback, earned cap and reversal");
await run("reset role");
for(const [key,visits,interval,offer,reward,credit,skipped] of [[100,7,1,0,0,0,0],[200,15,2,32.19,5.05,24.30,2],[300,90,1,89.87,30.79,100,0],[400,7,1,0,0,700,0]]){
 const amount=(100*visits-offer-reward-credit).toFixed(2),plan=visits===7?'trial7':visits===15?'monthly30':'quarterly90';
 await run(`insert into subscriptions values(${id(key)},${customer},${id(key+1)},'${plan}',${visits},${offer},${interval},${credit},${reward});
 insert into orders(id,subscription_id,plan_day,total_amount,payment_method) values(${id(key+1)},${id(key)},1,${amount},'${+amount?'manual_upi':'plan_credit'}');
 insert into order_items(order_id,product_name,size,quantity,unit_price) values(${id(key+1)},'Milk','1 L',2,50);
 update orders set payment_status='verified',status='payment_verified' where id=${id(key+1)};
 insert into orders(id,subscription_id,plan_day,total_amount,status,payment_status)
 select gen_random_uuid(),${id(key)},1+i*${interval},0,'payment_verified','verified' from generate_series(1,${visits-1}) i;
 update orders set status='delivered',delivered_at=now() where subscription_id=${id(key)} and plan_day<>1+(${skipped}-1)*${interval};`);
 const list=await rows("select * from billing_documents where invoice_order="+id(key+1));
 const receipts=list.filter(r=>r.kind==='receipt');
 assert.equal(list.length-receipts.length,1);assert.equal(receipts.length,visits-(skipped?1:0));
 const cents=Math.round((+amount+credit)*100);
 for(const r of receipts){
  assert.equal(Math.round(+r.amount*100),Math.round(cents*r.visit/visits)-Math.round(cents*(r.visit-1)/visits));
  assert.equal(+r.gross,100);
 }
}
console.log("PASS trial, alternate days, skipped visit, 90 visits, paise allocation, credits and rewards");
await db.close();
