-- Optional operations share a settings revision. Every switch is independent.
create table public.farm_plans(
 plan_date date not null check(isfinite(plan_date)), variant_id uuid not null references public.variants(id),
 planned integer not null check(planned between 0 and 100000000),
 prepared integer not null check(prepared between 0 and 100000000),
 note text not null check(length(note)<=280),
 revision uuid not null default gen_random_uuid(), updated_at timestamptz not null default now(),
 primary key(plan_date,variant_id)
);
create index farm_plans_pack on public.farm_plans(variant_id);
create table public.packaging_items(
 id uuid primary key, name text not null check(length(name) between 2 and 100),unit text not null check(length(unit) between 1 and 40),
 balance integer not null default 0 check(balance between 0 and 100000000),
 reorder_at integer not null check(reorder_at between 0 and 100000000),
 variant_id uuid references public.variants(id) on delete set null,
 revision uuid not null default gen_random_uuid()
);
create unique index packaging_identity on public.packaging_items(lower(name),lower(unit));
create index packaging_variant on public.packaging_items(variant_id);
create table public.packaging_moves(
 id uuid primary key,item_id uuid not null references public.packaging_items(id),
 kind text not null check(kind in ('receive','use','damage','adjust_up','adjust_down')),
 quantity integer not null check(quantity between 1 and 100000000),
 balance_after integer not null check(balance_after>=0), note text not null check(length(note)<=280),
 actor_id uuid not null references auth.users(id),recorded_at timestamptz not null default clock_timestamp()
);
create index packaging_moves_item on public.packaging_moves(item_id,recorded_at desc);
create index packaging_moves_actor on public.packaging_moves(actor_id);

-- A new publication gets a new random URL. Never expose supplier details, costs or internal keys.
create table public.farm_labels(
 batch_id uuid primary key references public.expiry_batches(id),token uuid unique not null default gen_random_uuid(),
 origin text not null check(length(origin) between 2 and 160),packed_on date not null check(isfinite(packed_on)),
 published_at timestamptz not null default now(),withdrawn_at timestamptz
);
alter table public.farm_labels enable row level security;
alter table public.farm_plans enable row level security;
alter table public.packaging_items enable row level security;
alter table public.packaging_moves enable row level security;
create policy owner_labels on public.farm_labels for select to authenticated using((select app_private.has_role('owner')));
create policy owner_plans on public.farm_plans for select to authenticated using((select app_private.has_role('owner')));
create policy owner_packaging on public.packaging_items for select to authenticated using((select app_private.has_role('owner')));
create policy owner_packaging_moves on public.packaging_moves for select to authenticated using((select app_private.has_role('owner')));
revoke all on public.farm_plans,public.farm_labels,public.packaging_items,public.packaging_moves from public,anon,authenticated;
grant select on public.farm_plans,public.farm_labels,public.packaging_items,public.packaging_moves to authenticated;

create function app_private.retire_changed_label() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 update public.farm_labels set withdrawn_at=now() where batch_id=new.id and withdrawn_at is null;
 return new;
end $$;
revoke all on function app_private.retire_changed_label() from public,anon,authenticated;
create trigger batch_date_edited after update of batch,expires_on on public.expiry_batches for each row
 when(old.batch is distinct from new.batch or old.expires_on is distinct from new.expires_on)
 execute function app_private.retire_changed_label();

create function app_private.read_farm_label(p_token uuid) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('item',b.item,'unit',b.unit,'batch',b.batch,'expires_on',b.expires_on,'origin',l.origin,
  'packed_on',l.packed_on,'local_day',(now() at time zone 'Asia/Kolkata')::date)
 from public.farm_labels l join public.expiry_batches b on b.id=l.batch_id
 where l.token=p_token and l.withdrawn_at is null and (select qr_enabled from public.expiry_settings where id=1)
 and (b.purchase_id is null or exists(select from public.purchase_receipts r where r.id=b.purchase_id and r.voided_at is null))
$$;
create function public.read_farm_label(p_token uuid) returns jsonb language sql stable security invoker set search_path='' as $$
 select app_private.read_farm_label(p_token)
$$;
revoke all on function public.read_farm_label(uuid),app_private.read_farm_label(uuid) from public;
grant execute on function public.read_farm_label(uuid),app_private.read_farm_label(uuid) to anon,authenticated;

