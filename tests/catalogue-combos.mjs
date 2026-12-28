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
await db.close();
