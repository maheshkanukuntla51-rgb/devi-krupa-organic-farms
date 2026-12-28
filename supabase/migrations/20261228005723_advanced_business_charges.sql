-- New order charges. Existing fee behavior stays on; all new extras default off.
alter table public.settings
 add column delivery_fee_enabled boolean not null default true,
 add column handling_enabled boolean not null default false,
 add column handling_fee numeric(10,2) not null default 0 check(handling_fee>=0),
 add column surge_enabled boolean not null default false,
 add column surge_fee numeric(10,2) not null default 0 check(surge_fee>=0),
 add column surge_from date, add column surge_until date,
 add column donation_enabled boolean not null default false,
 add column donation_amount numeric(10,2) not null default 0 check(donation_amount>=0),
 add column charge_revision uuid not null default gen_random_uuid(),
 add constraint valid_handling_switch check(not handling_enabled or handling_fee>0),
 add constraint valid_surge_switch check(not surge_enabled or (surge_fee>0 and surge_from is not null and surge_until is not null and surge_until>=surge_from)),
 add constraint valid_donation_switch check(not donation_enabled or donation_amount>0);

create function app_private.audit_charge_settings() returns trigger
language plpgsql security definer set search_path='' as $$
declare a jsonb; b jsonb;
begin
 a:=jsonb_build_object('delivery_fee_enabled',old.delivery_fee_enabled,'delivery_fee',old.delivery_fee,'free_delivery_minimum',old.free_delivery_minimum,'free_delivery_from',old.free_delivery_from,'free_delivery_until',old.free_delivery_until,'handling_enabled',old.handling_enabled,'handling_fee',old.handling_fee,'surge_enabled',old.surge_enabled,'surge_fee',old.surge_fee,'surge_from',old.surge_from,'surge_until',old.surge_until,'donation_enabled',old.donation_enabled,'donation_amount',old.donation_amount);
 b:=jsonb_build_object('delivery_fee_enabled',new.delivery_fee_enabled,'delivery_fee',new.delivery_fee,'free_delivery_minimum',new.free_delivery_minimum,'free_delivery_from',new.free_delivery_from,'free_delivery_until',new.free_delivery_until,'handling_enabled',new.handling_enabled,'handling_fee',new.handling_fee,'surge_enabled',new.surge_enabled,'surge_fee',new.surge_fee,'surge_from',new.surge_from,'surge_until',new.surge_until,'donation_enabled',new.donation_enabled,'donation_amount',new.donation_amount);
 new.charge_revision:=case when a is distinct from b then gen_random_uuid() else old.charge_revision end;
 if a is distinct from b then insert into public.owner_control_audit(actor_id,section,previous_state,new_state) values(auth.uid(),'store',a,b);end if;
 return new;
end $$;
revoke all on function app_private.audit_charge_settings() from public,anon,authenticated;
create trigger audit_charge_settings before update on public.settings for each row when(old.id=1) execute function app_private.audit_charge_settings();

create function public.owner_set_charges(p_delivery_enabled boolean,p_delivery_fee numeric,p_handling_enabled boolean,p_handling_fee numeric,
 p_surge_enabled boolean,p_surge_fee numeric,p_surge_from date,p_surge_until date,p_donation_enabled boolean,p_donation_amount numeric,p_revision uuid)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare s public.settings;
begin
 if auth.uid() is null or not app_private.has_role('owner') then raise exception 'Owner access required';end if;
 if p_revision is null or p_delivery_enabled is null or p_handling_enabled is null or p_surge_enabled is null or p_donation_enabled is null
 or exists(select from unnest(array[p_delivery_fee,p_handling_fee,p_surge_fee,p_donation_amount]) a where a is null or a<0 or a>99999999.99 or a<>round(a,2))
 then raise exception 'Enter valid non-negative amounts with at most two decimal places';end if;
 if (p_handling_enabled and p_handling_fee=0) or (p_donation_enabled and p_donation_amount=0)
  or (p_surge_enabled and (p_surge_fee=0 or p_surge_from is null or p_surge_until is null))
  or (p_surge_from is not null and not isfinite(p_surge_from)) or (p_surge_until is not null and not isfinite(p_surge_until))
  or (p_surge_from is not null and p_surge_until is not null and p_surge_until<p_surge_from)
 then raise exception 'Enabled charges need a positive amount; surge needs a valid delivery-date window';end if;
 update public.settings set delivery_fee_enabled=p_delivery_enabled,delivery_fee=p_delivery_fee,
 handling_enabled=p_handling_enabled,handling_fee=p_handling_fee,surge_enabled=p_surge_enabled,surge_fee=p_surge_fee,
 surge_from=p_surge_from,surge_until=p_surge_until,donation_enabled=p_donation_enabled,donation_amount=p_donation_amount,updated_at=now()
 where id=1 and charge_revision=p_revision returning * into s;
 if not found then raise exception 'Charge settings changed elsewhere. Refresh and review before saving';end if;
 return to_jsonb(s);
