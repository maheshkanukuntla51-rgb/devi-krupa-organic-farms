-- Owner controls use the existing authoritative settings row; preserve all existing states.
-- New master switches for existing capabilities default on. They never open checkout.
alter table public.settings
 add column one_time_requests_enabled boolean not null default true,
 add column subscription_requests_enabled boolean not null default true,
 add column coupons_enabled boolean not null default true,
 add column loyalty_earning_enabled boolean not null default true,
 add column maintenance_notice text not null default '' check (char_length(maintenance_notice)<=240),
 add column control_revision uuid not null default gen_random_uuid();

-- Settings is an existing singleton table with owner-only UPDATE RLS.
-- Keep only the client actions actually required. TRUNCATE bypasses row policies.
revoke all on public.settings from public,anon,authenticated;
grant select on public.settings to anon,authenticated;
grant update on public.settings to authenticated;

create table public.owner_control_audit (
 id bigint generated always as identity primary key,
 changed_at timestamptz not null default clock_timestamp(),
 actor_id uuid,
 section text not null check(section in ('store','payments')),
 previous_state jsonb not null,
 new_state jsonb not null
);
alter table public.owner_control_audit enable row level security;
revoke all on public.owner_control_audit from public,anon,authenticated;
grant select on public.owner_control_audit to authenticated;
create policy "Owner reads control history" on public.owner_control_audit for select to authenticated
 using ((select app_private.has_role('owner')));

-- Only allowlisted switch values, never bank numbers, QR paths, credentials, or customer records.
create function app_private.audit_owner_controls() returns trigger
language plpgsql security definer set search_path='' as $$
declare a jsonb; b jsonb; section_name text;
begin
 if tg_table_name='settings' then
  a:=jsonb_build_object('ordering_open',old.ordering_open,'registration_open',old.registration_open,
   'one_time_requests_enabled',old.one_time_requests_enabled,'subscription_requests_enabled',old.subscription_requests_enabled,
   'coupons_enabled',old.coupons_enabled,'loyalty_earning_enabled',old.loyalty_earning_enabled,'maintenance_notice',old.maintenance_notice);
  b:=jsonb_build_object('ordering_open',new.ordering_open,'registration_open',new.registration_open,
   'one_time_requests_enabled',new.one_time_requests_enabled,'subscription_requests_enabled',new.subscription_requests_enabled,
   'coupons_enabled',new.coupons_enabled,'loyalty_earning_enabled',new.loyalty_earning_enabled,'maintenance_notice',new.maintenance_notice);
  new.control_revision:=case when a is distinct from b then gen_random_uuid() else old.control_revision end;
  section_name:='store';
 elsif tg_table_name='direct_payment_settings' then
  a:=jsonb_build_object('upi_enabled',old.upi_enabled,'bank_enabled',old.bank_enabled,'cod_enabled',old.cod_enabled);
  b:=jsonb_build_object('upi_enabled',new.upi_enabled,'bank_enabled',new.bank_enabled,'cod_enabled',new.cod_enabled);
  section_name:='payments';
 else raise exception 'Unsupported control source';
 end if;
 if a is distinct from b then
  insert into public.owner_control_audit(actor_id,section,previous_state,new_state)
   values(auth.uid(),section_name,a,b);
 end if;
 return new;
end $$;
revoke all on function app_private.audit_owner_controls() from public,anon,authenticated;
create trigger audit_store_controls before update on public.settings
 for each row when(old.id=1) execute function app_private.audit_owner_controls();
create trigger audit_payment_controls after update on public.direct_payment_settings
 for each row when(old.id=1) execute function app_private.audit_owner_controls();

create function public.owner_control_snapshot() returns jsonb
language plpgsql stable security invoker set search_path='' as $$
declare s public.settings; p public.direct_payment_settings;
begin
 if auth.uid() is null or not app_private.has_role('owner') then raise exception 'Owner access required';end if;
 select * into strict s from public.settings where id=1;
 select * into strict p from public.direct_payment_settings where id=1;
 return jsonb_build_object('ordering_open',s.ordering_open,'registration_open',s.registration_open,
   'one_time_requests_enabled',s.one_time_requests_enabled,'subscription_requests_enabled',s.subscription_requests_enabled,
   'coupons_enabled',s.coupons_enabled,'loyalty_earning_enabled',s.loyalty_earning_enabled,
   'maintenance_notice',s.maintenance_notice,'revision',s.control_revision,
   'upi_enabled',p.upi_enabled,'bank_enabled',p.bank_enabled,'cod_enabled',p.cod_enabled,'payment_revision',p.updated_at,
   'checked_at',clock_timestamp());
