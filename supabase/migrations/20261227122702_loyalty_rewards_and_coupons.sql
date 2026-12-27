-- An owner's changes affect future requests. No offer starts enabled.
alter table public.settings
  add column monthly_reward numeric(10,2) not null default 0 check (monthly_reward>=0),
  add column monthly_reward_minimum numeric(10,2) not null default 0 check (monthly_reward_minimum>=monthly_reward),
  add column quarterly_reward numeric(10,2) not null default 0 check (quarterly_reward>=0),
  add column quarterly_reward_minimum numeric(10,2) not null default 0 check (quarterly_reward_minimum>=quarterly_reward);
alter table public.subscriptions
  add column reward_on_verification numeric(10,2) not null default 0 check (reward_on_verification>=0),
  add column reward_used numeric(12,2) not null default 0 check (reward_used>=0);

create table public.order_coupons(
  id uuid primary key default gen_random_uuid(),
  code text not null unique check(code ~ '^[A-Z0-9][A-Z0-9_-]{2,31}$'),
  kind text not null check(kind in ('amount','percent')),
  value numeric(10,2) not null check(value>0 and (kind<>'percent' or value<100)),
  minimum numeric(10,2) not null default 0 check(minimum>=0),
  starts_on date not null, ends_on date not null check(ends_on>=starts_on),
  per_customer integer not null default 1 check(per_customer>0),
  total_limit integer check(total_limit>0),
  active boolean not null default false,
  revision uuid not null default gen_random_uuid()
);
alter table public.order_coupons enable row level security;
revoke all on public.order_coupons from public,anon,authenticated;
grant select,insert,update(kind,value,minimum,starts_on,ends_on,per_customer,total_limit,active,revision)
  on public.order_coupons to authenticated;
create policy "Owners manage one-time coupons" on public.order_coupons for all to authenticated
 using ((select app_private.has_role('owner'))) with check ((select app_private.has_role('owner')));

alter table public.orders
  add column coupon_id uuid references public.order_coupons(id),
  add column coupon_code text,
  add column coupon_discount numeric(10,2) not null default 0,
  add constraint valid_coupon_snapshot check (
    (coupon_id is null and coupon_code is null and coupon_discount=0)
    or (coupon_id is not null and coupon_code is not null and coupon_discount>0 and subscription_id is null)
  );
create index order_coupon_customer on public.orders(coupon_id,user_id) where coupon_id is not null;
create function app_private.keep_order_coupon() returns trigger language plpgsql security invoker set search_path='' as $$
begin
  if (old.coupon_id,old.coupon_code,old.coupon_discount) is distinct from
     (new.coupon_id,new.coupon_code,new.coupon_discount) then
    raise exception 'Coupon details are fixed for this bill';
  end if;
  return new;
end $$;
revoke all on function app_private.keep_order_coupon() from public,anon,authenticated;
create trigger keep_order_coupon before update of coupon_id,coupon_code,coupon_discount on public.orders
 for each row execute function app_private.keep_order_coupon();

create view public.owner_coupon_usage with (security_invoker=true) as
 select c.*,count(o.id)::int as reserved_uses
 from public.order_coupons c left join public.orders o on o.coupon_id=c.id and o.status<>'rejected'
 group by c.id;
revoke all on public.owner_coupon_usage from public,anon,authenticated;
grant select on public.owner_coupon_usage to authenticated;

-- Only the signed-in customer's available offers, with no account details or usage counts.
create function app_private.available_order_coupons() returns jsonb
language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('code',c.code,'kind',c.kind,'value',c.value,
    'minimum',c.minimum,'ends_on',c.ends_on) order by c.ends_on,c.code),'[]'::jsonb)
 from public.order_coupons c cross join lateral (
   select count(*) as used,count(*) filter(where o.user_id=(select auth.uid())) as personal
   from public.orders o where o.coupon_id=c.id and o.status<>'rejected'
 ) tally
 where (select auth.uid()) is not null and c.active
   and (now() at time zone 'Asia/Kolkata')::date between c.starts_on and c.ends_on
   and tally.personal<c.per_customer and (c.total_limit is null or tally.used<c.total_limit)
