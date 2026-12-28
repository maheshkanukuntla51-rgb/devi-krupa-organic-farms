-- Finite pack inventory is opt-in for existing packs. Stock means uncommitted units.
alter table public.settings add column combos_enabled boolean not null default false,
 add column stock_alerts_enabled boolean not null default false,
 add column catalogue_revision uuid not null default gen_random_uuid();
create table public.pack_inventory (
 variant_id uuid primary key references public.variants(id) on delete cascade,
 remaining integer check(remaining between 0 and 100000000),
 source_note text not null default '' check(length(source_note)<=150),
 batch text not null default '' check(length(batch)<=80),
 revision uuid not null default gen_random_uuid()
);
create table public.stock_watches (
 user_id uuid not null references auth.users(id) on delete cascade,
 variant_id uuid not null references public.variants(id) on delete cascade,
 created_at timestamptz not null default now(), primary key(user_id,variant_id)
);
create index stock_watch_pack on public.stock_watches(variant_id);
create table public.combo_offers (
 id uuid primary key, label text not null check(length(btrim(label)) between 1 and 80),
 telugu text not null default '' check(length(telugu)<=100),
 components jsonb not null check(jsonb_typeof(components)='array' and jsonb_array_length(components) between 2 and 12),
 pick_count integer not null check(pick_count between 2 and jsonb_array_length(components)),
 price numeric(12,2) check(price>0 and price<=1000000),
 enabled boolean not null default false,
 coupon_ok boolean not null default false,
 order_limit integer not null default 5 check(order_limit between 1 and 50),
 starts_on date, ends_on date, revision uuid not null default gen_random_uuid(),
 check(not enabled or price is not null),check(ends_on>=starts_on)
);
create table public.stock_reservations (
 order_id uuid not null references public.orders(id), variant_id uuid not null references public.variants(id),
 units int not null check(units>0), released boolean not null default false, primary key(order_id,variant_id)
);
create index stock_reservation_variant on public.stock_reservations(variant_id);
alter table public.pack_inventory enable row level security;
alter table public.stock_watches enable row level security;
alter table public.combo_offers enable row level security;
alter table public.stock_reservations enable row level security;
revoke all on public.pack_inventory,public.stock_watches,public.combo_offers,public.stock_reservations from public,anon,authenticated;
grant select on public.pack_inventory,public.stock_watches,public.combo_offers,public.stock_reservations to authenticated;
grant select on public.combo_offers to anon;
create policy "Owner inventory" on public.pack_inventory for select to authenticated using((select app_private.has_role('owner')));
create policy "Owner holds" on public.stock_reservations for select to authenticated using((select app_private.has_role('owner')));
create policy "Own subscriptions to pack alerts" on public.stock_watches for select to authenticated using(user_id=(select auth.uid()));

create policy "Current bundles and owner drafts" on public.combo_offers for select to anon,authenticated using(
 (select app_private.has_role('owner')) or
 (enabled and (select combos_enabled from public.settings where id=1)
  and (starts_on is null or starts_on<=(now() at time zone 'Asia/Kolkata')::date)
  and (ends_on is null or ends_on>=(now() at time zone 'Asia/Kolkata')::date)));
insert into public.pack_inventory(variant_id) select id from public.variants;
create function app_private.init_inventory() returns trigger language plpgsql security definer set search_path='' as $$
begin insert into public.pack_inventory(variant_id) values(new.id);return new;end $$;
create trigger init_pack_stock after insert on public.variants for each row execute function app_private.init_inventory();

-- Never expose batches, source notes, or hidden products through public availability.
create function app_private.catalogue_stock() returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_object_agg(i.variant_id,least(i.remaining,90000)),'{}'::jsonb)
 from public.pack_inventory i join public.variants v on v.id=i.variant_id join public.products p on p.id=v.product_id
 where p.active and i.remaining is not null
$$;
create function public.catalogue_stock() returns jsonb language sql stable security invoker set search_path='' as $$select app_private.catalogue_stock()$$;

create function app_private.pack_ready(vid uuid) returns boolean language sql stable security invoker set search_path='' as $$
 select exists(select from public.variants v join public.products p on p.id=v.product_id
 join public.pack_inventory i on i.variant_id=v.id where v.id=vid and p.active and p.availability and v.available and v.price>0
 and coalesce(i.remaining,1)>0 and not p.requires_preferred_date)
$$;
create function app_private.deliver_stock_alerts(vid uuid) returns void language plpgsql security definer set search_path='' as $$
begin
 if not exists(select from public.stock_watches where variant_id=vid) or not exists(select from public.settings where id=1 and stock_alerts_enabled)
  or not app_private.pack_ready(vid) then return; end if;
 with sent as (delete from public.stock_watches where variant_id=vid returning user_id)
 insert into public.notifications(user_id,kind,message,related_id)
 select s.user_id,'back_in_stock',p.name_en||' · '||v.size||' is back in stock. Check the catalogue for availability and ordering status.',vid
 from sent s cross join public.variants v join public.products p on p.id=v.product_id where v.id=vid;
