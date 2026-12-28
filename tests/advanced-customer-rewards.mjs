import {PGlite} from '@electric-sql/pglite';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {planReward} from '../plan-billing.js';
import {fileURLToPath} from 'node:url';
const folder=fileURLToPath(new URL('../supabase/migrations/',import.meta.url));
const db=new PGlite();
const user=crypto.randomUUID(),owner=crypto.randomUUID(),driver=crypto.randomUUID(),v=crypto.randomUUID(),friend=crypto.randomUUID(),unverified=crypto.randomUUID(),other=crypto.randomUUID();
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
const day="(now() at time zone 'Asia/Kolkata')::date";
const snapshot=async()=>(await q("select public.owner_control_snapshot() s"))[0].s;
const set=async(key,enabled,rev)=>(await q("select public.owner_set_store_control($1,$2,$3) s",[key,enabled,rev]))[0].s;
const payment=async(key,enabled,rev)=>(await q("select public.owner_set_payment_control($1,$2,$3) s",[key,enabled,rev]))[0].s;
const notice=async(text,rev)=>(await q("select public.owner_set_maintenance_notice($1,$2) s",[text,rev]))[0].s;
const key=crypto.randomUUID();
const buy=async(k=crypto.randomUUID(),coupon=null)=> (await q("select app_private.create_direct_order($1,$2,"+day+"+1,'6:00 AM - 7:00 AM','manual_upi',null,$3) id",[k,JSON.stringify([{variant_id:v,quantity:2,...(coupon?{coupon_code:'SAVE',expected_coupon_discount:5}:{})}]),coupon?50:55]))[0].id;
const plan=async(k=crypto.randomUUID(),earned=200,used=0)=> (await q("select app_private.request_prepaid_plan($1,$2,"+day+"+1,'6:00 AM - 9:00 AM','manual_upi',null,$3,'monthly30',1) id",[k,JSON.stringify([{variant_id:v,quantity:2,expected_credit:0,expected_reward_used:used,expected_reward_earned:earned}]),1377-used]))[0].id;