end $$;
revoke all on function public.owner_set_charges(boolean,numeric,boolean,numeric,boolean,numeric,date,date,boolean,numeric,uuid) from public,anon,authenticated;
grant execute on function public.owner_set_charges(boolean,numeric,boolean,numeric,boolean,numeric,date,date,boolean,numeric,uuid) to authenticated;

alter table public.orders
 add column handling_fee numeric(10,2) not null default 0 check(handling_fee>=0),
 add column surge_fee numeric(10,2) not null default 0 check(surge_fee>=0),
 add column donation_amount numeric(10,2) not null default 0 check(donation_amount>=0),
 add constraint plan_extras_zero check(subscription_id is null or (handling_fee=0 and surge_fee=0 and donation_amount=0));

create function app_private.keep_order_charges() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if (old.delivery_fee,old.handling_fee,old.surge_fee,old.donation_amount,old.total_amount) is distinct from
 (new.delivery_fee,new.handling_fee,new.surge_fee,new.donation_amount,new.total_amount)
 then raise exception 'Final order charges and total are fixed; reject and create a new request to change them';end if;
 return new;
end $$;
revoke all on function app_private.keep_order_charges() from public,anon,authenticated;
create trigger keep_order_charges before update of delivery_fee,handling_fee,surge_fee,donation_amount,total_amount on public.orders
 for each row execute function app_private.keep_order_charges();

alter table public.billing_documents
 add column handling_fee numeric(16,2) not null default 0 check(handling_fee>=0),
 add column surge_fee numeric(16,2) not null default 0 check(surge_fee>=0),
 add column donation_amount numeric(16,2) not null default 0 check(donation_amount>=0),
 add column donation_refunded numeric(16,2) not null default 0 check(donation_refunded>=0 and donation_refunded<=donation_amount);
alter table public.billing_documents drop constraint billing_documents_check2,
 add constraint itemized_bill_total check(amount=gross+fee+handling_fee+surge_fee+donation_amount-discount-reward-credit),
 add constraint merchandise_refund_limit check(refunded<=amount-donation_amount);

CREATE OR REPLACE FUNCTION app_private.create_direct_order(p_key uuid, p_lines jsonb, p_delivery_date date, p_delivery_slot text, p_method text, p_notes text, p_expected_total numeric)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare uid uuid:=(select auth.uid()); cfg public.direct_payment_settings; prefs public.settings; pr public.profiles;
 entry jsonb; item record; vid uuid; qty integer; seen uuid[]:='{}'; total numeric; snapshot jsonb:='[]'::jsonb; orderid uuid; oldid uuid;
 deal public.order_coupons; discount numeric:=0; handling numeric:=0; surge numeric:=0; contribution numeric:=0; opted boolean:=false; uses bigint; personal bigint;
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
 insert into public.orders(user_id,request_key,delivery_address,area,pin_code,maps_url,delivery_date,delivery_slot,notes,total_amount,delivery_fee,payment_method,status,payment_status,coupon_id,coupon_code,coupon_discount,handling_fee,surge_fee,donation_amount)
 values(uid,p_key,pr.address,pr.area,pr.pin_code,pr.maps_url,p_delivery_date,p_delivery_slot,nullif(btrim(p_notes),''),total,prefs.delivery_fee,p_method,'pending_review','unverified',deal.id,deal.code,discount,handling,surge,contribution)
 on conflict(user_id,request_key) where request_key is not null do nothing returning id into orderid;
 if orderid is null then select id into orderid from public.orders where user_id=uid and request_key=p_key;return orderid;end if;
 insert into public.order_items(order_id,variant_id,product_name,size,unit_price,quantity,line_total)
 select orderid,(x->>'variant_id')::uuid,x->>'name',x->>'size',(x->>'price')::numeric,(x->>'quantity')::integer,(x->>'price')::numeric*(x->>'quantity')::integer from jsonb_array_elements(snapshot) x;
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

create or replace function app_private.book_entry(p_id uuid,p_day date,p_category text,p_amount numeric,p_note text,p_invoice uuid,p_void boolean)
 returns void language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); entry public.business_entries; bill public.billing_documents; available numeric;
