-- Customer care. Owner publication is explicit and new requests start paused.
create table app_private.care_rules(
 id integer primary key check(id=1),revision uuid not null default gen_random_uuid(),
 policy_en text not null default '',policy_te text not null default '',
 published boolean not null default false,refunds boolean not null default false,replacements boolean not null default false,
 hours integer not null default 24 check(hours between 1 and 720),
 quantities boolean not null default false,extras boolean not null default false,
 cutoff time not null default '20:00' check(cutoff<time '24:00'),
 check(length(policy_en)<=2000 and length(policy_te)<=2000),
 check(not published or (length(btrim(policy_en))>=10 and length(btrim(policy_te))>=10))
);
insert into app_private.care_rules(id) values(1);
create table app_private.freshness_cases(
 ticket uuid primary key references app_private.support_tickets(id) on delete cascade,
 item uuid not null unique references public.order_items(id),
 units int not null check(units>0), remedy text not null check(remedy in ('replacement','refund')),
 state text not null default 'pending' check(state in ('pending','approved','declined','completed')),
 ceiling numeric(14,2) not null check(ceiling>=0), amount numeric(14,2),
 terms jsonb not null,revision uuid not null default gen_random_uuid(),
 decision text,decided_by uuid,decided_at timestamptz,completion text,completed_by uuid,completed_at timestamptz
);
create table app_private.care_actions(
 actor uuid not null,request uuid not null,action text not null,payload jsonb not null,result jsonb not null,
 created_at timestamptz not null default clock_timestamp(),primary key(actor,request)
);
create index care_action_time on app_private.care_actions(created_at desc);
alter table app_private.care_rules enable row level security;
alter table app_private.freshness_cases enable row level security;
alter table app_private.care_actions enable row level security;
revoke all on app_private.care_rules,app_private.freshness_cases,app_private.care_actions from public,anon,authenticated;

-- Keep packing separate from the original invoice, and credit amounts separate from the driver's list.
create table public.visit_packing(
 item_id uuid primary key references public.order_items(id) on delete cascade,
 quantity int not null check(quantity>=0),revision uuid not null default gen_random_uuid(),updated_at timestamptz not null default clock_timestamp()
);
create table public.visit_credits(
 item_id uuid primary key references public.visit_packing(item_id) on delete cascade,
 amount numeric(14,2) not null check(amount>=0)
);
alter table public.visit_packing enable row level security;
alter table public.visit_credits enable row level security;
revoke all on public.visit_packing,public.visit_credits from public,anon,authenticated;
grant select on public.visit_packing,public.visit_credits to authenticated;
create policy packing_reader on public.visit_packing for select to authenticated using(
 exists(select from public.order_items i join public.orders o on o.id=i.order_id where i.id=item_id
 and (o.user_id=(select auth.uid()) or (select app_private.has_role('owner'))
 or (o.driver_id=(select auth.uid()) and (select app_private.has_role('delivery')) and not app_private.route_skipped(o.id)))));
create policy credit_reader on public.visit_credits for select to authenticated using(
 (select app_private.has_role('owner')) or exists(select from public.order_items i join public.orders o on o.id=i.order_id
 where i.id=item_id and o.user_id=(select auth.uid())));
create view public.packing_items with(security_invoker=true) as
 select i.id,i.order_id,i.variant_id,i.product_name,i.size,i.unit_price,i.quantity billed_quantity,
 coalesce(v.quantity,i.quantity) quantity,i.line_total,i.combo_id,i.combo_units,i.combo_price,v.revision packing_revision
 from public.order_items i left join public.visit_packing v on v.item_id=i.id;
revoke all on public.packing_items from public,anon,authenticated;
grant select on public.packing_items to authenticated;

-- Skipped or missed visits already earn their full share through plan_progress.
-- Only a successful delivery can earn partial credit for an omitted pack.
create or replace view public.plan_balances with(security_invoker=true) as
 select user_id,sum(available_credit) available_credit,sum(available_reward) available_reward from (
  select user_id,earned_credit-case when status='ended' then 0 else applied_credit end available_credit,
   case when payment_status='verified' then reward_on_verification else 0 end-
    case when status='ended' then 0 else reward_used end available_reward from public.plan_progress
  union all select user_id,0::numeric,credit_amount from public.reward_awards where kind='credit'
  union all select o.user_id,c.amount,0::numeric from public.visit_credits c
   join public.order_items i on i.id=c.item_id join public.orders o on o.id=i.order_id
   where o.status='delivered' and o.payment_status='verified' and not app_private.route_skipped(o.id)
 ) ledger group by user_id;
