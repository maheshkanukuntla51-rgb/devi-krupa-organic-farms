import {PGlite} from '@electric-sql/pglite';
import fs from 'node:fs';
export const db=new PGlite(),id=i=>'00000000-0000-4000-8000-'+String(i).padStart(12,'0');
export const run=s=>db.exec(s),q=async(s,a=[])=>(await db.query(s,a)).rows;
export const one=async(s,a)=>(await q(s,a))[0];
export const who=i=>run("reset role;set role "+(i?"authenticated":"anon")+";set request.jwt.claim.sub='"+(i?id(i):"")+"'");
export const admin=s=>run("reset role;"+s);
const dir=new URL('../../supabase/migrations/',import.meta.url);
const sql=s=>fs.readFileSync(new URL(fs.readdirSync(dir).find(n=>n.endsWith(s+'.sql')),dir),'utf8');
export const today="(now() at time zone 'Asia/Kolkata')::date";
await run(`
 create role anon;create role authenticated;create schema auth;create schema app_private;create schema storage;
 create table storage.buckets(id text primary key,name text,public boolean,file_size_limit int,allowed_mime_types text[]);
 create table storage.objects(bucket_id text,name text);
 create table auth.users(id uuid primary key,email_confirmed_at timestamptz default now(),deleted_at timestamptz,is_anonymous boolean);
 create table user_roles(user_id uuid,role text);
 insert into auth.users(id) values('${id(1)}'),('${id(2)}'),('${id(3)}'),('${id(4)}');
 insert into user_roles values('${id(1)}','owner'),('${id(3)}','delivery');
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 create function app_private.has_role(p_role text) returns boolean language sql security definer stable set search_path='' as
 $$select exists(select 1 from public.user_roles where user_id=auth.uid() and role=p_role)$$;
 grant usage on schema app_private,auth,public,storage to authenticated,anon;
 create table product_origin_labels(product_id uuid,classification text,certificate_id uuid);
 create table business_documents(id uuid,kind text,archived_at timestamptz,issued_on date,expires_on date);
 create table app_private.product_reviews(id uuid,product_id uuid,rating int,body text,moderated_at timestamptz,state text);
 create table settings(id int,reviews_public boolean);insert into settings values(1,true);
 insert into product_origin_labels values('${id(14)}','farm',null);
 insert into app_private.product_reviews values(gen_random_uuid(),'${id(14)}',5,'Fresh',now(),'approved');
 create table categories(id bigint primary key,slug text,name_en text,name_te text,sort_order int);
 insert into categories values (1,'cow-milk','Cow Milk','ఆవు పాలు',1),(3,'ghee','Ghee','నెయ్యి',2),(6,'honey','Honey','తేనె',3),
 (8,'fresh-vegetables','Vegetables','కూరగాయలు',4),(9,'powders','Powders','పొడులు',5),(15,'mutton','Mutton','మటన్',6),(16,'grains','Grains','ధాన్యాలు',7);
 create table products(id uuid primary key,category_id bigint,name_en text,name_te text,display_order int,active boolean default true,availability boolean default true,requires_preferred_date boolean default false,image_url text);
 insert into products(id,category_id,name_en,name_te,display_order) values
 ('${id(11)}',1,'Cow Milk','ఆవు పాలు',1),('${id(12)}',3,'Ghee','నెయ్యి',2),('${id(13)}',6,'Honey','తేనె',3),
 ('${id(14)}',8,'Tomato','టమాటా',4),('${id(15)}',8,'Brinjal','వంకాయ',5),('${id(16)}',9,'Cloves','లవంగాలు',6),
 ('${id(17)}',15,'Mutton','మటన్',7),('${id(18)}',16,'Rice','బియ్యం',8);
 create table variants(id uuid primary key,product_id uuid,size text,price int,available bool default true);
 create table pack_inventory(variant_id uuid,remaining int);
 create table product_available_dates(id uuid,product_id uuid,available_on date);
 create table stock_watches(user_id uuid,variant_id uuid);
 create table orders(id uuid primary key,user_id uuid,subscription_id uuid,plan_day int,payment_status text,status text,delivery_date date);
 create table order_items(order_id uuid,variant_id uuid,quantity int,line_total int,combo_id uuid);
 create table subscriptions(id uuid,user_id uuid,invoice_id uuid);
 create table interest_lines(variant_id uuid);
 create table combo_offers(components jsonb);
 create table family_bundles(packs jsonb);
 create table owner_control_audit(actor_id uuid,section text,previous_state jsonb,new_state jsonb);
 create function app_private.deliver_stock_alerts(vid uuid) returns void language plpgsql as $$begin return;end$$;
 alter table storage.objects enable row level security;
 grant insert,select,delete on storage.objects to authenticated;
 alter table variants enable row level security;
 create policy variants_read on variants for select using(exists(select from products where id=product_id));
 grant select on public.variants to anon,authenticated;
 insert into product_available_dates values(gen_random_uuid(),'${id(14)}',${today});
 insert into orders values('${id(41)}','${id(2)}',null,null,'verified','delivered',${today}-4),
 ('${id(42)}','${id(2)}',null,null,'verified','delivered',${today}-9),('${id(43)}','${id(4)}',null,null,'verified','delivered',${today}-3);
 insert into order_items values('${id(41)}','${id(21)}',2,120,null),('${id(42)}','${id(21)}',2,120,null),('${id(43)}','${id(22)}',4,240,null);
 insert into subscriptions values('${id(61)}','${id(2)}','${id(45)}');
 insert into orders values('${id(45)}','${id(2)}','${id(61)}',1,'verified','payment_verified',${today}),
 ('${id(46)}','${id(2)}','${id(61)}',2,'verified','payment_verified',${today}+1);
 insert into order_items values('${id(45)}','${id(24)}',4,120,null);
 insert into combo_offers values('[{"variant_id":"${id(24)}","quantity":1}]');
 insert into family_bundles select components from combo_offers;
`);
for(let i=1;i<=8;i++)await run(`insert into variants values('${id(i+20)}','${id(i+10)}','1 pack',60,true);
insert into pack_inventory values('${id(i+20)}',8);`);
for(const t of ['products','categories','product_available_dates','combo_offers','family_bundles'])await run(
 'alter table '+t+' enable row level security;create policy view_all on '+t+' for select using(true);grant select on '+t+' to anon,authenticated;');
await run(sql('_homepage_category_controls'));
await run("create function public.catalogue_stock() returns jsonb language sql as $$select app_private.catalogue_stock()$$;");
await run(sql('_personal_grocery_lists'));
await run(sql('_grouped_home_positions'));
export const save=(r,d)=>one("select save_home($1,$2) rev",[r,JSON.stringify(d)]);
export const change=(v,r,a,n=null)=>one("select grocery_update($1,$2,$3,$4) ok",[v,r,a,n]);
export const layout=async()=>(await one("select shop_layout() info")).info;
export const sug=async()=>(await one("select grocery_suggestions() info")).info;
export const list=()=>q("select * from grocery_lines order by variant_id");