begin
 if uid is null or not app_private.has_role('owner') then raise exception 'Owner access required.';end if;
 if p_id is null or p_void is null then raise exception 'Missing entry ID.';end if;
 if p_void then
  update public.business_entries set voided_at=now(),voided_by=uid where id=p_id and voided_at is null returning * into entry;
  if not found then raise exception 'This entry is missing or already voided. Refresh reports.';end if;
  if entry.category='refund' then
   update public.billing_documents set refunded=refunded-entry.amount where kind='invoice' and order_id=entry.invoice_order;
  end if;
  return;
 end if;
 if p_day is null or p_day>(now() at time zone 'Asia/Kolkata')::date or p_amount is null or p_amount<=0 or
    p_amount>999999999999.99 or p_amount<>round(p_amount,2) or nullif(btrim(p_note),'') is null or
    length(btrim(p_note))>200 then raise exception 'Check the date, amount and description.';end if;
 if p_category='refund' then
  select * into bill from public.billing_documents where kind='invoice' and order_id=p_invoice for update;
  if not found or bill.settled_at is null or (bill.settled_at at time zone 'Asia/Kolkata')::date>p_day then
   raise exception 'Select an invoice paid by the refund date.';end if;
  select coalesce(sum(amount-donation_amount),0) into available from public.billing_documents
   where kind='receipt' and invoice_order=p_invoice and (issued_at at time zone 'Asia/Kolkata')::date<=p_day;
  if p_amount+bill.refunded>least(available,bill.amount-bill.donation_amount) then
   raise exception 'Sales refunds cannot exceed the amount collected and delivered by that date.';end if;
  update public.billing_documents set refunded=refunded+p_amount where order_id=p_invoice and kind='invoice';
 end if;
 insert into public.business_entries(id,booked_on,category,amount,note,invoice_order,recorded_by)
 values(p_id,p_day,p_category,p_amount,btrim(p_note),p_invoice,uid);
end $$;

-- Donation liability is separate from farm income. Only verified collection funds it.
-- Immutable owner journal for actual disbursements and donor refunds; no money is moved.
create table public.donation_entries(
 id uuid primary key,
 kind text not null check(kind in ('distribution','donation_refund')),
 booked_on date not null,
 amount numeric(14,2) not null check(amount>0),
 note text not null check(char_length(btrim(note)) between 1 and 200),
 invoice_order uuid references public.orders(id),
 recorded_by uuid not null references auth.users(id),created_at timestamptz not null default now(),
 check((kind='donation_refund')=(invoice_order is not null))
);
create index donation_entries_day on public.donation_entries(booked_on,id);
create index donation_entries_invoice on public.donation_entries(invoice_order) where invoice_order is not null;
alter table public.donation_entries enable row level security;
revoke all on public.donation_entries from public,anon,authenticated;
grant select on public.donation_entries to authenticated;
create policy "Owner reads donation journal" on public.donation_entries for select to authenticated
 using((select app_private.has_role('owner')));

create function app_private.record_donation_entry(p_id uuid,p_kind text,p_amount numeric,p_note text,p_invoice uuid)
returns void language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); amount_held numeric; b public.billing_documents; old_entry public.donation_entries;
begin
 if uid is null or not app_private.has_role('owner') then raise exception 'Owner access required';end if;
 if p_id is null or p_kind is null or p_kind not in ('distribution','donation_refund') or p_amount is null or p_amount<=0
 or p_amount>999999999999.99 or p_amount<>round(p_amount,2) or nullif(btrim(p_note),'') is null or char_length(btrim(p_note))>200
 or (p_kind='donation_refund') is distinct from (p_invoice is not null)
 then raise exception 'Check donation journal amount, entry type and description';end if;
 -- Serialize all journal postings. Concurrent verified collections only increase available funds.
 perform 1 from public.settings where id=1 for update;
 if not found then raise exception 'Missing store settings';end if;
 select * into old_entry from public.donation_entries where id=p_id;
 if found then
  if (old_entry.kind,old_entry.amount,old_entry.note,old_entry.invoice_order,old_entry.recorded_by) is distinct from
     (p_kind,p_amount,btrim(p_note),p_invoice,uid) then raise exception 'Request ID already used';end if;
  return;
 end if;
 select coalesce((select sum(donation_amount) from public.billing_documents where kind='invoice' and settled_at is not null),0)
      -coalesce((select sum(amount) from public.donation_entries),0) into amount_held;
 if p_amount>amount_held then raise exception 'Insufficient verified donation balance';end if;
 if p_kind='donation_refund' then
  select * into b from public.billing_documents where kind='invoice' and order_id=p_invoice for update;
  if not found or b.settled_at is null or p_amount>b.donation_amount-b.donation_refunded then
   raise exception 'Select a verified invoice with enough unrefunded donation';end if;
  update public.billing_documents set donation_refunded=donation_refunded+p_amount where kind='invoice' and order_id=p_invoice;
 end if;
 insert into public.donation_entries(id,kind,booked_on,amount,note,invoice_order,recorded_by)
 values(p_id,p_kind,(now() at time zone 'Asia/Kolkata')::date,p_amount,btrim(p_note),p_invoice,uid);
end $$;
create function public.record_donation_entry(p_id uuid,p_kind text,p_amount numeric,p_note text,p_invoice uuid)
returns void language sql security invoker set search_path='' as $$
 select app_private.record_donation_entry(p_id,p_kind,p_amount,p_note,p_invoice)
$$;
revoke all on function app_private.record_donation_entry(uuid,text,numeric,text,uuid),public.record_donation_entry(uuid,text,numeric,text,uuid) from public,anon,authenticated;
grant execute on function app_private.record_donation_entry(uuid,text,numeric,text,uuid),public.record_donation_entry(uuid,text,numeric,text,uuid) to authenticated;