-- Only aggregates leave the database. A paid plan creates one order per visit. Never multiply those rows by plan length.
create function app_private.farm_demand(p_date date) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare c public.expiry_settings; today date:=(now() at time zone 'Asia/Kolkata')::date; anchor_day date;outcome jsonb;
begin
 if auth.uid() is null or not coalesce(app_private.has_role('owner'),false) then raise exception 'Owner access required';end if;
 select * into strict c from public.expiry_settings where id=1;
 if not (c.forecast_enabled or c.production_enabled) then raise exception 'Planning disabled';end if;
 if p_date is null or p_date not between today-365 and today+90 then raise exception 'Check planning day';end if;
 -- Last four completed matching weekdays BEFORE both the target day and today.
 anchor_day:=p_date-7*greatest(1,((p_date-today)/7)+1);
 with demand as (
  select i.variant_id,
   coalesce(sum(i.quantity) filter(where o.delivery_date=p_date and o.status<>'pending_review' and o.subscription_id is not null),0) subs,
   coalesce(sum(i.quantity) filter(where o.delivery_date=p_date and o.status<>'pending_review' and o.subscription_id is null),0) direct,
   coalesce(sum(i.quantity) filter(where o.delivery_date=p_date and o.status='pending_review'),0) pending,
   coalesce(sum(i.quantity) filter(where o.delivery_date=p_date and o.status='delivered'),0) delivered,
   coalesce(sum(i.quantity) filter(where o.delivery_date<p_date and o.status='delivered' and o.subscription_id is null),0) past,
   count(distinct o.delivery_date) filter(where o.delivery_date<p_date and o.status='delivered' and o.subscription_id is null) samples
  from public.orders o join public.order_items i on i.order_id=o.id
  where (o.delivery_date=p_date or (c.forecast_enabled and o.delivery_date in (anchor_day,anchor_day-7,anchor_day-14,anchor_day-21)))
   and o.status not in ('rejected','not_delivered') and i.variant_id is not null
   and not exists(select from public.delivery_skips s where s.order_id=o.id)
  group by i.variant_id
 )
 select coalesce(jsonb_agg(jsonb_build_object('variant_id',variant_id,'subscriptions',subs,'direct',direct,'pending',pending,
  'delivered',delivered,'past',case when c.forecast_enabled then past end,'samples',case when c.forecast_enabled then samples end)),'[]'::jsonb)
 into outcome from demand where subs+direct+pending+past>0;
 return outcome;
end $$;
create function public.farm_demand(p_date date) returns jsonb language sql stable security invoker set search_path='' as $$
 select app_private.farm_demand(p_date)
$$;

create function app_private.farm_change(p_action text,p_data jsonb) returns uuid language plpgsql security definer set search_path='' as $$
declare
 actor uuid:=auth.uid();today date:=(now() at time zone 'Asia/Kolkata')::date;
 c public.expiry_settings;b public.expiry_batches;p public.packaging_items;plan public.farm_plans;
 turn_on boolean; feature text;rid uuid;vid uuid;qty int;amount int;kind text;memo text;day date;prior jsonb:='{}';updated jsonb;
