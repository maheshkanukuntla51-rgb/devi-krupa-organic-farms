-- Only the owner and the assigned driver can see operational stops. A skipped
-- or expired subscription visit that generated credit must stay off the route.
create function app_private.dispatch_visible(p_order uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select exists (
  select from public.orders o
  where o.id=p_order and (app_private.has_role('owner') or
   (o.driver_id=auth.uid() and app_private.has_role('delivery')))
   and o.payment_status in ('verified','paid_cash')
   and o.status in ('payment_verified','accepted','assigned','out_for_delivery','delivered','not_delivered')
   and not app_private.route_skipped(o.id)
   and (o.subscription_id is null or o.status='delivered' or exists(
     select from public.subscriptions s where s.id=o.subscription_id and s.status='active'
      and s.payment_status='verified' and s.end_date>=(now() at time zone 'Asia/Kolkata')::date
      and o.delivery_date between s.start_date and s.end_date))
 )
$$;
revoke all on function app_private.dispatch_visible(uuid) from public,anon;
grant execute on function app_private.dispatch_visible(uuid) to authenticated;

create view public.dispatch_stops with (security_invoker=true) as
 select o.id,o.user_id,o.plan_day,o.delivery_address,o.area,o.pin_code,o.maps_url,
  o.delivery_date,o.delivery_slot,o.notes,o.total_amount,o.payment_status,o.status,
  o.driver_id,o.vehicle_id,o.delivery_proof_path,o.delivered_at,
  o.delivery_failure_reason,o.delivery_updated_at
 from public.orders o
 where app_private.dispatch_visible(o.id);
revoke all on public.dispatch_stops from public,anon,authenticated;
grant select on public.dispatch_stops to authenticated;
create index if not exists orders_driver_schedule on public.orders(driver_id,delivery_date,status);
create index if not exists orders_dispatch_date on public.orders(delivery_date,pin_code);

-- The owner reviews a single dated area. Order locks are taken in a consistent
-- order and the complete selection rolls back if even one assignment changed.
create function public.assign_delivery_area(p_day date,p_area text,p_pin text,p_stops jsonb,p_driver uuid,p_vehicle uuid)
returns integer language plpgsql security invoker set search_path='' as $$
declare item record; o public.orders; n int:=0;
begin
 if auth.uid() is null or not app_private.has_role('owner') then raise exception 'Owner access required.';end if;
 if p_day is null or nullif(btrim(p_area),'') is null or p_pin is null or
    jsonb_typeof(p_stops) is distinct from 'array' or jsonb_array_length(p_stops) not between 1 and 200 then
    raise exception 'Select 1 to 200 stops in one area on one date.';end if;
 for item in select * from jsonb_to_recordset(p_stops) as x(id uuid,status text,updated_at timestamptz) order by id loop
  select * into o from public.orders where id=item.id for update;
  if not found or o.delivery_date<>p_day or o.pin_code is distinct from p_pin
    or lower(regexp_replace(btrim(o.area),'[[:space:]]+',' ','g')) is distinct from lower(regexp_replace(btrim(p_area),'[[:space:]]+',' ','g'))
    or o.status not in ('accepted','payment_verified','not_delivered')
    or (o.driver_id is not null and o.status<>'not_delivered')
    or o.status is distinct from item.status or o.delivery_updated_at is distinct from item.updated_at
    or not app_private.dispatch_visible(o.id)
    then raise exception 'A stop changed or is no longer eligible. Refresh dispatch. Nothing was assigned.';end if;
  perform public.assign_delivery_order(o.id,item.status,item.updated_at,p_driver,p_vehicle);
  n:=n+1;
 end loop;
 return n;
end $$;
revoke all on function public.assign_delivery_area(date,text,text,jsonb,uuid,uuid) from public,anon;
grant execute on function public.assign_delivery_area(date,text,text,jsonb,uuid,uuid) to authenticated;

create table public.delivery_duties(
 driver_id uuid not null references auth.users(id) on delete cascade,
 duty_date date not null,
 finished_at timestamptz not null default now(),
 delivered_count integer not null check(delivered_count>=0),
 missed_count integer not null check(missed_count>=0),
 primary key(driver_id,duty_date),
 check(delivered_count+missed_count>0)
);
alter table public.delivery_duties enable row level security;
revoke all on public.delivery_duties from public,anon,authenticated;
grant select on public.delivery_duties to authenticated;
create policy "Owner and driver can review completed duties" on public.delivery_duties
 for select to authenticated using ((select app_private.has_role('owner')) or
    (driver_id=(select auth.uid()) and (select app_private.has_role('delivery'))));

-- A late assignment or reattempt reopens today's duty. Lock the same staff
-- record used by finish_delivery_duty to serialize concurrent saves.
create function app_private.check_delivery_duty() returns trigger
language plpgsql security definer set search_path='' as $$
declare today date:=(now() at time zone 'Asia/Kolkata')::date;
begin
 if new.status in ('out_for_delivery','delivered','not_delivered') and
    new.status is distinct from old.status and new.delivery_date>today then
  raise exception 'Wait for the scheduled delivery date.';end if;
 if new.status='assigned' and new.driver_id is not null and new.delivery_date<=today and
   (old.status is distinct from new.status or old.driver_id is distinct from new.driver_id) then
  perform 1 from public.user_roles where user_id=new.driver_id for update;
  delete from public.delivery_duties where driver_id=new.driver_id and duty_date=today;
 end if;
 return new;
end $$;
revoke all on function app_private.check_delivery_duty() from public,anon,authenticated;
create trigger dispatch_duty_change after update of status,driver_id on public.orders
 for each row execute function app_private.check_delivery_duty();

create function app_private.finish_delivery_duty(p_day date,p_expected uuid[]) returns void
language plpgsql security definer set search_path='' as $$
declare today date:=(now() at time zone 'Asia/Kolkata')::date; uid uuid:=auth.uid();
 stops uuid[]; completed int; failed int; unresolved int;
begin
 if uid is null or not app_private.has_role('delivery') then raise exception 'Delivery staff access required.';end if;
 if p_day is distinct from today then raise exception 'The date changed in India. Refresh your duty.';end if;
 perform 1 from public.user_roles where user_id=uid and role='delivery' for update;
 if not found then raise exception 'Delivery staff access required.';end if;
 select array_agg(o.id order by o.id),
  count(*) filter(where o.status='delivered' and o.delivery_proof_path is not null and o.delivered_at is not null),
  count(*) filter(where o.status='not_delivered' and nullif(btrim(o.delivery_failure_reason),'') is not null),
  count(*) filter(where o.status in ('assigned','out_for_delivery'))
 into stops,completed,failed,unresolved
 from public.dispatch_stops o
 where o.driver_id=uid and o.delivery_date<=today and
   (o.delivery_date=today or o.status in ('assigned','out_for_delivery')
     or (o.delivery_updated_at at time zone 'Asia/Kolkata')::date=today);
 if stops is null then raise exception 'No duty stops for today.';end if;
 if unresolved>0 or completed+failed<>cardinality(stops) then
  raise exception 'Finish all due stops with a proof photo or a missed-delivery reason.';end if;
 if stops is distinct from array(select unnest(p_expected) order by 1) then
  raise exception 'Your route changed. Refresh before finishing duty.';end if;
 insert into public.delivery_duties(driver_id,duty_date,delivered_count,missed_count)
  values(uid,today,completed,failed) on conflict(driver_id,duty_date) do nothing;
end $$;
create function public.finish_delivery_duty(p_day date,p_expected uuid[]) returns void
language sql security invoker set search_path='' as $$select app_private.finish_delivery_duty(p_day,p_expected)$$;
revoke all on function app_private.finish_delivery_duty(date,uuid[]),public.finish_delivery_duty(date,uuid[]) from public,anon;
grant execute on function app_private.finish_delivery_duty(date,uuid[]),public.finish_delivery_duty(date,uuid[]) to authenticated;
