-- Staff alerts never use the customer inbox. Store references only.
create table app_private.team_rules(
 id int primary key check(id=1),revision uuid not null default gen_random_uuid(),
 topics text[] not null default '{}', reminders boolean not null default false,
 repeat_min int not null default 10 check(repeat_min between 2 and 180),
 escalate_min int not null default 15 check(escalate_min between 0 and 360),
 low_units int not null default 5 check(low_units between 0 and 10000),
 routes boolean not null default false,gps boolean not null default false,eta boolean not null default false,
 push boolean not null default false,public_key text,
 check(topics <@ array['order','milk','payment','registration','subscription','cancellation','complaint','stock','expiry','delay']),
 check(not eta or (gps and routes))
);
insert into app_private.team_rules(id) values(1);
create table app_private.team_events(
 id uuid primary key default gen_random_uuid(),kind text not null,ref uuid not null,created_at timestamptz not null default clock_timestamp(),
 seen uuid[] not null default '{}',unique(kind,ref)
);
create index team_event_time on app_private.team_events(created_at desc);
create table app_private.closed_misses(
 order_id uuid not null,attempt text not null,owner_id uuid not null,reason text not null check(length(btrim(reason)) between 3 and 240),
 closed_at timestamptz not null default now(),primary key(order_id,attempt)
);
alter table app_private.team_rules enable row level security;
alter table app_private.team_events enable row level security;
alter table app_private.closed_misses enable row level security;
revoke all on app_private.team_rules,app_private.team_events,app_private.closed_misses from public,anon,authenticated;

create function app_private.note_staff_event() returns trigger language plpgsql security definer set search_path='' as $$
declare k text;rid uuid;
begin
 if tg_table_name='delivery_skips' then k:='cancellation';rid:=new.order_id;
 else
  rid:=new.id;
  if tg_table_name='orders' then
   if tg_op='UPDATE' then
    if new.status='rejected' and old.status is distinct from new.status then k:='cancellation';end if;
   elsif new.subscription_id is null then
    k:=case when coalesce(new.extra_milk_units,0)>0 then 'milk' else 'order' end;
   end if;
  elsif tg_table_name='subscriptions' then
   if tg_op='INSERT' then k:='subscription';
   elsif new.status='ended' and old.status is distinct from new.status then k:='cancellation';end if;
  elsif tg_table_name='registrations' then k:='registration';
  elsif tg_table_name='payments' then
   if new.status='unverified' and (tg_op='INSERT' or old.status is distinct from new.status) then k:='payment';end if;
  elsif tg_table_name='support_tickets' then
   if new.kind='complaint' then k:='complaint';end if;
  end if;
 end if;
 if k is not null and exists(select from app_private.team_rules where k=any(topics)) then
  insert into app_private.team_events(kind,ref) values(k,rid) on conflict(kind,ref) do update set seen='{}',created_at=clock_timestamp(),id=gen_random_uuid() where excluded.kind='payment';
 end if;
 return new;
end $$;
revoke all on function app_private.note_staff_event() from public,anon,authenticated;
create trigger notify_staff_order after insert or update of status on public.orders for each row execute function app_private.note_staff_event();
create trigger notify_staff_signup after insert on public.registrations for each row execute function app_private.note_staff_event();
create trigger notify_staff_plan after insert or update of status on public.subscriptions for each row execute function app_private.note_staff_event();
create trigger notify_staff_payment after insert or update of status on public.payments for each row execute function app_private.note_staff_event();
create trigger notify_staff_complaint after insert on app_private.support_tickets for each row execute function app_private.note_staff_event();
create trigger notify_staff_skip after insert on public.delivery_skips for each row execute function app_private.note_staff_event();