create or replace view public.bottle_register with (security_invoker=true) as
 select o.id order_id,o.user_id,o.delivery_date,o.bottle_rate_paise,
 p.packs,m.issued,m.returned,m.refunded
 from public.orders o cross join lateral (
  select coalesce(sum(i.quantity),0) packs from public.packing_items i where i.order_id=o.id
   and lower(btrim(i.product_name)) in ('cow milk','buffalo milk')
 ) p cross join lateral (
  select coalesce(sum(units) filter(where action='issue'),0) issued,
   coalesce(sum(units) filter(where action='return'),0) returned,
   coalesce(sum(units) filter(where action='refund'),0) refunded
   from public.bottle_movements where order_id=o.id
 ) m
 where o.status='delivered' and o.bottle_rate_paise is not null and p.packs>0
 and (o.user_id=(select auth.uid()) or (select app_private.has_role('owner')));

-- Use packed units for consumption, repeat suggestions and production forecasts only.
do $care$
declare fn regprocedure;source text;
begin
 foreach fn in array array[to_regprocedure('app_private.farm_demand(date)'),to_regprocedure('app_private.grocery_suggestions()'),
    to_regprocedure('app_private.purchased_products(uuid)')] loop
  if fn is null then continue;end if;
  source:=pg_get_functiondef(fn);
  if position('join public.order_items i on i.order_id=o.id' in source)=0 then raise exception 'Check packing dependency %',fn;end if;
  execute replace(source,'join public.order_items i on i.order_id=o.id','join public.packing_items i on i.order_id=o.id and i.quantity>0');
 end loop;
end $care$;

-- Allocate a visit's net product value to its lines by running rounded shares.
-- Exclude fees, gifts, reward discounts and donations. Reuse the vacation rounding rule.
create function app_private.care_value(line_id uuid,units int) returns numeric language sql stable security invoker set search_path='' as $$
 with item as (
  select o.id,i.quantity,i.unit_price,
    case when o.subscription_id is null then greatest(0,o.total_amount-coalesce(o.delivery_fee,0)-coalesce(o.handling_fee,0)
      -coalesce(o.surge_fee,0)-coalesce(o.donation_amount,0))
    else round((s.price+s.applied_credit)*(((o.plan_day-1)/s.interval_days)+1)/s.deliveries,2)
      -round((s.price+s.applied_credit)*((o.plan_day-1)/s.interval_days)/s.deliveries,2) end paid
  from public.order_items i join public.orders o on o.id=i.order_id left join public.subscriptions s on o.subscription_id=s.id
  where i.id=line_id
 ), basis as (
  select x.paid,x.unit_price,coalesce(sum(i.unit_price*i.quantity) filter(where i.id<line_id),0) base,
    sum(i.unit_price*i.quantity) gross
  from item x join public.order_items i on i.order_id=x.id group by x.paid,x.unit_price
 )
 select case when gross>0 then round(paid*(base+units*unit_price)/gross,2)-round(paid*base/gross,2) else 0 end from basis
$$;
create function app_private.care_policy() returns jsonb language sql stable security definer set search_path='' as $$
 select case when c.published then jsonb_build_object('en',c.policy_en,'te',c.policy_te,'hours',c.hours,
  'refunds',c.refunds and s.complaints_enabled,'replacements',c.replacements and s.complaints_enabled)
 else '{}'::jsonb end from app_private.care_rules c join public.settings s on s.id=c.id
$$;
create function public.care_policy() returns jsonb language sql stable security invoker set search_path='' as $$
 select app_private.care_policy()
$$;
revoke all on function app_private.care_policy(),public.care_policy() from public,anon,authenticated;
grant execute on function app_private.care_policy(),public.care_policy() to anon,authenticated;

