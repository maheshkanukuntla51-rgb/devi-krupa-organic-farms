-- One-time cash orders use the existing owner review, route and receipt workflows.
-- No payment method is activated on installation.
alter table public.direct_payment_settings add column cod_enabled boolean not null default false;
alter table public.orders add column cash_collected numeric;
alter table public.billing_documents add column cash_collected_at timestamptz;
alter table public.orders add constraint cash_only_at_handover check(
 case when payment_method='cash' then
    subscription_id is null and plan_day is null and total_amount>0 and
    case when status in ('pending_review','rejected') then payment_status='unverified' and cash_collected is null
         when status='delivered' then payment_status in ('cash_due','paid_cash') and cash_collected is not null
           and cash_collected=total_amount and delivered_at is not null and delivery_proof_path is not null
         else status in ('accepted','assigned','out_for_delivery','not_delivered') and payment_status='cash_due' and cash_collected is null end
 else cash_collected is null and payment_status not in ('cash_due','paid_cash') end);
create unique index one_cash_record_per_order on public.payments(order_id) where method='cash';
-- The collection and reconciliation functions are the only writers of cash payments.
create policy "Cash is recorded through delivery" on public.payments as restrictive for insert to authenticated
 with check (method<>'cash' and not exists(select from public.orders o where o.id=order_id and o.payment_method='cash'));
create policy "Cash is verified through reconciliation" on public.payments as restrictive for update to authenticated
 using (method<>'cash') with check (method<>'cash' and not exists(select from public.orders o where o.id=order_id and o.payment_method='cash'));

CREATE OR REPLACE FUNCTION app_private.direct_payment_methods()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare cfg public.direct_payment_settings;
begin
 if (select auth.uid()) is null then raise exception 'Sign in first'; end if;
 select * into cfg from public.direct_payment_settings where id=1;
 if not exists(select 1 from public.settings where id=1 and ordering_open) then return jsonb_build_object('upi',false,'bank',false,'cash',false); end if;
 return jsonb_build_object('upi',cfg.upi_enabled,'bank',cfg.bank_enabled,'cash',coalesce(cfg.cod_enabled,false));
end $function$;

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
 if o.payment_method='cash' and cfg.cod_enabled and o.subscription_id is null then
  update public.orders set status='accepted',payment_status='cash_due' where id=p_order;
  return;
 elsif o.payment_method='manual_upi' and cfg.upi_enabled then
  insert into public.order_payment_instructions(order_id,method,account_holder,upi_id,qr_path) values(o.id,o.payment_method,cfg.account_holder,cfg.upi_id,cfg.qr_path);
 elsif o.payment_method='bank_transfer' and cfg.bank_enabled then
  insert into public.order_payment_instructions(order_id,method,account_holder,bank_name,account_number,ifsc) values(o.id,o.payment_method,cfg.account_holder,cfg.bank_name,cfg.account_number,cfg.ifsc);
 else raise exception 'The selected payment method is not enabled. Reject and ask the customer to resubmit.';end if;
 update public.orders set status='accepted' where id=p_order;
end $function$;