await admin(`
alter table orders add primary key(id),add column delivered_at timestamptz,add column driver_id uuid,add column vehicle_id uuid;
create table auth.users(id uuid primary key,email_confirmed_at timestamptz,deleted_at timestamptz,is_anonymous boolean default false,banned_until timestamptz);
insert into auth.users(id,email_confirmed_at) values('${user}',now()),('${owner}',now()),('${driver}',now()),('${friend}',now()),('${other}',now()),('${unverified}',null);
create table user_roles(user_id uuid primary key,role text);insert into user_roles values('${owner}','owner'),('${driver}','delivery');
insert into profiles select x,'Customer','9000000000','Sample','Sample','504208',null from unnest(array['${owner}'::uuid,'${driver}'::uuid,'${friend}'::uuid,'${unverified}'::uuid,'${other}'::uuid]) x;
alter table orders enable row level security;
create policy test_order_read on orders for select to authenticated using(user_id=auth.uid() or app_private.has_role('owner') or driver_id=auth.uid() and app_private.has_role('delivery'));
alter table subscriptions enable row level security;
create policy test_sub_read on subscriptions for select to authenticated using(user_id=auth.uid() or app_private.has_role('owner'));
create table billing_documents(order_id uuid,kind text,settled_at timestamptz,gross numeric,discount numeric,refunded numeric);
`);
await run(fs.readFileSync(folder+'20261228014631_advanced_customer_rewards.sql','utf8'));
const overview=async()=>(await q('select customer_reward_overview() s'))[0].s;
const cfg=async()=>(await q('select * from reward_program'))[0];
const prize=async(id,label,kind,credit,weight,stock,enabled,wheel,rev)=>(await q('select owner_save_reward_prize($1,$2,$3,$4,$5,$6,$7,$8,$9) id',[id,label,kind,credit,weight,stock,enabled,wheel,rev]))[0].id;
const program=async(spin,daily,member,referral,gift,rev,refTotal=2)=>(await q('select owner_set_reward_program($1,$2,$3,$4,2,$5,1,3,10,5,50,2,$6,$7) rev',[spin,daily,member,referral,gift,refTotal,rev]))[0].rev;
const spin=async(key,version)=>(await q('select spin_customer_reward($1,$2) s',[key,version]))[0].s;
const creditPrize=crypto.randomUUID(),giftPrize=crypto.randomUUID(),request=crypto.randomUUID();
await who(owner);let settings=await cfg();assert.equal(settings.spin_enabled,false);
await who(driver);assert.equal(await overview(),null);await assert.rejects(spin(request,settings.wheel_version),/Verified customer/);
await who(unverified);assert.equal(await overview(),null);await assert.rejects(spin(request,settings.wheel_version),/Verified customer/);
await who(user);assert.equal((await overview()).spin_enabled,false);await assert.rejects(spin(request,settings.wheel_version),/paused/);
await assert.rejects(prize(creditPrize,'₹10 plan credit','credit',10,1,1,true,true,settings.revision),/Owner access/);
await assert.rejects(run("insert into reward_awards(user_id,source,label,kind,credit_amount) values(auth.uid(),'spin','Fake','credit',999)"),/permission denied/);
await who(owner);await assert.rejects(program(true,false,false,false,null,settings.revision),/Add an enabled/);
await prize(creditPrize,'₹10 plan credit','credit',10,1,1,true,true,settings.revision);
await assert.rejects(prize(giftPrize,'Sprouts + banana','gift',0,3,2,true,false,settings.revision),/changed/);
settings=await cfg();await prize(giftPrize,'Sprouts + banana','gift',0,3,2,true,false,settings.revision);
settings=await cfg();await program(true,true,true,true,giftPrize,settings.revision);
await who(user);let o=await overview();assert.equal(o.prizes.length,1);assert.equal(o.membership,'Green');
const a=await spin(request,o.wheel_version);assert.equal(Number(a.credit_amount),10);assert.equal(a.kind,'credit');
assert.equal((await spin(request,o.wheel_version)).id,a.id);assert.equal((await spin(crypto.randomUUID(),o.wheel_version)).id,a.id);
assert.equal(Number((await q('select available_reward from plan_balances where user_id=auth.uid()'))[0].available_reward),10);
await who(friend);assert.equal((await overview()).prizes.length,0);assert.equal((await q('select * from reward_awards')).length,0);
await assert.rejects(spin(crypto.randomUUID(),o.wheel_version),/changed/);
await who(user);const code=(await q('select get_customer_referral_code() c'))[0].c;assert.match(code,/^[0-9A-F]{12}$/);
await assert.rejects(q('select apply_customer_referral($1,$2)',[code,(await overview()).revision]),/not eligible/);
await who(friend);o=await overview();const referral=(await q('select apply_customer_referral($1,$2) id',[code,o.revision]))[0].id;
assert.equal((await q('select apply_customer_referral($1,$2) id',[code,o.revision]))[0].id,referral);
assert.equal((await overview()).incoming_referral.status,'pending');assert.equal((await q('select * from reward_referrals')).length,0);
await who(owner);await assert.rejects(q('select owner_review_referral($1,true)',[referral]),/verified qualifying/);
// Create representative fulfilled orders and corresponding verified invoice snapshots.
const delivered=async(whoId,offset,paid='verified',gross=60,refund=0)=>{
 const order=crypto.randomUUID();
 await admin(`insert into orders(id,user_id,delivery_date,delivered_at,status,payment_status,payment_method,total_amount,delivery_fee)
 values('${order}','${whoId}',${day}-${offset},((${day}-${offset})::timestamp at time zone 'Asia/Kolkata')+interval '1 minute','delivered','${paid}','manual_upi',${gross},0);
 insert into billing_documents values('${order}','invoice',case when '${paid}' in ('verified','paid_cash') then now() else null end,${gross},0,${refund});`);
 return order;
};
await delivered(friend,2,'cash_due',100);await delivered(friend,1,'verified',60,20);
await who(owner);await assert.rejects(q('select owner_review_referral($1,true)',[referral]),/verified qualifying/);
await delivered(friend,0,'verified',60,0);await who(owner);await q('select owner_review_referral($1,true)',[referral]);await q('select owner_review_referral($1,true)',[referral]);
await who(friend);assert.equal((await overview()).incoming_referral.status,'approved');assert.equal(Number((await overview()).available_reward),5);
await who(user);assert.equal(Number((await overview()).available_reward),20);assert.equal((await overview()).approved_referrals,1);
// Real existing prepaid request consumes the new credits; no second payment for them.
const planId=await plan(crypto.randomUUID(),0,20);assert.ok(planId);
assert.equal(Number((await q('select available_reward from plan_balances where user_id=auth.uid()'))[0].available_reward),0);
await who(owner);settings=await cfg();await prize(giftPrize,'Sprouts + banana','gift',0,3,2,true,true,settings.revision);
await who(friend);o=await overview();assert.equal(o.daily_eligible,true);assert.equal(o.membership,'Silver');
const spinGift=await spin(crypto.randomUUID(),o.wheel_version);assert.equal(spinGift.kind,'gift');
const target=crypto.randomUUID();
await admin(`insert into orders(id,user_id,delivery_date,status,payment_status,payment_method,total_amount,delivery_fee)
 values('${target}','${friend}',${day}+1,'payment_verified','verified','manual_upi',60,0);
 update orders set status='assigned',driver_id='${driver}' where id='${target}';`);
