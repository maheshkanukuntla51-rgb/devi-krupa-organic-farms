-- Customer-owned pack lists and on-site refill reminders, independent of orders.
create table public.grocery_lines(
 user_id uuid not null references auth.users(id) on delete cascade,
 variant_id uuid not null references public.variants(id) on delete cascade,
 quantity integer check(quantity between 1 and 1000),
 interval_days integer check(interval_days between 1 and 365),
 due_on date check(isfinite(due_on)), revision uuid not null default gen_random_uuid(),
 primary key(user_id,variant_id), check((due_on is null)=(interval_days is null)),
 check(quantity is not null or due_on is not null)
);
create index grocery_variant on public.grocery_lines(variant_id);
alter table public.grocery_lines enable row level security;
revoke all on public.grocery_lines from public,anon,authenticated;
grant select on public.grocery_lines to authenticated;
create policy own_groceries on public.grocery_lines for select to authenticated using(user_id=(select auth.uid()));

create function app_private.grocery_update(p_variant uuid,p_revision uuid,p_action text,p_value integer)
returns boolean language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid();h public.home_controls;r public.grocery_lines;today date:=(now() at time zone 'Asia/Kolkata')::date;
begin
 if uid is null or app_private.has_role('owner') or app_private.has_role('delivery') or not exists(select from auth.users
    where id=uid and email_confirmed_at is not null and deleted_at is null and not coalesce(is_anonymous,false))
   then raise exception 'Use a verified customer account';end if;
 select * into strict h from public.home_controls where id=1 for share;
 perform pg_advisory_xact_lock(hashtextextended(uid::text,312));
 select * into r from public.grocery_lines where user_id=uid and variant_id=p_variant for update;
 if r.revision is distinct from p_revision then raise exception 'Your list changed. Refresh to check the current version';end if;
 if p_action in ('remove','stop','clear') then
  if p_action in ('remove','clear') then r.quantity:=null;end if;
  if p_action in ('stop','clear') then r.due_on:=null;r.interval_days:=null;end if;
 else
  if not exists(select from public.variants v join public.products p on p.id=v.product_id where v.id=p_variant
    and p.active and not p.category_id=any(h.hidden_ids)) then raise exception 'Product unavailable';end if;
  if r.revision is null and (select count(*) from public.grocery_lines where user_id=uid)>=100 then raise exception 'Save up to 100 packs';end if;
  if p_action='save' and h.lists_enabled and p_value between 1 and 1000 then r.quantity:=p_value;
  elsif p_action='remind' and h.reminders_enabled and p_value between 1 and 365 then
    r.interval_days:=p_value;r.due_on:=today+p_value;
  elsif p_action='refilled' and h.reminders_enabled and r.interval_days is not null then r.due_on:=today+r.interval_days;
  elsif p_action='later' and h.reminders_enabled and r.due_on<=today then r.due_on:=today+1;
  else raise exception 'Feature paused or invalid quantity or interval';end if;
 end if;
 if r.quantity is null and r.due_on is null then
  delete from public.grocery_lines where user_id=uid and variant_id=p_variant;
 else
  insert into public.grocery_lines(user_id,variant_id,quantity,interval_days,due_on) values(uid,p_variant,r.quantity,r.interval_days,r.due_on)
    on conflict(user_id,variant_id) do update set quantity=excluded.quantity,interval_days=excluded.interval_days,
       due_on=excluded.due_on,revision=gen_random_uuid();
 end if;
 return true;
end $$;
create function public.grocery_update(p_variant uuid,p_revision uuid,p_action text,p_value integer)
returns boolean language sql security invoker set search_path='' as $$
 select app_private.grocery_update(p_variant,p_revision,p_action,p_value)
$$;

-- Use only this customer's completed one-off deliveries, never a subscription, pending order or combo.
create function app_private.grocery_suggestions() returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(to_jsonb(s) order by s.visits desc,s.latest desc),'[]'::jsonb)
 from (
  select i.variant_id,count(distinct o.id) as visits,max(o.delivery_date) as latest,
   least(1000,round(avg(i.quantity)))::int as quantity
  from public.orders o join public.order_items i on i.order_id=o.id
   join public.variants v on v.id=i.variant_id join public.products p on p.id=v.product_id
  where o.user_id=auth.uid() and o.status='delivered' and o.subscription_id is null and i.combo_id is null
   and o.delivery_date between (now() at time zone 'Asia/Kolkata')::date-89 and (now() at time zone 'Asia/Kolkata')::date
   and app_private.category_shown(p.category_id) and p.active and (select lists_enabled from public.home_controls where id=1)
   and not exists(select from public.grocery_lines g where g.user_id=auth.uid() and g.variant_id=i.variant_id and g.quantity is not null)
  group by i.variant_id having count(distinct o.id)>=2 order by visits desc,latest desc,i.variant_id limit 6
 )s
$$;
create function public.grocery_suggestions() returns jsonb language sql stable security invoker set search_path='' as $$
 select app_private.grocery_suggestions()
$$;
revoke all on function app_private.grocery_suggestions(),public.grocery_suggestions(),app_private.grocery_update(uuid,uuid,text,integer),
 public.grocery_update(uuid,uuid,text,integer) from public,anon,authenticated;
grant execute on function app_private.grocery_suggestions(),public.grocery_suggestions(),app_private.grocery_update(uuid,uuid,text,integer),
 public.grocery_update(uuid,uuid,text,integer) to authenticated;