CREATE OR REPLACE FUNCTION app_private.guard_driver_order_updates()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
 if app_private.has_role('owner') then
   if new.status is distinct from old.status and new.status in ('out_for_delivery','delivered','not_delivered') then raise exception 'Only assigned delivery staff may record delivery progress'; end if;
   if old.status='delivered' and (new.status is distinct from old.status or new.driver_id is distinct from old.driver_id or new.vehicle_id is distinct from old.vehicle_id or new.delivery_proof_path is distinct from old.delivery_proof_path or new.delivered_at is distinct from old.delivered_at) then
     raise exception 'Completed deliveries cannot be reassigned or reopened';
   end if;
   if new.status='assigned' and (old.status is distinct from new.status or old.driver_id is distinct from new.driver_id or old.vehicle_id is distinct from new.vehicle_id) then
     if old.status not in ('accepted','payment_verified','assigned','not_delivered') then raise exception 'Order is not ready for assignment'; end if;
     if new.payment_status not in ('verified','paid_cash') and not (new.payment_method='cash'
       and new.subscription_id is null and new.payment_status='cash_due') then raise exception 'Payment must be verified before assignment'; end if;
     if new.driver_id is null or not exists (select 1 from public.user_roles where user_id=new.driver_id and role='delivery') then raise exception 'Select a registered delivery staff account'; end if;
     if new.vehicle_id is null or not exists (select 1 from public.vehicles where id=new.vehicle_id and active) then raise exception 'Select an active registered vehicle'; end if;
     new.delivery_failure_reason=null; new.delivery_proof_path=null; new.delivered_at=null;
   elsif new.driver_id is distinct from old.driver_id or new.vehicle_id is distinct from old.vehicle_id then
     raise exception 'Change staff and vehicle only when assigning an order';
   end if;
   if old.status in ('assigned','out_for_delivery','not_delivered') and new.status is distinct from old.status and new.status <> 'assigned' then
     raise exception 'Delivery progress must be recorded by the assigned staff member';
   end if;
   if old.status is distinct from new.status or old.driver_id is distinct from new.driver_id or old.vehicle_id is distinct from new.vehicle_id then new.delivery_updated_at=now(); end if;
   return new;
 end if;
 if not app_private.has_role('delivery') or old.driver_id is distinct from (select auth.uid()) then raise exception 'Not authorized to update order'; end if;
 if old.vehicle_id is null or old.status not in ('assigned','out_for_delivery') then raise exception 'Delivery not available for update'; end if;
 if (to_jsonb(new)-array['status','cash_collected','delivery_proof_path','delivered_at','delivery_failure_reason','delivery_updated_at']) is distinct from (to_jsonb(old)-array['status','cash_collected','delivery_proof_path','delivered_at','delivery_failure_reason','delivery_updated_at']) then raise exception 'Only delivery status, reason and proof may be updated'; end if;
 if not ((old.status='assigned' and new.status in ('out_for_delivery','not_delivered')) or (old.status='out_for_delivery' and new.status in ('delivered','not_delivered'))) then raise exception 'Invalid delivery transition'; end if;
 if new.status='delivered' then
   if new.delivery_proof_path is null or split_part(new.delivery_proof_path,'/',1)<>old.id::text or not exists(select 1 from storage.objects o where o.bucket_id='delivery-proofs' and o.name=new.delivery_proof_path) then raise exception 'A matching delivery proof photo is required'; end if;
   new.delivered_at=now(); new.delivery_failure_reason=null;
 elsif new.status='not_delivered' then
   new.delivery_failure_reason=btrim(coalesce(new.delivery_failure_reason,''));
   if char_length(new.delivery_failure_reason) not between 1 and 300 then raise exception 'Enter a failed-delivery reason (1–300 characters)'; end if;
   new.delivery_proof_path=null; new.delivered_at=null;
 else
   new.delivery_failure_reason=null; new.delivery_proof_path=null; new.delivered_at=null;
 end if;
 new.delivery_updated_at=now();
 return new;
end; $function$;

CREATE OR REPLACE FUNCTION public.assign_delivery_order(p_order uuid, p_expected_status text, p_expected_updated_at timestamp with time zone, p_driver uuid, p_vehicle uuid)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
 if (select auth.uid()) is null or not app_private.has_role('owner') then raise exception 'Owner access required'; end if;
 if p_expected_status not in ('accepted','payment_verified','assigned','not_delivered') or p_expected_status is null then raise exception 'Order cannot be assigned in this status'; end if;
 if p_driver is null or p_vehicle is null then raise exception 'Select both delivery staff and vehicle'; end if;
 -- Validate even when selecting the existing assignment.
 if not exists(select 1 from public.user_roles where user_id=p_driver and role='delivery') then raise exception 'Select registered delivery staff'; end if;
 if not exists(select 1 from public.vehicles where id=p_vehicle and active) then raise exception 'Select an active vehicle'; end if;
 update public.orders set status='assigned',driver_id=p_driver,vehicle_id=p_vehicle
 where id=p_order and status=p_expected_status and delivery_updated_at is not distinct from p_expected_updated_at and
   (payment_status in ('verified','paid_cash') or (payment_method='cash' and payment_status='cash_due' and subscription_id is null));
 if not found then raise exception 'Order changed or payment not verified. Refresh and try again'; end if;
end; $function$;