create function app_private.care_board(actor uuid,boss boolean) returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare c app_private.care_rules;s public.settings;local_time timestamp:=now() at time zone 'Asia/Kolkata';tomorrow date:=local_time::date+1;
 board jsonb; cases jsonb; options jsonb; enabled boolean;
begin
 select * into strict c from app_private.care_rules where id=1;
 select * into strict s from public.settings where id=1;
 select coalesce(jsonb_agg(row_data order by row_data.created_at desc),'[]') into cases from (
  select f.ticket,t.ref,t.order_id,t.created_at,t.subject,f.remedy,f.units,f.state,f.amount,f.ceiling,f.revision,f.decision,
    f.completion,f.decided_at,f.completed_at,f.terms,i.product_name,i.size,o.delivery_date,
    (select m.body from app_private.support_messages m where m.ticket_id=t.id order by m.id limit 1) issue
   from app_private.freshness_cases f join app_private.support_tickets t on t.id=f.ticket
   join public.order_items i on i.id=f.item join public.orders o on o.id=t.order_id
   where boss or t.user_id=actor
 ) row_data;
 board:=jsonb_build_object('role',case when boss then 'owner' else 'customer' end,'cases',cases,
  'revision',c.revision,'complaints',s.complaints_enabled,'policy',app_private.care_policy(),'tomorrow',tomorrow,
  'cutoff',to_char(c.cutoff,'HH24'),'quantities',c.quantities,'extras',c.extras);
 if boss then
  return board||jsonb_build_object('rules',to_jsonb(c),'activity',(
   select coalesce(jsonb_agg(x order by x.created_at desc),'[]') from (
    select a.created_at,a.action,a.result from app_private.care_actions a where a.action in ('pack','extra') order by a.created_at desc limit 100
   ) x));
 end if;
 if c.published and (c.refunds or c.replacements) and s.complaints_enabled then
  select coalesce(jsonb_agg(x order by x.delivered_at desc),'[]') into options from (
    select i.id,i.quantity,i.product_name,i.size,o.id order_id,o.delivered_at,
     o.delivered_at+make_interval(hours=>c.hours) expires
    from public.orders o join public.packing_items i on i.order_id=o.id
    where o.user_id=actor and o.status='delivered' and (o.payment_status in ('verified','paid_cash') or (o.payment_status='cash_due' and o.cash_collected=o.total_amount))
     and o.delivered_at<=now() and o.delivered_at+make_interval(hours=>c.hours)>now() and i.quantity>0
     and not exists(select from app_private.freshness_cases f where f.item=i.id)
  ) x;
 end if;
 enabled:=s.ordering_open and local_time::time<c.cutoff;
 board:=board||jsonb_build_object('eligible',coalesce(options,'[]'),'before_cutoff',local_time::time<c.cutoff,'open',s.ordering_open);
 if c.quantities or c.extras then
  select coalesce(jsonb_agg(x),'[]') into options from (
    select o.id,o.delivery_slot,o.plan_day,su.plan,
      (select jsonb_agg(jsonb_build_object('id',i.id,'name',i.product_name,'size',i.size,'variant',i.variant_id,
       'quantity',i.quantity,'paid',i.billed_quantity,'revision',i.packing_revision,'credit',coalesce(k.amount,0)) order by i.product_name,i.size)
       from public.packing_items i left join public.visit_credits k on k.item_id=i.id where i.order_id=o.id) packs
    from public.orders o join public.subscriptions su on su.id=o.subscription_id
    where o.user_id=actor and su.user_id=actor and o.delivery_date=tomorrow and o.status in ('payment_verified','assigned')
    and o.payment_status='verified' and su.payment_status='verified' and su.status='active' and tomorrow between su.start_date and su.end_date
    and not app_private.route_skipped(o.id)
  ) x;
  board:=board||jsonb_build_object('visits',options);
 end if;
 if enabled and c.extras and s.one_time_requests_enabled and jsonb_array_length(coalesce(options,'[]'))>0 then
  board:=board||jsonb_build_object('products',(
   select coalesce(jsonb_agg(jsonb_build_object('id',v.id,'name',p.name_en,'te',p.name_te,'size',v.size,'price',v.price) order by p.name_en,v.size),'[]')
    from public.variants v join public.products p on p.id=v.product_id where app_private.pack_ready(v.id)),
   'methods',(select jsonb_build_object('bank_transfer',bank_enabled,'manual_upi',upi_enabled,'cash',cod_enabled) from public.direct_payment_settings where id=1),
   'slots',(select coalesce(jsonb_agg(label order by starts),'[]') from app_private.one_time_slots(s.delivery_slots,s.delivery_slot_minutes)));
 end if;
 return board||jsonb_build_object('history',(
  select coalesce(jsonb_agg(x order by x.created_at desc),'[]') from (
   select a.created_at,a.action,a.result from app_private.care_actions a
   where a.actor=care_board.actor and a.action in ('pack','extra') order by a.created_at desc limit 40
  ) x));