await who(owner);let gifts=await q("select * from reward_awards where fulfillment_order=$1 order by source",[target]);assert.equal(gifts.length,2);assert.equal(gifts[0].source,'daily');assert.equal(gifts[1].source,'spin');
assert.equal((await q('select remaining from reward_prizes where id=$1',[giftPrize]))[0].remaining,0);
await assert.rejects(q('select owner_reserve_daily_reward($1)',[target]),/No new daily gift/);
await assert.rejects(q('select owner_confirm_reward_gift($1)',[gifts[0].id]),/after its delivery/);
await who(driver);assert.equal((await q('select * from reward_awards')).length,2);await assert.rejects(q('select owner_confirm_reward_gift($1)',[gifts[0].id]),/Owner access/);
await who(other);assert.equal((await q('select * from reward_awards')).length,0);assert.equal((await overview()).prizes.length,0);
await admin(`update orders set status='delivered',delivered_at=now() where id='${target}'`);await who(owner);
await q('select owner_confirm_reward_gift($1)',[gifts[0].id]);await q('select owner_confirm_reward_gift($1)',[gifts[0].id]);
assert.ok((await q('select fulfilled_at from reward_awards where id=$1',[gifts[0].id]))[0].fulfilled_at);
settings=await cfg();await program(false,false,false,false,giftPrize,settings.revision);await who(friend);
assert.equal((await overview()).spin_enabled,false);assert.equal(Number((await overview()).available_reward),5);
console.log('PASS advanced promotion controls, verified accounts, no client writes, one daily spin, inventory, idempotent referral and real prepaid reward reservation, verified delivery streak, gift assignment, driver isolation, fulfillment, existing rewards preserved');

// Private opt-ins share the real rewards ledger, inventory and delivery workflow.
await admin(`create table notifications(user_id uuid,kind text,message text,related_id uuid);
 create function app_private.route_skipped(p_order uuid) returns boolean language sql stable as
 $$select exists(select from public.delivery_skips where order_id=p_order)$$;`);
await run(fs.readFileSync(folder+fs.readdirSync(folder).find(n=>n.endsWith('birthday_anniversary_gifts.sql')),'utf8'));
assert.deepEqual((await q(`select app_private.occasion_day(229,2028)::text leap,app_private.occasion_day(229,2027)::text ordinary,
 app_private.occasion_start(1231,'2027-01-01')::text rollover`))[0],{leap:'2028-02-29',ordinary:'2027-02-28',rollover:'2026-12-31'});
