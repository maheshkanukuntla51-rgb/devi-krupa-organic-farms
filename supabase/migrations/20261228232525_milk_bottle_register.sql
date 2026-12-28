-- Manual bottle handovers are distinct from order charges, receipts and sales revenue.
alter table public.settings
 add column bottles_enabled boolean not null default false,
 add column bottle_rate_paise integer not null default 0 check(bottle_rate_paise between 0 and 100000);
alter table public.orders add column bottle_rate_paise integer check(bottle_rate_paise between 0 and 100000);
create function app_private.freeze_bottle_rate() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
 if tg_op='UPDATE' then
  if old.bottle_rate_paise is distinct from new.bottle_rate_paise then raise exception 'Order bottle terms are fixed';end if;
 elsif new.subscription_id is not null and new.plan_day>1 then
  select o.bottle_rate_paise into new.bottle_rate_paise from public.orders o
   where o.subscription_id=new.subscription_id and o.plan_day=1 and o.user_id=new.user_id;
 else
  select case when s.bottles_enabled then s.bottle_rate_paise end into new.bottle_rate_paise
   from public.settings s where s.id=1 for share;
 end if;
 return new;
end $$;
revoke all on function app_private.freeze_bottle_rate() from public,anon,authenticated;
create trigger freeze_bottle_terms before insert or update of bottle_rate_paise on public.orders
 for each row execute function app_private.freeze_bottle_rate();

create table public.bottle_movements(
 id uuid primary key,
 order_id uuid not null references public.orders(id),
 user_id uuid not null references auth.users(id),
 action text not null check(action in ('issue','return','refund')),
 units integer not null check(units between 1 and 10000),
 unit_paise integer not null check(unit_paise between 0 and 100000),
 method text not null check(method in ('none','cash','upi','bank')),
 recorded_at timestamptz not null default clock_timestamp(),
 check((action='return' or unit_paise=0)=(method='none'))
);
create unique index issue_once on public.bottle_movements(order_id) where action='issue';
create index bottle_order_history on public.bottle_movements(order_id,recorded_at);
create index bottle_user_history on public.bottle_movements(user_id,recorded_at);
alter table public.bottle_movements enable row level security;
revoke all on public.bottle_movements from public,anon,authenticated;
grant select on public.bottle_movements to authenticated;
create policy read_bottle_records on public.bottle_movements for select to authenticated
 using((select auth.uid())=user_id or (select app_private.has_role('owner')));

-- Only a delivered milk pack may correspond to a bottle. The owner confirms the actual count.
create view public.bottle_register with (security_invoker=true) as
 select o.id order_id,o.user_id,o.delivery_date,o.bottle_rate_paise,
 p.packs,m.issued,m.returned,m.refunded
 from public.orders o cross join lateral (
  select coalesce(sum(i.quantity),0) packs from public.order_items i where i.order_id=o.id
   and lower(btrim(i.product_name)) in ('cow milk','buffalo milk')
 ) p cross join lateral (
  select coalesce(sum(units) filter(where action='issue'),0) issued,
   coalesce(sum(units) filter(where action='return'),0) returned,
   coalesce(sum(units) filter(where action='refund'),0) refunded
   from public.bottle_movements where order_id=o.id
 ) m
 where o.status='delivered' and o.bottle_rate_paise is not null and p.packs>0
 and (o.user_id=(select auth.uid()) or (select app_private.has_role('owner')));
revoke all on public.bottle_register from public,anon,authenticated;
grant select on public.bottle_register to authenticated;

create function app_private.log_bottles(p_key uuid,p_order uuid,p_action text,p_units integer,p_method text,
 p_rate integer,p_issued integer,p_returned integer,p_refunded integer)
 returns uuid language plpgsql security definer set search_path='' as $$
