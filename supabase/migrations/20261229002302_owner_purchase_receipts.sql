-- An itemised purchase is a receipt, never a second supplier debt.
create table public.purchase_settings(
 id smallint primary key check(id=1),
 enabled boolean not null default false,
 revision uuid not null default gen_random_uuid()
);
insert into public.purchase_settings(id) values(1);
create table public.purchase_receipts(
 id uuid primary key,
 supplier_id uuid not null references public.suppliers(id),
 supplier_name text not null,
 bill_id uuid not null references public.supplier_entries(id),
 created_bill boolean not null,
 cost_id uuid unique references public.business_entries(id),
 reference text not null,
 purchased_on date not null,
 amount numeric(12,2) not null check(amount>0),
 charges numeric(12,2) not null check(charges>=0),
 discount numeric(12,2) not null check(discount>=0),
 notes text not null check(length(notes)<=400),
 recorded_at timestamptz not null default clock_timestamp(),
 recorded_by uuid not null references auth.users(id),
 voided_at timestamptz,
 voided_by uuid references auth.users(id),
 void_reason text check(length(btrim(void_reason)) between 2 and 240),
 check((voided_at is null)=(voided_by is null) and (voided_at is null)=(void_reason is null))
);
create unique index purchase_once_per_bill on public.purchase_receipts(bill_id) where voided_at is null;
create index purchase_bill_history on public.purchase_receipts(bill_id);
create index purchase_date on public.purchase_receipts(purchased_on desc);
create index purchase_by_supplier on public.purchase_receipts(supplier_id,purchased_on desc);
create index purchase_recorded_by on public.purchase_receipts(recorded_by);
create index purchase_voided_by on public.purchase_receipts(voided_by);
create table public.purchase_lines(
 purchase_id uuid not null references public.purchase_receipts(id),
 position smallint not null check(position between 1 and 100),
 product_id uuid references public.products(id) on delete set null,
 variant_id uuid references public.variants(id) on delete set null,
 item text not null check(length(item) between 1 and 120),
 unit text not null check(length(unit) between 1 and 80),
 quantity numeric(12,3) not null check(quantity>0 and quantity<=100000000),
 unit_price numeric(12,2) not null check(unit_price>0),
 amount numeric(12,2) generated always as (round(quantity*unit_price,2)) stored check(amount>0),
 stock_added integer not null check(stock_added=0 or stock_added=quantity),
 batch text not null check(length(batch)<=80),
 expires_on date,
 primary key(purchase_id,position)
);
create index purchase_line_product on public.purchase_lines(product_id);
create index purchase_line_variant on public.purchase_lines(variant_id);
alter table public.purchase_settings enable row level security;
alter table public.purchase_receipts enable row level security;
alter table public.purchase_lines enable row level security;
create policy owner_purchase_control on public.purchase_settings for select to authenticated using((select app_private.has_role('owner')));
create policy owner_purchase_history on public.purchase_receipts for select to authenticated using((select app_private.has_role('owner')));
create policy owner_purchase_items on public.purchase_lines for select to authenticated using((select app_private.has_role('owner')));
revoke all on public.purchase_settings,public.purchase_receipts,public.purchase_lines from public,anon,authenticated;
grant select on public.purchase_settings,public.purchase_receipts,public.purchase_lines to authenticated;

-- A linked cost or bill can only be reversed as part of the whole purchase.
create function app_private.check_purchase_link() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if exists(select from public.purchase_receipts r where r.voided_at is null and
   ((tg_table_name='supplier_entries' and r.bill_id=old.id) or (tg_table_name='business_entries' and r.cost_id=old.id)))
 then raise exception 'Correct this linked entry in Purchases';end if;
 return new;
end $$;
revoke all on function app_private.check_purchase_link() from public,anon,authenticated;
create trigger protect_purchase_bill before update of voided_at on public.supplier_entries
 for each row when (new.voided_at is not null and old.kind='bill') execute function app_private.check_purchase_link();
create trigger protect_purchase_cost before update of voided_at on public.business_entries
 for each row when (new.voided_at is not null and old.category='goods') execute function app_private.check_purchase_link();

create function app_private.manage_purchase(p_action text,p_data jsonb)
 returns uuid language plpgsql security definer set search_path='' as $$
declare
 actor uuid:=auth.uid(); today date:=(now() at time zone 'Asia/Kolkata')::date;
 control public.purchase_settings; vendor public.suppliers; receipt public.purchase_receipts; bill public.supplier_entries;
 part jsonb; lines jsonb:='[]'; pos integer:=0; total numeric:=0; qty numeric; price numeric;
 pid uuid; vid uuid; title text; pack text; lot text; expiry date; additional int; movement record;
 reason text; cost uuid; add_cost boolean; new_bill boolean; ref text; day date; fees numeric; less numeric;
 sid uuid; rid uuid; bid uuid;
