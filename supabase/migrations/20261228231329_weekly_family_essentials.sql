-- Family Essentials is opt-in. Editing or pausing an offer never edits an existing bill.
alter table public.settings add column family_essentials_enabled boolean not null default false;

create table public.family_bundles(
 id uuid primary key default gen_random_uuid(),
 label text not null check(char_length(btrim(label)) between 2 and 80),
 telugu text not null default '' check(char_length(telugu)<=100),
 members smallint not null check(members between 1 and 12),
 packs jsonb not null check(jsonb_typeof(packs)='array' and jsonb_array_length(packs) between 2 and 12),
 enabled boolean not null default false,
 revision uuid not null default gen_random_uuid()
);
alter table public.family_bundles enable row level security;
revoke all on public.family_bundles from public,anon,authenticated;
grant select on public.family_bundles to anon,authenticated;
grant insert(label,telugu,members,packs,enabled),update(label,telugu,members,packs,enabled) on public.family_bundles to authenticated;
create policy published_family_bundles on public.family_bundles for select to anon
 using(enabled and (select family_essentials_enabled from public.settings where id=1));
create policy owner_family_bundles on public.family_bundles for select to authenticated
 using((select app_private.has_role('owner')) or (enabled and (select family_essentials_enabled from public.settings where id=1)));
create policy owner_family_create on public.family_bundles for insert to authenticated
 with check((select app_private.has_role('owner')));
create policy owner_family_edit on public.family_bundles for update to authenticated
 using((select app_private.has_role('owner'))) with check((select app_private.has_role('owner')));

create function app_private.validate_family_bundle() returns trigger
language plpgsql security invoker set search_path='' as $$
declare part jsonb; vid uuid; seen uuid[]:='{}'; clean jsonb:='[]'; pack record;
begin
 new.revision:=gen_random_uuid();
 -- A pause must always work, even when a former pack was discontinued.
 if tg_op='UPDATE' and not new.enabled and new.packs=old.packs then return new;end if;
 if jsonb_typeof(new.packs) is distinct from 'array' or jsonb_array_length(new.packs) not between 2 and 12 then
  raise exception 'Choose 2 to 12 different packs';end if;
 for part in select value from jsonb_array_elements(new.packs) loop
  vid:=(part->>'variant_id')::uuid;
  if vid is null or vid=any(seen) or coalesce(part->>'quantity','') !~ '^([1-9]|1[0-9]|20)$' then
   raise exception 'Use each pack once with a quantity from 1 to 20';end if;
  select v.price,v.available,p.active,p.availability,p.requires_preferred_date into pack
   from public.variants v join public.products p on p.id=v.product_id where v.id=vid;
  if not found or pack.requires_preferred_date then raise exception 'Choose packs without special delivery dates';end if;
  if new.enabled and not coalesce(pack.active and pack.availability and pack.available and pack.price>0 and pack.price=round(pack.price,2),false)
   then raise exception 'Before publishing, set current prices and availability for every pack';end if;
  seen:=array_append(seen,vid);
  clean:=clean||jsonb_build_array(jsonb_build_object('variant_id',vid,'quantity',(part->>'quantity')::int));
 end loop;
 new.packs:=clean;
 return new;
end $$;
revoke all on function app_private.validate_family_bundle() from public,anon,authenticated;
create trigger validate_family_pack before insert or update on public.family_bundles
 for each row execute function app_private.validate_family_bundle();

-- Keep only change metadata in the existing owner history.
create function app_private.audit_family_settings() returns trigger
language plpgsql security definer set search_path='' as $$
declare a jsonb:='{}'; b jsonb;
begin
 if tg_table_name='settings' then
  a:=jsonb_build_object('family_essentials_enabled',old.family_essentials_enabled);
  b:=jsonb_build_object('family_essentials_enabled',new.family_essentials_enabled);
 else
  if tg_op='UPDATE' then a:=jsonb_build_object('family_publication',old.enabled);end if;
  b:=jsonb_build_object('family_publication',new.enabled,'family_bundle',new.id);
 end if;
 insert into public.owner_control_audit(actor_id,section,previous_state,new_state)
  values(auth.uid(),'store',a,b);
 return new;
end $$;
revoke all on function app_private.audit_family_settings() from public,anon,authenticated;
create trigger family_history after insert or update on public.family_bundles for each row execute function app_private.audit_family_settings();
create trigger family_switch_history after update of family_essentials_enabled on public.settings for each row
 when(old.family_essentials_enabled is distinct from new.family_essentials_enabled) execute function app_private.audit_family_settings();