end $$;

-- The linked conversation stays open until a decision or confirmed fulfilment.
create function app_private.care_guard_ticket() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.state='resolved' and exists(select from app_private.freshness_cases where ticket=new.id and state in ('pending','approved'))
 then raise exception 'Finish the freshness request in Customer care before resolving the conversation';end if;
 return new;
end $$;
create trigger guard_freshness before update of state on app_private.support_tickets for each row execute function app_private.care_guard_ticket();

create function app_private.freshness_change(actor uuid,boss boolean,op text,d jsonb,c app_private.care_rules)
 returns jsonb language plpgsql security invoker set search_path='' as $$
declare f app_private.freshness_cases;t app_private.support_tickets;i public.packing_items;o public.orders;
 n int;val numeric;kind text:=d->>'remedy';msg text:=btrim(d->>'note');address uuid;pack record;outcome text;
begin
 if msg is null or length(msg) not between 3 and 1000 then raise exception 'Write a note of 3 to 1000 characters';end if;
 if op='claim' then
  if boss or not c.published or c.revision is distinct from (d->>'revision')::uuid
    or not coalesce((kind='refund' and c.refunds) or (kind='replacement' and c.replacements),false)
    then raise exception 'Check the current freshness policy';end if;
  select * into i from public.packing_items where id=(d->>'item')::uuid;
  select * into o from public.orders where id=i.order_id and user_id=actor and status='delivered'
   and (payment_status in ('verified','paid_cash') or (payment_status='cash_due' and cash_collected=total_amount)) and delivered_at<=clock_timestamp()
   and delivered_at+make_interval(hours=>c.hours)>clock_timestamp() for update;
  if not found then raise exception 'Choose your delivered item within the policy window';end if;
  n:=(d->>'units')::int;
  if n is null or n not between 1 and i.quantity then raise exception 'Check the affected quantity';end if;
  if exists(select from app_private.freshness_cases where item=i.id) then raise exception 'Use your existing request for this item';end if;
  val:=app_private.care_value(i.id,n);
  if kind='refund' and coalesce(val,0)<=0 then raise exception 'No refundable product value. Contact support';end if;
  address:=app_private.support_post(false,null,null,'new',msg,jsonb_build_object('kind','complaint','topic','quality',
    'subject',left('Freshness · '||kind||' · '||i.product_name,100),'order_id',o.id),gen_random_uuid());
  insert into app_private.freshness_cases(ticket,item,remedy,units,ceiling,terms)
   values(address,i.id,kind,n,val,app_private.care_policy());
  return jsonb_build_object('ticket',address);
 end if;
 if not boss then raise exception 'Owner access required';end if;
 select * into f from app_private.freshness_cases where ticket=(d->>'ticket')::uuid for update;
 if not found or f.revision is distinct from (d->>'revision')::uuid then raise exception 'Request changed. Refresh customer care';end if;
 select * into strict t from app_private.support_tickets where id=f.ticket for update;
 if op in ('approve','decline') and f.state='pending' then
  if op='approve' and f.remedy='refund' then
   val:=(d->>'amount')::numeric;
   if val is null or val<=0 or val>f.ceiling or val<>round(val,2) then raise exception 'Check the approved refund amount';end if;
  end if;
  outcome:=case when op='approve' then 'approved' else 'declined' end;
  update app_private.freshness_cases set state=outcome,decision=msg,decided_by=actor,decided_at=clock_timestamp(),
    amount=val,revision=gen_random_uuid() where ticket=f.ticket;
 elsif op='complete' and f.state='approved' and d->'confirmed'='true'::jsonb then
  if f.remedy='refund' and exists(select from public.orders where id=t.order_id and payment_status='cash_due') then
   raise exception 'Confirm the cash handover before recording a refund';end if;
  if f.remedy='replacement' then
   select inv.variant_id,inv.remaining into pack from public.pack_inventory inv join public.order_items x on x.variant_id=inv.variant_id
    where x.id=f.item for update of inv;
   if not found or pack.remaining<f.units then raise exception 'Check replacement stock before recording fulfilment';end if;
   update public.pack_inventory set remaining=remaining-f.units,revision=gen_random_uuid() where variant_id=pack.variant_id and remaining is not null;
  end if;
  outcome:='completed';val:=f.amount;
  update app_private.freshness_cases set state=outcome,completion=msg,completed_by=actor,
    completed_at=clock_timestamp(),revision=gen_random_uuid() where ticket=f.ticket;
 else raise exception 'Check the decision and confirm actual fulfilment';end if;
 perform app_private.support_post(true,t.id,t.revision,case when outcome='approved' then 'progress' else 'resolved' end,
   initcap(f.remedy)||' '||outcome||coalesce(' · ₹'||val::text,'')||case when outcome='approved' then ' · pending fulfilment' else '' end||E'\n'||msg,
   '{}'::jsonb,gen_random_uuid());
 return jsonb_build_object('ticket',t.id,'state',outcome,'amount',val);
