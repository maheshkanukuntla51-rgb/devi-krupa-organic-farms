// In-memory integration test only. Run with @electric-sql/pglite installed.
import {PGlite} from '@electric-sql/pglite';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const db=new PGlite();
const uuid=i=>'00000000-0000-4000-8000-'+String(i).padStart(12,'0');
await db.exec(`
create role anon; create role authenticated; create schema auth; create schema app_private;
create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,deleted_at timestamptz,is_anonymous boolean,banned_until timestamptz);
create table public.profiles(id uuid primary key,first_name text,last_name text);
create table public.user_roles(user_id uuid primary key,role text check(role in ('owner','delivery')));
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
create function app_private.has_role(p_role text) returns boolean language sql stable security definer set search_path='' as $$select exists(select from public.user_roles where user_id=auth.uid() and role=p_role)$$;
grant usage on schema auth,app_private,public to authenticated;
grant select on public.profiles,public.user_roles to authenticated;
grant insert on public.user_roles to authenticated;
alter table public.profiles enable row level security;
alter table public.user_roles enable row level security;
create policy view_profiles on public.profiles for select to authenticated using(id=auth.uid() or app_private.has_role('owner'));
create policy view_roles on public.user_roles for select to authenticated using(user_id=auth.uid() or app_private.has_role('owner'));
create policy owner_only on public.user_roles for insert to authenticated with check(app_private.has_role('owner'));
`);
for(let i=1;i<=8;i++){
 await db.query("insert into auth.users values($1,$2,case when $3 then now() else null end,case when $4 then now() else null end,$5,case when $6 then now()+interval '1 day' else null end)",[uuid(i),'user'+i+'@example.test',i!==3,i===4,i===5,i===6]);
 await db.query("insert into public.profiles values ($1,'Name','Example')",[uuid(i)]);
}
await db.query("insert into public.user_roles values ($1,'owner'),($2,'delivery')",[uuid(1),uuid(7)]);
const run=sql=>db.exec(sql),q=async(sql,args=[])=>(await db.query(sql,args)).rows;
const day="(now() at time zone 'Asia/Kolkata')::date";
await run(`
insert into public.user_roles values('${uuid(8)}','delivery');
create schema storage;
create table storage.objects(bucket_id text,name text);
create table public.delivery_skips(order_id uuid);
create table public.vehicles(id uuid primary key,active boolean);
insert into public.vehicles values('${uuid(9)}',true),('${uuid(10)}',false);
create table public.subscriptions(id uuid primary key,start_date date,end_date date,status text,payment_status text);
insert into public.subscriptions values('${uuid(99)}',${day}-5,${day}-1,'active','verified');
create table public.orders(id uuid primary key,user_id uuid,plan_day int,delivery_address text,area text,pin_code text,maps_url text,
 delivery_date date,delivery_slot text,notes text,total_amount numeric,payment_status text,status text,
 driver_id uuid,vehicle_id uuid,delivery_proof_path text,delivered_at timestamptz,delivery_failure_reason text,delivery_updated_at timestamptz,subscription_id uuid);
grant usage on schema storage to authenticated;
grant select on storage.objects,public.orders,public.vehicles to authenticated;grant update on public.orders to authenticated;
alter table public.orders enable row level security;
create policy orders_access on public.orders to authenticated using(app_private.has_role('owner') or driver_id=auth.uid() or user_id=auth.uid());
create function app_private.route_skipped(p_order uuid) returns boolean language sql stable security definer set search_path='' as $$select exists(select from public.delivery_skips where order_id=p_order)$$;
`);
const migrations=new URL("../supabase/migrations/",import.meta.url);
const sql=key=>fs.readFileSync(new URL(fs.readdirSync(migrations).find(n=>n.endsWith(key+".sql")),migrations),"utf8");
await run(`
alter table profiles add column phone text default '0000000000',add column address text default 'Example',
 add column area text default 'East',add column pin_code text default '504208',add column maps_url text;
alter table orders alter column id set default gen_random_uuid(),add column payment_method text,
 add column request_key uuid,add column delivery_fee numeric,add column coupon_id uuid,add column coupon_code text,add column coupon_discount numeric;
create unique index orders_key on orders(user_id,request_key) where request_key is not null;
alter table subscriptions add column user_id uuid,add column invoice_id uuid,add column plan text,add column deliveries int,
 add column interval_days smallint,add column applied_credit numeric,add column reward_used numeric,add column discount_amount numeric;
create table settings(id int,ordering_open boolean,delivery_fee numeric,delivery_slots text[],delivery_slot_minutes int,
 business_name text,phone text,email text,free_delivery_minimum numeric,free_delivery_from date,free_delivery_until date);
insert into settings values(1,true,5,array['6:00 AM - 9:00 AM'],60,'Farm');
create table direct_payment_settings(id int,upi_enabled boolean,bank_enabled boolean,account_holder text,upi_id text,qr_path text);
create table order_payment_instructions(order_id uuid,method text,account_holder text,upi_id text,qr_path text);
insert into direct_payment_settings values(1,true,false);
create table order_items(id uuid default gen_random_uuid(),order_id uuid,variant_id uuid,product_name text,size text,unit_price numeric,quantity int,line_total numeric);
create table store_delivery_dates(product_id int,available_on date);
create table products(id int,name_en text,active boolean,availability boolean,requires_preferred_date boolean);
insert into products values(1,'Milk',true,true,false);
create table variants(id uuid,product_id int,price numeric,available boolean,size text);
insert into variants values('${uuid(90)}',1,50,true,'1 L');
${sql('loyalty_rewards_and_coupons').match(/create table public\.order_coupons\([\s\S]*?(?=alter table public\.orders)/)[0]}
create table notifications(created_at timestamptz default now(),read_at timestamptz,user_id uuid,kind text,message text,related_id uuid);
create table payments(order_id uuid,amount numeric,method text,status text,verified_at timestamptz,verified_by uuid);
alter table payments enable row level security;
create policy pay_owner on payments to authenticated using(app_private.has_role('owner'));
grant select,insert,update on payments to authenticated;
create table app_private.service_area(id int,active boolean);
insert into app_private.service_area values(1,true);
create function app_private.covers(a app_private.service_area,pin text,link text) returns boolean language sql as $$select a.active$$;
`);
const windows=sql("delivery_prices_and_windows");
await run(windows.slice(windows.indexOf("create function app_private.one_time_slots"),windows.indexOf("revoke all on function app_private.one_time_slots")));
await run(sql("area_dispatch_and_driver_duty"));
await run(sql("invoices_and_business_accounts"));
await run(sql("optional_cash_on_delivery"));
await run(`
create trigger guard_driver_delivery_update before update on orders for each row execute function app_private.guard_driver_order_updates();
create trigger check_delivery_area before insert or update on orders for each row execute function app_private.enforce_delivery_area();
create trigger check_payment_area before insert on payments for each row execute function app_private.enforce_delivery_area();
create trigger order_notice after insert or update of status,payment_status on orders for each row execute function app_private.order_notice();
`);
await run(`
alter table settings add column registration_open boolean default true,add column updated_at timestamptz default now();
alter table direct_payment_settings add column updated_at timestamptz default now(),add column bank_name text,add column account_number text,add column ifsc text;
alter table subscriptions add column reward_on_verification numeric default 0;
alter table settings enable row level security;
create policy settings_read on settings for select using(true);
create policy settings_write on settings for update using(app_private.has_role('owner'));
grant select,update on direct_payment_settings to authenticated;
`);
await run(sql("advanced_owner_controls"));
await run(sql("advanced_business_charges"));
const who=i=>run("reset role; set role authenticated; set request.jwt.claim.sub='"+uuid(i)+"'");
const admin=s=>run("reset role;"+s);

