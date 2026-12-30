import {PGlite} from '@electric-sql/pglite';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {planReward} from '../plan-billing.js';
import {fileURLToPath} from 'node:url';
const folder=fileURLToPath(new URL('../supabase/migrations/',import.meta.url));
const db=new PGlite();
const user=crypto.randomUUID(),owner=crypto.randomUUID(),driver=crypto.randomUUID(),v=crypto.randomUUID();
await db.exec(`
create role authenticated;create role anon;create schema app_private;create schema auth;
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
set request.jwt.claim.sub='${user}';
create table public.settings(id int,ordering_open boolean,delivery_fee numeric,delivery_slots text[],monthly_discount_pct numeric,quarterly_discount_pct numeric);
insert into public.settings values(1,true,4,array['6:00 AM - 9:00 AM','4:00 PM - 7:00 PM'],10,15);
create table public.profiles(id uuid,first_name text,phone text,address text,area text,pin_code text,maps_url text);
insert into public.profiles values('${user}','Test','0000000000','sample','sample','000000',null);
create table public.products(id int,name_en text,active bool, availability bool,requires_preferred_date bool);
insert into public.products values(1,'Sample',true,true,false);
create table public.variants(id uuid,product_id int,price numeric,available bool,size text);
insert into public.variants values('${v}',1,25.50,true,'500 ml');
create table public.direct_payment_settings(id int,bank_enabled bool,upi_enabled bool);
insert into public.direct_payment_settings values(1,true,true);
create table public.store_delivery_dates(product_id int,available_on date);
create table public.delivery_skips(order_id uuid);
create function app_private.has_role(p_role text) returns boolean language sql stable as $$select (auth.uid()='${owner}'::uuid and p_role='owner') or (auth.uid()='${driver}'::uuid and p_role='delivery')$$;
create table public.payments(order_id uuid,status text,amount numeric,verified_by uuid,method text);
grant usage on schema app_private,auth to authenticated;
create table public.orders(id uuid default gen_random_uuid(),user_id uuid,request_key uuid,delivery_address text,area text,pin_code text,maps_url text,delivery_date date,delivery_slot text,notes text,total_amount numeric,delivery_fee numeric,payment_method text,status text,payment_status text,subscription_id uuid,plan_day int);
create unique index order_keys on public.orders(user_id,request_key) where request_key is not null;
create table public.order_items(order_id uuid,variant_id uuid,product_name text,size text,unit_price numeric,quantity int,line_total numeric);
create table public.subscriptions(id uuid,user_id uuid,plan text,start_date date,end_date date,price numeric,invoice_id uuid,interval_days int,deliveries int,discount_amount numeric,applied_credit numeric,status text default 'pending',payment_status text default 'unverified',auto_renew boolean default false,created_at timestamptz default now());
grant select on public.subscriptions,public.orders,public.delivery_skips to authenticated;
`);
const file=fs.readdirSync(folder).find(s=>s.endsWith('delivery_prices_and_windows.sql'));
await db.exec(fs.readFileSync(folder+file,'utf8'));
const old=fs.readFileSync(folder+'20261227034523_vacation_delivery_credits.sql','utf8');
await db.exec(old.slice(old.indexOf('create or replace view public.plan_progress'),old.indexOf('create function app_private.pause_deliveries')));
const promoFile=fs.readdirSync(folder).find(s=>s.endsWith('loyalty_rewards_and_coupons.sql'));
await db.exec(fs.readFileSync(folder+promoFile,'utf8'));
await db.exec("alter table public.orders alter column status set default 'pending_review', alter column payment_status set default 'unverified';create trigger sync_prepaid_schedule before update on public.orders for each row execute function app_private.sync_prepaid_schedule();");
// Fixture mirror of existing access contracts and receiving-details validation.
await db.exec(`
alter table public.settings add column registration_open bool not null default true,add column updated_at timestamptz default now();
alter table public.direct_payment_settings add column cod_enabled bool default false,add column updated_at timestamptz default clock_timestamp(),
 add column account_holder text default 'Farm fixture',add column upi_id text default 'farm@bank',
 add column bank_name text default 'Fixture bank',add column account_number text default '123456789',add column ifsc text default 'ABCD0123456';
create function app_private.fixture_payment_stamp() returns trigger language plpgsql as $$begin new.updated_at=clock_timestamp();return new;end$$;
create trigger fixture_payment_stamp before update on public.direct_payment_settings for each row execute function app_private.fixture_payment_stamp();
alter table public.settings enable row level security;
create policy settings_read on public.settings for select to anon,authenticated using(true);
create policy owner_settings on public.settings for update to authenticated using(app_private.has_role('owner')) with check(app_private.has_role('owner'));
grant select on public.settings to anon,authenticated;grant update on public.settings to authenticated;grant truncate,trigger,references on public.settings to anon,authenticated;
alter table public.direct_payment_settings enable row level security;
create policy owner_payment_read on public.direct_payment_settings for select to authenticated using(app_private.has_role('owner'));
create policy owner_payment_update on public.direct_payment_settings for update to authenticated using(app_private.has_role('owner')) with check(app_private.has_role('owner'));
grant select,update on public.direct_payment_settings to authenticated;
grant select on public.plan_progress,public.plan_balances to authenticated;
`);
const migration=fs.readdirSync(folder).find(s=>s.endsWith('advanced_owner_controls.sql'));
await db.exec(fs.readFileSync(folder+migration,'utf8'));
const run=s=>db.exec(s),q=async(s,args=[])=>(await db.query(s,args)).rows;
const who=async(id,role='authenticated')=>run("reset role;set request.jwt.claim.sub='"+id+"';set role "+role);
const admin=async s=>run("reset role;"+s);
await run(fs.readFileSync(folder+fs.readdirSync(folder).find(f=>f.endsWith('_product_photo_logos.sql')),'utf8'));
const logos='update settings set product_logos_enabled=false where id=1 and product_logos_enabled returning id';
await who('', 'anon');
assert.equal((await q('select product_logos_enabled from settings'))[0].product_logos_enabled,true);
await assert.rejects(run(logos),/permission denied/);
for(const id of [user,driver]){
 await who(id);
 assert.deepEqual(await q(logos),[]);
}
await who(owner);
assert.deepEqual(await q(logos),[{id:1}]);
assert.deepEqual(await q(logos),[]); // stale state cannot overwrite a second device
await who(user);
assert.deepEqual(await q('select product_logos_enabled,ordering_open from settings'),[{product_logos_enabled:false,ordering_open:true}]);
await who(owner);await run('update settings set product_logos_enabled=true');
console.log('PASS only an owner can change the public photo logo switch');
const day="(now() at time zone 'Asia/Kolkata')::date";
const snapshot=async()=>(await q("select public.owner_control_snapshot() s"))[0].s;
const set=async(key,enabled,rev)=>(await q("select public.owner_set_store_control($1,$2,$3) s",[key,enabled,rev]))[0].s;
const payment=async(key,enabled,rev)=>(await q("select public.owner_set_payment_control($1,$2,$3) s",[key,enabled,rev]))[0].s;
const notice=async(text,rev)=>(await q("select public.owner_set_maintenance_notice($1,$2) s",[text,rev]))[0].s;
const key=crypto.randomUUID();
const buy=async(k=crypto.randomUUID(),coupon=null)=> (await q("select app_private.create_direct_order($1,$2,"+day+"+1,'6:00 AM - 7:00 AM','manual_upi',null,$3) id",[k,JSON.stringify([{variant_id:v,quantity:2,...(coupon?{coupon_code:'SAVE',expected_coupon_discount:5}:{})}]),coupon?50:55]))[0].id;
const plan=async(k=crypto.randomUUID(),earned=200,used=0)=> (await q("select app_private.request_prepaid_plan($1,$2,"+day+"+1,'6:00 AM - 9:00 AM','manual_upi',null,$3,'monthly30',1) id",[k,JSON.stringify([{variant_id:v,quantity:2,expected_credit:0,expected_reward_used:used,expected_reward_earned:earned}]),1377-used]))[0].id;
await who(owner);let s=await snapshot();assert.equal(s.ordering_open,true);assert.equal(s.one_time_requests_enabled,true);assert.equal(s.subscription_requests_enabled,true);assert.equal(s.coupons_enabled,true);assert.equal(s.loyalty_earning_enabled,true);
assert.equal(s.cod_enabled,false);assert.ok(!('account_number' in s));assert.ok(!('upi_id' in s));
for(const id of [user,driver]){
 await who(id);await assert.rejects(snapshot(),/Owner access/);await assert.rejects(set('registration_open',false,s.revision),/Owner access/);await assert.rejects(payment('cod_enabled',true,s.payment_revision),/Owner access/);await assert.rejects(notice('X',s.revision),/Owner access/);
 assert.equal((await q('select * from public.owner_control_audit')).length,0);
 await assert.rejects(run("truncate public.settings"),/permission denied/);
 await assert.rejects(run("insert into owner_control_audit(section,previous_state,new_state) values('store','{}','{}')"),/permission denied/);
}
await who('', 'anon');await assert.rejects(run("truncate public.settings"),/permission denied/);await assert.rejects(snapshot(),/permission denied/);await assert.rejects(q("select * from owner_control_audit"),/permission denied/);
await who(user);const initial=await buy(key);await who(owner);s=await snapshot();const original=s.revision;
s=await set('one_time_requests_enabled',false,s.revision);assert.equal(s.one_time_requests_enabled,false);assert.equal(s.ordering_open,true);assert.notEqual(s.revision,original);
await assert.rejects(set('coupons_enabled',false,original),/changed elsewhere/);
await who(user);assert.equal(await buy(key),initial);await assert.rejects(buy(),/one-time orders are paused/);
await who(owner);s=await set('one_time_requests_enabled',true,s.revision);s=await set('subscription_requests_enabled',false,s.revision);
await who(user);await assert.rejects(plan(),/subscription requests and renewals are paused/);
await who(owner);s=await set('subscription_requests_enabled',true,s.revision);
await admin("insert into public.order_coupons(code,kind,value,starts_on,ends_on,active,total_limit) values('SAVE','amount',5,"+day+"-1,"+day+"+3,true,10);update settings set monthly_reward=200,monthly_reward_minimum=1000");
await who(user);const promo=await buy(crypto.randomUUID(),true);assert.equal((await q("select public.available_order_coupons() codes"))[0].codes.length,0); // per-customer limit used
await admin("update order_coupons set per_customer=10 where code='SAVE'");
await who(owner);s=await snapshot();s=await set('coupons_enabled',false,s.revision);
await who(user);assert.equal((await q("select public.available_order_coupons() codes"))[0].codes.length,0);await assert.rejects(buy(crypto.randomUUID(),true),/Coupons are paused/);
await who(owner);s=await set('coupons_enabled',true,s.revision);
await who(user);assert.equal((await q("select public.available_order_coupons() codes"))[0].codes.length,1);
const pkey=crypto.randomUUID(),first=await plan(pkey);
await who(owner);s=await set('loyalty_earning_enabled',false,s.revision);
await who(user);assert.equal(await plan(pkey),first);
await admin("set request.jwt.claim.sub='"+owner+"';update orders set status='accepted' where id='"+first+"';insert into payments values('"+first+"','verified',1377,auth.uid(),'manual_upi');update orders set status='payment_verified',payment_status='verified' where id='"+first+"';update subscriptions set end_date="+day+" where invoice_id='"+first+"'");
await who(user);
const balance=(await q("select available_reward from public.plan_balances where user_id=auth.uid()"))[0];assert.equal(Number(balance.available_reward),200);
await assert.rejects(plan(crypto.randomUUID(),200,200),/reward changed/);
const second=await plan(crypto.randomUUID(),0,200);
await admin("select 1");const row=(await q("select reward_on_verification,reward_used from subscriptions where invoice_id=$1",[second]))[0];
assert.equal(Number(row.reward_on_verification),0);assert.equal(Number(row.reward_used),200);
assert.deepEqual(planReward("monthly30",137700,20000,{monthly_reward:200,monthly_reward_minimum:1000,loyalty_earning_enabled:false}),{used:20000,earned:0});
await who(owner);s=await snapshot();const pr=s.payment_revision;
s=await payment("cod_enabled",true,pr);assert.equal(s.cod_enabled,true);await assert.rejects(payment("bank_enabled",false,pr),/changed elsewhere/);
s=await payment("bank_enabled",false,s.payment_revision);assert.equal(s.bank_enabled,false);
await admin("update direct_payment_settings set upi_enabled=false,upi_id=null");
await who(owner);s=await snapshot();await assert.rejects(payment("upi_enabled",true,s.payment_revision),/Complete verified receiving/);
s=await notice("Temporary maintenance",s.revision);assert.equal(s.maintenance_notice,"Temporary maintenance");assert.equal(s.ordering_open,true);
await assert.rejects(notice("X".repeat(241),s.revision),/240/);
s=await set("ordering_open",false,s.revision);assert.equal(s.ordering_open,false);
await assert.rejects(set("ordering_open",true,s.revision),/Launch readiness/);
const logs=await q("select * from owner_control_audit order by id");
assert.ok(logs.length>=10);assert.ok(logs.some(r=>r.actor_id===owner&&r.section==="payments"));
assert.doesNotMatch(JSON.stringify(logs),/123456789|farm@bank|Fixture bank/);
await assert.rejects(run("delete from owner_control_audit"),/permission denied/);
await who(user);await assert.rejects(buy(),/Ordering is closed/);assert.equal((await q("select * from owner_control_audit")).length,0);
await admin("select 1");await assert.rejects(run("update orders set status='accepted' where id='"+initial+"'"),/Ordering is closed/);assert.equal(Number((await q("select coupon_discount from orders where id=$1",[promo]))[0].coupon_discount),5);
assert.equal((await q("select count(*)::int n from orders where id in ($1,$2,$3,$4)",[initial,promo,first,second]))[0].n,4);
console.log("PASS isolated database: default preservation, owner-only controls/history, stale revisions, one-time and plan gates, idempotency, coupon preservation, loyalty promises/redemption, payment validation, public notice, emergency close and no reopening bypass");
await db.close();

