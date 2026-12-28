-- Urgent milk requests use the existing one-time order, charge, service area and stock checks.
alter table public.settings
 add column extra_milk_enabled boolean not null default false,
 add column extra_milk_limit integer not null default 2 check(extra_milk_limit between 1 and 1000),
 add column extra_milk_notice_minutes integer not null default 30 check(extra_milk_notice_minutes between 0 and 720);
alter table public.orders add column extra_milk_units integer not null default 0
 check(extra_milk_units between 0 and 1000 and (extra_milk_units=0 or subscription_id is null));
create index extra_milk_customer_day on public.orders(user_id,delivery_date) where extra_milk_units>0;

create function app_private.keep_milk_units() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 raise exception 'Extra milk quantities are fixed on the original request';
end $$;
revoke all on function app_private.keep_milk_units() from public,anon,authenticated;
create trigger keep_milk_units before update of extra_milk_units on public.orders
 for each row when(old.extra_milk_units is distinct from new.extra_milk_units) execute function app_private.keep_milk_units();

create function app_private.audit_milk_settings() returns trigger language plpgsql security definer set search_path='' as $$
begin
 insert into public.owner_control_audit(actor_id,section,previous_state,new_state) values(auth.uid(),'store',
  jsonb_build_object('extra_milk_enabled',old.extra_milk_enabled,'extra_milk_limit',old.extra_milk_limit,'extra_milk_notice_minutes',old.extra_milk_notice_minutes),
  jsonb_build_object('extra_milk_enabled',new.extra_milk_enabled,'extra_milk_limit',new.extra_milk_limit,'extra_milk_notice_minutes',new.extra_milk_notice_minutes));
 return new;
end $$;
revoke all on function app_private.audit_milk_settings() from public,anon,authenticated;
create trigger milk_settings_history after update of extra_milk_enabled,extra_milk_limit,extra_milk_notice_minutes on public.settings
 for each row when ((old.extra_milk_enabled,old.extra_milk_limit,old.extra_milk_notice_minutes) is distinct from
 (new.extra_milk_enabled,new.extra_milk_limit,new.extra_milk_notice_minutes)) execute function app_private.audit_milk_settings();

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
 extra boolean:=coalesce(p_lines->0->'extra_milk'='true'::jsonb,false);
 extra_units integer:=0; used_units bigint;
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
 -- The profile lock above serializes the daily allowance with other requests by this customer.
 if extra then
  if not prefs.extra_milk_enabled then raise exception 'Extra milk requests are paused';end if;
  if jsonb_array_length(p_lines)<>1 or (p_lines->0) ?| array['combo_id','preferred_date','family_id'] then
    raise exception 'Choose one milk pack size';end if;
  if p_delivery_date not between (clock_timestamp() at time zone 'Asia/Kolkata')::date and
     (clock_timestamp() at time zone 'Asia/Kolkata')::date+1 or not exists (
     select 1 from app_private.one_time_slots(prefs.delivery_slots,prefs.delivery_slot_minutes) s
     where s.label=p_delivery_slot and p_delivery_date+s.starts>
       (clock_timestamp() at time zone 'Asia/Kolkata')+make_interval(mins=>prefs.extra_milk_notice_minutes))
   then raise exception 'Select an upcoming extra milk slot today or tomorrow with enough notice';end if;
  select coalesce(sum(o.extra_milk_units),0) into used_units from public.orders o
   where o.user_id=uid and o.delivery_date=p_delivery_date and o.extra_milk_units>0 and o.status<>'rejected';
 end if;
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
  if extra then
   if lower(btrim(coalesce(item.name_en,''))) not in ('cow milk','buffalo milk') or item.requires_preferred_date
     or item.price is distinct from (entry->>'expected_unit_price')::numeric
     then raise exception 'Review the current milk pack and price';end if;
   if used_units+qty>prefs.extra_milk_limit then raise exception 'Extra milk daily pack limit exceeded. Review your orders';end if;
   extra_units:=qty;
  end if;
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
 insert into public.orders(user_id,request_key,delivery_address,area,pin_code,maps_url,delivery_date,delivery_slot,notes,total_amount,delivery_fee,payment_method,status,payment_status,coupon_id,coupon_code,coupon_discount,handling_fee,surge_fee,donation_amount,combo_discount,extra_milk_units)
 values(uid,p_key,pr.address,pr.area,pr.pin_code,pr.maps_url,p_delivery_date,p_delivery_slot,nullif(btrim(p_notes),''),total,prefs.delivery_fee,p_method,'pending_review','unverified',deal.id,deal.code,discount,handling,surge,contribution,combo_saving,extra_units)
 on conflict(user_id,request_key) where request_key is not null do nothing returning id into orderid;
 if orderid is null then select id into orderid from public.orders where user_id=uid and request_key=p_key;return orderid;end if;
 insert into public.order_items(order_id,variant_id,product_name,size,unit_price,quantity,line_total,combo_id,combo_units,combo_price)
 select orderid,(x->>'variant_id')::uuid,x->>'name',x->>'size',(x->>'price')::numeric,(x->>'quantity')::integer,(x->>'price')::numeric*(x->>'quantity')::integer,
 (x->>'combo_id')::uuid,(x->>'combo_units')::int,(x->>'combo_price')::numeric from jsonb_array_elements(snapshot) x order by x->>'variant_id';
 return orderid;
end $function$;

-- Do not request payment for a milk window that has already started or been removed.
create function app_private.check_extra_milk_approval() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
 if not exists (
  select 1 from public.settings s
  cross join lateral app_private.one_time_slots(s.delivery_slots,s.delivery_slot_minutes) w
  where s.id=1 and w.label=new.delivery_slot and new.delivery_date+w.starts>(clock_timestamp() at time zone 'Asia/Kolkata')
 ) then raise exception 'Extra milk slot has passed or changed. Reject this request so the customer can select another slot';end if;
 return new;
end $$;
revoke all on function app_private.check_extra_milk_approval() from public,anon,authenticated;
create trigger check_extra_milk_approval before update of status on public.orders
 for each row when(old.extra_milk_units>0 and old.status='pending_review' and new.status='accepted')
 execute function app_private.check_extra_milk_approval();

create or replace view public.dispatch_stops with (security_invoker=true) as
 select o.id,o.user_id,o.plan_day,o.delivery_address,o.area,o.pin_code,o.maps_url,
  o.delivery_date,o.delivery_slot,o.notes,o.total_amount,o.payment_status,o.status,
  o.driver_id,o.vehicle_id,o.delivery_proof_path,o.delivered_at,
  o.delivery_failure_reason,o.delivery_updated_at,o.payment_method,o.extra_milk_units
 from public.orders o where app_private.dispatch_visible(o.id);