end $$;

create function public.owner_set_store_control(p_key text,p_enabled boolean,p_revision uuid) returns jsonb
language plpgsql security invoker set search_path='' as $$
begin
 if auth.uid() is null or not app_private.has_role('owner') then raise exception 'Owner access required';end if;
 if p_enabled is null or p_revision is null or p_key is null or p_key not in
   ('ordering_open','registration_open','one_time_requests_enabled','subscription_requests_enabled','coupons_enabled','loyalty_earning_enabled')
  then raise exception 'Choose a valid switch';end if;
 if p_key='ordering_open' and p_enabled then raise exception 'Reopen using the Launch readiness checks';end if;
 update public.settings set
  ordering_open=case when p_key='ordering_open' then p_enabled else ordering_open end,
  registration_open=case when p_key='registration_open' then p_enabled else registration_open end,
  one_time_requests_enabled=case when p_key='one_time_requests_enabled' then p_enabled else one_time_requests_enabled end,
  subscription_requests_enabled=case when p_key='subscription_requests_enabled' then p_enabled else subscription_requests_enabled end,
  coupons_enabled=case when p_key='coupons_enabled' then p_enabled else coupons_enabled end,
  loyalty_earning_enabled=case when p_key='loyalty_earning_enabled' then p_enabled else loyalty_earning_enabled end,
  updated_at=now()
 where id=1 and control_revision=p_revision;
 if not found then raise exception 'Controls changed elsewhere. Refresh before trying again';end if;
 return public.owner_control_snapshot();
end $$;

create function public.owner_set_maintenance_notice(p_notice text,p_revision uuid) returns jsonb
language plpgsql security invoker set search_path='' as $$
begin
 if auth.uid() is null or not app_private.has_role('owner') then raise exception 'Owner access required';end if;
 if p_notice is null or char_length(p_notice)>240 or p_revision is null then raise exception 'Enter up to 240 characters';end if;
 update public.settings set maintenance_notice=btrim(p_notice),updated_at=now()
 where id=1 and control_revision=p_revision;
 if not found then raise exception 'Controls changed elsewhere. Refresh before trying again';end if;
 return public.owner_control_snapshot();
end $$;

create function public.owner_set_payment_control(p_key text,p_enabled boolean,p_revision timestamptz) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare p public.direct_payment_settings;
begin
 if auth.uid() is null or not app_private.has_role('owner') then raise exception 'Owner access required';end if;
 if p_key is null or p_key not in ('upi_enabled','bank_enabled','cod_enabled') or p_enabled is null or p_revision is null
  then raise exception 'Choose a valid payment switch';end if;
 select * into strict p from public.direct_payment_settings where id=1 for update;
 if p.updated_at is distinct from p_revision then raise exception 'Payment settings changed elsewhere. Refresh before trying again';end if;
 if p_enabled and p_key='upi_enabled' and (nullif(btrim(p.account_holder),'') is null or coalesce(p.upi_id,'') !~ '^[A-Za-z0-9._-]{2,100}@[A-Za-z0-9.-]{2,50}$')
  then raise exception 'Complete verified receiving details in Payment Settings before enabling UPI';end if;
 if p_enabled and p_key='bank_enabled' and (nullif(btrim(p.account_holder),'') is null or nullif(btrim(p.bank_name),'') is null or coalesce(p.account_number,'') !~ '^[0-9]{6,34}$' or coalesce(p.ifsc,'') !~ '^[A-Z]{4}0[A-Z0-9]{6}$')
  then raise exception 'Complete verified receiving details in Payment Settings before enabling bank transfers';end if;
 update public.direct_payment_settings set
  upi_enabled=case when p_key='upi_enabled' then p_enabled else upi_enabled end,
  bank_enabled=case when p_key='bank_enabled' then p_enabled else bank_enabled end,
  cod_enabled=case when p_key='cod_enabled' then p_enabled else cod_enabled end
 where id=1;
 return public.owner_control_snapshot();
end $$;

revoke all on function public.owner_control_snapshot(),public.owner_set_store_control(text,boolean,uuid),
 public.owner_set_maintenance_notice(text,uuid),public.owner_set_payment_control(text,boolean,timestamptz) from public,anon,authenticated;
grant execute on function public.owner_control_snapshot(),public.owner_set_store_control(text,boolean,uuid),
 public.owner_set_maintenance_notice(text,uuid),public.owner_set_payment_control(text,boolean,timestamptz) to authenticated;

-- Authoritative order entry points below retain existing idempotency and lock settings before checking flags.