end $$;

-- A quote is recomputed under the same locks on confirmation. No supplied price or credit is trusted.
create function app_private.visit_change(actor uuid,op text,d jsonb,c app_private.care_rules)
 returns jsonb language plpgsql security invoker set search_path='' as $$
declare
 local_time timestamp;tomorrow date;o public.orders;sub public.subscriptions;s public.settings;i public.packing_items;
 vid uuid;requested int:=(d->>'quantity')::int;current_stock int;delta int;tracked boolean;
 val numeric;price numeric;fee numeric;handling numeric:=0;surge numeric:=0;title text;sz text;extra_id uuid;
 bill jsonb;line jsonb;extra boolean:=op in ('quote_extra','extra');slot text:=d->>'slot';method text:=d->>'method';
begin
 select * into strict s from public.settings where id=1 for share;
 if not s.ordering_open or c.revision is distinct from (d->>'revision')::uuid
  or (extra and (not c.extras or not s.one_time_requests_enabled)) or (not extra and not c.quantities)
  then raise exception 'Delivery changes are paused or settings changed. Refresh';end if;
 select * into o from public.orders where id=(d->>'visit')::uuid and user_id=actor and subscription_id is not null
   and payment_status='verified' and status in ('payment_verified','assigned') for update;
 select * into sub from public.subscriptions where id=o.subscription_id and user_id=actor and status='active' and payment_status='verified'
   and o.delivery_date between start_date and end_date for share;
 if not found or app_private.route_skipped(o.id) then raise exception 'Choose an open, paid visit on your own plan';end if;
 local_time:=clock_timestamp() at time zone 'Asia/Kolkata';tomorrow:=local_time::date+1;
 if o.delivery_date<>tomorrow or local_time::time>=c.cutoff then raise exception 'The deadline for tomorrow has passed or the date changed';end if;
 if requested is null or requested not between 0 and 1000 then raise exception 'Check the number of packs';end if;
 if not extra then
  select * into i from public.packing_items where id=(d->>'item')::uuid and order_id=o.id;
  if not found or i.packing_revision is distinct from (d->>'item_revision')::uuid then raise exception 'Pack changed. Refresh your visit';end if;
  if requested>i.billed_quantity or requested=i.quantity then raise exception 'Change the quantity within your prepaid amount. Order extra packs separately';end if;
  if requested=0 and not exists(select from public.packing_items l where l.order_id=o.id and l.id<>i.id and l.quantity>0)
   then raise exception 'Use the vacation pause to skip an entire delivery';end if;
  delta:=i.quantity-requested;
  select exists(select from public.stock_reservations h where h.order_id=sub.invoice_id and h.variant_id=i.variant_id and not h.released) into tracked;
  select remaining into current_stock from public.pack_inventory where variant_id=i.variant_id for update;
  if not found or (tracked and current_stock is null) or (delta<0 and (not app_private.pack_ready(i.variant_id) or
     (tracked and current_stock+delta<0))) then raise exception 'This pack cannot be restored with current stock';end if;
  val:=app_private.care_value(i.id,i.billed_quantity)-app_private.care_value(i.id,requested);
  if val is null or val<0 then raise exception 'Contact the farm to check plan pricing';end if;
  bill:=jsonb_build_object('visit',o.id,'date',tomorrow,'product',i.product_name,'size',i.size,'before',i.quantity,
    'quantity',requested,'credit',val,'item',i.id,'revision',i.packing_revision);
  if op='quote_pack' then return bill;end if;
  if d->'quote' is distinct from bill then raise exception 'Credit changed. Review the updated quantity and credit';end if;
  if tracked then
   update public.pack_inventory set remaining=remaining+delta,revision=gen_random_uuid() where variant_id=i.variant_id;
  end if;
  insert into public.visit_packing(item_id,quantity) values(i.id,requested) on conflict(item_id) do update
   set quantity=excluded.quantity,revision=gen_random_uuid(),updated_at=clock_timestamp();
  insert into public.visit_credits(item_id,amount) values(i.id,val) on conflict(item_id) do update set amount=excluded.amount;
 else
  vid:=(d->>'variant')::uuid;
  if requested=0 or not exists(select from app_private.one_time_slots(s.delivery_slots,s.delivery_slot_minutes) w where w.label=slot)
   then raise exception 'Choose a valid delivery slot and quantity';end if;
  if not exists(select from public.direct_payment_settings where id=1 and
   ((method='cash' and cod_enabled) or (method='manual_upi' and upi_enabled) or (method='bank_transfer' and bank_enabled)))
   then raise exception 'Choose an enabled payment method';end if;
  if not exists(select from public.profiles p where p.id=actor and p.address=o.delivery_address and p.pin_code=o.pin_code
      and p.area=o.area and p.maps_url is not distinct from o.maps_url) then raise exception 'Delivery address changed. Use a separate checkout';end if;
  select p.name_en,v.size,v.price,k.remaining into title,sz,price,current_stock
   from public.variants v join public.products p on p.id=v.product_id join public.pack_inventory k on k.variant_id=v.id
   where v.id=vid for update of k for share of p,v;
  if not found or not app_private.pack_ready(vid) or current_stock<requested then raise exception 'Insufficient stock or pack unavailable';end if;
  val:=price*requested;
  fee:=case when s.delivery_fee_enabled then s.delivery_fee else 0 end;
  if s.free_delivery_minimum is not null and val>=s.free_delivery_minimum and
    (s.free_delivery_from is null or tomorrow>=s.free_delivery_from) and (s.free_delivery_until is null or tomorrow<=s.free_delivery_until)
   then fee:=0;end if;
  if s.handling_enabled then handling:=s.handling_fee;end if;
  if s.surge_enabled and tomorrow between s.surge_from and s.surge_until then surge:=s.surge_fee;end if;
  if fee is null then raise exception 'Delivery charges are not configured';end if;
  bill:=jsonb_build_object('visit',o.id,'date',tomorrow,'slot',slot,'variant',vid,'product',title,'size',sz,'quantity',requested,
   'price',price,'delivery',fee,'handling',handling,'surge',surge,'total',val+fee+handling+surge,'method',method);
  if op='quote_extra' then return bill;end if;
  if d->'quote' is distinct from bill then raise exception 'Price or fees changed. Review the new bill';end if;
  line:=jsonb_build_object('variant_id',vid,'quantity',requested,'expected_unit_price',price,
   'expected_delivery_fee',fee,'expected_handling_fee',handling,'expected_surge_fee',surge);
  extra_id:=app_private.create_direct_order(gen_random_uuid(),jsonb_build_array(line),tomorrow,slot,method,
    'Extra packs for visit '||o.id::text,val+fee+handling+surge);
  bill:=bill||jsonb_build_object('order',extra_id);
 end if;
 -- Roll back if the cutoff was crossed while waiting on another stock transaction.
 if (clock_timestamp() at time zone 'Asia/Kolkata')>=local_time::date+c.cutoff then raise exception 'The deadline for tomorrow has passed';end if;
 return bill;