$$;
create function public.available_order_coupons() returns jsonb
language sql stable security invoker set search_path='' as $$select app_private.available_order_coupons()$$;
revoke all on function app_private.available_order_coupons(),public.available_order_coupons() from public,anon;
grant execute on function app_private.available_order_coupons(),public.available_order_coupons() to authenticated;

create or replace view public.plan_progress with (security_invoker=true) as
 select s.id,s.user_id,s.plan,s.start_date,s.end_date,s.price,s.payment_status,s.status,s.auto_renew,s.created_at,
 s.invoice_id,s.interval_days,s.deliveries,s.discount_amount,
 case when s.status='active' and d.today>s.end_date then 'expired'
      when s.status='active' and d.today<s.start_date then 'scheduled'
      when s.status='active' and m.paused then 'paused'
      else s.status end as phase,
 (s.plan='trial7' and s.payment_status='verified' and s.status='active'
    and d.today between s.start_date+5 and s.end_date) as trial_reminder,
 s.applied_credit,m.skipped_days,m.credited_deliveries,m.earned_credit,m.delivered_count,
 (s.plan in ('monthly30','quarterly90') and s.status='active' and s.payment_status='verified'
    and d.today between s.end_date-2 and s.end_date) as renewal_reminder,
 s.reward_used,s.reward_on_verification
 from public.subscriptions s cross join (select (now() at time zone 'Asia/Kolkata')::date today) d
 cross join lateral (
  select coalesce(array_agg(t.plan_day order by t.plan_day) filter(where t.skipped),'{}') skipped_days,
    bool_or(t.skipped and t.delivery_date=d.today) paused,
    count(*) filter(where t.status='delivered')::int delivered_count,
    count(*) filter(where t.credited)::int credited_deliveries,
    coalesce(sum(round((s.price+s.applied_credit)*t.rn/s.deliveries,2)
      -round((s.price+s.applied_credit)*(t.rn-1)/s.deliveries,2)) filter(where t.credited),0) earned_credit
  from (
    select o.plan_day,o.delivery_date,o.status,sk.order_id is not null skipped,
      (o.payment_status='verified' and s.status='active' and s.payment_status='verified'
       and o.status<>'delivered' and (sk.order_id is not null or s.end_date<d.today)) credited,
      row_number() over(order by o.plan_day) rn
    from public.orders o left join public.delivery_skips sk on sk.order_id=o.id
    where o.subscription_id=s.id
  ) t
 ) m;
create or replace view public.plan_balances with (security_invoker=true) as
 select user_id,sum(earned_credit)-sum(case when status='ended' then 0 else applied_credit end) as available_credit,
   sum(case when payment_status='verified' then reward_on_verification else 0 end)
     -sum(case when status='ended' then 0 else reward_used end) as available_reward
 from public.plan_progress group by user_id;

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
 select * into cfg from public.direct_payment_settings where id=1 for share;
 if p_method is null or not ((p_method='manual_upi' and cfg.upi_enabled) or (p_method='bank_transfer' and cfg.bank_enabled)) then raise exception 'Choose an enabled direct payment method';end if;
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
   if total>0 and p_plan='monthly30' and total>=pref.monthly_reward_minimum then promised:=pref.monthly_reward;
   elsif total>0 and p_plan='quarterly90' and total>=pref.quarterly_reward_minimum then promised:=pref.quarterly_reward;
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

CREATE OR REPLACE FUNCTION app_private.sync_prepaid_schedule()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare s public.subscriptions; today date:=(now() at time zone 'Asia/Kolkata')::date;
 first_day date; duration int;