CREATE OR REPLACE FUNCTION app_private.create_direct_order(p_key uuid, p_lines jsonb, p_delivery_date date, p_delivery_slot text, p_method text, p_notes text, p_expected_total numeric)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare uid uuid:=(select auth.uid()); cfg public.direct_payment_settings; prefs public.settings; pr public.profiles;
 entry jsonb; item record; vid uuid; qty integer; seen uuid[]:='{}'; total numeric; snapshot jsonb:='[]'::jsonb; orderid uuid; oldid uuid;
 deal public.order_coupons; discount numeric:=0; uses bigint; personal bigint;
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
  if jsonb_typeof(entry)<>'object' or coalesce(entry->>'variant_id','') !~ '^[0-9a-fA-F-]{36}$' or coalesce(entry->>'quantity','') !~ '^[0-9]{1,4}$' then raise exception 'Invalid product selection';end if;
  vid=(entry->>'variant_id')::uuid;qty=(entry->>'quantity')::integer;
  if qty not between 1 and 1000 or vid=any(seen) then raise exception 'Invalid or duplicate size quantity';end if;
  seen=array_append(seen,vid);
  select v.id,v.size,v.price,p.id as product_id,p.name_en,p.requires_preferred_date into item from public.variants v join public.products p on p.id=v.product_id
   where v.id=vid and v.available and p.active and p.availability and v.price is not null and v.price>=0 and v.price=round(v.price,2) for share of v,p;
  if not found then raise exception 'A selected size is unpriced or unavailable. Refresh the catalogue.';end if;
  if item.requires_preferred_date and (entry->>'preferred_date' is distinct from p_delivery_date::text or not exists(select 1 from public.store_delivery_dates d where d.product_id=item.product_id and d.available_on=p_delivery_date)) then raise exception 'Choose a common published preferred date for every date-specific product. Split orders if dates differ.';end if;
  total=total+item.price*qty;
  snapshot=snapshot||jsonb_build_array(jsonb_build_object('variant_id',vid,'name',item.name_en,'size',item.size,'price',item.price,'quantity',qty));
 end loop;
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
 total:=total-discount+prefs.delivery_fee;
 if total<=0 or p_expected_total is distinct from total then raise exception 'The order total changed or is not payable. Refresh and review the total.';end if;
 insert into public.orders(user_id,request_key,delivery_address,area,pin_code,maps_url,delivery_date,delivery_slot,notes,total_amount,delivery_fee,payment_method,status,payment_status,coupon_id,coupon_code,coupon_discount)
 values(uid,p_key,pr.address,pr.area,pr.pin_code,pr.maps_url,p_delivery_date,p_delivery_slot,nullif(btrim(p_notes),''),total,prefs.delivery_fee,p_method,'pending_review','unverified',deal.id,deal.code,discount)
 on conflict(user_id,request_key) where request_key is not null do nothing returning id into orderid;
 if orderid is null then select id into orderid from public.orders where user_id=uid and request_key=p_key;return orderid;end if;
 insert into public.order_items(order_id,variant_id,product_name,size,unit_price,quantity,line_total)
 select orderid,(x->>'variant_id')::uuid,x->>'name',x->>'size',(x->>'price')::numeric,(x->>'quantity')::integer,(x->>'price')::numeric*(x->>'quantity')::integer from jsonb_array_elements(snapshot) x;
 return orderid;
end $function$;

CREATE OR REPLACE FUNCTION app_private.request_prepaid_plan(p_key uuid, p_lines jsonb, p_delivery_date date, p_delivery_slot text, p_method text, p_notes text, p_expected_total numeric, p_plan text, p_interval integer)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
 uid uuid:=auth.uid(); pref public.settings; pr public.profiles; previous public.orders;
 days integer:=case p_plan when 'trial7' then 7 when 'monthly30' then 30 when 'quarterly90' then 90 end;
 count_days int; entry jsonb; pack record; vid uuid; qty int; seen uuid[]:='{}';
 snapshot jsonb:='[]'; credit numeric;reward numeric:=0; promised numeric:=0;amount numeric:=0; discount numeric; total numeric;
 invoice uuid:=gen_random_uuid(); sid uuid:=gen_random_uuid();
