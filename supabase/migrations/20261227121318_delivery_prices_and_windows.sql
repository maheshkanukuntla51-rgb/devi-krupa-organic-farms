-- New order requests only. Existing order totals, credits and schedules stay intact.
alter table public.settings
  add column free_delivery_minimum numeric(10,2),
  add column free_delivery_from date,
  add column free_delivery_until date,
  add column delivery_slot_minutes integer not null default 60 check (delivery_slot_minutes in (30,60)),
  add column plan_delivery_start time not null default '06:00',
  add column plan_delivery_end time not null default '09:00',
  add constraint valid_delivery_promotion check (
    (free_delivery_minimum is null and free_delivery_from is null and free_delivery_until is null)
    or (free_delivery_minimum is not null and free_delivery_minimum>0
      and (free_delivery_from is null or free_delivery_until is null or free_delivery_from<=free_delivery_until))
  ),
  add constraint valid_morning_delivery check (
    plan_delivery_start<plan_delivery_end and plan_delivery_end<=time '12:00'
    and extract(second from plan_delivery_start)=0 and extract(second from plan_delivery_end)=0
  );

-- Keep the saved operating windows. Generate only whole 30- or 60-minute slots.
create function app_private.one_time_slots(windows text[],duration integer)
returns table(starts time,label text)
language plpgsql stable security invoker set search_path='' as $$
declare
  period text; stop_at time; step interval;
begin
  if duration is null or duration not in (30,60) then return; end if;
  step:=make_interval(mins=>duration);
  foreach period in array coalesce(windows,'{}'::text[]) loop
    if period is null or period !~ '^[0-9]{1,2}:[0-5][0-9] (AM|PM) - [0-9]{1,2}:[0-5][0-9] (AM|PM)$' then continue; end if;
    starts:=split_part(period,' - ',1)::time;
    stop_at:=split_part(period,' - ',2)::time;
    while stop_at-starts>=step loop
      label:=to_char(starts,'FMHH12:MI AM')||' - '||to_char(starts+step,'FMHH12:MI AM');
      return next;
      starts:=starts+step;
    end loop;
  end loop;
end $$;
revoke all on function app_private.one_time_slots(text[],integer) from public,anon,authenticated;

CREATE OR REPLACE FUNCTION app_private.create_direct_order(p_key uuid, p_lines jsonb, p_delivery_date date, p_delivery_slot text, p_method text, p_notes text, p_expected_total numeric)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare uid uuid:=(select auth.uid()); cfg public.direct_payment_settings; prefs public.settings; pr public.profiles;
 entry jsonb; item record; vid uuid; qty integer; seen uuid[]:='{}'; total numeric; snapshot jsonb:='[]'::jsonb; orderid uuid; oldid uuid;
begin
 if uid is null then raise exception 'Sign in first'; end if;
 if p_key is null then raise exception 'Missing order request key';end if;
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
 total:=total+prefs.delivery_fee;
 if total<=0 or p_expected_total is distinct from total then raise exception 'The order total changed or is not payable. Refresh and review the total.';end if;
 insert into public.orders(user_id,request_key,delivery_address,area,pin_code,maps_url,delivery_date,delivery_slot,notes,total_amount,delivery_fee,payment_method,status,payment_status)
 values(uid,p_key,pr.address,pr.area,pr.pin_code,pr.maps_url,p_delivery_date,p_delivery_slot,nullif(btrim(p_notes),''),total,prefs.delivery_fee,p_method,'pending_review','unverified')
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
   nullif(btrim(p_notes),''),total,0,p_method);
 insert into public.order_items(order_id,variant_id,product_name,size,unit_price,quantity,line_total)
 select invoice,(x->>'id')::uuid,x->>'name',x->>'size',(x->>'price')::numeric,(x->>'quantity')::int,
   (x->>'price')::numeric*(x->>'quantity')::int from jsonb_array_elements(snapshot) x;
 return invoice;
end $function$;