-- Shared eligibility for authenticated desks and the private background sender.
create function app_private.dispatch_eligible(o public.orders) returns boolean language sql stable security invoker set search_path='' as $$
 select o.status in ('assigned','out_for_delivery','not_delivered','accepted','payment_verified')
  and o.delivery_date<=(now() at time zone 'Asia/Kolkata')::date
  and (o.payment_status in ('verified','paid_cash') or
   (o.payment_method='cash' and o.payment_status='cash_due' and o.subscription_id is null))
  and not app_private.route_skipped(o.id)
  and (o.subscription_id is null or exists(select from public.subscriptions s where s.id=o.subscription_id
    and s.status='active' and s.payment_status='verified' and s.end_date>=(now() at time zone 'Asia/Kolkata')::date
    and o.delivery_date between s.start_date and s.end_date))
$$;
create function app_private.team_due(actor uuid,is_owner boolean) returns table(
 ref uuid,driver uuid,area text,day date,slot text,state text,attempt text,late_min int,tick int)
language sql stable security invoker set search_path='' as $$
 with candidates as (
  select o.id,o.driver_id,o.area,o.delivery_date,o.delivery_slot,o.status,
   concat_ws('|',o.driver_id::text,o.status,extract(epoch from o.delivery_updated_at)::text,o.delivery_date,o.delivery_slot) as mark,
   (o.delivery_date+case when split_part(o.delivery_slot,' - ',2) ~* '^([01]?[0-9]|2[0-3]):[0-5][0-9](:00)?$|^(0?[1-9]|1[012]):[0-5][0-9](:00)? [ap]m$'
     then split_part(o.delivery_slot,' - ',2)::time else time '23:59' end) at time zone 'Asia/Kolkata' as due,
   o.delivery_updated_at
  from public.orders o where (is_owner or o.driver_id=actor) and app_private.dispatch_eligible(o)
 ), timed as (
  select c.*,floor(extract(epoch from now()-(case when c.status='not_delivered' then
   least(c.due,coalesce(c.delivery_updated_at,c.due)) else c.due end))/60)::int mins from candidates c
 )
 select t.id,t.driver_id,t.area,t.delivery_date,t.delivery_slot,t.status,t.mark,t.mins,
   (t.mins-case when is_owner and t.status<>'not_delivered' then r.escalate_min else 0 end)/r.repeat_min
 from timed t cross join app_private.team_rules r
 where t.mins>=0 and ((is_owner and 'delay'=any(r.topics) and (t.mins>=r.escalate_min or t.status='not_delivered'))
  or (not is_owner and r.reminders and t.driver_id=actor and t.status in ('assigned','out_for_delivery','not_delivered')))
 and not exists(select from app_private.closed_misses m where m.order_id=t.id and m.attempt=t.mark)
 order by t.mins desc,t.id
$$;
-- Return compact signals for the portal and device sender. Each repeat has a stable key.
create function app_private.team_signals(actor uuid,is_owner boolean) returns jsonb
language plpgsql stable security invoker set search_path='' as $$
declare c app_private.team_rules;e jsonb:='[]';d jsonb:='[]';stocks int:=0;expiry int:=0;today date:=(now() at time zone 'Asia/Kolkata')::date;
begin
 select * into strict c from app_private.team_rules where id=1;
 if is_owner and cardinality(c.topics)>0 then
  select coalesce(jsonb_agg(x order by x.created_at desc),'[]') into e from
  (select id,kind,ref,created_at from app_private.team_events where kind=any(c.topics)
    and created_at>=now()-interval '30 days' and not actor=any(seen) order by created_at desc limit 100) x;
  if 'stock'=any(c.topics) then
   select count(*) into stocks from public.pack_inventory i join public.variants v on v.id=i.variant_id
    join public.products p on p.id=v.product_id where p.active and v.available and i.remaining<=c.low_units;
  end if;
  if 'expiry'=any(c.topics) then select count(*) into expiry from public.expiry_overview where notify;end if;
 end if;
 if (is_owner and 'delay'=any(c.topics)) or (not is_owner and c.reminders) then
  select coalesce(jsonb_agg(x order by x.late_min desc,x.ref),'[]') into d from app_private.team_due(actor,is_owner) x;
 end if;
 return jsonb_build_object('events',e,'due',d,'stock',stocks,'expiry',expiry,'today',today);
