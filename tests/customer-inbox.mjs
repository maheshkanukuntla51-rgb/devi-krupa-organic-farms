// Standalone, isolated SQL integration test. Run with @electric-sql/pglite installed.
import {PGlite} from "@electric-sql/pglite";
import {readFileSync,readdirSync} from "node:fs";
import assert from "node:assert/strict";

const db=new PGlite();
const run=sql=>db.exec(sql);
const id=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const alice=id(1),bob=id(2);
const today="(now() at time zone 'Asia/Kolkata')::date";
await run(`
create role authenticated; create role anon;
create schema app_private;create schema auth;
grant usage on schema app_private,auth to authenticated;
create function auth.uid() returns uuid language sql stable as
 $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
create table public.notifications(id uuid primary key default gen_random_uuid(),user_id uuid,kind text not null,message text not null,
 delivery_channel text not null default 'in_app',status text not null default 'queued'
 check(status in ('queued','delivered','failed','draft')),created_at timestamptz not null default now());
alter table public.notifications enable row level security;
grant select,update,insert on public.notifications to authenticated;
create policy own on public.notifications for select to authenticated using(user_id=auth.uid());
create table public.orders(id uuid primary key,user_id uuid,subscription_id uuid,plan_day smallint,delivery_date date default current_date,
 delivery_slot text default '6:00 AM - 9:00 AM',payment_method text default 'manual_upi',status text default 'pending_review',
 payment_status text not null default 'unverified',driver_id uuid);
create table public.settings(id integer,launch_announced boolean,registration_open boolean,ordering_open boolean);
create table public.payments(order_id uuid,status text);
create table public.registrations(id uuid primary key default gen_random_uuid(),user_id uuid unique,response text);
create table public.subscriptions(id uuid primary key,user_id uuid,plan text,start_date date,end_date date,status text,
 payment_status text,invoice_id uuid,created_at timestamptz default now());
insert into public.settings values(1,false,true,false);
`);
const dir=new URL("../supabase/migrations/",import.meta.url);
await run(readFileSync(new URL(readdirSync(dir).find(f=>f.endsWith("_customer_notification_inbox.sql")),dir),"utf8"));
const login=async user=>run("reset role;set role authenticated;set request.jwt.claim.sub='"+user+"'");
const admin=async sql=>run("reset role;"+sql);
async function list(user=alice,read=[],unread=false,offset=0){
 const r=await db.query("select public.customer_inbox($1,$2,$3,$4) as inbox",[user,read,unread,offset]);
 return r.rows[0].inbox;
}
const kinds=res=>res.items.map(i=>i.kind);
await run("set role anon");
await assert.rejects(list(),/permission denied/);
await login(alice);
await assert.rejects(list(bob),/Sign in/);
await assert.rejects(list(alice,Array(11).fill(id(99))),/Refresh/);
await assert.rejects(run("insert into notifications(kind,message,user_id) values('completed','forged','"+alice+"')"),/row-level security/);
await admin(`insert into registrations(user_id) values('${alice}');
 insert into notifications(user_id,kind,message,delivery_channel,status) values
 ('${alice}','one','draft','in_app','draft'),('${alice}','two','text','sms','queued'),
 ('${alice}','three','phone','whatsapp','delivered'),('${alice}','four','failed','in_app','failed');
 update settings set launch_announced=true;update settings set launch_announced=true;
 insert into registrations(user_id) values('${bob}');`);
await login(alice);
let snapshot=await list();
assert.deepEqual(kinds(snapshot).sort(),["launch_invitation","registration"]);
const registration=snapshot.items.find(i=>i.kind==="registration").id;
await login(bob);assert.equal((await list(bob,[registration])).unread,2);
await login(alice);assert.equal((await list()).unread,2);
assert.equal((await list(alice,[registration],true)).total,1);
assert.equal((await list(alice,[registration])).unread,1);
await admin("update settings set registration_open=false");
await login(alice);assert.equal((await list()).unread,0);
await admin("update settings set registration_open=true;update registrations set response='interested' where user_id='"+alice+"';update settings set ordering_open=true;");
await login(alice);assert.deepEqual(kinds(await list()).sort(),["interest","registration","store_open"]);
console.log("PASS sign-in, isolation, private read receipts, registration, invitations and interest");
await admin(`insert into orders(id,user_id,subscription_id,plan_day) values('${id(10)}','${alice}','${id(8)}',1);
 update orders set status='accepted';
 insert into payments values('${id(10)}','unverified');update payments set status='rejected';
 update orders set payment_status='verified',status='payment_verified';
 insert into orders(id,user_id,subscription_id,plan_day,payment_status,status)
 select gen_random_uuid(),'${alice}','${id(8)}',i,'verified','payment_verified' from generate_series(2,90) i;
 update orders set status='assigned' where plan_day=1;update orders set status='assigned' where plan_day=1;
 update orders set status='out_for_delivery' where plan_day=1;
 update orders set status='not_delivered' where plan_day=1;`);
await login(alice);snapshot=await list();
assert.equal(snapshot.total,10);
for(const k of ["order_requested","order_accepted","payment_review","payment_confirmed","scheduled","on_route","missed"])
 assert.equal(kinds(snapshot).filter(v=>v===k).length,1);
await admin(`update orders set status='assigned' where plan_day=1;
 update orders set status='out_for_delivery' where plan_day=1;`);
await admin(`update orders set status='delivered' where plan_day=1;`);
await admin(`begin;insert into orders(id,user_id) values(gen_random_uuid(),'${alice}');rollback;`);
await login(alice);snapshot=await list();assert.equal(snapshot.total,13);assert.equal(snapshot.items[0].kind,"completed");
assert.equal((await list(alice,[],false,10)).items.length,3);
assert.equal((await list(alice,snapshot.items.map(i=>i.id),true)).total,2);
console.log("PASS one bill for 90 visits, rejection, assignment, retry, delivery, rollback and pagination");
const plan=(n,type,days,state="active")=>`insert into subscriptions values('${id(n)}','${bob}','${type}',
 ${today}+${days}-${type==="trial7"?6:29},${today}+${days},'${state}','verified','${id(n+100)}',now()+interval '${n} seconds')`;
for(const days of [3,2,1,0,-1]){
 await admin("delete from subscriptions;"+plan(30-days,"trial7",days));await login(bob);
 const inbox=await list(bob),trial=inbox.items.filter(i=>i.kind==="trial_ending");
 assert.equal(trial.length,days>=0&&days<=2?1:0);
 if(trial.length){
  assert.match(trial[0].message,[/today/,/tomorrow/,/two days/][days]);
  assert.equal((await list(bob,[trial[0].id])).unread,inbox.unread-1);
  assert.equal((await list(bob)).total,inbox.total);
 }
}
await admin(plan(60,"monthly30",2));await login(bob);
assert.equal(kinds(await list(bob)).filter(k=>k==="renewal").length,1);
await admin(plan(61,"monthly30",32,"pending"));await login(bob);
assert(!kinds(await list(bob)).includes("renewal"));
await admin("update subscriptions set status='active'");await login(bob);
assert(!kinds(await list(bob)).includes("renewal"));
console.log("PASS trial days 5, 6 and 7, expiry, single daily reminder and renewal suppression");
await db.close();
