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

const daySql=day+"+1";
const request=(key,expected,extras={},when=daySql)=>q("select app_private.create_direct_order($1,$2,"+when+",'6:00 AM - 7:00 AM','cash',null,$3) id",
 [uuid(key),JSON.stringify([{variant_id:uuid(90),quantity:2,...extras}]),expected]);
const charges=async(enabled=true,rev=null)=>q("select public.owner_set_charges(false,5,true,3,true,7,"+day+"+1,"+day+"+1,$1,11,$2) s",[enabled,rev||(await q("select charge_revision from settings"))[0].charge_revision]);
await who(2);await assert.rejects(charges(),/Owner access/);
await who(1);const orig=(await q("select charge_revision from settings"))[0].charge_revision;
assert.equal((await q("select handling_enabled from settings"))[0].handling_enabled,false);
await charges();await assert.rejects(charges(true,orig),/changed elsewhere/);
await admin("update direct_payment_settings set cod_enabled=true");
await who(2);
await assert.rejects(request(91,121,{donation_opt_in:true}),/Charges or contribution changed/);
const extras={expected_delivery_fee:0,expected_handling_fee:3,expected_surge_fee:7,expected_donation_amount:11,donation_opt_in:true};
await assert.rejects(request(91,121,{...extras,expected_handling_fee:7,expected_surge_fee:3}),/Charges or contribution changed/);
await assert.rejects(request(91,121,{...extras,donation_opt_in:"true"}),/voluntary donation/);
const order=(await request(91,121,extras))[0].id;
assert.equal((await request(91,121,extras))[0].id,order);
const no=(await request(92,110,{...extras,donation_opt_in:false,expected_donation_amount:0}))[0].id;
const later=(await request(93,103,{...extras,donation_opt_in:false,expected_donation_amount:0,expected_surge_fee:0},day+"+2"))[0].id;
await admin("");
const amounts=(await q("select total_amount,handling_fee,surge_fee,donation_amount,delivery_fee from orders where id=$1",[order]))[0];
assert.deepEqual(Object.values(amounts).map(Number),[121,3,7,11,0]);
assert.equal(Number((await q("select donation_amount from orders where id=$1",[no]))[0].donation_amount),0);
assert.equal(Number((await q("select surge_fee from orders where id=$1",[later]))[0].surge_fee),0);
await who(1);
await assert.rejects(run("update orders set handling_fee=4 where id='"+order+"'"),/fixed/);
await admin("");await assert.rejects(run("insert into orders(user_id,payment_method,payment_status,status,subscription_id,total_amount,handling_fee) values('"+uuid(2)+"','manual_upi','unverified','pending_review','"+uuid(99)+"',100,3)"),/plan_extras_zero/);
await admin("delete from order_items where order_id in ('"+no+"','"+later+"'); delete from orders where id in ('"+no+"','"+later+"')");
await who(1);await charges(false);await q("select app_private.review_direct_order($1,true)",[order]);
let bill=(await q("select * from billing_documents where kind='invoice'"))[0];
assert.equal(Number(bill.amount),121);assert.equal(Number(bill.donation_amount),11);
assert.equal(Number(bill.handling_fee),3);assert.equal(Number(bill.surge_fee),7);
const journal=(key,kind,amount,invoice=null)=>q("select record_donation_entry($1,$2,$3,'Actual transaction',$4)",[uuid(key),kind,amount,invoice]);
await assert.rejects(journal(94,"distribution",1),/Insufficient verified/);
await who(2);await assert.rejects(journal(94,"distribution",1),/Owner access/);
assert.equal((await q("select * from donation_entries")).length,0);
await who(1);
const stamp=(await q("select delivery_updated_at::text as t from orders"))[0].t;
await q("select public.assign_delivery_order($1,'accepted',$2,$3,$4)",[order,stamp,uuid(7),uuid(9)]);
await admin("alter table orders disable trigger guard_driver_delivery_update;update orders set delivery_date="+day+";alter table orders enable trigger guard_driver_delivery_update");
const proof=order+"/parcel.jpg";await admin("insert into storage.objects values('delivery-proofs','"+proof+"')");
await who(7);await run("update orders set status='out_for_delivery'");
const t=(await q("select delivery_updated_at::text as t from orders"))[0].t;
await q("select complete_cash_delivery($1,$2,121,$3)",[order,t,proof]);
await who(1);await assert.rejects(journal(94,"distribution",1),/Insufficient verified/);
await q("select confirm_cash_handover($1,$2,121)",[order,uuid(7)]);
const docs=await q("select * from billing_documents order by kind");
for(const d of docs){assert.equal(Number(d.amount),121);assert.equal(Number(d.donation_amount),11);assert.equal(Number(d.discount),0);assert.ok(d.settled_at);}
await assert.rejects(q("select app_private.book_entry($1,"+day+",'refund',111,'Refund',$2,false)",[uuid(96),order]),/Sales refunds cannot exceed/);
await q("select app_private.book_entry($1,"+day+",'refund',110,'Refund',$2,false)",[uuid(96),order]);
await journal(94,"distribution",4);await journal(94,"distribution",4);
await assert.rejects(journal(94,"distribution",5),/Request ID already used/);
await assert.rejects(journal(95,"donation_refund",8,order),/Insufficient verified/);
await journal(95,"donation_refund",7,order);
assert.equal(Number((await q("select donation_refunded from billing_documents where kind='invoice'"))[0].donation_refunded),7);
assert.equal((await q("select * from donation_entries")).length,2);
await assert.rejects(journal(97,"distribution",1),/Insufficient verified/);
await who(2);assert.equal((await q("select * from donation_entries")).length,0);
console.log("PASS owner-only controls, stale revisions, opt-in, charge tampering, dated surge, immutable bills, prepaid exclusion, verified cash, refund caps, idempotent contribution journal");
await db.close();