CREATE OR REPLACE FUNCTION app_private.dispatch_visible(p_order uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select exists (
  select from public.orders o
  where o.id=p_order and (app_private.has_role('owner') or
   (o.driver_id=auth.uid() and app_private.has_role('delivery')))
   and (o.payment_status in ('verified','paid_cash') or
        (o.payment_method='cash' and o.payment_status='cash_due' and o.subscription_id is null))
   and o.status in ('payment_verified','accepted','assigned','out_for_delivery','delivered','not_delivered')
   and not app_private.route_skipped(o.id)
   and (o.subscription_id is null or o.status='delivered' or exists(
     select from public.subscriptions s where s.id=o.subscription_id and s.status='active'
      and s.payment_status='verified' and s.end_date>=(now() at time zone 'Asia/Kolkata')::date
      and o.delivery_date between s.start_date and s.end_date))
 )
$function$;

create or replace view public.dispatch_stops with (security_invoker=true) as
 select o.id,o.user_id,o.plan_day,o.delivery_address,o.area,o.pin_code,o.maps_url,
  o.delivery_date,o.delivery_slot,o.notes,o.total_amount,o.payment_status,o.status,
  o.driver_id,o.vehicle_id,o.delivery_proof_path,o.delivered_at,
  o.delivery_failure_reason,o.delivery_updated_at,o.payment_method
 from public.orders o where app_private.dispatch_visible(o.id);

CREATE OR REPLACE FUNCTION app_private.enforce_delivery_area()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare a app_private.service_area; pin text; link text;
begin
 if tg_table_name='orders' then
  if tg_op='UPDATE' then
   if (old.delivery_address,old.area,old.pin_code,old.maps_url) is distinct from
      (new.delivery_address,new.area,new.pin_code,new.maps_url) then raise exception 'Order address is fixed. Request a new order.';end if;
   if old.status<>'pending_review' or new.status not in ('accepted','payment_verified') then return new;end if;
  end if;
  pin:=new.pin_code;link:=new.maps_url;
 else
  -- Existing approved routes remain deliverable after a pause. Recording money
  -- already collected on a covered, approved order is not a new checkout.
  if new.method='cash' and exists(select from public.orders o where o.id=new.order_id and o.payment_method='cash'
     and o.status='delivered' and o.cash_collected=new.amount and o.payment_status='cash_due') then return new;end if;
  select o.pin_code,o.maps_url into strict pin,link from public.orders o where o.id=new.order_id;
 end if;
 select * into strict a from app_private.service_area where id=1 for share;
 if not app_private.covers(a,pin,link) then
  raise exception 'Delivery is unavailable at this address. Check the map pin and PIN code or join the waiting list.';
 end if;
 return new;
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
 offer numeric:=coalesce(new.coupon_discount,0); total numeric; share numeric;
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
   select jsonb_agg(jsonb_build_object('product',product_name,'size',size,'quantity',quantity,'price',unit_price)
     order by product_name,size,id),sum(quantity*unit_price)
     into items,products from public.order_items where order_id=new.id;
   if items is null then raise exception 'Missing invoice items. Review the order before confirming.';end if;
   insert into public.billing_documents(kind,order_id,invoice_order,user_id,settled_at,customer,address,area,business,contact,
    payment_method,delivery_date,plan,visits,lines,gross,fee,discount,coupon,reward,credit,amount)
   values('invoice',new.id,new.id,new.user_id,paid,coalesce(nullif(btrim(who),''),'Customer'),
    concat_ws(', ',new.delivery_address,new.area,new.pin_code),new.area,coalesce(farm.business_name,'Devi Krupa Organic Farms'),
    concat_ws(' · ',nullif(farm.phone,''),nullif(farm.email,'')),new.payment_method,new.delivery_date,s.plan,times,
    items,products*times,coalesce(new.delivery_fee,0),offer,new.coupon_code,coalesce(s.reward_used,0),
    coalesce(s.applied_credit,0),new.total_amount);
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
   payment_method,delivery_date,plan,visits,visit,lines,gross,fee,discount,coupon,reward,credit,amount)
  values('receipt',new.id,source_id,new.user_id,new.delivered_at,bill.settled_at,bill.customer,bill.address,bill.area,bill.business,bill.contact,
   bill.payment_method,new.delivery_date,bill.plan,bill.visits,n,bill.lines,products,bill.fee,
   products+bill.fee-share,bill.coupon,0,0,share)
  on conflict(order_id,kind) do nothing;
  if new.payment_method='cash' then
   update public.billing_documents set cash_collected_at=new.delivered_at
     where invoice_order=new.id and user_id=new.user_id;
  end if;
 end if;
 return new;