end $$;
create function app_private.check_restock() returns trigger language plpgsql security definer set search_path='' as $$
declare vid uuid;
begin
 if tg_table_name='products' then
  for vid in select id from public.variants where product_id=new.id order by id loop perform app_private.deliver_stock_alerts(vid);end loop;
 elsif tg_table_name='settings' then
  for vid in select distinct variant_id from public.stock_watches order by variant_id loop perform app_private.deliver_stock_alerts(vid);end loop;
 elsif tg_table_name='variants' then perform app_private.deliver_stock_alerts(new.id);
 else perform app_private.deliver_stock_alerts(new.variant_id);end if;
 return new;
end $$;
-- Deferred checks see the final state of multi-pack catalogue edits.
create constraint trigger check_pack_alert after update of available,price on public.variants deferrable initially deferred for each row execute function app_private.check_restock();
create constraint trigger check_product_alert after update of active,availability,requires_preferred_date on public.products deferrable initially deferred for each row execute function app_private.check_restock();
create constraint trigger check_inventory_alert after update of remaining on public.pack_inventory deferrable initially deferred for each row when(old.remaining=0 and coalesce(new.remaining,1)>0) execute function app_private.check_restock();
create constraint trigger check_alert_resume after update of stock_alerts_enabled on public.settings deferrable initially deferred for each row when(new.stock_alerts_enabled and not old.stock_alerts_enabled) execute function app_private.check_restock();

create function app_private.set_stock_watch(p_variant uuid,p_watch boolean) returns void language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid();
begin
 if uid is null or p_watch is null then raise exception 'Sign in to manage restock alerts';end if;
 if not p_watch then delete from public.stock_watches where user_id=uid and variant_id=p_variant;return;end if;
 if not exists(select from public.settings where id=1 and stock_alerts_enabled for share) then raise exception 'Restock alerts are paused';end if;
 if not exists(select from auth.users where id=uid and email_confirmed_at is not null and deleted_at is null and not coalesce(is_anonymous,false))
 or app_private.has_role('owner') or app_private.has_role('delivery') then raise exception 'Use a verified customer account'; end if;
 perform 1 from public.variants v join public.products p on p.id=v.product_id where v.id=p_variant and p.active and not p.requires_preferred_date for share of p,v;
 if not found then raise exception 'Pack not available for alerts';end if;
 perform 1 from public.pack_inventory where variant_id=p_variant for share;
 if app_private.pack_ready(p_variant) then raise exception 'This pack is already in stock. Refresh the catalogue';end if;
 insert into public.stock_watches(user_id,variant_id) values(uid,p_variant) on conflict do nothing;
end $$;
create function public.set_stock_watch(p_variant uuid,p_watch boolean) returns void language sql security invoker set search_path='' as $$select app_private.set_stock_watch(p_variant,p_watch)$$;

-- Only demand totals and recent inbox batches are needed for planning.
create index stock_notifications_by_pack on public.notifications(related_id,created_at desc) where kind='back_in_stock';
create function app_private.owner_stock_report() returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or not coalesce(app_private.has_role('owner'),false) then raise exception 'Owner access required';end if;
 return jsonb_build_object(
  'waiting',coalesce((select jsonb_agg(t order by t.requests desc,t.variant_id) from
    (select variant_id,count(*) requests from public.stock_watches group by variant_id) t),'[]'::jsonb),
  'history',coalesce((select jsonb_agg(t order by t.sent_at desc) from
    (select related_id as variant_id,created_at as sent_at,count(*) alerts,count(read_at) as opened
     from public.notifications where kind='back_in_stock' group by related_id,created_at order by created_at desc limit 30) t),'[]'::jsonb));
end $$;
create function public.owner_stock_report() returns jsonb language sql stable security invoker set search_path='' as $$select app_private.owner_stock_report()$$;
revoke all on function app_private.owner_stock_report(),public.owner_stock_report() from public,anon,authenticated;
grant execute on function app_private.owner_stock_report(),public.owner_stock_report() to authenticated;

create function public.owner_catalogue_switches(p_revision uuid,p_combos boolean,p_alerts boolean) returns void language plpgsql security invoker set search_path='' as $$
begin
 if auth.uid() is null or not coalesce(app_private.has_role('owner'),false) then raise exception 'Owner access required';end if;
 update public.settings set combos_enabled=p_combos,stock_alerts_enabled=p_alerts,catalogue_revision=gen_random_uuid() where id=1 and catalogue_revision=p_revision;
 if not found then raise exception 'Settings changed. Refresh before saving';end if;
end $$;
create function app_private.owner_pack_stock(p_variant uuid,p_revision uuid,p_remaining int,p_batch text,p_source text) returns void language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or not coalesce(app_private.has_role('owner'),false) then raise exception 'Owner access required';end if;
 update public.pack_inventory set remaining=p_remaining,revision=gen_random_uuid(),batch=btrim(coalesce(p_batch,'')),source_note=btrim(coalesce(p_source,''))
 where variant_id=p_variant and revision=p_revision;
 if not found then raise exception 'Stock changed. Refresh before saving';end if;