begin
 if actor is null or not coalesce(app_private.has_role('owner'),false) then raise exception 'Owner access required';end if;
 if p_action is null or p_action not in ('toggle','receive','void') or jsonb_typeof(p_data) is distinct from 'object'
 then raise exception 'Check purchase request';end if;
 if p_action='toggle' then
  select * into strict control from public.purchase_settings where id=1 for update;
  if control.revision is distinct from (p_data->>'revision')::uuid or jsonb_typeof(p_data->'enabled') is distinct from 'boolean'
  then raise exception 'Settings changed. Refresh purchases';end if;
  update public.purchase_settings set enabled=(p_data->>'enabled')::boolean,revision=gen_random_uuid() where id=1;
  insert into public.owner_control_audit(actor_id,section,previous_state,new_state)
   values(actor,'store',jsonb_build_object('purchases_enabled',control.enabled),jsonb_build_object('purchases_enabled',p_data->'enabled'));
  return control.revision;
 end if;
 select * into strict control from public.purchase_settings where id=1 for share;
 if not control.enabled or control.revision is distinct from (p_data->>'revision')::uuid then raise exception 'Purchases paused or changed. Refresh purchases';end if;
 perform 1 from public.supplier_settings where id=1 and enabled for share;
 if not found then raise exception 'Enable suppliers before changing purchases';end if;
 sid:=(p_data->>'supplier_id')::uuid; rid:=(p_data->>'id')::uuid;
 select * into vendor from public.suppliers where id=sid for update;
 if not found or rid is null or vendor.revision is distinct from (p_data->>'supplier_revision')::uuid
 then raise exception 'Supplier or balance changed. Refresh purchases';end if;
 if p_action='void' then
  reason:=btrim(p_data->>'reason');
  if reason is null or length(reason) not between 2 and 240 then raise exception 'Enter a correction reason';end if;
  select * into receipt from public.purchase_receipts where id=rid and supplier_id=sid and voided_at is null for update;
  if not found then raise exception 'Purchase already changed. Refresh purchases';end if;
  update public.purchase_receipts set voided_at=now(),voided_by=actor,void_reason=reason where id=rid;
  if receipt.created_bill then
   perform app_private.manage_supplier('void',jsonb_build_object('id',sid,'revision',vendor.revision,'entry_id',receipt.bill_id,'reason',reason));
  end if;
  if receipt.cost_id is not null then
   perform app_private.book_entry(receipt.cost_id,null,null,null,null,null,true);
  end if;
  -- Do not take committed packs from an existing customer order.
  for movement in select variant_id,sum(stock_added)::integer as units from public.purchase_lines
   where purchase_id=rid and stock_added>0 group by variant_id order by variant_id loop
   update public.pack_inventory set remaining=remaining-movement.units,revision=gen_random_uuid()
    where variant_id=movement.variant_id and remaining>=movement.units;
   if not found then raise exception 'Not enough free stock to reverse this purchase';end if;
  end loop;
 else
  if not vendor.active then raise exception 'Reactivate supplier before receiving';end if;
  bid:=nullif(p_data->>'bill_id','')::uuid; new_bill:=bid is null;
  if jsonb_typeof(p_data->'post_cost') is distinct from 'boolean' then raise exception 'Choose reporting option';end if;
  add_cost:=(p_data->>'post_cost')::boolean;
  if new_bill then
   ref:=btrim(p_data->>'reference'); day:=(p_data->>'purchased_on')::date;
   if ref is null or length(ref) not between 1 and 100 then raise exception 'Enter bill reference';end if;
  else
   select * into bill from public.supplier_entries where id=bid and supplier_id=sid and kind='bill' and voided_at is null for update;
   if not found then raise exception 'Choose a valid supplier bill';end if;
   if exists(select from public.purchase_receipts where bill_id=bid and voided_at is null)
   then raise exception 'Bill already linked to a purchase';end if;
   ref:=bill.reference;day:=bill.entry_date;
  end if;
  if day is null or not isfinite(day) or day>today then raise exception 'Check purchase date';end if;
  if coalesce(p_data->>'charges','') !~ '^[0-9]{1,10}([.][0-9]{1,2})?$' or coalesce(p_data->>'discount','') !~ '^[0-9]{1,10}([.][0-9]{1,2})?$'
   then raise exception 'Check charges and discount';end if;
  fees:=(p_data->>'charges')::numeric; less:=(p_data->>'discount')::numeric;
  if jsonb_typeof(p_data->'lines') is distinct from 'array' or jsonb_array_length(p_data->'lines') not between 1 and 100
   then raise exception 'Enter 1 to 100 items';end if;
  for part in select value from jsonb_array_elements(p_data->'lines') loop
   if coalesce(part->>'quantity','') !~ '^[0-9]{1,9}([.][0-9]{1,3})?$' or coalesce(part->>'unit_price','') !~ '^[0-9]{1,10}([.][0-9]{1,2})?$'
    then raise exception 'Check quantity and buying price';end if;
   qty:=(part->>'quantity')::numeric;price:=(part->>'unit_price')::numeric;
   if qty<=0 or qty>100000000 or price<=0 or round(qty*price,2)<=0 then raise exception 'Check quantity and buying price';end if;
   pid:=nullif(part->>'product_id','')::uuid;vid:=nullif(part->>'variant_id','')::uuid;
   pack:=btrim(part->>'unit');title:=btrim(part->>'item');additional:=0;
   lot:=btrim(coalesce(part->>'batch',''));expiry:=nullif(part->>'expires_on','')::date;
   if expiry is not null and (not isfinite(expiry) or expiry<day) then raise exception 'Check expiry date';end if;
   if pid is not null then
    select name_en into title from public.products where id=pid;
    if not found then raise exception 'Choose current product';end if;
   end if;
   if vid is not null then
    select size into pack from public.variants where id=vid and product_id=pid;
    if not found or pack is distinct from btrim(part->>'unit') or qty<>trunc(qty) then raise exception 'Stock requires matching whole packs';end if;
    if expiry<today then raise exception 'Expired items cannot be added to stock';end if;
    additional:=qty::int;
   end if;
   if title is null or pack is null or length(title) not between 1 and 120 or length(pack) not between 1 and 80
    then raise exception 'Enter an item and unit';end if;
   pos:=pos+1;
   lines:=lines||jsonb_build_array(jsonb_build_object('position',pos,'product_id',pid,'variant_id',vid,'item',title,'unit',pack,
    'quantity',qty,'unit_price',price,'stock_added',additional,'batch',lot,'expires_on',expiry));
   total:=total+round(qty*price,2);
  end loop;
  if less>total then raise exception 'Discount exceeds the item subtotal';end if;
  total:=total+fees-less;
  if total<=0 or total>9999999999.99 or total is distinct from (p_data->>'amount')::numeric then raise exception 'Check purchase total';end if;
  if new_bill then
   perform app_private.manage_supplier('bill',jsonb_build_object('id',sid,'revision',vendor.revision,'reference',ref,
    'entry_date',day,'due_date',p_data->>'due_date','amount',total,'memo','Purchase receipt'));
   select id into strict bid from public.supplier_entries where supplier_id=sid and reference=ref and kind='bill' and voided_at is null;
  elsif bill.amount<>total then raise exception 'Purchase total must match the existing bill';end if;
  if add_cost then
   cost:=gen_random_uuid();
   perform app_private.book_entry(cost,day,'goods',total,left('Purchase · '||ref||' · '||vendor.name,200),null,false);
  end if;
  insert into public.purchase_receipts(id,supplier_id,supplier_name,bill_id,created_bill,cost_id,reference,purchased_on,amount,charges,discount,notes,recorded_by)
   values(rid,sid,vendor.name,bid,new_bill,cost,ref,day,total,fees,less,btrim(coalesce(p_data->>'notes','')),actor);
  insert into public.purchase_lines(purchase_id,position,product_id,variant_id,item,unit,quantity,unit_price,stock_added,batch,expires_on)
   select rid,x.position,x.product_id,x.variant_id,x.item,x.unit,x.quantity,x.unit_price,x.stock_added,x.batch,x.expires_on
   from jsonb_to_recordset(lines) as x(position smallint,product_id uuid,variant_id uuid,item text,unit text,quantity numeric,unit_price numeric,stock_added int,batch text,expires_on date);
  for movement in select variant_id,sum(stock_added) as units from public.purchase_lines
    where purchase_id=rid and stock_added>0 group by variant_id order by variant_id loop
   update public.pack_inventory set remaining=remaining+movement.units,revision=gen_random_uuid()
    where variant_id=movement.variant_id and remaining is not null and remaining+movement.units<=100000000;
   if not found then raise exception 'Check tracked stock and pack limit';end if;
  end loop;
 end if;
 update public.suppliers set revision=gen_random_uuid(),updated_at=now() where id=sid;
 insert into public.owner_control_audit(actor_id,section,previous_state,new_state) values(actor,'store','{}',jsonb_build_object('purchase_action',p_action,'purchase_record',rid));
 return rid;
end $$;
create function public.manage_purchase(p_action text,p_data jsonb) returns uuid language sql security invoker set search_path='' as $$
 select app_private.manage_purchase(p_action,p_data)
$$;
revoke all on function app_private.manage_purchase(text,jsonb),public.manage_purchase(text,jsonb) from public,anon,authenticated;
grant execute on function app_private.manage_purchase(text,jsonb),public.manage_purchase(text,jsonb) to authenticated;