begin
 if uid is null or p_key is null then raise exception 'Sign in and start a new request';end if;
 select * into pr from public.profiles where id=uid for update;
 if not found or nullif(btrim(pr.first_name),'') is null or char_length(coalesce(btrim(pr.phone),''))<7
  or nullif(btrim(pr.address),'') is null or nullif(btrim(pr.area),'') is null or coalesce(pr.pin_code,'') !~ '^[0-9]{6}$'
  then raise exception 'Complete the name, phone and delivery address in My Account';end if;
 select * into previous from public.orders where user_id=uid and request_key=p_key;
 if found then
  if previous.subscription_id is null then raise exception 'Request key already used';end if;
  return previous.id;
 end if;
 select * into strict pref from public.settings where id=1 for share;
 if not pref.ordering_open then raise exception 'Ordering is closed';end if;
 if not pref.subscription_requests_enabled then raise exception 'New subscription requests and renewals are paused';end if;
 if days is null or p_interval is null or p_interval not in (1,2) or p_delivery_date is null
   or not isfinite(p_delivery_date) or p_delivery_date<=(now() at time zone 'Asia/Kolkata')::date
   or p_delivery_slot is distinct from
      (to_char(pref.plan_delivery_start,'FMHH12:MI AM')||' - '||to_char(pref.plan_delivery_end,'FMHH12:MI AM'))
   or length(coalesce(p_notes,''))>300 then raise exception 'Check the plan, start date and current morning window. Refresh and confirm again.';end if;
 -- Delivery is included in every prepaid plan, including the paid trial.
 if exists(select 1 from public.subscriptions where user_id=uid and
   (status='pending' or (status='active' and end_date>=p_delivery_date))) then
   raise exception 'Review your pending plan or start after your current plan ends';end if;
 if p_plan='trial7' and exists(select 1 from public.subscriptions where user_id=uid and payment_status='verified')
   then raise exception 'Choose a monthly or quarterly plan to continue';end if;
 if p_lines is null or jsonb_typeof(p_lines)<>'array' or jsonb_array_length(p_lines) not between 1 and 100 then raise exception 'Choose 1 to 100 packs';end if;
 for entry in select value from jsonb_array_elements(p_lines) loop
   if coalesce(entry->>'quantity','') !~ '^[0-9]{1,4}$' then raise exception 'Invalid pack quantity';end if;
   vid:=(entry->>'variant_id')::uuid;qty:=(entry->>'quantity')::int;
   if vid is null or vid=any(seen) or qty not between 1 and 1000 then raise exception 'Invalid or repeated pack';end if;
   seen:=array_append(seen,vid);
   select v.size,v.price,p.name_en into pack from public.variants v join public.products p on p.id=v.product_id
    where v.id=vid and p.active and p.availability and v.available and v.price>0 and v.price=round(v.price,2)
     and not p.requires_preferred_date for share of v,p;
   if not found then raise exception 'Check availability and order date-specific products separately';end if;
   amount:=amount+qty*pack.price;
   snapshot:=snapshot||jsonb_build_object('id',vid,'name',pack.name_en,'size',pack.size,'price',pack.price,'quantity',qty);
 end loop;
 count_days:=1+(days-1)/p_interval;
 discount:=round(amount*count_days*(case p_plan when 'monthly30' then pref.monthly_discount_pct when 'quarterly90' then pref.quarterly_discount_pct else 0 end)/100,2);
 total:=amount*count_days-discount;
 select least(total,greatest(coalesce((select available_credit from public.plan_balances where user_id=uid),0),0)) into credit;
 if total<=0 then raise exception 'Plan has no billable items';end if;
 if nullif(btrim(p_lines->0->>'coupon_code'),'') is not null then
   raise exception 'Coupons are for one-time orders only';end if;
 total:=total-credit;
 -- Vacation credit is recoverable. A promotional discount never generates vacation credit.
 if p_plan in ('monthly30','quarterly90') then
   select least(total,greatest(coalesce((select available_reward from public.plan_balances where user_id=uid),0),0))
     into reward;
   total:=total-reward;
   if pref.loyalty_earning_enabled and total>0 and p_plan='monthly30' and total>=pref.monthly_reward_minimum then promised:=pref.monthly_reward;
   elsif pref.loyalty_earning_enabled and total>0 and p_plan='quarterly90' and total>=pref.quarterly_reward_minimum then promised:=pref.quarterly_reward;
   end if;
 end if;
 if coalesce((p_lines->0->>'expected_reward_used')::numeric,0) is distinct from reward
   or coalesce((p_lines->0->>'expected_reward_earned')::numeric,0) is distinct from promised then
   raise exception 'Loyalty reward changed. Refresh and confirm the new bill.';end if;
 if coalesce((p_lines->0->>'expected_credit')::numeric,0) is distinct from credit then
  raise exception 'Your credit changed. Refresh the bill and reconfirm';end if;
 if total=0 then p_method:='plan_credit';
 else
   perform 1 from public.direct_payment_settings where id=1 and
    ((p_method='manual_upi' and upi_enabled) or (p_method='bank_transfer' and bank_enabled)) for share;
   if not found then raise exception 'Select an enabled payment method';end if;
 end if;
 if p_expected_total is distinct from total then raise exception 'The bill changed. Refresh and confirm the new total';end if;

 insert into public.subscriptions(id,user_id,plan,start_date,end_date,price,invoice_id,interval_days,deliveries,discount_amount,applied_credit,reward_used,reward_on_verification)
 values(sid,uid,p_plan,p_delivery_date,p_delivery_date+days-1,total,invoice,p_interval,count_days,discount,credit,reward,promised);
 -- First delivery carries the full invoice. Quantities on every packing list are per delivery.
 insert into public.orders(id,user_id,request_key,subscription_id,plan_day,delivery_address,area,pin_code,maps_url,
  delivery_date,delivery_slot,notes,total_amount,delivery_fee,payment_method)
 values(invoice,uid,p_key,sid,1,pr.address,pr.area,pr.pin_code,pr.maps_url,p_delivery_date,p_delivery_slot,
   nullif(btrim(p_notes),''),total,0,p_method);
 insert into public.order_items(order_id,variant_id,product_name,size,unit_price,quantity,line_total)
 select invoice,(x->>'id')::uuid,x->>'name',x->>'size',(x->>'price')::numeric,(x->>'quantity')::int,
   (x->>'price')::numeric*(x->>'quantity')::int from jsonb_array_elements(snapshot) x;
 return invoice;