end $$;
create function public.owner_pack_stock(p_variant uuid,p_revision uuid,p_remaining int,p_batch text,p_source text) returns void language sql security invoker set search_path='' as $$select app_private.owner_pack_stock(p_variant,p_revision,p_remaining,p_batch,p_source)$$;

-- Record only uncommitted inventory. Reserve all prepaid visits at the original invoice.
create function app_private.reserve_pack_stock() returns trigger language plpgsql security definer set search_path='' as $$
declare o public.orders; n int; free int;
begin
 select * into strict o from public.orders where id=new.order_id;
 if o.subscription_id is not null then
  select deliveries into n from public.subscriptions where id=o.subscription_id and invoice_id=o.id;
  if not found then return new;end if;
 else n:=1;end if;
 n:=n*new.quantity;
 select remaining into strict free from public.pack_inventory where variant_id=new.variant_id for update;
 if free is null then return new;end if;
 if n is null or n<=0 or free<n then raise exception 'Insufficient stock for % · %. Refresh and review quantities',new.product_name,new.size;end if;
 update public.pack_inventory set remaining=remaining-n,revision=gen_random_uuid() where variant_id=new.variant_id;
 insert into public.stock_reservations as h(order_id,variant_id,units) values(o.id,new.variant_id,n)
 on conflict(order_id,variant_id) do update set units=h.units+excluded.units;
 return new;
end $$;
create trigger reserve_sale_packs after insert on public.order_items for each row execute function app_private.reserve_pack_stock();
create function app_private.release_pack_stock() returns trigger language plpgsql security definer set search_path='' as $$
declare h record;
begin
 for h in update public.stock_reservations set released=true where order_id=new.id and not released returning variant_id,units loop
  update public.pack_inventory set remaining=remaining+h.units,revision=gen_random_uuid() where variant_id=h.variant_id and remaining is not null;
 end loop;
 return new;
end $$;
create trigger restore_rejected_stock after update of status on public.orders for each row when(new.status='rejected' and old.status='pending_review') execute function app_private.release_pack_stock();

create function app_private.owner_save_combo(p_id uuid,p_revision uuid,p_offer jsonb) returns uuid language plpgsql security definer set search_path='' as $$
declare row_data public.combo_offers; prev public.combo_offers; part jsonb; seen uuid[]:='{}'; vid uuid; pack record; lowest numeric;
begin
 if auth.uid() is null or not coalesce(app_private.has_role('owner'),false) then raise exception 'Owner access required';end if;
 if p_id is null or jsonb_typeof(p_offer) is distinct from 'object' then raise exception 'Missing combo details';end if;
 select * into prev from public.combo_offers where id=p_id for update;
 if prev.revision is distinct from p_revision then raise exception 'Offer changed. Refresh before saving';end if;
 if p_offer->>'enabled'='false' and p_offer->>'pause_only'='true' and prev.id is not null then
  update public.combo_offers set enabled=false,revision=gen_random_uuid() where id=p_id;return p_id;end if;
 if jsonb_typeof(p_offer->'components') is distinct from 'array' or jsonb_array_length(p_offer->'components') not between 2 and 12 then raise exception 'Choose 2 to 12 different packs';end if;
 if coalesce(p_offer->>'pick_count','') !~ '^[0-9]{1,2}$' or coalesce(p_offer->>'order_limit','') !~ '^[0-9]{1,2}$' then raise exception 'Use whole quantities';end if;
 if p_offer->>'price' is not null and (p_offer->>'price') !~ '^[0-9]{1,7}([.][0-9]{1,2})?$' then raise exception 'Check the combo price';end if;
 row_data:=jsonb_populate_record(null::public.combo_offers,p_offer);
 row_data.components:='[]'::jsonb;
 for part in select value from jsonb_array_elements(p_offer->'components') loop
  vid:=(part->>'variant_id')::uuid;
  if vid is null or vid=any(seen) or coalesce(part->>'quantity','') !~ '^([1-9]|1[0-9]|20)$' then raise exception 'Use unique packs with 1 to 20 units each';end if;
  select p.active,p.requires_preferred_date,v.price into pack from public.variants v join public.products p on p.id=v.product_id where v.id=vid for share of v,p;
  if not found or pack.requires_preferred_date or (row_data.enabled and (not pack.active or coalesce(pack.price,0)<=0)) then raise exception 'Choose active priced packs without special delivery dates before enabling';end if;
  seen:=array_append(seen,vid);
  row_data.components:=row_data.components||jsonb_build_array(jsonb_build_object('variant_id',vid,'quantity',(part->>'quantity')::int));
 end loop;
 select sum(cost) into lowest from (select v.price*(c->>'quantity')::int cost from jsonb_array_elements(row_data.components) c
  join public.variants v on v.id=(c->>'variant_id')::uuid order by cost limit row_data.pick_count) prices;
 if row_data.enabled and (row_data.price is null or row_data.price>lowest) then raise exception 'Set a positive bundle price no higher than the cheapest allowed selection';end if;
 insert into public.combo_offers(id,label,telugu,components,pick_count,price,enabled,coupon_ok,order_limit,starts_on,ends_on)
 values(p_id,btrim(row_data.label),coalesce(btrim(row_data.telugu),''),row_data.components,row_data.pick_count,row_data.price,row_data.enabled,row_data.coupon_ok,row_data.order_limit,row_data.starts_on,row_data.ends_on)
 on conflict(id) do update set label=excluded.label,telugu=excluded.telugu,components=excluded.components,pick_count=excluded.pick_count,price=excluded.price,enabled=excluded.enabled,coupon_ok=excluded.coupon_ok,order_limit=excluded.order_limit,starts_on=excluded.starts_on,ends_on=excluded.ends_on,revision=gen_random_uuid()
 where public.combo_offers.revision=p_revision;
 if not found then raise exception 'Offer changed. Refresh before saving';end if;
 return p_id;
