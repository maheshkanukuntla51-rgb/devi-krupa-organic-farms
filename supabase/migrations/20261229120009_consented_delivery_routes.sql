-- A single current point per consenting driver, no breadcrumb history.
create table app_private.live_routes(
 driver uuid primary key references auth.users(id) on delete cascade,
 session_id uuid not null,lat double precision check(lat between -90 and 90),lng double precision check(lng between -180 and 180),
 accuracy int check(accuracy between 0 and 500),updated_at timestamptz not null default clock_timestamp(),
 estimates jsonb not null default '{}', started timestamptz not null default clock_timestamp()
);
alter table app_private.live_routes enable row level security;
revoke all on app_private.live_routes from public,anon,authenticated;
create function app_private.on_duty(uid uuid) returns boolean language sql stable security invoker set search_path='' as $$
 select exists(select from public.user_roles where user_id=uid and role='delivery')
 and not exists(select from public.delivery_duties where driver_id=uid and duty_date=(now() at time zone 'Asia/Kolkata')::date)
 and exists(select from public.orders o where o.driver_id=uid and o.status in ('assigned','out_for_delivery')
   and app_private.dispatch_eligible(o))
$$;
create function app_private.clear_routes() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_table_name='team_rules' then
  if not new.gps then delete from app_private.live_routes;
  elsif not new.eta then update app_private.live_routes set estimates='{}';end if;
 elsif tg_table_name='delivery_duties' then delete from app_private.live_routes where driver=new.driver_id;
 elsif tg_table_name='user_roles' then delete from app_private.live_routes where driver=old.user_id;
 elsif old.driver_id is not null then
  delete from app_private.live_routes where driver=old.driver_id and not app_private.on_duty(old.driver_id);
  update app_private.live_routes set estimates='{}' where driver=old.driver_id;
 end if;
 return null;
end $$;
create trigger clear_tracking after update of gps,eta on app_private.team_rules for each row execute function app_private.clear_routes();
create trigger end_tracking after insert or update on public.delivery_duties for each row execute function app_private.clear_routes();
create trigger revoke_tracking after delete or update on public.user_roles for each row execute function app_private.clear_routes();
create trigger refresh_tracking after update of driver_id,status on public.orders for each row
 when (old.driver_id is not null and (old.driver_id is distinct from new.driver_id or old.status is distinct from new.status))
 execute function app_private.clear_routes();
revoke all on function app_private.on_duty(uuid),app_private.clear_routes() from public,anon,authenticated;

create function app_private.route_share(p_action text,p_data jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid();c app_private.team_rules;sid uuid;result jsonb;at_time timestamptz:=clock_timestamp();m jsonb:='{}';
begin
 if uid is null then raise exception 'Sign in required';end if;
 select * into strict c from app_private.team_rules where id=1 for share;
 if p_action='eta' then
  if not c.eta or not c.gps then return '[]';end if;
  select coalesce(jsonb_agg(jsonb_build_object('order_id',o.id,'minutes',greatest(1,(r.estimates->>o.id::text)::int-
   floor(extract(epoch from at_time-r.updated_at)/60)::int),'expires',r.updated_at+interval '2 minutes')),'[]')
  into result from public.orders o join app_private.live_routes r on o.driver_id=r.driver
  where o.user_id=uid and o.status='out_for_delivery' and app_private.dispatch_eligible(o) and app_private.on_duty(r.driver)
   and r.estimates ? o.id::text and r.updated_at>at_time-interval '2 minutes';
  return result;
 elsif p_action='positions' then
  if not coalesce(app_private.has_role('owner'),false) then raise exception 'Owner access required';end if;
  if not c.gps then return '[]';end if;
  select coalesce(jsonb_agg(jsonb_build_object('driver',r.driver,'name',concat_ws(' ',p.first_name,p.last_name),
    'lat',r.lat,'lng',r.lng,'accuracy',r.accuracy,'updated_at',r.updated_at)),'[]') into result
  from app_private.live_routes r left join public.profiles p on r.driver=p.id
  where r.lat is not null and r.updated_at>at_time-interval '2 minutes' and app_private.on_duty(r.driver);
  return result;
 end if;
 if not coalesce(app_private.has_role('delivery'),false) then raise exception 'Delivery access required';end if;
 sid:=(p_data->>'session')::uuid;
 if p_action='stop' then
  delete from app_private.live_routes where driver=uid and session_id=sid;
  return 'true';
 end if;
 if not c.gps or not app_private.on_duty(uid) then raise exception 'Location sharing requires active duty and an open stop';end if;
 if p_action='begin' and p_data->'consent'='true'::jsonb then
  insert into app_private.live_routes(driver,session_id) values(uid,sid) on conflict(driver) do update
   set session_id=excluded.session_id,lat=null,lng=null,accuracy=null,estimates='{}',started=at_time,updated_at=at_time;
  return 'true';
 elsif p_action='point' then
  if (p_data->>'lat') is null or (p_data->>'lng') is null or (p_data->>'accuracy') is null then raise exception 'Missing location';end if;
  if c.eta and jsonb_typeof(p_data->'estimates')='object' then
   select coalesce(jsonb_object_agg(o.id,x.value::int),'{}') into m from jsonb_each_text(p_data->'estimates') x
    join public.orders o on o.id::text=x.key where o.driver_id=uid and o.status='out_for_delivery'
      and app_private.dispatch_eligible(o) and x.value ~ '^[1-9][0-9]{0,2}$' and x.value::int<=360;
  end if;
  update app_private.live_routes set lat=round((p_data->>'lat')::numeric,5),lng=round((p_data->>'lng')::numeric,5),
    accuracy=(p_data->>'accuracy')::int,updated_at=at_time,estimates=m
    where driver=uid and session_id=sid and updated_at>at_time-interval '2 minutes' and started>at_time-interval '12 hours';
  if not found then raise exception 'Consent expired. Start sharing again';end if;
  return 'true';
 else raise exception 'Consent required';end if;
end $$;
create function public.route_share(p_action text,p_data jsonb) returns jsonb language sql security invoker set search_path='' as $$
 select app_private.route_share(p_action,p_data)
$$;
revoke all on function public.route_share(text,jsonb),app_private.route_share(text,jsonb) from public,anon,authenticated;
grant execute on function public.route_share(text,jsonb),app_private.route_share(text,jsonb) to authenticated;