end $$;
revoke all on function app_private.dispatch_eligible(public.orders),app_private.team_due(uuid,boolean),app_private.team_signals(uuid,boolean)
 from public,anon,authenticated;

create function app_private.team_panel(p_action text,p_data jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid();boss boolean:=coalesce(app_private.has_role('owner'),false);
 c app_private.team_rules;prior jsonb;key uuid;reason text;mark text;
begin
 if actor is null or not (boss or coalesce(app_private.has_role('delivery'),false)) then raise exception 'Staff access required';end if;
 if p_action='feed' then
  select * into strict c from app_private.team_rules where id=1;
  return app_private.team_signals(actor,boss)||jsonb_build_object('role',case when boss then 'owner' else 'delivery' end,
   'rules',case when boss then to_jsonb(c) else to_jsonb(c)-'topics'-'low_units'-'revision' end);
 end if;
 if not boss then raise exception 'Owner access required';end if;
 if p_action='save' then
  select * into strict c from app_private.team_rules where id=1 for update;
  if c.revision is distinct from (p_data->>'revision')::uuid then raise exception 'Settings changed. Refresh.';end if;
  if jsonb_typeof(p_data->'topics') is distinct from 'array' or exists(select from unnest(array['reminders','routes','gps','eta','push']) f
    where jsonb_typeof(p_data->f) is distinct from 'boolean') then raise exception 'Check alert preferences';end if;
  if (p_data->>'reminders')::boolean and not ((p_data->'topics') ? 'delay') then raise exception 'Select owner escalation for reminders';end if;
  prior:=to_jsonb(c)-'public_key';
  update app_private.team_rules set revision=gen_random_uuid(), topics=array(select distinct jsonb_array_elements_text(p_data->'topics')),
   reminders=(p_data->>'reminders')::boolean,repeat_min=(p_data->>'repeat_min')::int,escalate_min=(p_data->>'escalate_min')::int,
   low_units=(p_data->>'low_units')::int,routes=(p_data->>'routes')::boolean,gps=(p_data->>'gps')::boolean,
   eta=(p_data->>'eta')::boolean,push=(p_data->>'push')::boolean where id=1 returning * into c;
  insert into public.owner_control_audit(actor_id,section,previous_state,new_state) values(actor,'store',prior,to_jsonb(c)-'public_key');
 elsif p_action='read' then
  update app_private.team_events set seen=array_append(seen,actor) where id in
    (select value::uuid from jsonb_array_elements_text(p_data->'ids') limit 100) and not actor=any(seen);
 elsif p_action='resolve' then
  key:=(p_data->>'ref')::uuid;reason:=btrim(p_data->>'reason');mark:=p_data->>'attempt';
  perform 1 from public.orders where id=key and status='not_delivered' for update;
  if not found or not exists(select from app_private.team_due(actor,true) d where d.ref=key and d.attempt=mark and d.state='not_delivered')
    then raise exception 'Assignment changed or resolved. Refresh.';end if;
  insert into app_private.closed_misses(order_id,attempt,owner_id,reason) values(key,mark,actor,reason);
  insert into public.owner_control_audit(actor_id,section,previous_state,new_state) values(actor,'store','{}',jsonb_build_object('resolved_miss',key));
 else raise exception 'Unknown staff action';end if;
 return jsonb_build_object('ok',true);
end $$;
create function public.team_panel(p_action text,p_data jsonb) returns jsonb language sql security invoker set search_path='' as $$
 select app_private.team_panel(p_action,p_data)
$$;
revoke all on function public.team_panel(text,jsonb),app_private.team_panel(text,jsonb) from public,anon,authenticated;
grant execute on function public.team_panel(text,jsonb),app_private.team_panel(text,jsonb) to authenticated;