await admin(`
alter table products add primary key(id),alter column id add generated by default as identity(start with 10),add column category_id int,add column name_te text,add column description text,add column display_order int,add column created_at timestamptz default now();
alter table variants add primary key(id),alter column id set default gen_random_uuid();
insert into products(id,name_en,active,availability,requires_preferred_date) values(2,'Eggs',true,true,false),(3,'Ghee',true,true,false);
insert into variants values('${uuid(91)}',2,30,true,'6'),('${uuid(92)}',3,80,true,'50 g');
update direct_payment_settings set cod_enabled=true;
`);
await run(sql('catalogue_combos_inventory'));
const [a,b,c]=[90,91,92].map(uuid),combo=uuid(150);
assert.equal((await q('select count(*)::int n from products where category_id=9'))[0].n,17);
assert.equal((await q('select count(*)::int n from pack_inventory where remaining=0'))[0].n,51);
assert.equal((await q('select * from combo_offers where not enabled')).length,2);
const getStock=async id=>(await q('select * from pack_inventory where variant_id=$1',[id]))[0];
const stock=(id,rev,n)=>q("select owner_pack_stock($1,$2,$3,'lot 1','private source')",[id,rev,n]);
const set=async(id,n)=>stock(id,(await getStock(id)).revision,n);
const watch=(id,on=true)=>q("select set_stock_watch($1,$2)",[id,on]);
const switches=async (state=true)=>q('select owner_catalogue_switches(catalogue_revision,$1,$1) from settings',[state]);
const cfg={label:'Weekend',telugu:'కాంబో',price:65,enabled:true,order_limit:2,pick_count:2,coupon_ok:false,components:[a,b,c].map(variant_id=>({variant_id,quantity:1}))};
const save=(data,rev=null)=>q('select owner_save_combo($1,$2,$3)',[combo,rev,JSON.stringify(data)]);
await who(2);await assert.rejects(save(cfg),/Owner access/);
await assert.rejects(stock(a,uuid(101),3),/Owner access/);
assert.equal((await q('select * from combo_offers')).length,0);
await who(1);await switches();const rev=(await getStock(a)).revision;
await stock(a,rev,1);await assert.rejects(stock(a,rev,100),/Stock changed/);
await set(b,0);await set(c,5);
await assert.rejects(save({...cfg,price:81}),/cheapest/);
await assert.rejects(save({...cfg,components:[cfg.components[0],cfg.components[0]]}),/unique/);
await save(cfg);
await who(3);await assert.rejects(watch(b),/verified/);
await who(2);await watch(b);await watch(b);assert.equal((await q("select * from stock_watches")).length,1);
const report=async()=> (await q("select owner_stock_report() r"))[0].r;
await assert.rejects(report(),/Owner access/);
await who(1);assert.deepEqual((await report()).waiting,[{variant_id:b,requests:1}]);
await switches(false);await who(2);await watch(b,false);await assert.rejects(watch(b),/paused/);
await who(1);assert.equal((await report()).waiting.length,0);await switches();
await who(2);await watch(b);await who(1);await switches(false);await set(b,6);
assert.equal((await report()).history.length,0);await switches();await set(b,7);
assert.equal((await report()).waiting.length,0);assert.equal((await report()).history[0].alerts,1);
await who(2);await assert.rejects(watch(b),/already in stock/);
await admin("");assert.equal((await q("select * from notifications where kind='back_in_stock'")).length,1);
await who(2);assert.equal((await q('select * from pack_inventory')).length,0);
const version=(await q("select revision from combo_offers"))[0].revision;
const selection={combo_id:combo,picks:[a,b],quantity:1,revision:version,expected_price:65,expected_base:80};
const order=async (id,line={},extra=[],total=70)=> (await q("select app_private.create_direct_order($1,$2,"+day+"+1,'6:00 AM - 7:00 AM','cash',null,$3) id",[uuid(id),JSON.stringify([{...selection,...line},...extra]),total]))[0].id;
await assert.rejects(order(171,{expected_price:1}),/expired/);
await assert.rejects(order(171,{picks:[a,a]}),/distinct/);
await assert.rejects(order(171,{picks:[a,uuid(151)]}),/Invalid combo/);
await assert.rejects(order(171,{coupon_code:'SAVE'}),/cannot be combined/);
await assert.rejects(order(171,{quantity:3}),/correct number/);
await assert.rejects(order(171,{},[{variant_id:a,quantity:1}],120),/Insufficient stock/);
const id=await order(171);assert.equal(await order(171),id);
await assert.rejects(order(172),/Insufficient stock/);
await who(1);assert.equal((await getStock(a)).remaining,0);assert.equal((await getStock(b)).remaining,6);
await q('select app_private.review_direct_order($1,false)',[id]);assert.equal((await getStock(a)).remaining,1);assert.equal((await getStock(b)).remaining,7);
await who(2);const approved=await order(172,{},[{variant_id:b,quantity:1}],100);
await who(1);await q('select app_private.review_direct_order($1,true)',[approved]);
let bill=(await q("select * from billing_documents where kind='invoice'"))[0];assert.equal(+bill.discount,15);assert.equal(+bill.gross,110);assert.equal(+bill.amount,100);assert.equal(bill.lines.filter(x=>x.combo_id===combo).length,2);
await save({...cfg,pick_count:3},version);await assert.rejects(save(cfg,version),/changed/);
await switches(false);await who(2);await assert.rejects(order(173),/availability/);
assert.equal((await q('select * from combo_offers')).length,0);
// Reserve all visits at the first invoice, not again on each packing list.
await who(1);
await assert.rejects(q("update orders set combo_discount=0 where id=$1",[approved]),/fixed at checkout/);
await who(1);await set(c,15);
await admin(`
 insert into subscriptions(id,user_id,invoice_id,deliveries,interval_days) values('${uuid(240)}','${uuid(2)}','${uuid(241)}',7,1);
 insert into orders(id,user_id,subscription_id,plan_day,status,area,pin_code,delivery_date,payment_method)
 values ('${uuid(241)}','${uuid(2)}','${uuid(240)}',1,'pending_review','East','504208',${day}+1,'manual_upi'),
 ('${uuid(242)}','${uuid(2)}','${uuid(240)}',2,'pending_review','East','504208',${day}+2,'manual_upi');
 insert into order_items(order_id,variant_id,quantity) values ('${uuid(241)}','${c}',2),('${uuid(242)}','${c}',2);
`);
assert.equal((await getStock(c)).remaining,1);
await admin("update orders set status='rejected' where id='"+uuid(241)+"'");
assert.equal((await getStock(c)).remaining,15);
console.log('PASS 17 spices / 51 sizes, private stock, gated drafts, alerts, pricing, mix and match, shared quantity, retry, rejection, invoice, prepaid reservation and release, role separation');