const offers=async()=>(await q('select owner_occasion_offers() s'))[0].s;
const mine=async()=>(await q('select my_occasions() s'))[0].s;
const fruit=crypto.randomUUID(),md=(await q("select to_char("+day+",'MMDD')::int md"))[0].md;
const saveOffer=(row,enabled=true,id=fruit,days=7)=>q("select owner_save_occasion($1,$2,$3,$4,'Celebrate!', $5)",[row.occasion,enabled,id,days,row.revision]);
const opt=(row,date=md,label=row.gift)=>q("select save_occasion_date($1,$2,$3,$4,$5)",[row.occasion,date,row.revision,row.offer_revision,label]);
await who(user,'anon');await assert.rejects(mine(),/permission denied/);
await who(user);assert.deepEqual(await mine(),[]);await assert.rejects(offers(),/Owner access/);
await who(owner);await assert.rejects(q('select * from app_private.occasion_dates'),/permission denied/);
const disabled=(await offers()).offers;assert.deepEqual(disabled.map(x=>x.enabled),[false,false]);
await prize(fruit,'Bananas','gift',0,1,2,true,true,(await cfg()).revision);
await assert.rejects(saveOffer(disabled[0],true,creditPrize),/physical gift/);
await assert.rejects(saveOffer(disabled[0],true,fruit,32),/1 to 31/);
for(const row of disabled)await saveOffer(row);
await assert.rejects(saveOffer(disabled[0]),/Offer changed/);
await who(user);
let [birthday,anniversary]=await mine();
assert.equal(birthday.occasion,'birthday');
await assert.rejects(saveOffer(disabled[0]),/Owner access/);
await assert.rejects(opt(birthday,230),/valid month/);
await assert.rejects(opt(birthday,229,'Unexpected gift'),/Gift changed/);
await assert.rejects(opt({...birthday,offer_revision:disabled[0].revision}),/Offer changed/);
await opt(birthday,229);await assert.rejects(opt(birthday),/Date changed/);
let saved=(await mine())[0];assert.equal(saved.month_day,229);
await opt(saved);await opt(anniversary);await assert.rejects(opt(saved,null),/Date changed/);
await who(other);assert.ok((await mine()).every(x=>!x.month_day));await assert.rejects(opt(saved,null),/Date changed/);
for(const id of [driver,unverified,owner]){
 await who(id);assert.deepEqual(await mine(),[]);await assert.rejects(opt(birthday),/Verified customer/);
}
assert.ok((await offers()).offers.every(r=>r.upcoming===1&&r.enrolled===1));
const makeDelivery=async(offset=1,pay='verified',skip=false)=>{
 const id=crypto.randomUUID();
 await admin(`insert into orders(id,user_id,delivery_date,status,payment_status,payment_method,total_amount,delivery_fee)
 values('${id}','${user}',${day}+${offset},'payment_verified','${pay}','manual_upi',60,0);
 ${skip?"insert into delivery_skips values('"+id+"');":""}
 update orders set status='assigned',driver_id='${driver}' where id='${id}';`);
 return id;
};
const awards=()=>q("select * from reward_awards where occasion_year is not null");
const retry=id=>q("select owner_check_occasion_gifts($1) n",[id]);
await makeDelivery(7);await makeDelivery(1,'pending');await makeDelivery(1,'verified',true);
assert.equal((await awards()).length,0);
const due=await makeDelivery();await who(owner);
let issued=await awards();assert.equal(issued.length,2);assert.ok(issued.every(x=>x.fulfillment_order===due&&Number(x.credit_amount)===0));
assert.ok((await offers()).offers.every(r=>r.pending===1));
assert.equal((await q('select remaining from reward_prizes where id=$1',[fruit]))[0].remaining,0);
await prize(fruit,'Bananas','gift',0,1,2,true,true,(await cfg()).revision);
await assert.rejects(retry(due),/No new gifts/);await makeDelivery(2,'cash_due');
assert.equal((await awards()).length,2);
assert.equal((await q("select * from notifications where kind='occasion_gift' and message like 'Celebrate!%'")).length,2);
await who(driver);await assert.rejects(retry(due),/Owner access/);await assert.rejects(q('select * from app_private.occasion_dates'),/permission denied/);
await who(user);assert.equal((await overview()).awards.filter(a=>a.fulfillment_order===due).length,2);
await admin(`update orders set status='delivered',delivered_at=now() where id='${due}'`);
await who(owner);for(const a of issued)await q('select owner_confirm_reward_gift($1)',[a.id]);
assert.ok((await offers()).offers.every(r=>r.handed===1&&r.pending===0));
await prize(fruit,'Bananas and nuts','gift',0,1,1,true,true,(await cfg()).revision);
await who(user);assert.ok((await mine()).every(x=>!x.accepted));
await who(owner);for(const row of (await offers()).offers)await saveOffer(row,false);
assert.equal((await offers()).changes.length,4);
await who(user);for(const row of await mine()){assert.equal(row.enabled,false);await opt(row,null);}
assert.deepEqual(await mine(),[]);
// Replenishment and late opt-in can reserve once on an existing route, with fresh consent.
await who(owner);
await prize(fruit,'Bananas and nuts','gift',0,1,0,true,true,(await cfg()).revision);
await saveOffer((await offers()).offers[0]);
await who(other);await opt((await mine())[0]);
const late=crypto.randomUUID();
await admin(`insert into orders(id,user_id,delivery_date,status,payment_status,payment_method,total_amount,delivery_fee,driver_id)
 values('${late}','${other}',${day},'assigned','cash_due','cod',60,0,'${driver}');`);
await who(owner);await assert.rejects(retry(late),/No new gifts/);
await prize(fruit,'Bananas alone','gift',0,1,1,true,true,(await cfg()).revision);
await assert.rejects(retry(late),/No new gifts/);
await who(other);const revised=(await mine())[0];assert.equal(revised.accepted,false);await opt(revised);
await who(owner);assert.equal((await retry(late))[0].n,1);await assert.rejects(retry(late),/No new gifts/);
assert.equal((await awards()).length,3);
await who(other);await opt((await mine())[0],null);
assert.equal((await overview()).awards.filter(a=>a.fulfillment_order===late).length,1);
console.log('PASS private celebration dates, consent, leap days, owner controls, annual limits, stock, notices and handover');
await db.close();