end $$;

create function app_private.care_desk(p_action text,p_data jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare boss boolean:=coalesce(app_private.has_role('owner'),false);actor_id uuid:=app_private.support_access(boss);
 c app_private.care_rules;prior app_private.care_actions;answer jsonb;request_id uuid;old_rules jsonb;
begin
 if p_action='board' then return app_private.care_board(actor_id,boss);end if;
 if p_action is null or p_action not in ('settings','claim','approve','decline','complete','quote_pack','quote_extra','pack','extra')
   or jsonb_typeof(p_data) is distinct from 'object' or length(p_data::text)>24000 then raise exception 'Invalid request';end if;
 if boss is distinct from (p_action in ('settings','approve','decline','complete')) then raise exception 'This account cannot perform that action';end if;
 perform 1 from public.profiles where id=actor_id for update;
 if not found then raise exception 'Complete your profile first';end if;
 if p_action not in ('quote_pack','quote_extra') then
  request_id:=(p_data->>'request')::uuid;
  if request_id is null then raise exception 'A request key is required';end if;
  select * into prior from app_private.care_actions where actor=actor_id and request=request_id;
  if found then
   if prior.action<>p_action or prior.payload<>p_data then raise exception 'Request changed. Refresh';end if;
   return prior.result;
  end if;
 end if;
 if p_action='settings' then
  select * into strict c from app_private.care_rules where id=1 for update;
  if c.revision is distinct from (p_data->>'revision')::uuid then raise exception 'Settings changed. Refresh';end if;
  if exists(select from unnest(array['published','refunds','replacements','quantities','extras']) k where jsonb_typeof(p_data->k) is distinct from 'boolean')
    or coalesce(p_data->>'cutoff','') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then raise exception 'Check settings and cutoff';end if;
  old_rules:=to_jsonb(c);
  update app_private.care_rules set revision=gen_random_uuid(),policy_en=btrim(p_data->>'policy_en'),policy_te=btrim(p_data->>'policy_te'),
   hours=(p_data->>'hours')::int,published=(p_data->>'published')::boolean,refunds=(p_data->>'refunds')::boolean,
   replacements=(p_data->>'replacements')::boolean,quantities=(p_data->>'quantities')::boolean,extras=(p_data->>'extras')::boolean,
   cutoff=(p_data->>'cutoff')::time where id=1 returning * into c;
  insert into public.owner_control_audit(actor_id,section,previous_state,new_state) values(actor_id,'store',old_rules,to_jsonb(c));
  answer:=jsonb_build_object('revision',c.revision);
 else
  select * into strict c from app_private.care_rules where id=1 for share;
  if p_action in ('claim','approve','decline','complete') then
   answer:=app_private.freshness_change(actor_id,boss,p_action,p_data,c);
  else answer:=app_private.visit_change(actor_id,p_action,p_data,c);
  end if;
 end if;
 if request_id is not null then
  insert into app_private.care_actions(actor,request,action,payload,result) values(actor_id,request_id,p_action,p_data,answer);
 end if;
 return answer;
end $$;
create function public.care_desk(p_action text,p_data jsonb) returns jsonb language sql security invoker set search_path='' as $$
 select app_private.care_desk(p_action,p_data)
$$;
revoke all on function app_private.care_value(uuid,int),app_private.care_guard_ticket(),app_private.care_board(uuid,boolean),
 app_private.visit_change(uuid,text,jsonb,app_private.care_rules),app_private.freshness_change(uuid,boolean,text,jsonb,app_private.care_rules),
 app_private.care_desk(text,jsonb),public.care_desk(text,jsonb) from public,anon,authenticated;
grant execute on function app_private.care_desk(text,jsonb),public.care_desk(text,jsonb) to authenticated;
