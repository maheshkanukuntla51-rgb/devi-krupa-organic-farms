-- Private receipt batches and physical counts. A receipt quantity is not a current on-hand count.
create table public.expiry_settings(
 id smallint primary key check(id=1),enabled boolean not null default false,
 qr_enabled boolean not null default false, production_enabled boolean not null default false,
 forecast_enabled boolean not null default false, packaging_enabled boolean not null default false,
 alert_days integer not null default 7 check(alert_days between 1 and 90),
 revision uuid not null default gen_random_uuid()
);
insert into public.expiry_settings(id) values(1);
create table public.expiry_batches(
 id uuid primary key default gen_random_uuid(),purchase_id uuid,position smallint,
 foreign key(purchase_id,position) references public.purchase_lines(purchase_id,position) match full,
 unique(purchase_id,position),
 source text not null,received_on date not null check(isfinite(received_on)),
 item text not null check(length(item) between 1 and 120),unit text not null check(length(unit) between 1 and 80),
 variant_id uuid references public.variants(id) on delete set null,
 batch text not null check(length(batch)<=80),
 expires_on date check(isfinite(expires_on) and expires_on>=received_on),
 quantity numeric(12,3) not null check(quantity>0 and quantity<=100000000),
 unit_price numeric(12,2) check(unit_price>=0),
 accounted numeric(12,3) not null default 0 check(accounted between 0 and quantity),
 revision uuid not null default gen_random_uuid(),created_at timestamptz not null default clock_timestamp()
);
create index expiry_date_index on public.expiry_batches(expires_on) where accounted<quantity;
create index expiry_batch_variant on public.expiry_batches(variant_id);
create unique index expiry_manual_identity on public.expiry_batches(lower(item),lower(unit),lower(batch),received_on)
 where purchase_id is null;
create table public.waste_log(
 id uuid primary key,batch_id uuid not null references public.expiry_batches(id),
 event_day date not null check(isfinite(event_day)),
 reason text not null check(reason in ('expired','spoiled','damaged','missing','other','supplier_return','customer_return','used')),
 quantity numeric(12,3) not null check(quantity>0),
 note text not null check(length(note)<=400),
 batch text not null,expires_on date,
 estimated_loss numeric(21,2) check(estimated_loss>=0),
 stock_taken integer not null check(stock_taken=0 or stock_taken=quantity),
 stock_before integer,stock_restored integer not null default 0 check(stock_restored=0 or stock_restored=stock_taken),
 recorded_by uuid not null references auth.users(id),recorded_at timestamptz not null default clock_timestamp(),
 void_reason text check(length(btrim(void_reason)) between 2 and 240),
 voided_by uuid references auth.users(id),voided_at timestamptz,
 check((voided_at is null)=(voided_by is null) and (voided_at is null)=(void_reason is null))
);
create index waste_batch on public.waste_log(batch_id);
create index waste_day on public.waste_log(event_day desc);
create index waste_recorded on public.waste_log(recorded_by);
create index waste_voided on public.waste_log(voided_by);

alter table public.expiry_settings enable row level security;
alter table public.expiry_batches enable row level security;
alter table public.waste_log enable row level security;
create policy owner_expiry_control on public.expiry_settings for select to authenticated using((select app_private.has_role('owner')));
create policy owner_expiry_batches on public.expiry_batches for select to authenticated using((select app_private.has_role('owner')));
create policy owner_waste_log on public.waste_log for select to authenticated using((select app_private.has_role('owner')));

create view public.expiry_overview with(security_invoker=true) as
 select b.*,b.quantity-b.accounted as left_qty,i.remaining as free_packs,i.revision as stock_revision,
 (now() at time zone 'Asia/Kolkata')::date as local_day,
 case when b.quantity=b.accounted then 'closed' when b.expires_on is null then 'undated'
  when b.expires_on<(now() at time zone 'Asia/Kolkata')::date then 'expired'
  when b.expires_on=(now() at time zone 'Asia/Kolkata')::date then 'today'
  when b.expires_on<=(now() at time zone 'Asia/Kolkata')::date+c.alert_days then 'soon' else 'later' end as state,
 (c.enabled and b.accounted<b.quantity and b.expires_on<=(now() at time zone 'Asia/Kolkata')::date+c.alert_days) as notify
 from public.expiry_batches b cross join public.expiry_settings c
 left join public.pack_inventory i on i.variant_id=b.variant_id
 left join public.purchase_receipts r on r.id=b.purchase_id
 where c.id=1 and (b.purchase_id is null or (r.id is not null and r.voided_at is null));