begin
 if actor is null or not coalesce(app_private.has_role('owner'),false) then raise exception 'Owner access required';end if;
 if p_action is null or jsonb_typeof(p_data) is distinct from 'object' then raise exception 'Check request';end if;
 if p_action='toggle' then
  select * into strict c from public.expiry_settings where id=1 for update;
 else
  select * into strict c from public.expiry_settings where id=1 for share;
 end if;
 if c.revision is distinct from (p_data->>'revision')::uuid then raise exception 'Settings changed. Refresh';end if;
 memo:=btrim(coalesce(p_data->>'note',''));
 rid:=(p_data->>'id')::uuid;
 updated:=jsonb_build_object('farm_action',p_action);
 if p_action='toggle' then
  feature:=p_data->>'feature';
  if feature is null or feature not in ('production_enabled','forecast_enabled','packaging_enabled','qr_enabled')
    or jsonb_typeof(p_data->'enabled') is distinct from 'boolean' then raise exception 'Check switch';end if;
  turn_on:=(p_data->>'enabled')::boolean;
  prior:=jsonb_build_object(feature,to_jsonb(c)->feature);
  update public.expiry_settings set
    production_enabled=case when feature='production_enabled' then turn_on else production_enabled end,
    forecast_enabled=case when feature='forecast_enabled' then turn_on else forecast_enabled end,
    packaging_enabled=case when feature='packaging_enabled' then turn_on else packaging_enabled end,
    qr_enabled=case when feature='qr_enabled' then turn_on else qr_enabled end,
    revision=gen_random_uuid() where id=1;
  if feature='qr_enabled' and turn_on and not c.qr_enabled then perform app_private.collect_expiry_batches();end if;
  updated:=jsonb_build_object(feature,turn_on);rid:=c.revision;
 elsif p_action in ('publish','withdraw') then
  if not c.qr_enabled and p_action='publish' then raise exception 'QR labels paused';end if;
  select * into b from public.expiry_batches where id=rid for update;
  if not found or b.revision is distinct from (p_data->>'batch_revision')::uuid or
    (b.purchase_id is not null and not exists(select from public.purchase_receipts where id=b.purchase_id and voided_at is null))
   then raise exception 'Batch changed. Refresh';end if;
  if p_action='publish' then
   day:=(p_data->>'packed_on')::date;
   if p_data->'approved' is distinct from 'true'::jsonb or b.batch='' or b.expires_on is null or b.expires_on<today
    or day is null or not isfinite(day) or day>today or day>b.expires_on or b.accounted=b.quantity
    then raise exception 'Check batch label, dates and approval';end if;
   insert into public.farm_labels(batch_id,origin,packed_on) values(rid,btrim(p_data->>'origin'),day)
    on conflict(batch_id) do update set origin=excluded.origin,packed_on=excluded.packed_on,token=gen_random_uuid(),published_at=now(),withdrawn_at=null;
  else
   update public.farm_labels set withdrawn_at=now() where batch_id=rid and withdrawn_at is null;
   if not found then raise exception 'Label changed. Refresh';end if;
  end if;
  update public.expiry_batches set revision=gen_random_uuid() where id=rid;
 elsif p_action in ('material','threshold','movement') then
  if not c.packaging_enabled then raise exception 'Packaging paused';end if;
  if p_action='material' then
   insert into public.packaging_items(id,name,unit,reorder_at,variant_id)
    values(rid,btrim(p_data->>'name'),btrim(p_data->>'unit'),(p_data->>'reorder_at')::int,nullif(p_data->>'variant_id','')::uuid);
  else
   select * into p from public.packaging_items where id=rid for update;
   if not found or p.revision is distinct from (p_data->>'item_revision')::uuid then raise exception 'Packaging changed. Refresh';end if;
   if p_action='threshold' then
    update public.packaging_items set reorder_at=(p_data->>'reorder_at')::int,revision=gen_random_uuid() where id=rid;
   else
    qty:=(p_data->>'quantity')::int;kind:=p_data->>'kind';
    if qty is null or qty<=0 or qty>100000000 then raise exception 'Check quantity';end if;
    if kind in ('adjust_up','adjust_down') and memo='' then raise exception 'Explain correction';end if;
    amount:=p.balance+case when kind in ('receive','adjust_up') then qty else -qty end;
    if amount not between 0 and 100000000 then raise exception 'Insufficient packaging or limit exceeded';end if;
    insert into public.packaging_moves(id,item_id,kind,quantity,balance_after,note,actor_id)
     values((p_data->>'move_id')::uuid,rid,kind,qty,amount,memo,actor);
    update public.packaging_items set balance=amount,revision=gen_random_uuid() where id=rid;
   end if;
  end if;
 elsif p_action='plan' then
  if not c.production_enabled then raise exception 'Production paused';end if;
  day:=(p_data->>'plan_date')::date;
  if day is null or day not between today-365 and today+90 or (day>today and (p_data->>'prepared')::int>0)
    then raise exception 'Check date and actual units';end if;
  vid:=(p_data->>'variant_id')::uuid;
  select * into plan from public.farm_plans where plan_date=day and variant_id=vid for update;
  if plan.revision is distinct from (p_data->>'plan_revision')::uuid then raise exception 'Plan changed. Refresh';end if;
  prior:=jsonb_build_object('planned',plan.planned,'prepared',plan.prepared);
  updated:=updated||jsonb_build_object('plan_date',day,'planned',p_data->'planned','prepared',p_data->'prepared');
  if plan.revision is null then
   insert into public.farm_plans(plan_date,variant_id,planned,prepared,note)
    values(day,vid,(p_data->>'planned')::int,(p_data->>'prepared')::int,memo);
  else
   update public.farm_plans set planned=(p_data->>'planned')::int,prepared=(p_data->>'prepared')::int,note=memo,
    revision=gen_random_uuid(),updated_at=now() where plan_date=day and variant_id=vid;
  end if;
  rid:=vid;
 else raise exception 'Unknown action';end if;
 insert into public.owner_control_audit(actor_id,section,previous_state,new_state)
  values(actor,'store',prior,updated||jsonb_build_object('farm_record',rid));
 return rid;
end $$;
create function public.farm_change(p_action text,p_data jsonb) returns uuid language sql security invoker set search_path='' as $$
 select app_private.farm_change(p_action,p_data)
$$;
revoke all on function public.farm_change(text,jsonb),app_private.farm_change(text,jsonb),public.farm_demand(date),app_private.farm_demand(date) from public,anon,authenticated;
grant execute on function public.farm_change(text,jsonb),app_private.farm_change(text,jsonb),public.farm_demand(date),app_private.farm_demand(date) to authenticated;