// Exercise welcome and festival offers through real code redemption, inventory and invoices.
const prior=sql('loyalty_rewards_and_coupons'),rewards=sql('advanced_customer_rewards');
await admin(prior.slice(prior.indexOf('create view public.owner_coupon_usage'),prior.indexOf('grant execute on function app_private.available_order_coupons()')).replace('create function app_private.available_order_coupons','create or replace function app_private.available_order_coupons'));
await run('grant execute on function app_private.available_order_coupons(),public.available_order_coupons() to authenticated;');
await run(rewards.match(/create function app_private\.reward_customer_ok\([\s\S]*?\$\$;/)[0]);
await run(sql('first_order_festival_offers'));
for(const i of [20,21,22]){
 await q("insert into auth.users(id,email_confirmed_at) values($1,now())",[uuid(i)]);
 await q("insert into profiles(id,first_name,last_name) values($1,'Sample','Customer')",[uuid(i)]);
}
const couponList=async()=>(await q("select public.available_order_coupons() d"))[0].d.map(x=>x.code);
const history=async()=>(await q('select public.owner_offer_changes() d'))[0].d;
const offer=(code,type='welcome',title='')=>q(`insert into order_coupons(code,kind,value,starts_on,ends_on,offer_type,offer_title)
 values($1,'amount',10,${day},${day},$2,$3)`,[code,type,title]);
const apply=async(i,code,amount=10)=>(await q(`select app_private.create_direct_order($1,$2,${day}+1,'6:00 AM - 7:00 AM','cash',null,$3) id`,
 [uuid(i),JSON.stringify([{variant_id:c,quantity:1,coupon_code:code,expected_coupon_discount:amount}]),85-amount]))[0].id;
await run("set role anon");await assert.rejects(couponList(),/permission denied/);
await who(2);await assert.rejects(offer('DENY'),/row-level security/);await assert.rejects(history(),/Owner access/);
await who(7);await assert.rejects(history(),/Owner access/);await assert.rejects(offer('DENY'),/row-level security/);
await who(1);await offer('NEW10');await offer('FIRST');await offer('LIGHT','festival','Diwali');await offer('SAVE','regular');
await assert.rejects(offer('EMPTY','festival'),/special_offer_terms/);
await assert.rejects(q("update order_coupons set per_customer=2 where code='FIRST'"),/special_offer_terms/);
await assert.rejects(q("update order_coupons set offer_type='festival' where code='NEW10'"),/permission denied/);
assert.equal((await history()).length,4);await assert.rejects(q('select * from app_private.offer_changes'),/permission denied/);
await who(20);assert.deepEqual(await couponList(),[]);await assert.rejects(apply(300,'NEW10'),/Coupon unavailable/);
await who(1);await q("update order_coupons set active=true");
await q("update order_coupons set kind='percent',value=12.5,total_limit=1 where code='LIGHT'");
await q("update order_coupons set ends_on="+day+"+3,starts_on="+day+"+1 where code='FIRST'");
for(const i of [1,3,4,5,6,7]){
 await who(i);assert.deepEqual(await couponList(),['SAVE']);
}
await who(3);await assert.rejects(apply(302,'NEW10'),/Offer unavailable/);
await who(2);assert.deepEqual(await couponList(),['LIGHT','SAVE']);
await assert.rejects(apply(303,'NEW10'),/first order only/);
await who(20);assert.deepEqual(await couponList(),['NEW10','LIGHT','SAVE']);
await assert.rejects(apply(304,'FIRST'),/Coupon unavailable/);
await who(1);await q("update order_coupons set starts_on="+day+" where code='FIRST'");
await who(20);await assert.rejects(apply(305,'NEW10',15),/Coupon value changed/);
await who(1);await q("update order_coupons set minimum=100 where code='NEW10'");
await who(20);await assert.rejects(apply(305,'NEW10'),/Coupon unavailable/);
await who(1);await q("update order_coupons set minimum=80 where code='NEW10'");
await who(20);
const pending=await apply(306,'NEW10');
assert.equal(await apply(306,'NEW10'),pending);
assert.deepEqual(await couponList(),['LIGHT','SAVE']);
await assert.rejects(apply(307,'FIRST'),/first order only/);
await who(1);await q("select app_private.review_direct_order($1,false)",[pending]);
await who(20);assert.ok((await couponList()).includes('NEW10'));
const welcome=await apply(308,'FIRST');
await who(1);await q('select app_private.review_direct_order($1,true)',[welcome]);
await q("update order_coupons set active=false where code='FIRST'");
const usage=(await q("select * from owner_coupon_usage where code='FIRST'"))[0];
assert.equal(usage.reserved_uses,1);assert.equal(+usage.reserved_discount,10);
const invoice=(await q("select * from billing_documents where order_id=$1 and kind='invoice'",[welcome]))[0];
assert.equal(invoice.coupon,'FIRST');assert.equal(+invoice.amount,75);assert.equal(+invoice.discount,10);
await who(20);assert.deepEqual(await couponList(),['LIGHT','SAVE']);
await apply(309,'LIGHT');await who(21);await assert.rejects(apply(310,'LIGHT'),/limit reached/);
await admin(`insert into subscriptions(id,user_id,status,payment_status) values('${uuid(311)}','${uuid(21)}','pending','unverified')`);
await who(21);await assert.rejects(apply(312,'NEW10'),/first order only/);
await who(22);assert.deepEqual(await couponList(),['NEW10','SAVE']);
await admin("update settings set coupons_enabled=false");await who(22);
assert.deepEqual(await couponList(),[]);await assert.rejects(apply(313,'NEW10'),/Coupons are paused/);
await admin("update settings set coupons_enabled=true;update order_coupons set starts_on="+day+"-5,ends_on="+day+"-1 where code='NEW10'");
await who(22);await assert.rejects(apply(314,'NEW10'),/Coupon unavailable/);await apply(315,'SAVE');
console.log('PASS owner offer access, verified new customers, pending, rejected and prepaid eligibility, festival timing, limits, pricing, invoice, legacy coupons and global pause');
// Test weekly plans on the same catalogue, payment, inventory and billing fixtures.
await admin(`
 alter table subscriptions add column price numeric,add column auto_renew boolean default false,add column created_at timestamptz default now(),
  add constraint subscriptions_interval_days_check check(interval_days in (1,2)),
  alter column status set default 'pending',alter column payment_status set default 'unverified';
 alter table orders alter column status set default 'pending_review',alter column payment_status set default 'unverified';
 alter table settings add column monthly_discount_pct numeric default 10,add column quarterly_discount_pct numeric default 15,
  add column plan_delivery_start time default '06:00',add column plan_delivery_end time default '09:00',
  add column monthly_reward_minimum numeric default 0,add column quarterly_reward_minimum numeric default 0,
  add column monthly_reward numeric default 0,add column quarterly_reward numeric default 0;
 grant select on products,variants to authenticated;
 update settings set ordering_open=true,subscription_requests_enabled=true;
 update direct_payment_settings set upi_enabled=true;
 update variants set price=case when id='${a}' then 50 else 30 end,available=true where id in ('${a}','${b}');
 update products set active=true,availability=true,requires_preferred_date=false where id in (1,2);
`);
const loyaltySQL=sql("loyalty_rewards_and_coupons");
await run(loyaltySQL.slice(loyaltySQL.indexOf("create or replace view public.plan_progress"),loyaltySQL.indexOf("CREATE OR REPLACE FUNCTION app_private.create_direct_order")));
const scheduleSQL=loyaltySQL.slice(loyaltySQL.indexOf("CREATE OR REPLACE FUNCTION app_private.sync_prepaid_schedule()"));
await run(scheduleSQL.slice(0,scheduleSQL.indexOf('$function$;')+11));
await run("create trigger sync_prepaid_schedule before update on orders for each row when(old.subscription_id is not null) execute function app_private.sync_prepaid_schedule()");
await run(sql("weekly_family_essentials"));
await run("grant select on public.order_items to authenticated;update products set name_en='Cow Milk' where id=1");
await run(sql("milk_bottle_register"));
// Ordinary prepaid orders use the same release migrations as family boxes.
// Roll back each customer scenario before running the next one.
const {quote:planQuote}=await import("data:text/javascript;base64,"+fs.readFileSync(new URL("../plan-billing.js",import.meta.url)).toString("base64"));
for(const [term,step,count,days] of [["trial7",1,7,7],["trial7",2,4,7],["monthly30",1,30,30],["monthly30",2,15,30],["quarterly90",1,90,90],["quarterly90",2,45,90]]){
 await run("begin");
 try{
  const mustFail=async(fn,re)=>{
   await run("savepoint blocked");
   await assert.rejects(fn(),re);
   await run("rollback to savepoint blocked;release savepoint blocked");
  };
  await who(1);await set(a,200);await set(b,100);
  const prefs={monthly_discount_pct:10,quarterly_discount_pct:15};
  const quote=planQuote(term,step,13000,500,prefs);
  assert.equal(quote.count,count);assert.equal(quote.fee,0);
  if(term==="trial7")assert.equal(quote.discount,0);
  const total=quote.total/100,lines=[{variant_id:a,quantity:2},{variant_id:b,quantity:1}];
  const ask=async(key,amount=total,kind="manual_upi",offset=2)=>(
   await q("select app_private.request_prepaid_plan($1,$2,"+day+"+$3::int,'6:00 AM - 9:00 AM',$4,null,$5,$6,$7) id",
     [uuid(key),JSON.stringify(lines),offset,kind,amount,term,step]))[0].id;
  await who(2);
  await mustFail(()=>ask(890,total,"cash"),/payment method/);
  await mustFail(()=>ask(890,total,"manual_upi",0),/start date/);
  await mustFail(()=>ask(890,total+0.01),/bill changed/);
  await admin("update settings set subscription_requests_enabled=false");await who(2);
  await mustFail(()=>ask(890),/paused/);
  await admin("update settings set subscription_requests_enabled=true");await who(2);
  const invoice=await ask(890);
  assert.equal(await ask(890),invoice);
  await mustFail(()=>ask(891),/pending plan/);
  await who(1);
  assert.equal((await getStock(a)).remaining,200-count*2);
  assert.equal((await getStock(b)).remaining,100-count);
  assert.equal((await q("select * from orders where subscription_id=(select subscription_id from orders where id=$1)",[invoice])).length,1);
  await q("update orders set status='accepted' where id=$1",[invoice]);
  await admin("insert into payments(order_id,amount,method,status,verified_by,verified_at) select id,total_amount,payment_method,'verified','"+uuid(1)+"',now() from orders where id='"+invoice+"'");
  await who(1);await q("update orders set status='payment_verified',payment_status='verified' where id=$1",[invoice]);
  assert.equal((await getStock(a)).remaining,200-count*2);
  await admin("select 1");
  const [s]=await q("select *,end_date-start_date+1 as days from subscriptions where invoice_id=$1",[invoice]);
  assert.equal(+s.price,total);assert.equal(s.days,days);assert.equal(s.auto_renew,false);
  assert.equal(+s.discount_amount,quote.discount/100);
  const schedule=await q("select plan_day,total_amount,delivery_fee,delivery_date-"+day+" as offset_days from orders where subscription_id=$1 order by plan_day",[s.id]);
  assert.equal(schedule.length,count);
  for(const [i,visit] of schedule.entries()){
   assert.equal(visit.offset_days,2+i*step);
   assert.equal(visit.plan_day,1+i*step);
   assert.equal(+visit.total_amount,i===0?total:0);
   assert.equal(+visit.delivery_fee,0);
  }
  const move=async elapsed=>{
   await q("update subscriptions set start_date="+day+"-$1::int,end_date="+day+"-$1::int+$2::int-1 where id=$3",[elapsed,days,s.id]);
   return (await q("select phase,trial_reminder,renewal_reminder from plan_progress where id=$1",[s.id]))[0];
  };
  const reminder=term==="trial7"?"trial_reminder":"renewal_reminder";
  const start=term==="trial7"?5:days-3;
  assert.equal((await move(start-1))[reminder],false);
  assert.equal((await move(start))[reminder],true);
  assert.equal((await move(days-1))[reminder],true);
  assert.deepEqual(await move(days),{phase:"expired",trial_reminder:false,renewal_reminder:false});
  assert.equal((await q("select count(*)::int n from subscriptions where user_id=$1 and payment_status='verified'",[uuid(2)]))[0].n,1);
  await who(2);
  if(term==="trial7")await mustFail(()=>ask(892),/monthly or quarterly/);
 }finally{await run("rollback")}
}
console.log("PASS standard daily and alternate-day prepaid bills, stock, approvals, payment restrictions, day-six trial reminder, end dates and no automatic renewal");
const familyPacks=[{variant_id:a,quantity:2},{variant_id:b,quantity:1}];
const createBox=(packs)=>q("insert into family_bundles(label,telugu,members,packs) values('Family box','కుటుంబం',3,$1) returning *",[JSON.stringify(packs)]);
await who(2);await assert.rejects(createBox(familyPacks),/row-level security/);
await who(1);await set(a,50);await set(b,25);
await assert.rejects(createBox([familyPacks[0],familyPacks[0]]),/once/);
const box=(await createBox(familyPacks))[0];
await who(2);assert.equal((await q("select * from family_bundles")).length,0);
await who(1);
const liveBox=(await q("update family_bundles set enabled=true where id=$1 returning *",[box.id]))[0];
assert.notEqual(liveBox.revision,box.revision);
const linesWeekly=[{...familyPacks[0],family_id:box.id,family_revision:liveBox.revision,expected_unit_price:50},{...familyPacks[1],expected_unit_price:30}];
const weekly=async(k,lines=linesWeekly,term='monthly30',price=585,step=7)=>(await q("select app_private.request_prepaid_plan($1,$2,"+day+"+2,'6:00 AM - 9:00 AM','manual_upi',null,$3,$4,$5) invoice",[uuid(k),JSON.stringify(lines),price,term,step]))[0].invoice;
await who(2);await assert.rejects(weekly(404),/unavailable/);
await who(1);await q("update settings set family_essentials_enabled=true");
await run("reset role;set role anon");assert.equal((await q("select * from family_bundles")).length,1);
await who(2);
assert.equal((await q("update family_bundles set enabled=false returning id")).length,0);
await assert.rejects(weekly(405,[{...linesWeekly[0],family_revision:box.revision},linesWeekly[1]]),/changed/);
await assert.rejects(weekly(406,[{...linesWeekly[0],quantity:1},linesWeekly[1]]),/contents/);
await assert.rejects(weekly(407,linesWeekly,'trial7'),/unavailable/);
await assert.rejects(weekly(408,linesWeekly,'monthly30',580),/bill changed/);
await assert.rejects(weekly(409,linesWeekly,'monthly30',585,1),/weekly delivery/);
await assert.rejects(weekly(415,[{...linesWeekly[0],expected_unit_price:49},linesWeekly[1]]),/current prices/);
const firstBox=await weekly(410);
assert.equal(await weekly(410),firstBox);
await who(1);
assert.equal((await getStock(a)).remaining,40);
await q("update orders set status='rejected' where id=$1",[firstBox]);
assert.equal((await getStock(a)).remaining,50);
await set(b,12);await who(2);
await assert.rejects(weekly(411,linesWeekly,'quarterly90',1436.50),/stock/);
await who(1);assert.equal((await getStock(a)).remaining,50);await set(b,25);
const verifyBox=async (invoice)=>{
 await q("update orders set status='accepted' where id=$1",[invoice]);
 await admin("insert into payments(order_id,amount,method,status,verified_by,verified_at) select id,total_amount,payment_method,'verified','"+uuid(1)+"',now() from orders where id='"+invoice+"'");
 await who(1);
 await q("update orders set status='payment_verified',payment_status='verified' where id=$1",[invoice]);
};
await who(1);await q("update settings set bottles_enabled=true,bottle_rate_paise=1250");
await who(2);const monthBox=await weekly(412);
await who(4);const quarterBox=await weekly(413,linesWeekly,'quarterly90',1436.50);
await who(1);await q("update family_bundles set enabled=false,label='Changed box'");await q("update settings set family_essentials_enabled=false");
await q("update settings set bottle_rate_paise=2500");
await verifyBox(monthBox);await verifyBox(quarterBox);
await admin("select 1");
for(const [invoice,count] of [[monthBox,5],[quarterBox,13]]){
 const scheduled=await q("select o.plan_day,o.delivery_date-s.start_date as offset_days,o.total_amount,s.family_label from orders o join subscriptions s on o.subscription_id=s.id where s.invoice_id=$1 order by plan_day",[invoice]);
 assert.equal(scheduled.length,count);assert.equal(scheduled[0].family_label,'Family box');
 assert(scheduled.every((x,i)=>x.plan_day===i*7+1&&x.offset_days===i*7&&(!i||+x.total_amount===0)));
}
assert.equal((await getStock(a)).remaining,14);assert.equal((await getStock(b)).remaining,7);
console.log('PASS family draft privacy, owner publishing, stale and invalid requests, weekly terms, stock, rejection, snapshot names and verified schedules');
await who(1);await set(b,25);await who(7);
const ordinaryPlan=await weekly(420,[{variant_id:b,quantity:1}],'monthly30',405,2);
await who(1);
await q("update orders set status='rejected' where id=$1",[ordinaryPlan]);
console.log('PASS alternate-day plan without family metadata');
const vacationSQL=sql("vacation_delivery_credits");
await admin("alter table delivery_skips add primary key(order_id)");
await run(vacationSQL.slice(vacationSQL.indexOf('create function app_private.pause_deliveries'),vacationSQL.indexOf('create or replace function app_private.request_prepaid_plan')));
await run(sql('vacation_resume_and_tracking'));
const vacationPlan=(await q('select id from subscriptions where invoice_id=$1',[monthBox]))[0].id;
const resume=(days=[8,15],amount=234)=>q('select public.resume_deliveries($1,$2,$3) n',[vacationPlan,days,amount]);
const pause=()=>q("select public.pause_deliveries($1,"+day+"+9,"+day+"+16) n",[vacationPlan]);
await who(2);assert.equal((await pause())[0].n,2);assert.equal((await pause())[0].n,0);
await assert.rejects(resume(),/paused/);
await who(1);await q('update settings set vacation_resume_enabled=true');
for(const i of [1,4,7]){await who(i);await assert.rejects(resume(),/verified plan/);}
await run('reset role;set role anon');await assert.rejects(resume(),/permission denied/);
await who(2);await assert.rejects(resume([8,8]),/Schedule changed/);
await assert.rejects(resume([2]),/Schedule changed/);await assert.rejects(resume([8,15],233),/Credit changed/);
await admin("update subscriptions set applied_credit=200,user_id='"+uuid(2)+"' where id='"+uuid(99)+"'");
await who(2);await assert.rejects(resume(),/already in use/);
await admin("update subscriptions set applied_credit=0,user_id=null where id='"+uuid(99)+"'");
await who(2);assert.equal((await resume([8],117))[0].n,1);
await assert.rejects(resume([8],117),/Schedule changed/);
assert.equal((await resume([15],117))[0].n,1);
assert.equal((await q('select sum(credit_reversed)::text reversed from plan_resumes'))[0].reversed,'234.00');
await who(4);assert.equal((await q('select * from plan_resumes')).length,0);
await who(1);assert.equal((await q('select * from plan_resumes')).length,2);
console.log('PASS weekly vacation pause, owner switch, isolated customer access, partial resume, stale previews, spent credit rollback and audit');
const ledger=async()=>q('select * from bottle_register order by delivery_date');
const movement=(key,order,action,units,method,issued=0,returned=0,refunded=0,rate=1250)=>
 q("select public.log_bottles($1,$2,$3,$4,$5,$6,$7,$8,$9) as id",[uuid(key),order,action,units,method,rate,issued,returned,refunded]);
await who(1);assert.deepEqual(await ledger(),[]);
await assert.rejects(movement(500,monthBox,'issue',2,'cash'),/delivered milk/);
// Use the actual first weekly invoice and its later drops. No payment is changed here.
await admin("alter table orders disable trigger user");
await q("update orders set status='delivered' where subscription_id=(select id from subscriptions where invoice_id=$1)",[monthBox]);
await run("alter table orders enable trigger user");
await who(1);
const entries=await ledger();
assert.equal(entries.length,5);assert.ok(entries.every(o=>o.bottle_rate_paise===1250&&+o.packs===2));
const issue=()=>movement(501,monthBox,'issue',2,'upi');
for(const i of [2,7]){await who(i);await assert.rejects(issue(),/Owner access/);}
await run("reset role;set role anon");await assert.rejects(issue(),/permission denied/);
await who(1);
await assert.rejects(movement(502,monthBox,'issue',3,'cash'),/count/);
await assert.rejects(movement(503,monthBox,'issue',1,'none'),/payment method/);
await assert.rejects(movement(504,monthBox,'issue',1,'upi',0,0,0,2500),/balance changed/);
assert.deepEqual(await issue(),await issue());
await assert.rejects(movement(501,monthBox,'issue',1,'upi'),/already used/);
await assert.rejects(movement(505,monthBox,'issue',1,'cash'),/balance changed/);
await assert.rejects(movement(506,monthBox,'refund',1,'cash',2),/exceeds/);
await q("update settings set bottles_enabled=false");
await assert.rejects(movement(507,entries[1].order_id,'issue',1,'cash'),/paused/);
await assert.rejects(movement(508,monthBox,'return',3,'none',2),/Too many/);
await movement(509,monthBox,'return',1,'none',2);
await assert.rejects(movement(510,monthBox,'return',1,'none',2),/balance changed/);
await assert.rejects(movement(511,monthBox,'refund',2,'cash',2,1),/exceeds/);
await movement(512,monthBox,'refund',1,'cash',2,1);
await movement(513,monthBox,'return',1,'none',2,1,1);
await movement(514,monthBox,'refund',1,'upi',2,2,1);
await who(2);const paid=(await ledger())[0];
assert.equal(+paid.issued,2);assert.equal(+paid.returned,2);assert.equal(+paid.refunded,2);
assert.equal((await q('select * from bottle_movements')).length,5);
await assert.rejects(q('delete from bottle_movements'),/permission denied/);
await assert.rejects(q('update orders set bottle_rate_paise=0 where id=$1',[monthBox]),/fixed|access|denied/i);
for(const i of [4,7]){await who(i);assert.deepEqual(await ledger(),[]);assert.deepEqual(await q('select * from bottle_movements'),[]);}
await who(1);assert.equal(+(await q('select total_amount from orders where id=$1',[monthBox]))[0].total_amount,585);
console.log("PASS bottle terms across weekly drops, limits, duplicate requests, staff privacy, partial returns and refunds while paused");
await admin("select 1");
await run(sql('emergency_extra_milk'));
const milkLine={variant_id:a,quantity:1,extra_milk:true,expected_unit_price:50,expected_delivery_fee:5};
const milkOrder=async(key,patch={},price=55,days=1,more=[])=> (await q("select app_private.create_direct_order($1,$2,"+day+"+$3::integer,'6:00 AM - 7:00 AM','manual_upi',null,$4) id",[uuid(key),JSON.stringify([{...milkLine,...patch},...more]),days,price]))[0].id;
await who(2);
await assert.rejects(milkOrder(701),/milk requests are paused/);
assert.deepEqual(await q('update settings set extra_milk_enabled=true returning id'),[]);
await who(1);await q("update settings set extra_milk_enabled=true,extra_milk_limit=2,extra_milk_notice_minutes=30");
await assert.rejects(q("update settings set extra_milk_limit=0"),/check constraint/);
await assert.rejects(q("update settings set extra_milk_notice_minutes=-1"),/check constraint/);
await who(2);
await assert.rejects(milkOrder(702,{variant_id:b,expected_unit_price:30},35),/milk pack/);
await assert.rejects(milkOrder(703,{quantity:3},155),/daily pack/);
await assert.rejects(milkOrder(704,{expected_unit_price:44}),/milk pack/);
await assert.rejects(milkOrder(705,{},55,2),/today or tomorrow/);
await assert.rejects(milkOrder(706,{combo_id:combo}),/one milk/);
await assert.rejects(milkOrder(707,{},55,1,[{variant_id:b,quantity:1}]),/one milk/);
await assert.rejects(milkOrder(708,{},50),/order total changed/);
await assert.rejects(milkOrder(709,{expected_delivery_fee:0}),/Charges/);
await who(1);await set(a,1);await who(2);
await assert.rejects(milkOrder(710,{quantity:2},105),/stock/);
await who(1);await set(a,10);await who(2);
const urgent=await milkOrder(711,{quantity:2},105);
assert.equal(await milkOrder(711,{quantity:2},105),urgent);
await assert.rejects(milkOrder(712),/daily pack/);
const normalMilk=await milkOrder(713,{extra_milk:false});
await who(1);
const info=(await q('select extra_milk_units,status,total_amount,subscription_id from orders where id=$1',[urgent]))[0];
assert.equal(info.extra_milk_units,2);assert.equal(info.status,'pending_review');
assert.equal(+info.total_amount,105);assert.equal(info.subscription_id,null);
assert.equal((await q('select extra_milk_units from orders where id=$1',[normalMilk]))[0].extra_milk_units,0);
await assert.rejects(q("update orders set extra_milk_units=0 where id=$1",[urgent]),/fixed/);
assert.equal((await getStock(a)).remaining,7);
await q("update orders set status='rejected' where id=$1",[urgent]);
assert.equal((await getStock(a)).remaining,9);
await who(2);const later=await milkOrder(714);
await who(1);await q("update settings set extra_milk_enabled=false");
await who(2);assert.equal(await milkOrder(714),later);await assert.rejects(milkOrder(715),/paused/);
await who(1);await q("update settings set delivery_slots=array['8:00 AM - 9:00 AM']");
await assert.rejects(q("update orders set status='accepted' where id=$1",[later]),/passed or changed/);
await q("update settings set delivery_slots=array['6:00 AM - 9:00 AM']");
await q("update orders set status='accepted' where id=$1",[later]);
console.log('PASS emergency milk approval, totals, daily limits, disabled switch, unchanged standard orders, stale price, stock, rejection and retries');
const {careChecks}=await import("./fixtures/care-checks.mjs");
await careChecks({db,admin,run,q,uuid,who,sql,day,monthBox,quarterBox,a,b,getStock});
await (await import("./fixtures/margin-checks.mjs")).margins({admin,q,who,sql,day,monthBox,quarterBox,a,b});
await db.close();