declare existing public.bottle_movements; row_data public.bottle_register; enabled boolean;
begin
 if auth.uid() is null or not app_private.has_role('owner') then raise exception 'Owner access required';end if;
 if p_key is null or p_order is null or p_action is null or p_action not in ('issue','return','refund')
  or p_units is null or p_units not between 1 and 10000 or p_method is null then raise exception 'Check the bottle details';end if;
 select bottles_enabled into enabled from public.settings where id=1 for share;
 perform 1 from public.orders where id=p_order for update;
 select * into existing from public.bottle_movements where id=p_key;
 if found then
  if (existing.order_id,existing.action,existing.units,existing.method,existing.unit_paise)
    is distinct from (p_order,p_action,p_units,p_method,p_rate) then raise exception 'Request already used';end if;
  return p_key;
 end if;
 select * into row_data from public.bottle_register where order_id=p_order;
 if not found then raise exception 'Choose a delivered milk order with bottle terms';end if;
 if (row_data.bottle_rate_paise,row_data.issued,row_data.returned,row_data.refunded)
  is distinct from (p_rate,p_issued::bigint,p_returned::bigint,p_refunded::bigint) then
  raise exception 'Bottle balance changed. Refresh and check the handover';end if;
 if p_action='issue' and (not coalesce(enabled,false) or p_issued<>0 or p_units>row_data.packs)
  then raise exception 'Issuing is paused or the bottle count is invalid';end if;
 if p_action='return' and p_units>p_issued-p_returned then raise exception 'Too many bottles returned';end if;
 if p_action='refund' and (p_rate=0 or p_units>p_returned-p_refunded) then raise exception 'Refund exceeds returned bottles';end if;
 if (p_action='return' or p_rate=0) and p_method<>'none'
  or (p_action<>'return' and p_rate>0 and p_method not in ('cash','upi','bank'))
  then raise exception 'Check the actual payment method';end if;
 insert into public.bottle_movements(id,order_id,user_id,action,units,unit_paise,method)
 values(p_key,p_order,row_data.user_id,p_action,p_units,p_rate,p_method);
 insert into public.owner_control_audit(actor_id,section,previous_state,new_state)
  values(auth.uid(),'store','{}',jsonb_build_object('bottle_action',p_action,'bottle_units',p_units,'bottle_entry',p_key));
 return p_key;
end $$;
create function public.log_bottles(p_key uuid,p_order uuid,p_action text,p_units integer,p_method text,
 p_rate integer,p_issued integer,p_returned integer,p_refunded integer)
 returns uuid language sql security invoker set search_path='' as $$
 select app_private.log_bottles(p_key,p_order,p_action,p_units,p_method,p_rate,p_issued,p_returned,p_refunded)
$$;
revoke all on function public.log_bottles(uuid,uuid,text,integer,text,integer,integer,integer,integer),
 app_private.log_bottles(uuid,uuid,text,integer,text,integer,integer,integer,integer) from public,anon,authenticated;
grant execute on function public.log_bottles(uuid,uuid,text,integer,text,integer,integer,integer,integer),
 app_private.log_bottles(uuid,uuid,text,integer,text,integer,integer,integer,integer) to authenticated;

create function app_private.audit_bottle_controls() returns trigger language plpgsql security definer set search_path='' as $$
begin
 insert into public.owner_control_audit(actor_id,section,previous_state,new_state)
 values(auth.uid(),'store',jsonb_build_object('bottles_enabled',old.bottles_enabled,'bottle_rate_paise',old.bottle_rate_paise),
 jsonb_build_object('bottles_enabled',new.bottles_enabled,'bottle_rate_paise',new.bottle_rate_paise));
 return new;
end $$;
revoke all on function app_private.audit_bottle_controls() from public,anon,authenticated;
create trigger bottle_control_history after update of bottles_enabled,bottle_rate_paise on public.settings
 for each row when ((old.bottles_enabled,old.bottle_rate_paise) is distinct from (new.bottles_enabled,new.bottle_rate_paise))
 execute function app_private.audit_bottle_controls();