revoke all on public.expiry_settings,public.expiry_batches,public.waste_log,public.expiry_overview from public,anon,authenticated;
grant select on public.expiry_settings,public.expiry_batches,public.waste_log,public.expiry_overview to authenticated;

-- Capture new lines only while enabled. Enabling also imports any receipts from the pause.
create function app_private.collect_expiry_batches() returns void language sql security invoker set search_path='' as $$
 insert into public.expiry_batches(purchase_id,position,source,received_on,item,unit,variant_id,batch,expires_on,quantity,unit_price)
 select r.id,l.position,r.supplier_name||' · '||r.reference,r.purchased_on,l.item,l.unit,l.variant_id,l.batch,l.expires_on,l.quantity,l.unit_price
 from public.purchase_receipts r join public.purchase_lines l on l.purchase_id=r.id
 where r.voided_at is null
 on conflict(purchase_id,position) do nothing
$$;
create function app_private.watch_expiry_receipt() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if tg_op='INSERT' then
  if (select enabled or qr_enabled from public.expiry_settings where id=1 for share) then
   insert into public.expiry_batches(purchase_id,position,source,received_on,item,unit,variant_id,batch,expires_on,quantity,unit_price)
   select r.id,new.position,r.supplier_name||' · '||r.reference,r.purchased_on,new.item,new.unit,new.variant_id,new.batch,new.expires_on,new.quantity,new.unit_price
   from public.purchase_receipts r where r.id=new.purchase_id and r.voided_at is null;
  end if;
 else
  perform 1 from public.expiry_batches where purchase_id=old.id for update;
  if exists(select from public.expiry_batches b where b.purchase_id=old.id and (b.accounted>0 or exists(
    select from public.waste_log w where w.batch_id=b.id and w.stock_taken>w.stock_restored)))
  then raise exception 'Review linked wastage and stock movements before voiding this purchase';end if;
 end if;
 return new;
end $$;
revoke all on function app_private.collect_expiry_batches(),app_private.watch_expiry_receipt() from public,anon,authenticated;
create trigger expiry_purchase_added after insert on public.purchase_lines for each row execute function app_private.watch_expiry_receipt();
create trigger expiry_purchase_reversal before update of voided_at on public.purchase_receipts
 for each row when(new.voided_at is not null) execute function app_private.watch_expiry_receipt();

create function app_private.manage_wastage(p_action text,p_data jsonb)
 returns uuid language plpgsql security definer set search_path='' as $$
declare
 actor uuid:=auth.uid();today date:=(now() at time zone 'Asia/Kolkata')::date;
 ctrl public.expiry_settings;b public.expiry_batches;w public.waste_log;
 bid uuid;vid uuid;lot text;expiry date;received date;title text;pack text;
 qty numeric;price numeric;loss numeric;reason text;memo text;day date;
 units int:=0;before_qty int;after_state jsonb;prior jsonb:='{}';days int;
