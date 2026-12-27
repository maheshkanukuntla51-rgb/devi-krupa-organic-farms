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
create table order_coupons(id uuid,code text,active boolean,starts_on date,ends_on date,minimum numeric,per_customer int,total_limit int,kind text,value numeric);
create table notifications(user_id uuid,kind text,message text,related_id uuid);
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
const who=i=>run("reset role; set role authenticated; set request.jwt.claim.sub='"+uuid(i)+"'");
const admin=s=>run("reset role;"+s);
const request=(amount=105)=>q("select app_private.create_direct_order($1,$2,"+day+"+1,'6:00 AM - 7:00 AM','cash',null,$3) id",
 [uuid(91),JSON.stringify([{variant_id:uuid(90),quantity:2}]),amount]);
await who(2);
assert.equal((await q("select app_private.direct_payment_methods() as m"))[0].m.cash,false);
await assert.rejects(request(),/enabled payment/);
await admin("update direct_payment_settings set cod_enabled=true;update app_private.service_area set active=false");
await who(2);await assert.rejects(request(),/unavailable/);
await admin("update app_private.service_area set active=true");await who(2);
await assert.rejects(request(104));const order=(await request())[0].id;assert.equal((await request())[0].id,order);
const approve=()=>q("select app_private.review_direct_order($1,true)",[order]);
await assert.rejects(approve(),/Owner access/);
await admin("update direct_payment_settings set cod_enabled=false");await who(1);await assert.rejects(approve(),/not enabled/);
await admin("update direct_payment_settings set cod_enabled=true");
await who(1);await approve();
assert.equal((await q("select * from dispatch_stops"))[0].payment_status,"cash_due");
assert.equal((await q("select * from billing_documents"))[0].settled_at,null);
await assert.rejects(run("update orders set payment_status='paid_cash'"),/first/);
await assert.rejects(run("insert into payments values('"+order+"',105,'cash','verified')"),/row-level security/);
await assert.rejects(admin("insert into orders(payment_method,payment_status,status,subscription_id,total_amount) values('cash','unverified','pending_review',gen_random_uuid(),100)"),/cash_only_at_handover/);
console.log("PASS disabled by default, area, amount, owner review, duplicate request, plan exclusion, no early settlement");
await admin("update direct_payment_settings set cod_enabled=false; update app_private.service_area set active=false;update settings set ordering_open=false");
await who(1);
const assign=async (driver,status)=>{
 const stamp=(await q("select delivery_updated_at::text as t from orders"))[0].t;
 return q("select public.assign_delivery_order($1,$2,$3,$4,$5)",[order,status,stamp,uuid(driver),uuid(9)]);
};
await assign(7,"accepted");await who(7);
await assert.rejects(run("update orders set status='out_for_delivery'"),/scheduled/);
await admin("alter table orders disable trigger guard_driver_delivery_update;update orders set delivery_date="+day+";alter table orders enable trigger guard_driver_delivery_update");
await who(7);await run("update orders set status='not_delivered',delivery_failure_reason='Customer unavailable'");
await who(1);assert.equal((await q("select * from payments")).length,0);await assign(8,"not_delivered");
const proof=order+"/parcel.jpg";
await admin("insert into storage.objects values('delivery-proofs','"+proof+"')");
await who(8);await run("update orders set status='out_for_delivery'");
const stamp=(await q("select delivery_updated_at::text as t from orders"))[0].t;
const collect=(amount=105,path=proof,time=stamp)=>q("select complete_cash_delivery($1,$2,$3,$4)",[order,time,amount,path]);
await assert.rejects(run("update orders set status='delivered',delivery_proof_path='"+proof+"'"),/cash_only_at_handover/);
await assert.rejects(collect(104),/exact cash/);await assert.rejects(collect(105,proof,null),/exact cash/);
await assert.rejects(collect(105,order+"/missing.jpg"),/matching delivery proof/);
await who(7);await assert.rejects(collect(),/exact cash/);await who(8);
await collect();await assert.rejects(collect(),/exact cash/);
console.log("PASS future dates, failed delivery, retry, disabled after approval, assigned driver, exact amount and mandatory proof");
const verify=(driver=8,amount=105)=>q("select confirm_cash_handover($1,$2,$3)",[order,uuid(driver),amount]);
await assert.rejects(verify(),/Owner access/);
await who(2);assert.equal((await q("select * from billing_documents where settled_at is null and cash_collected_at is not null")).length,2);
await who(1);assert.equal((await q("select * from payments where status='unverified'")).length,1);
await assert.rejects(verify(7),/driver/);await assert.rejects(verify(8,104),/exact cash/);
await verify();await assert.rejects(verify(),/already/);
assert.equal((await q("select * from payments where status='verified' and verified_by=auth.uid()")).length,1);
assert.equal((await q("select * from billing_documents where settled_at is not null")).length,2);
assert.equal((await q("select payment_status from orders"))[0].payment_status,"paid_cash");
await admin("");assert.equal((await q("select * from notifications where kind='payment_confirmed' and message like '%Cash confirmed%'")).length,1);
console.log("PASS pending driver cash across handover, customer receipt, owner-only confirmation, duplicate checks, single verified payment");
await admin("update app_private.service_area set active=true;update settings set ordering_open=true");
await who(2);
const upi=(await q("select app_private.create_direct_order($1,$2,"+day+"+1,'6:00 AM - 7:00 AM','manual_upi',null,105) id",
 [uuid(92),JSON.stringify([{variant_id:uuid(90),quantity:2}])]))[0].id;
await who(1);await q("select app_private.review_direct_order($1,true)",[upi]);
await assert.rejects(q("select public.assign_delivery_order($1,'accepted',null,$2,$3)",[upi,uuid(7),uuid(9)]),/payment not verified/);
await assert.rejects(q("select public.confirm_cash_handover($1,$2,105)",[upi,uuid(7)]),/driver/);
await admin("");assert.equal((await q("select * from order_payment_instructions where method='manual_upi'")).length,1);
console.log("PASS manual UPI acceptance still requires advance verification and cannot use cash handover");
await db.close();