end $function$;

CREATE OR REPLACE FUNCTION app_private.order_notice()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare topic text; detail text; ref text; slot text;
begin
 if tg_op='INSERT' and new.plan_day>1 then return new;end if;
 ref:=case when new.subscription_id is null then 'Order '||left(new.id::text,8)
   else 'Plan '||left(new.subscription_id::text,8)||' · Day '||new.plan_day end;
 slot:=to_char(new.delivery_date,'DD Mon YYYY')||' · '||coalesce(new.delivery_slot,'Time pending')||' IST';
 if tg_op='INSERT' then
  topic:='order_requested';detail:='Your request is saved for owner review.';
 elsif new.status is distinct from old.status then
  case new.status
   when 'accepted' then topic:='order_accepted';detail:=case when new.payment_method='cash' then
      'Accepted. Pay ₹'||new.total_amount||' in cash only when your order arrives.'
      else 'The farm accepted your request. Check the bill for payment details.' end;
   when 'rejected' then topic:='order_rejected';detail:='The farm declined this request. Please contact the farm if you need help.';
   when 'assigned' then topic:='scheduled';detail:='A driver was assigned for '||slot||'.';
   when 'out_for_delivery' then topic:='on_route';detail:='Your delivery is on the way for '||slot||'.';
   when 'delivered' then topic:='completed';detail:=case when new.payment_method='cash' then
     'Delivered. The driver recorded ₹'||new.cash_collected||' in cash. Owner confirmation is pending. Do not pay again.'
     else 'Delivery recorded for '||to_char(new.delivery_date,'DD Mon YYYY')||'. You can review the parcel photo in your account.' end;
   when 'not_delivered' then topic:='missed';detail:='Delivery could not be completed. Review the reason in your account.';
   else null;
  end case;
 elsif new.status='assigned' and (new.driver_id is distinct from old.driver_id
    or new.delivery_date is distinct from old.delivery_date or new.delivery_slot is distinct from old.delivery_slot) then
  topic:='scheduled';detail:='Your delivery assignment changed for '||slot||'.';
 end if;
 if topic is not null then
  insert into public.notifications(user_id,kind,message,related_id)
   values(new.user_id,topic,ref||' · '||detail,coalesce(new.subscription_id,new.id));
 end if;
 if tg_op='UPDATE' and new.payment_status in ('verified','paid_cash')
    and old.payment_status not in ('verified','paid_cash') and coalesce(new.plan_day,1)=1 then
  insert into public.notifications(user_id,kind,message,related_id)
   values(new.user_id,'payment_confirmed',ref||case when new.payment_method='cash' then
     ' · Cash confirmed by the owner. No further payment is due.'
     else case when new.payment_method='plan_credit'
     then ' · Plan credit applied.' else ' · Payment verified.' end||
     case when new.subscription_id is null then ' Delivery window · ' else ' First delivery · ' end||slot||'.' end,
     coalesce(new.subscription_id,new.id));
 end if;
 return new;
end $function$;

create function app_private.guard_cash_order() returns trigger
 language plpgsql security definer set search_path='' as $$
