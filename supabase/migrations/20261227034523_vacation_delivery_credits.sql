-- Skip future paid deliveries and carry their net value into later bills.
alter table public.subscriptions add column applied_credit numeric(12,2) not null default 0 check(applied_credit>=0);
alter table public.orders drop constraint orders_payment_method_check,
 add constraint orders_payment_method_check check(payment_method in ('manual_upi','bank_transfer','cash')
  or (payment_method='plan_credit' and subscription_id is not null and total_amount=0));
create table public.delivery_skips(
 order_id uuid primary key references public.orders(id) on delete cascade,
 created_at timestamptz not null default now()
);
alter table public.delivery_skips enable row level security;
revoke all on public.delivery_skips from public,anon,authenticated;
grant select on public.delivery_skips to authenticated;
create policy "Subscribers and owner see skipped deliveries" on public.delivery_skips for select to authenticated
 using (exists(select from public.orders o where o.id=order_id and (o.user_id=(select auth.uid()) or app_private.has_role('owner'))));

-- Stop showing cancelled routes to the driver, including already assigned visits.
create function app_private.route_skipped(p_order uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select from public.delivery_skips where order_id=p_order)
$$;
revoke all on function app_private.route_skipped(uuid) from public,anon;
grant execute on function app_private.route_skipped(uuid) to authenticated;
create policy "Hide skipped driver routes" on public.orders as restrictive for select to authenticated
 using (driver_id is distinct from (select auth.uid()) or not app_private.route_skipped(id));

-- Running rounded shares preserve every paise even when a discount does not divide evenly.
-- Missed deliveries are credited once the plan expires. Explicit skips count immediately.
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
    and d.today between s.end_date-2 and s.end_date) as renewal_reminder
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
create view public.plan_balances with (security_invoker=true) as
 select user_id,sum(earned_credit)-sum(case when status='ended' then 0 else applied_credit end) as available_credit
 from public.plan_progress group by user_id;
revoke all on public.plan_balances from public,anon,authenticated;
grant select on public.plan_balances to authenticated;

create function app_private.pause_deliveries(p_plan uuid,p_from date,p_to date) returns int
language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); s public.subscriptions; n int;
begin
 if uid is null or p_from is null or p_to is null or p_from<=(now() at time zone 'Asia/Kolkata')::date or p_from>p_to
 then raise exception 'Choose future dates in order';end if;
 -- Serialize credit reservations and new credits for this customer.
 perform 1 from public.profiles where id=uid for update;
 select * into s from public.subscriptions where id=p_plan and user_id=uid and payment_status='verified' and status='active';
 if not found or s.invoice_id is null or p_from<s.start_date or p_to>s.end_date then raise exception 'Choose dates inside your verified plan';end if;
 insert into public.delivery_skips(order_id)
 select o.id from public.orders o where o.user_id=uid and o.subscription_id=s.id and o.delivery_date between p_from and p_to
   and o.status in ('payment_verified','assigned') and o.payment_status='verified'
 order by o.plan_day for update of o
 on conflict(order_id) do nothing;
 get diagnostics n=row_count;
 return n;
end $$;
create function public.pause_deliveries(p_plan uuid,p_from date,p_to date) returns int
language sql security invoker set search_path='' as $$ select app_private.pause_deliveries(p_plan,p_from,p_to) $$;
revoke all on function app_private.pause_deliveries(uuid,date,date),public.pause_deliveries(uuid,date,date) from public,anon;
grant execute on function app_private.pause_deliveries(uuid,date,date),public.pause_deliveries(uuid,date,date) to authenticated;

create or replace function app_private.request_prepaid_plan(p_key uuid,p_lines jsonb,p_delivery_date date,
 p_delivery_slot text,p_method text,p_notes text,p_expected_total numeric,p_plan text,p_interval integer)