begin
 if actor is null or not coalesce(app_private.has_role('owner'),false) then raise exception 'Owner access required';end if;
 if p_action is null or p_action not in ('control','add','edit','record','void') or jsonb_typeof(p_data) is distinct from 'object'
 then raise exception 'Check the adjustment request';end if;
 if p_action='control' then
  select * into strict ctrl from public.expiry_settings where id=1 for update;
  if ctrl.revision is distinct from (p_data->>'revision')::uuid then raise exception 'Settings changed. Refresh';end if;
  if jsonb_typeof(p_data->'enabled') is distinct from 'boolean' or coalesce(p_data->>'alert_days','') !~ '^[0-9]{1,2}$'
  then raise exception 'Check alert days';end if;
  days:=(p_data->>'alert_days')::int;
  update public.expiry_settings set enabled=(p_data->>'enabled')::boolean,alert_days=days,revision=gen_random_uuid() where id=1;
  if not ctrl.enabled and (p_data->>'enabled')::boolean then perform app_private.collect_expiry_batches();end if;
  insert into public.owner_control_audit(actor_id,section,previous_state,new_state)
   values(actor,'store',jsonb_build_object('expiry_enabled',ctrl.enabled,'expiry_days',ctrl.alert_days),
    jsonb_build_object('expiry_enabled',p_data->'enabled','expiry_days',days));
  return ctrl.revision;
 end if;
 select * into strict ctrl from public.expiry_settings where id=1 for share;
 if (not ctrl.enabled and not (ctrl.qr_enabled and p_action in ('add','edit'))) or ctrl.revision is distinct from (p_data->>'revision')::uuid then raise exception 'Expiry tracking paused or changed. Refresh';end if;
 bid:=(p_data->>'batch_id')::uuid;
 if bid is null then raise exception 'Choose batch';end if;
 if p_action<>'add' then
  -- Acquire receipt first, matching the purchase reversal lock order.
  select * into b from public.expiry_batches where id=bid;
  if b.purchase_id is not null then
   perform 1 from public.purchase_receipts where id=b.purchase_id and voided_at is null for share;
   if not found then raise exception 'Purchase changed. Refresh';end if;
  end if;
  select * into b from public.expiry_batches where id=bid for update;
  if not found or b.revision is distinct from (p_data->>'batch_revision')::uuid then raise exception 'Batch changed. Refresh';end if;
 end if;
 if p_action in ('record','add') then
  if coalesce(p_data->>'quantity','') !~ '^[0-9]{1,9}([.][0-9]{1,3})?$' then raise exception 'Check quantity';end if;
  qty:=(p_data->>'quantity')::numeric;
  if qty<=0 or qty>100000000 then raise exception 'Check quantity';end if;
 end if;
 after_state:=jsonb_build_object('expiry_action',p_action,'expiry_record',bid);
 if p_action in ('add','edit') then
  lot:=btrim(coalesce(p_data->>'batch',''));expiry:=nullif(p_data->>'expires_on','')::date;
  if length(lot)>80 or (lot='' and (p_action='add' or b.purchase_id is null or expiry is null)) then raise exception 'Enter a batch label';end if;
  if p_action='add' then
   received:=(p_data->>'received_on')::date;
   if received is null or not isfinite(received) or received>today then raise exception 'Check date';end if;
   vid:=nullif(p_data->>'variant_id','')::uuid;
   title:=btrim(p_data->>'item');pack:=btrim(p_data->>'unit');
   if vid is not null then
    select p.name_en,v.size into title,pack from public.variants v join public.products p on p.id=v.product_id
     join public.pack_inventory i on i.variant_id=v.id where v.id=vid and i.remaining is not null;
    if not found or qty<>trunc(qty) then raise exception 'Choose whole packs for tracked stock';end if;
   end if;
   if nullif(p_data->>'unit_price','') is not null then
    if p_data->>'unit_price' !~ '^[0-9]{1,10}([.][0-9]{1,2})?$' then raise exception 'Check cost';end if;
    price:=(p_data->>'unit_price')::numeric;
   end if;
   insert into public.expiry_batches(id,source,received_on,item,unit,variant_id,batch,expires_on,quantity,unit_price)
    values(bid,'Farm',received,title,pack,vid,lot,expiry,qty,price);
  else
   prior:=jsonb_build_object('expiry_date',b.expires_on,'expiry_label',b.batch);
   after_state:=after_state||jsonb_build_object('expiry_date',expiry,'expiry_label',lot);
   update public.expiry_batches set batch=lot,expires_on=expiry where id=bid;
  end if;
 elsif p_action='record' then
  reason:=p_data->>'reason';memo:=btrim(coalesce(p_data->>'note',''));day:=(p_data->>'event_day')::date;
  if day is null or not isfinite(day) or day<b.received_on or day>today then raise exception 'Check date';end if;
  if reason='expired' and (b.expires_on is null or day<b.expires_on) then raise exception 'Expiry date has not been reached';end if;
  if reason='other' and memo='' then raise exception 'Enter a reason';end if;
  if qty>b.quantity-b.accounted then raise exception 'Quantity exceeds unaccounted units';end if;
  if b.variant_id is not null and qty<>trunc(qty) then raise exception 'Choose whole packs for tracked stock';end if;
  if jsonb_typeof(p_data->'deduct') is distinct from 'boolean' then raise exception 'Choose stock action';end if;
  if p_data->'counted' is distinct from 'true'::jsonb then raise exception 'Confirm physical reconciliation';end if;
  if (p_data->>'deduct')::boolean then
   if (p_data->>'variant_id')::uuid is distinct from b.variant_id then raise exception 'Pack changed. Refresh';end if;
   if b.variant_id is null or reason in ('used','customer_return') then raise exception 'Stock deduction not available';end if;
   units:=qty::int;
   update public.pack_inventory set remaining=remaining-units,revision=gen_random_uuid()
    where variant_id=b.variant_id and remaining>=units and revision=(p_data->>'stock_revision')::uuid returning remaining+units into before_qty;
   if not found then raise exception 'Free stock changed or insufficient. Refresh';end if;
  end if;
  if reason not in ('used','supplier_return') then loss:=round(qty*b.unit_price,2);end if;
  insert into public.waste_log(id,batch_id,event_day,reason,quantity,note,batch,expires_on,estimated_loss,stock_taken,stock_before,recorded_by)
   values((p_data->>'id')::uuid,bid,day,reason,qty,memo,b.batch,b.expires_on,loss,units,before_qty,actor);
  update public.expiry_batches set accounted=accounted+qty where id=bid;
 else
  memo:=btrim(p_data->>'reason');
  if memo is null or length(memo) not between 2 and 240 then raise exception 'Enter a correction reason';end if;
  select * into w from public.waste_log where id=(p_data->>'id')::uuid and batch_id=bid and voided_at is null for update;
  if not found then raise exception 'Already corrected. Refresh';end if;
  if jsonb_typeof(p_data->'restore') is distinct from 'boolean' then raise exception 'Choose stock action';end if;
  if (p_data->>'restore')::boolean then
   if (p_data->>'variant_id')::uuid is distinct from b.variant_id or p_data->'counted' is distinct from 'true'::jsonb or
     w.stock_taken=0 or b.expires_on is null or w.expires_on is null or b.expires_on<=today or w.expires_on<=today or w.reason='expired'
   then raise exception 'Cannot restore expired or unverified packs';end if;
   units:=w.stock_taken;
   update public.pack_inventory set remaining=remaining+units,revision=gen_random_uuid()
    where variant_id=b.variant_id and remaining<=100000000-units and revision=(p_data->>'stock_revision')::uuid;
   if not found then raise exception 'Free stock changed. Refresh';end if;
  end if;
  update public.waste_log set void_reason=memo,voided_at=now(),voided_by=actor,stock_restored=units where id=w.id;
  update public.expiry_batches set accounted=accounted-w.quantity where id=bid;
 end if;
 update public.expiry_batches set revision=gen_random_uuid() where id=bid;
 insert into public.owner_control_audit(actor_id,section,previous_state,new_state) values(actor,'store',prior,after_state);
 return bid;
end $$;
create function public.manage_wastage(p_action text,p_data jsonb) returns uuid language sql security invoker set search_path='' as $$
 select app_private.manage_wastage(p_action,p_data)
$$;
revoke all on function app_private.manage_wastage(text,jsonb),public.manage_wastage(text,jsonb) from public,anon,authenticated;
grant execute on function app_private.manage_wastage(text,jsonb),public.manage_wastage(text,jsonb) to authenticated;
