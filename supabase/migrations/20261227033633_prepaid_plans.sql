-- Existing one-time orders, receiving settings and checkout switch stay unchanged.
alter table public.settings
 add column monthly_discount_pct numeric(5,2) not null default 0 check (monthly_discount_pct between 0 and 99.99),
 add column quarterly_discount_pct numeric(5,2) not null default 0 check (quarterly_discount_pct between 0 and 99.99);

alter table public.subscriptions
 drop constraint subscriptions_plan_check,
 add constraint subscriptions_plan_check check(plan in ('trial7','monthly30','quarterly90','annual')),
 add column invoice_id uuid unique references public.orders(id) deferrable initially deferred,
 add column interval_days smallint not null default 1 check(interval_days in (1,2)),
 add column deliveries smallint check(deliveries between 1 and 90),
 add column discount_amount numeric(12,2) not null default 0 check(discount_amount>=0);
alter table public.orders add column subscription_id uuid references public.subscriptions(id),
 add column plan_day smallint check(plan_day between 1 and 90),
 add constraint plan_day_link check((subscription_id is null)=(plan_day is null));
create unique index orders_one_per_plan_day on public.orders(subscription_id,plan_day) where subscription_id is not null;
create index subscription_customer_history on public.subscriptions(user_id,created_at desc);
-- Plans are written only through the authenticated request and receipt workflows.
revoke insert,update,delete,truncate on public.subscriptions from public,anon,authenticated;
grant select on public.subscriptions to authenticated;

-- Compute dates on each read in India time, even when nobody visited on the expiry date.
create view public.plan_progress with (security_invoker=true) as
 select s.*,case
   when s.status='active' and d.today>s.end_date then 'expired'
   when s.status='active' and d.today<s.start_date then 'scheduled'
   else s.status end as phase,
   (s.plan='trial7' and s.payment_status='verified' and s.status='active'
    and d.today between s.start_date+5 and s.end_date) as trial_reminder
 from public.subscriptions s cross join (select (now() at time zone 'Asia/Kolkata')::date today) d;
revoke all on public.plan_progress from public,anon,authenticated;
grant select on public.plan_progress to authenticated;

create function app_private.request_prepaid_plan(p_key uuid,p_lines jsonb,p_delivery_date date,
 p_delivery_slot text,p_method text,p_notes text,p_expected_total numeric,p_plan text,p_interval integer)
returns uuid language plpgsql security definer set search_path='' as $$
declare
 uid uuid:=auth.uid(); pref public.settings; pr public.profiles; previous public.orders;
 days integer:=case p_plan when 'trial7' then 7 when 'monthly30' then 30 when 'quarterly90' then 90 end;
 count_days int; entry jsonb; pack record; vid uuid; qty int; seen uuid[]:='{}';
 snapshot jsonb:='[]'; amount numeric:=0; discount numeric; total numeric;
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
 perform 1 from public.direct_payment_settings where id=1 and
   ((p_method='manual_upi' and upi_enabled) or (p_method='bank_transfer' and bank_enabled)) for share;
 if not found then raise exception 'Select an enabled payment method';end if;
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
 if total<=0 or p_expected_total is distinct from total then raise exception 'The bill changed. Refresh and confirm the new total';end if;

 insert into public.subscriptions(id,user_id,plan,start_date,end_date,price,invoice_id,interval_days,deliveries,discount_amount)
 values(sid,uid,p_plan,p_delivery_date,p_delivery_date+days-1,total,invoice,p_interval,count_days,discount);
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
create function public.request_prepaid_plan(p_key uuid,p_lines jsonb,p_delivery_date date,p_delivery_slot text,
 p_method text,p_notes text,p_expected_total numeric,p_plan text,p_interval integer)
returns uuid language sql security invoker set search_path='' as $$
 select app_private.request_prepaid_plan(p_key,p_lines,p_delivery_date,p_delivery_slot,p_method,p_notes,p_expected_total,p_plan,p_interval)
$$;
revoke all on function app_private.request_prepaid_plan(uuid,jsonb,date,text,text,text,numeric,text,integer),
 public.request_prepaid_plan(uuid,jsonb,date,text,text,text,numeric,text,integer) from public,anon;
grant execute on function app_private.request_prepaid_plan(uuid,jsonb,date,text,text,text,numeric,text,integer),
 public.request_prepaid_plan(uuid,jsonb,date,text,text,text,numeric,text,integer) to authenticated;

-- Runs after the existing direct-payment and driver guards (alphabetical trigger order).
create function app_private.sync_prepaid_schedule() returns trigger language plpgsql security definer set search_path='' as $$
declare s public.subscriptions; today date:=(now() at time zone 'Asia/Kolkata')::date;
 first_day date; duration int;
begin
 if old.subscription_id is distinct from new.subscription_id or old.plan_day is distinct from new.plan_day then
  raise exception 'Plan membership cannot be edited';end if;
 if old.subscription_id is null then return new;end if;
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
   if new.id<>s.invoice_id or old.status<>'accepted' or new.status<>'payment_verified'
    or s.status<>'pending' or s.price<>new.total_amount or s.user_id<>new.user_id or not app_private.has_role('owner')
    or not exists(select 1 from public.payments p where p.order_id=s.invoice_id and p.status='verified'
       and p.amount=s.price and p.verified_by=auth.uid() and p.method=old.payment_method) then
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
revoke all on function app_private.sync_prepaid_schedule() from public,anon,authenticated;
create trigger sync_prepaid_schedule before update on public.orders for each row
 when (old.subscription_id is not null or new.subscription_id is not null) execute function app_private.sync_prepaid_schedule();

-- Existing policies allow an owner to edit regular orders. Preserve subscription snapshots.
create policy "Keep subscription deliveries" on public.orders as restrictive for delete to authenticated
 using (subscription_id is null);
create policy "Keep billed plan products" on public.order_items as restrictive for update to authenticated
 using (not exists(select 1 from public.orders o where o.id=order_id and o.subscription_id is not null))
 with check (not exists(select 1 from public.orders o where o.id=order_id and o.subscription_id is not null));
create policy "Keep plan packing lists" on public.order_items as restrictive for delete to authenticated
 using (not exists(select 1 from public.orders o where o.id=order_id and o.subscription_id is not null));