returns uuid language plpgsql security definer set search_path='' as $$
declare
 uid uuid:=auth.uid(); pref public.settings; pr public.profiles; previous public.orders;
 days integer:=case p_plan when 'trial7' then 7 when 'monthly30' then 30 when 'quarterly90' then 90 end;
 count_days int; entry jsonb; pack record; vid uuid; qty int; seen uuid[]:='{}';
 snapshot jsonb:='[]'; credit numeric;amount numeric:=0; discount numeric; total numeric;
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
   or nullif(btrim(p_delivery_slot),'') is null or not coalesce(p_delivery_slot=any(pref.delivery_slots),false)
   or length(coalesce(p_notes,''))>300 then raise exception 'Choose a plan, a future start date and an available slot';end if;
 if pref.delivery_fee is null or pref.delivery_fee<0 or pref.delivery_fee<>round(pref.delivery_fee,2) then raise exception 'Delivery fee unavailable';end if;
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
 total:=(amount+pref.delivery_fee)*count_days-discount;
 select least(total,greatest(coalesce((select available_credit from public.plan_balances where user_id=uid),0),0)) into credit;
 if total<=0 then raise exception 'Plan has no billable items';end if;
 total:=total-credit;
 if coalesce((p_lines->0->>'expected_credit')::numeric,0) is distinct from credit then
  raise exception 'Your credit changed. Refresh the bill and reconfirm';end if;
 if total=0 then p_method:='plan_credit';
 else
   perform 1 from public.direct_payment_settings where id=1 and
    ((p_method='manual_upi' and upi_enabled) or (p_method='bank_transfer' and bank_enabled)) for share;
   if not found then raise exception 'Select an enabled payment method';end if;
 end if;
 if p_expected_total is distinct from total then raise exception 'The bill changed. Refresh and confirm the new total';end if;

 insert into public.subscriptions(id,user_id,plan,start_date,end_date,price,invoice_id,interval_days,deliveries,discount_amount,applied_credit)
 values(sid,uid,p_plan,p_delivery_date,p_delivery_date+days-1,total,invoice,p_interval,count_days,discount,credit);
 -- First delivery carries the full invoice. Quantities on every packing list are per delivery.
 insert into public.orders(id,user_id,request_key,subscription_id,plan_day,delivery_address,area,pin_code,maps_url,
  delivery_date,delivery_slot,notes,total_amount,delivery_fee,payment_method)
 values(invoice,uid,p_key,sid,1,pr.address,pr.area,pr.pin_code,pr.maps_url,p_delivery_date,p_delivery_slot,
   nullif(btrim(p_notes),''),total,pref.delivery_fee*count_days,p_method);
 insert into public.order_items(order_id,variant_id,product_name,size,unit_price,quantity,line_total)
 select invoice,(x->>'id')::uuid,x->>'name',x->>'size',(x->>'price')::numeric,(x->>'quantity')::int,
   (x->>'price')::numeric*(x->>'quantity')::int from jsonb_array_elements(snapshot) x;
 return invoice;
end $$;
create or replace function app_private.sync_prepaid_schedule() returns trigger language plpgsql security definer set search_path='' as $$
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
    if old.status<>'pending_review' or s.price<>0 or s.applied_credit<=0 or s.start_date<=today or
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
end $$;
CREATE OR REPLACE FUNCTION app_private.review_direct_order(p_order uuid, p_accept boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare o public.orders; cfg public.direct_payment_settings;
begin
 if (select auth.uid()) is null or not app_private.has_role('owner') then raise exception 'Owner access required';end if;
 if p_accept is null then raise exception 'Choose accept or reject';end if;
 select * into o from public.orders where id=p_order for update;
 if not found or o.status<>'pending_review' or o.payment_status<>'unverified' then raise exception 'Order is no longer awaiting review';end if;
 if not p_accept then update public.orders set status='rejected' where id=p_order;return;end if;
 if not exists(select 1 from public.settings where id=1 and ordering_open) then raise exception 'Ordering is closed; do not request payment';end if;
 if o.payment_method='plan_credit' then
   update public.orders set status='payment_verified',payment_status='verified' where id=o.id;
   return;
 end if;
 if o.total_amount<=0 or o.delivery_date<((now() at time zone 'Asia/Kolkata')::date) then raise exception 'Check the price and delivery date before accepting';end if;
 if not exists(select 1 from public.order_items where order_id=o.id) then raise exception 'Order has no products';end if;
 select * into cfg from public.direct_payment_settings where id=1 for share;
 if o.payment_method='manual_upi' and cfg.upi_enabled then
  insert into public.order_payment_instructions(order_id,method,account_holder,upi_id,qr_path) values(o.id,o.payment_method,cfg.account_holder,cfg.upi_id,cfg.qr_path);
 elsif o.payment_method='bank_transfer' and cfg.bank_enabled then
  insert into public.order_payment_instructions(order_id,method,account_holder,bank_name,account_number,ifsc) values(o.id,o.payment_method,cfg.account_holder,cfg.bank_name,cfg.account_number,cfg.ifsc);
 else raise exception 'The selected payment method is not enabled. Reject and ask the customer to resubmit.';end if;
 update public.orders set status='accepted' where id=p_order;
end $function$;