end $$;
create function public.owner_save_combo(p_id uuid,p_revision uuid,p_offer jsonb) returns uuid language sql security invoker set search_path='' as $$select app_private.owner_save_combo(p_id,p_revision,p_offer)$$;
revoke all on function app_private.init_inventory(),app_private.catalogue_stock(),public.catalogue_stock(),
 app_private.check_restock(),app_private.pack_ready(uuid),app_private.deliver_stock_alerts(uuid),app_private.reserve_pack_stock(),app_private.release_pack_stock(),
 app_private.set_stock_watch(uuid,boolean),public.set_stock_watch(uuid,boolean),public.owner_catalogue_switches(uuid,boolean,boolean),
 app_private.owner_pack_stock(uuid,uuid,int,text,text),public.owner_pack_stock(uuid,uuid,int,text,text),
 app_private.owner_save_combo(uuid,uuid,jsonb),public.owner_save_combo(uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function app_private.catalogue_stock(),public.catalogue_stock() to anon,authenticated;
grant execute on function app_private.set_stock_watch(uuid,boolean),public.set_stock_watch(uuid,boolean),
 public.owner_catalogue_switches(uuid,boolean,boolean),app_private.owner_pack_stock(uuid,uuid,int,text,text),public.owner_pack_stock(uuid,uuid,int,text,text),
 app_private.owner_save_combo(uuid,uuid,jsonb),public.owner_save_combo(uuid,uuid,jsonb) to authenticated;

alter table public.orders add column combo_discount numeric(16,2) not null default 0 check(combo_discount>=0);
create function app_private.protect_combo_amount() returns trigger language plpgsql security invoker set search_path='' as $$
begin raise exception 'Combo savings are fixed at checkout';end $$;
revoke all on function app_private.protect_combo_amount() from public,anon,authenticated;
create trigger preserve_combo_discount before update on public.orders for each row when(old.combo_discount is distinct from new.combo_discount) execute function app_private.protect_combo_amount();
alter table public.order_items add column combo_id uuid references public.combo_offers(id),add column combo_units int,add column combo_price numeric(12,2);
create index order_items_combo on public.order_items(combo_id) where combo_id is not null;
-- Preserve existing payment gates, coupons, fee validation and invoicing. One row per physical pack type.
CREATE OR REPLACE FUNCTION app_private.create_direct_order(p_key uuid, p_lines jsonb, p_delivery_date date, p_delivery_slot text, p_method text, p_notes text, p_expected_total numeric)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare uid uuid:=(select auth.uid()); cfg public.direct_payment_settings; prefs public.settings; pr public.profiles;
 entry jsonb; item record; vid uuid; qty integer; seen uuid[]:='{}'; total numeric; snapshot jsonb:='[]'::jsonb; orderid uuid; oldid uuid;
 deal public.order_coupons; discount numeric:=0; handling numeric:=0; surge numeric:=0; contribution numeric:=0; opted boolean:=false; uses bigint; personal bigint;
 bundle public.combo_offers; bundle_ids uuid[]:='{}'; chosen uuid[]; part jsonb; base numeric;
 combo_saving numeric:=0; bundle_qty int;
 code_input text:=nullif(upper(btrim(p_lines->0->>'coupon_code')),'');
begin
 if uid is null then raise exception 'Sign in first'; end if;
 if p_key is null then raise exception 'Missing order request key';end if;
 perform 1 from public.profiles where id=uid for update;
 select id into oldid from public.orders where user_id=uid and request_key=p_key;
 if oldid is not null then return oldid;end if;
 select * into prefs from public.settings where id=1 for share;
 if not coalesce(prefs.ordering_open,false) then raise exception 'Ordering is closed. Your interest is not an order.';end if;
 if not prefs.one_time_requests_enabled then raise exception 'New one-time orders are paused';end if;
 select * into cfg from public.direct_payment_settings where id=1 for share;
 if p_method is null or not coalesce(((p_method='manual_upi' and cfg.upi_enabled) or (p_method='bank_transfer' and cfg.bank_enabled)
    or (p_method='cash' and cfg.cod_enabled)),false) then raise exception 'Choose an enabled payment method';end if;
 if prefs.delivery_fee is null or prefs.delivery_fee<0 or prefs.delivery_fee<>round(prefs.delivery_fee,2) then raise exception 'Delivery charge not yet configured';end if;
 if p_delivery_date is null or not isfinite(p_delivery_date) or p_delivery_date<((now() at time zone 'Asia/Kolkata')::date) or p_delivery_slot is null or not exists (
   select 1 from app_private.one_time_slots(prefs.delivery_slots,prefs.delivery_slot_minutes) s
   where s.label=p_delivery_slot and (p_delivery_date+s.starts)>(clock_timestamp() at time zone 'Asia/Kolkata')
 ) then raise exception 'Choose an upcoming delivery slot. Refresh to see the latest times';end if;
 if char_length(coalesce(p_notes,''))>300 then raise exception 'Instructions must be no longer than 300 characters';end if;
 select * into pr from public.profiles where id=uid;
 if not found or nullif(btrim(pr.first_name),'') is null or nullif(btrim(pr.phone),'') is null or char_length(pr.phone)<7 or nullif(btrim(pr.address),'') is null or nullif(btrim(pr.area),'') is null or coalesce(pr.pin_code,'') !~ '^[0-9]{6}$' then raise exception 'Complete your delivery profile with name, mobile, address, area and 6-digit PIN';end if;
 if p_lines is null or jsonb_typeof(p_lines)<>'array' or jsonb_array_length(p_lines) not between 1 and 100 then raise exception 'Select between 1 and 100 product sizes';end if;
 total=0;
 for entry in select value from jsonb_array_elements(p_lines) loop
  if entry ? 'combo_id' then
   if not prefs.combos_enabled or entry ? 'variant_id' or coalesce(entry->>'quantity','') !~ '^[0-9]{1,2}$' then raise exception 'Check combo availability and quantity';end if;
   select * into bundle from public.combo_offers where id=(entry->>'combo_id')::uuid and enabled
    and (starts_on is null or starts_on<=(now() at time zone 'Asia/Kolkata')::date)
    and (ends_on is null or ends_on>=(now() at time zone 'Asia/Kolkata')::date) for share;
   if not found or bundle.revision is distinct from (entry->>'revision')::uuid or bundle.id=any(bundle_ids)
      or bundle.price is distinct from (entry->>'expected_price')::numeric then raise exception 'Combo changed or expired. Review the basket';end if;
   bundle_ids:=array_append(bundle_ids,bundle.id);bundle_qty:=(entry->>'quantity')::int;
   if bundle_qty not between 1 and bundle.order_limit or jsonb_typeof(entry->'picks') is distinct from 'array'
     or jsonb_array_length(entry->'picks')<>bundle.pick_count then raise exception 'Choose the correct number of packs and combos';end if;
   if code_input is not null and not bundle.coupon_ok then raise exception 'This combo cannot be combined with a coupon';end if;
   select array_agg(distinct value::uuid) into chosen from jsonb_array_elements_text(entry->'picks');
   if cardinality(chosen)<>bundle.pick_count or array_position(chosen,null) is not null then raise exception 'Choose distinct combo items';end if;
   base:=0;
   foreach vid in array chosen loop
    select x into part from jsonb_array_elements(bundle.components) x where (x->>'variant_id')::uuid=vid;
    if not found then raise exception 'Invalid combo item';end if;
    select v.id,v.size,v.price,p.name_en into item from public.variants v join public.products p on p.id=v.product_id where v.id=vid
      and v.available and p.active and p.availability and not p.requires_preferred_date and v.price>0 and v.price=round(v.price,2) for share of v,p;
    if not found then raise exception 'A combo item is unavailable';end if;
    qty:=(part->>'quantity')::int;
    base:=base+item.price*qty;
    snapshot:=snapshot||jsonb_build_array(jsonb_build_object('variant_id',vid,'name',bundle.label||' · '||item.name_en,'size',item.size,'price',item.price,
       'quantity',qty*bundle_qty,'combo_id',bundle.id,'combo_units',bundle_qty,'combo_price',bundle.price));
   end loop;
   if base<bundle.price or base is distinct from (entry->>'expected_base')::numeric then raise exception 'Combo pack prices changed. Review your selection';end if;
   total:=total+bundle.price*bundle_qty;combo_saving:=combo_saving+(base-bundle.price)*bundle_qty;
   continue;
  end if;
  if jsonb_typeof(entry)<>'object' or coalesce(entry->>'variant_id','') !~ '^[0-9a-fA-F-]{36}$' or coalesce(entry->>'quantity','') !~ '^[0-9]{1,4}$' then raise exception 'Invalid product selection';end if;
  vid=(entry->>'variant_id')::uuid;qty=(entry->>'quantity')::integer;
  if qty not between 1 and 1000 or vid=any(seen) then raise exception 'Invalid or duplicate size quantity';end if;
  seen=array_append(seen,vid);
  select v.id,v.size,v.price,p.id as product_id,p.name_en,p.requires_preferred_date into item from public.variants v join public.products p on p.id=v.product_id
   where v.id=vid and v.available and p.active and p.availability and v.price is not null and v.price>0 and v.price=round(v.price,2) for share of v,p;
  if not found then raise exception 'A selected size is unpriced or unavailable. Refresh the catalogue.';end if;
  if item.requires_preferred_date and (entry->>'preferred_date' is distinct from p_delivery_date::text or not exists(select 1 from public.store_delivery_dates d where d.product_id=item.product_id and d.available_on=p_delivery_date)) then raise exception 'Choose a common published preferred date for every date-specific product. Split orders if dates differ.';end if;
  total=total+item.price*qty;
  snapshot=snapshot||jsonb_build_array(jsonb_build_object('variant_id',vid,'name',item.name_en,'size',item.size,'price',item.price,'quantity',qty));
 end loop;
 -- All charges are server-authoritative and apply only to one-time orders.
 if not prefs.delivery_fee_enabled then prefs.delivery_fee:=0;end if;
 if prefs.handling_enabled then handling:=prefs.handling_fee;end if;
 if prefs.surge_enabled and p_delivery_date between prefs.surge_from and prefs.surge_until then surge:=prefs.surge_fee;end if;
 if p_lines->0 ? 'donation_opt_in' then
  if jsonb_typeof(p_lines->0->'donation_opt_in')<>'boolean' then raise exception 'Choose whether to make a voluntary donation';end if;
  opted:=(p_lines->0->>'donation_opt_in')::boolean;
 end if;
 if opted then
  if not prefs.donation_enabled then raise exception 'Donations are no longer available; review the bill';end if;
  contribution:=prefs.donation_amount;
 end if;
 -- Only the product subtotal and the requested delivery day determine eligibility.
 if prefs.free_delivery_minimum is not null and total>=prefs.free_delivery_minimum
   and (prefs.free_delivery_from is null or p_delivery_date>=prefs.free_delivery_from)
   and (prefs.free_delivery_until is null or p_delivery_date<=prefs.free_delivery_until) then
   prefs.delivery_fee:=0;
 end if;
 -- Serialize the last coupon use across customers. A rejected order releases its reservation.
 if code_input is not null then
   if not prefs.coupons_enabled then raise exception 'Coupons are paused. Review the basket at current prices';end if;
   select * into deal from public.order_coupons where code=code_input for update;
   if not found or not deal.active or (clock_timestamp() at time zone 'Asia/Kolkata')::date
     not between deal.starts_on and deal.ends_on or total<deal.minimum then
     raise exception 'Coupon unavailable for this basket. Refresh and check the current offers.';
   end if;
   select count(*),count(*) filter(where user_id=uid) into uses,personal from public.orders
     where coupon_id=deal.id and status<>'rejected';
   if personal>=deal.per_customer or (deal.total_limit is not null and uses>=deal.total_limit)
     then raise exception 'Coupon limit reached. Refresh and select another offer.';end if;
   discount:=case when deal.kind='percent' then round(total*deal.value/100,2) else deal.value end;
   if discount<=0 or discount>=total or (p_lines->0->>'expected_coupon_discount')::numeric is distinct from discount
     then raise exception 'Coupon value changed or exceeds the eligible products. Review the bill.';end if;
 end if;
 -- Reconfirm each itemized charge, even when a combined total happens to match.
 if (p_lines->0 ? 'expected_delivery_fee' and (p_lines->0->>'expected_delivery_fee')::numeric is distinct from prefs.delivery_fee)
  or coalesce((p_lines->0->>'expected_handling_fee')::numeric,0) is distinct from handling
  or coalesce((p_lines->0->>'expected_surge_fee')::numeric,0) is distinct from surge
  or coalesce((p_lines->0->>'expected_donation_amount')::numeric,0) is distinct from contribution
  then raise exception 'Charges or contribution changed. Refresh and review the itemized bill';end if;
 total:=total-discount+prefs.delivery_fee+handling+surge+contribution;
 if total<=0 or p_expected_total is distinct from total then raise exception 'The order total changed or is not payable. Refresh and review the total.';end if;
 insert into public.orders(user_id,request_key,delivery_address,area,pin_code,maps_url,delivery_date,delivery_slot,notes,total_amount,delivery_fee,payment_method,status,payment_status,coupon_id,coupon_code,coupon_discount,handling_fee,surge_fee,donation_amount,combo_discount)
 values(uid,p_key,pr.address,pr.area,pr.pin_code,pr.maps_url,p_delivery_date,p_delivery_slot,nullif(btrim(p_notes),''),total,prefs.delivery_fee,p_method,'pending_review','unverified',deal.id,deal.code,discount,handling,surge,contribution,combo_saving)
 on conflict(user_id,request_key) where request_key is not null do nothing returning id into orderid;
 if orderid is null then select id into orderid from public.orders where user_id=uid and request_key=p_key;return orderid;end if;
 insert into public.order_items(order_id,variant_id,product_name,size,unit_price,quantity,line_total,combo_id,combo_units,combo_price)
 select orderid,(x->>'variant_id')::uuid,x->>'name',x->>'size',(x->>'price')::numeric,(x->>'quantity')::integer,(x->>'price')::numeric*(x->>'quantity')::integer,
 (x->>'combo_id')::uuid,(x->>'combo_units')::int,(x->>'combo_price')::numeric from jsonb_array_elements(snapshot) x order by x->>'variant_id';
 return orderid;
end $function$;

CREATE OR REPLACE FUNCTION app_private.issue_bill()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
 s public.subscriptions; bill public.billing_documents; farm public.settings;
 source_id uuid:=new.id; times integer:=1; n integer:=1;
 who text; items jsonb; products numeric; paid timestamptz;
 offer numeric:=coalesce(new.coupon_discount,0)+new.combo_discount; total numeric; share numeric;
begin
 if new.status='rejected' or new.status='pending_review' then return new; end if;
 if new.subscription_id is not null then
  select * into strict s from public.subscriptions where id=new.subscription_id and user_id=new.user_id;
  source_id:=s.invoice_id;times:=s.deliveries;offer:=s.discount_amount;
  n:=1+(new.plan_day-1)/s.interval_days;
 end if;
 if source_id=new.id and (new.status='accepted' or new.payment_status in ('verified','paid_cash')) then
  if new.payment_status in ('verified','paid_cash') then
   select max(verified_at) into paid from public.payments where order_id=new.id and status='verified';
   paid:=coalesce(paid,now());
  end if;
  if not exists(select from public.billing_documents where order_id=new.id and kind='invoice') then
   select * into strict farm from public.settings where id=1;
   select concat_ws(' ',first_name,last_name) into who from public.profiles where id=new.user_id;
   select jsonb_agg(jsonb_build_object('product',product_name,'size',size,'quantity',quantity,'price',unit_price,'combo_id',combo_id,'combo_units',combo_units,'combo_price',combo_price)
     order by product_name,size,id),sum(quantity*unit_price)
     into items,products from public.order_items where order_id=new.id;
   if items is null then raise exception 'Missing invoice items. Review the order before confirming.';end if;
   insert into public.billing_documents(kind,order_id,invoice_order,user_id,settled_at,customer,address,area,business,contact,
    payment_method,delivery_date,plan,visits,lines,gross,fee,discount,coupon,reward,credit,amount,handling_fee,surge_fee,donation_amount)
   values('invoice',new.id,new.id,new.user_id,paid,coalesce(nullif(btrim(who),''),'Customer'),
    concat_ws(', ',new.delivery_address,new.area,new.pin_code),new.area,coalesce(farm.business_name,'Devi Krupa Organic Farms'),
    concat_ws(' · ',nullif(farm.phone,''),nullif(farm.email,'')),new.payment_method,new.delivery_date,s.plan,times,
    items,products*times,coalesce(new.delivery_fee,0),offer,new.coupon_code,coalesce(s.reward_used,0),
    coalesce(s.applied_credit,0),new.total_amount,new.handling_fee,new.surge_fee,new.donation_amount);
  elsif paid is not null then
   update public.billing_documents set settled_at=paid,delivery_date=new.delivery_date
    where order_id=new.id and (kind='invoice' or new.payment_method='cash') and settled_at is null;
  end if;
 end if;
 if new.status='delivered' and old.status is distinct from 'delivered' then
  select * into strict bill from public.billing_documents where order_id=source_id and kind='invoice' and user_id=new.user_id;
  if (bill.settled_at is null and new.payment_method<>'cash') or new.delivered_at is null or n not between 1 and bill.visits then
   raise exception 'Verify the bill and delivery before issuing a receipt.';end if;
  -- Allocate in the same order and with the same rounding as plan_progress.
  -- Carried delivery credit is tender. A promotional reward reduces earned sales.
  total:=bill.amount+bill.credit;
  share:=round(total*n/bill.visits,2)-round(total*(n-1)/bill.visits,2);
  products:=round(bill.gross/bill.visits,2);
  insert into public.billing_documents(kind,order_id,invoice_order,user_id,issued_at,settled_at,customer,address,area,business,contact,
   payment_method,delivery_date,plan,visits,visit,lines,gross,fee,discount,coupon,reward,credit,amount,handling_fee,surge_fee,donation_amount)
  values('receipt',new.id,source_id,new.user_id,new.delivered_at,bill.settled_at,bill.customer,bill.address,bill.area,bill.business,bill.contact,
   bill.payment_method,new.delivery_date,bill.plan,bill.visits,n,bill.lines,products,bill.fee,
   products+bill.fee+bill.handling_fee+bill.surge_fee+bill.donation_amount-share,bill.coupon,0,0,share,bill.handling_fee,bill.surge_fee,bill.donation_amount)
  on conflict(order_id,kind) do nothing;
  if new.payment_method='cash' then
   update public.billing_documents set cash_collected_at=new.delivered_at
     where invoice_order=new.id and user_id=new.user_id;
  end if;
 end if;
 return new;
end $function$;

-- No stock or price is invented. Preserve pre-existing catalogue entries.
with spices(en,te,descr,packs,sort) as (values
 ('Bay Leaves (Bagara Leaves)','బిర్యానీ ఆకు (బగారా ఆకు)','Indian bay leaves for bagara rice, curries and biryani.','10 g,25 g,50 g',9100),
 ('Green Cardamom (Elaichi)','యాలకులు','Whole green elaichi pods for tea, sweets and rice.','10 g,25 g,50 g',9101),
 ('Cloves','లవంగాలు','Whole cloves for masalas, pulao and tea.','10 g,25 g,50 g',9102),
 ('Cinnamon Sticks','దాల్చిన చెక్క','Cinnamon bark for rice dishes and spiced tea.','25 g,50 g,100 g',9103),
 ('Black Pepper','మిరియాలు','Whole black peppercorns for grinding or tempering.','50 g,100 g,200 g',9104),
 ('Cumin Seeds','జీలకర్ర','Whole jeera for tadka, rasam and rice.','50 g,100 g,200 g',9105),
 ('Coriander Seeds','ధనియాలు','Whole dhaniya for roasting and grinding.','100 g,200 g,500 g',9106),
 ('Fenugreek Seeds','మెంతులు','Methi seeds for pickles, tempering and batters.','50 g,100 g,200 g',9107),
 ('Mustard Seeds','ఆవాలు','Black mustard seeds for tempering and pickling.','50 g,100 g,200 g',9108),
 ('Star Anise','అనాస పువ్వు','Whole star anise for biryani and slow-cooked gravies.','10 g,25 g,50 g',9109),
 ('Fennel Seeds','సోంపు','Whole saunf for spice blends and sweets.','50 g,100 g,200 g',9110),
 ('Dried Red Chillies','ఎండు మిరపకాయలు','Whole dried red chillies for chutneys and tempering.','100 g,250 g,500 g',9111),
 ('Nutmeg','జాజికాయ','Whole nutmeg for grating into sweets and masalas.','25 g,50 g,100 g',9112),
 ('Mace','జాపత్రి','Fragrant mace blades for biryani and rich gravies.','10 g,25 g,50 g',9113),
 ('Ajwain (Carom Seeds)','వాము','Carom seeds for savoury snacks and flatbreads.','50 g,100 g,200 g',9114),
 ('Cumin Powder','జీలకర్ర పొడి','Ground cumin for curries, curd and chaats.','50 g,100 g,200 g',9115),
 ('Biryani Masala','బిర్యానీ మసాలా','Ground spice blend for biryani and pulao.','50 g,100 g,200 g',9116)
), added as (
 insert into public.products(category_id,name_en,name_te,description,display_order,active,availability,requires_preferred_date)
 select 9,en,te,descr,sort,true,false,false from spices s where not exists(select 1 from public.products p where lower(p.name_en)=lower(s.en))
 returning id,name_en
)
insert into public.variants(product_id,size,price,available)
 select a.id,sz,null,false from added a join spices s on s.en=a.name_en cross join lateral unnest(string_to_array(s.packs,',')) sz;
update public.pack_inventory i set remaining=0 from public.variants v join public.products p on p.id=v.product_id
 where i.variant_id=v.id and p.category_id=9 and p.display_order between 9100 and 9116 and p.created_at=now() and v.price is null;

-- Two editable templates. No public pricing or availability until deliberately configured.
with examples(label,te,picks,names) as (values
 ('Biryani essentials','బిర్యానీ దినుసులు',4,array['Bay Leaves (Bagara Leaves)','Green Cardamom (Elaichi)','Cloves','Cinnamon Sticks']),
 ('Pick three spices','మూడు మసాలాలు ఎంచుకోండి',3,array['Cumin Seeds','Coriander Seeds','Black Pepper','Mustard Seeds','Fennel Seeds'])
)
insert into public.combo_offers(id,label,telugu,pick_count,components)
select gen_random_uuid(),e.label,e.te,e.picks,jsonb_agg(jsonb_build_object('variant_id',chosen.id,'quantity',1) order by pos)
from examples e cross join lateral unnest(e.names) with ordinality item(en,pos)
cross join lateral (select v.id from public.products p join public.variants v on v.product_id=p.id where p.name_en=item.en and p.category_id=9
 order by substring(v.size from '^[0-9]+')::numeric,v.id limit 1) chosen
group by e.label,e.te,e.picks,e.names having count(*)=cardinality(e.names);