// The vacation preview uses the same cumulative rounding as plan_progress.
const {vacationDates}=await import('../plan-billing.js');
for(const [step,n] of [[1,7],[1,30],[2,15],[7,5],[7,13]]){
 const plan={start_date:'2030-01-01',end_date:'2030-03-31',price:98.02,applied_credit:1.99,interval_days:step,deliveries:n,skipped_days:[1+step]};
 const preview=(resume,day='2029-12-31')=>vacationDates(plan,plan.start_date,plan.end_date,resume,day);
 assert.equal(preview(false).credit+preview(true).credit,10001);
 assert.equal(preview(false).picked.length,n-1);
 assert.equal(preview(false,'2030-01-01').picked.length,n-2);
 assert.deepEqual(preview(true).picked.map(x=>x.day),[1+step]);
}
console.log('PASS vacation credit allocation to the last paise for daily, alternate-day and weekly plans');

const {extraMilkSlots}=await import('../plan-billing.js');
const milkPrefs={delivery_slots:['6:00 AM - 9:00 AM'],delivery_slot_minutes:60,extra_milk_notice_minutes:30};
const morning=Date.parse('2030-01-01T05:30:00+05:30');
assert.equal(extraMilkSlots(milkPrefs,'2030-01-01',morning-1).length,3);
assert.equal(extraMilkSlots(milkPrefs,'2030-01-01',morning).length,2);
assert.equal(extraMilkSlots(milkPrefs,'2030-01-02',morning).length,3);
assert.equal(extraMilkSlots(milkPrefs,'2030-01-03',morning).length,0);
assert.equal(extraMilkSlots({...milkPrefs,extra_milk_notice_minutes:420},'2030-01-02',Date.parse('2030-01-01T23:30:00+05:30')).length,2);
console.log('PASS extra milk lead time, exact cutoff, two-day horizon and midnight in India');