alter table public.subscriptions
 add column family_id uuid references public.family_bundles(id),
 add column family_label text,add column family_telugu text,
 drop constraint subscriptions_interval_days_check,
 add constraint subscriptions_interval_days_check check(
  (interval_days in (1,2) and family_id is null) or
  (interval_days=7 and family_id is not null and plan in ('monthly30','quarterly90') and
   deliveries=case plan when 'monthly30' then 5 else 13 end)
 );
create index subscription_family on public.subscriptions(family_id) where family_id is not null;

-- Append the frozen name and bundle reference to the existing customer/owner view.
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
 s.reward_used,s.reward_on_verification,s.family_id,s.family_label,s.family_telugu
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

-- Extend the authenticated prepaid request. Weekly plans reuse the same approval,
-- inventory, accounting, credit, rewards, and verified scheduling path.
CREATE OR REPLACE FUNCTION app_private.request_prepaid_plan(p_key uuid, p_lines jsonb, p_delivery_date date, p_delivery_slot text, p_method text, p_notes text, p_expected_total numeric, p_plan text, p_interval integer)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
 uid uuid:=auth.uid(); pref public.settings; family public.family_bundles; pr public.profiles; previous public.orders;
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
 if days is null or p_interval is null or p_interval not in (1,2,7) or p_delivery_date is null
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
 if p_interval=7 then
  if p_plan not in ('monthly30','quarterly90') or not pref.family_essentials_enabled then
    raise exception 'Weekly family plans are unavailable';end if;
  select * into family from public.family_bundles
   where id=(p_lines->0->>'family_id')::uuid and revision=(p_lines->0->>'family_revision')::uuid and enabled for share;
  if not found or jsonb_array_length(family.packs)<>jsonb_array_length(p_lines) then
    raise exception 'This family box changed or was paused. Review the latest contents';end if;
 elsif p_lines->0 ?| array['family_id','family_revision'] then
  raise exception 'Family plans require weekly delivery';
 end if;
 for entry in select value from jsonb_array_elements(p_lines) loop
   if coalesce(entry->>'quantity','') !~ '^[0-9]{1,4}$' then raise exception 'Invalid pack quantity';end if;
   vid:=(entry->>'variant_id')::uuid;qty:=(entry->>'quantity')::int;
   if vid is null or vid=any(seen) or qty not between 1 and 1000 then raise exception 'Invalid or repeated pack';end if;
   seen:=array_append(seen,vid);
   select v.size,v.price,p.name_en into pack from public.variants v join public.products p on p.id=v.product_id
    where v.id=vid and p.active and p.availability and v.available and v.price>0 and v.price=round(v.price,2)
     and not p.requires_preferred_date for share of v,p;
   if not found then raise exception 'Check availability and order date-specific products separately';end if;
   if p_interval=7 and (not (family.packs @> jsonb_build_array(jsonb_build_object('variant_id',vid,'quantity',qty)))
      or pack.price is distinct from (entry->>'expected_unit_price')::numeric or entry ? 'combo_id' or entry ? 'preferred_date') then
     raise exception 'Check the family box contents and current prices';end if;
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

 insert into public.subscriptions(id,user_id,plan,start_date,end_date,price,invoice_id,interval_days,deliveries,discount_amount,applied_credit,reward_used,reward_on_verification,family_id,family_label,family_telugu)
 values(sid,uid,p_plan,p_delivery_date,p_delivery_date+days-1,total,invoice,p_interval,count_days,discount,credit,reward,promised,family.id,family.label,family.telugu);
 -- First delivery carries the full invoice. Quantities on every packing list are per delivery.
 insert into public.orders(id,user_id,request_key,subscription_id,plan_day,delivery_address,area,pin_code,maps_url,
  delivery_date,delivery_slot,notes,total_amount,delivery_fee,payment_method)
 values(invoice,uid,p_key,sid,1,pr.address,pr.area,pr.pin_code,pr.maps_url,p_delivery_date,p_delivery_slot,
   nullif(btrim(p_notes),''),total,0,p_method);
 insert into public.order_items(order_id,variant_id,product_name,size,unit_price,quantity,line_total)
 select invoice,(x->>'id')::uuid,x->>'name',x->>'size',(x->>'price')::numeric,(x->>'quantity')::int,
   (x->>'price')::numeric*(x->>'quantity')::int from jsonb_array_elements(snapshot) x order by x->>'id';
 return invoice;
end $function$;