begin
 if old.subscription_id is distinct from new.subscription_id or old.plan_day is distinct from new.plan_day then
  raise exception 'Plan membership cannot be edited';end if;
 if old.subscription_id is null then return new;end if;
 if exists(select from public.delivery_skips where order_id=old.id) then raise exception 'This delivery was skipped and credited';end if;
 select * into strict s from public.subscriptions where id=old.subscription_id for update;
 if new.delivery_date is distinct from old.delivery_date or new.delivery_slot is distinct from old.delivery_slot
   or new.delivery_address is distinct from old.delivery_address or new.area is distinct from old.area
   or new.pin_code is distinct from old.pin_code or new.maps_url is distinct from old.maps_url
   or new.user_id<>old.user_id or new.payment_method<>old.payment_method or new.total_amount<>old.total_amount
   or new.delivery_fee<>old.delivery_fee then raise exception 'Subscription details are fixed for this bill';end if;
 if new.status='rejected' and old.status='pending_review' and old.id=s.invoice_id then
   update public.subscriptions set status='ended',payment_status='rejected' where id=s.id;
   return new;
 end if;
 if new.payment_status='verified' and old.payment_status='unverified' then
   if new.id<>s.invoice_id or new.status<>'payment_verified'
    or s.status<>'pending' or s.price<>new.total_amount or s.user_id<>new.user_id or not app_private.has_role('owner')
    then raise exception 'Owner verification required';end if;
   if old.payment_method='plan_credit' then
    if old.status<>'pending_review' or s.price<>0 or (s.applied_credit+s.reward_used)<=0 or s.start_date<=today or
      not exists(select from public.settings where id=1 and ordering_open) then raise exception 'Check the credit and future delivery date';end if;
   elsif old.status<>'accepted' or not exists(select 1 from public.payments p where p.order_id=s.invoice_id
      and p.status='verified' and p.amount=s.price and p.verified_by=auth.uid() and p.method=old.payment_method) then
    raise exception 'A verified bank credit is required to start this plan';end if;
   first_day:=greatest(s.start_date,today+1);
   duration:=s.end_date-s.start_date;
   new.delivery_date:=first_day;
   update public.subscriptions set status='active',payment_status='verified',start_date=first_day,
    end_date=first_day+duration where id=s.id;
   -- One prepaid receipt covers every scheduled delivery. Additional rows never create a second bill.
   with drops as (
    insert into public.orders(subscription_id,plan_day,user_id,delivery_address,area,pin_code,maps_url,
     delivery_date,delivery_slot,notes,total_amount,delivery_fee,payment_method,status,payment_status)
    select s.id,i+1,new.user_id,new.delivery_address,new.area,new.pin_code,new.maps_url,first_day+i,
     new.delivery_slot,new.notes,0,0,new.payment_method,'payment_verified','verified'
     from generate_series(s.interval_days::int,duration,s.interval_days::int) i returning id
   )
   insert into public.order_items(order_id,variant_id,product_name,size,unit_price,quantity,line_total)
    select d.id,l.variant_id,l.product_name,l.size,l.unit_price,l.quantity,0 from drops d
     cross join public.order_items l where l.order_id=s.invoice_id;
   return new;
 end if;
 if new.status is distinct from old.status and new.status='accepted' then
   if old.status<>'pending_review' or s.status<>'pending' or s.start_date<=today or
    not exists(select 1 from public.settings where id=1 and ordering_open) then
    raise exception 'Approve only a future plan while ordering is open. Reject stale requests.';end if;
 elsif new.status is distinct from old.status and new.status not in ('assigned','out_for_delivery','not_delivered','delivered') then
   raise exception 'Invalid subscription order transition';
 end if;
 if new.status in ('assigned','out_for_delivery','not_delivered','delivered') then
   if s.status<>'active' or s.payment_status<>'verified' or new.payment_status<>'verified' or today>s.end_date
    or new.delivery_date<>s.start_date+new.plan_day-1 or new.delivery_date>s.end_date then raise exception 'Plan is unpaid or expired';end if;
   if new.status in ('out_for_delivery','delivered','not_delivered') and today<new.delivery_date then
     raise exception 'Wait for the scheduled subscription date';end if;
 end if;
 return new;
end $function$;