end $function$;

create or replace function app_private.available_order_coupons() returns jsonb
language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('code',c.code,'kind',c.kind,'value',c.value,
    'minimum',c.minimum,'ends_on',c.ends_on) order by c.ends_on,c.code),'[]'::jsonb)
 from public.order_coupons c cross join lateral (
   select count(*) as used,count(*) filter(where o.user_id=(select auth.uid())) as personal
   from public.orders o where o.coupon_id=c.id and o.status<>'rejected'
 ) tally
 where (select auth.uid()) is not null and c.active and exists(select 1 from public.settings where id=1 and coupons_enabled)
   and (now() at time zone 'Asia/Kolkata')::date between c.starts_on and c.ends_on
   and tally.personal<c.per_customer and (c.total_limit is null or tally.used<c.total_limit)
$$;

-- Defense in depth for owner-side inserts outside the normal request RPCs.
-- Do not gate delivery rows generated for existing prepaid subscriptions.
create function app_private.guard_new_controlled_request() returns trigger
language plpgsql security invoker set search_path='' as $$
declare s public.settings;
begin
 if tg_table_name='orders' then
  if new.subscription_id is not null then return new;end if;
  select * into strict s from public.settings where id=1 for share;
  if new.status='pending_review' and (not s.ordering_open or not s.one_time_requests_enabled)
   then raise exception 'New one-time orders are paused';end if;
  if new.coupon_id is not null and not s.coupons_enabled
   then raise exception 'Coupons are paused';end if;
 elsif tg_table_name='subscriptions' then
  select * into strict s from public.settings where id=1 for share;
  if new.status='pending' and (not s.ordering_open or not s.subscription_requests_enabled)
   then raise exception 'New subscription requests and renewals are paused';end if;
  if new.reward_on_verification>0 and not s.loyalty_earning_enabled
   then raise exception 'New loyalty earnings are paused';end if;
 else raise exception 'Unsupported request source';end if;
 return new;
end $$;
revoke all on function app_private.guard_new_controlled_request() from public,anon,authenticated;
create trigger guard_new_order_control before insert on public.orders
 for each row execute function app_private.guard_new_controlled_request();
create trigger guard_new_subscription_control before insert on public.subscriptions
 for each row execute function app_private.guard_new_controlled_request();

-- Serialize emergency closing with final approval, including owner-side direct
-- status updates. A rejected pending request is still allowed. A previously
-- accepted request can still submit/verify payment, deliver and reconcile.
create function app_private.guard_emergency_approval() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
 perform 1 from public.settings where id=1 and ordering_open for share;
 if not found then raise exception 'Ordering is closed; do not request payment';end if;
 return new;
end $$;
revoke all on function app_private.guard_emergency_approval() from public,anon,authenticated;
create trigger guard_emergency_approval before update of status on public.orders
 for each row when(old.status='pending_review' and new.status in ('accepted','payment_verified'))
 execute function app_private.guard_emergency_approval();