begin
 if new.payment_method is distinct from old.payment_method then raise exception 'Order method is fixed.';end if;
 if new.payment_method<>'cash' then return new;end if;
 if new.cash_collected is distinct from old.cash_collected and not (
   old.status='out_for_delivery' and new.status='delivered' and old.driver_id=auth.uid()
   and app_private.has_role('delivery') and new.cash_collected=new.total_amount
 ) then raise exception 'Only the assigned driver can record the full cash amount at delivery.';end if;
 if new.payment_status is distinct from old.payment_status then
  if old.payment_status='unverified' and new.payment_status='cash_due' then
   if old.status<>'pending_review' or new.status<>'accepted' or not app_private.has_role('owner')
     or new.delivery_date<(now() at time zone 'Asia/Kolkata')::date
     or not exists(select from public.settings s join public.direct_payment_settings d on d.id=s.id
       where s.id=1 and s.ordering_open and d.cod_enabled) then
    raise exception 'Cash on delivery is unavailable for this order.';end if;
  elsif old.payment_status='cash_due' and new.payment_status='paid_cash' then
   if old.status<>'delivered' or not app_private.has_role('owner') or not exists(
     select from public.payments where order_id=old.id and method='cash' and amount=old.total_amount
      and status='verified' and verified_by=auth.uid() and verified_at is not null) then
    raise exception 'Confirm the cash handover from the driver first.';end if;
  else raise exception 'Cash payment status cannot be changed here.';end if;
 end if;
 return new;
end $$;
revoke all on function app_private.guard_cash_order() from public,anon,authenticated;
create trigger guard_cash_order before update on public.orders
 for each row when (new.payment_method='cash' or old.payment_method='cash') execute function app_private.guard_cash_order();

-- Driver confirms the exact amount and proof together. The ordinary delivery
-- trigger still enforces assignment, parcel proof, role and date checks.
create function public.complete_cash_delivery(p_order uuid,p_expected_updated_at timestamptz,p_amount numeric,p_proof text)
 returns void language plpgsql security invoker set search_path='' as $$
begin
 if auth.uid() is null or not app_private.has_role('delivery') then raise exception 'Delivery staff access required.';end if;
 update public.orders set status='delivered',delivery_proof_path=p_proof,cash_collected=p_amount
  where id=p_order and driver_id=auth.uid() and status='out_for_delivery'
    and delivery_updated_at is not distinct from p_expected_updated_at
    and payment_method='cash' and subscription_id is null and payment_status='cash_due'
    and cash_collected is null and total_amount=p_amount and p_amount>0;
 if not found then raise exception 'Check the exact cash amount and refresh the assignment.';end if;
end $$;
revoke all on function public.complete_cash_delivery(uuid,timestamptz,numeric,text) from public,anon,authenticated;
grant execute on function public.complete_cash_delivery(uuid,timestamptz,numeric,text) to authenticated;

create function app_private.record_driver_cash() returns trigger
 language plpgsql security definer set search_path='' as $$
begin
 insert into public.payments(order_id,amount,method,status)
 values(new.id,new.cash_collected,'cash','unverified');
 return new;
end $$;
revoke all on function app_private.record_driver_cash() from public,anon,authenticated;
create trigger record_driver_cash after update of status on public.orders
 for each row when (new.payment_method='cash' and new.status='delivered' and old.status='out_for_delivery')
 execute function app_private.record_driver_cash();

create function app_private.confirm_cash_handover(p_order uuid,p_driver uuid,p_amount numeric)
 returns void language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); o public.orders;
begin
 if uid is null or not app_private.has_role('owner') then raise exception 'Owner access required.';end if;
 select * into o from public.orders where id=p_order and payment_method='cash' and payment_status='cash_due'
   and status='delivered' and driver_id=p_driver and cash_collected=p_amount and total_amount=p_amount
   and subscription_id is null and delivery_proof_path is not null for update;
 if not found then raise exception 'Check the driver and exact cash amount. This handover may already be confirmed.';end if;
 update public.payments set status='verified',verified_by=uid,verified_at=now()
  where order_id=o.id and method='cash' and amount=p_amount and status='unverified';
 if not found then raise exception 'Missing pending cash record. Refresh the orders.';end if;
 update public.orders set payment_status='paid_cash' where id=o.id;
end $$;
create function public.confirm_cash_handover(p_order uuid,p_driver uuid,p_amount numeric)
 returns void language sql security invoker set search_path='' as $$
 select app_private.confirm_cash_handover(p_order,p_driver,p_amount)
$$;
revoke all on function app_private.confirm_cash_handover(uuid,uuid,numeric),public.confirm_cash_handover(uuid,uuid,numeric)
 from public,anon,authenticated;
grant execute on function app_private.confirm_cash_handover(uuid,uuid,numeric),public.confirm_cash_handover(uuid,uuid,numeric)
 to authenticated;
