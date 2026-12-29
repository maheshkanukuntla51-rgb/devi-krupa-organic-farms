-- Private trade contacts and payables. No write grants to a browser role.
create table public.supplier_settings(
 id smallint primary key check(id=1),
 enabled boolean not null default false,
 revision uuid not null default gen_random_uuid()
);
insert into public.supplier_settings(id) values(1);

create table public.suppliers(
 id uuid primary key default gen_random_uuid(),
 name text not null check(char_length(btrim(name)) between 2 and 110),
 contact text not null default '' check(char_length(contact)<=100),
 phone text not null default '' check(phone='' or phone ~ '^[+]?[0-9]{7,15}$'),
 email text not null default '' check(char_length(email)<=200 and (email='' or email ~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$')),
 address text not null default '' check(char_length(address)<=400),
 gstin text not null default '' check(gstin='' or gstin ~ '^[A-Z0-9]{15}$'),
 terms_days integer not null default 0 check(terms_days between 0 and 3650),
 notes text not null default '' check(char_length(notes)<=800),
 quotes jsonb not null default '[]' check(jsonb_typeof(quotes)='array' and jsonb_array_length(quotes)<=250),
 active boolean not null default true,
 revision uuid not null default gen_random_uuid(),
 updated_at timestamptz not null default now()
);
create unique index supplier_identity on public.suppliers(lower(regexp_replace(btrim(name),'[[:space:]]+',' ','g')),phone);
create unique index supplier_gstin on public.suppliers(gstin) where gstin<>'';

-- An opening amount or supplier bill has its own payments. Corrections retain the original entry.
create table public.supplier_entries(
 id uuid primary key default gen_random_uuid(),
 supplier_id uuid not null references public.suppliers(id),
 kind text not null check(kind in ('opening','bill','payment')),
 bill_id uuid references public.supplier_entries(id),
 amount numeric(12,2) not null check(amount>0 and amount<10000000000),
 entry_date date not null check(isfinite(entry_date)),
 due_date date check(isfinite(due_date) and due_date>=entry_date),
 reference text not null default '' check(char_length(reference)<=100),
 method text not null default '',
 memo text not null default '' check(char_length(memo)<=400),
 recorded_at timestamptz not null default clock_timestamp(),
 recorded_by uuid not null references auth.users(id),
 voided_at timestamptz,
 voided_by uuid references auth.users(id),
 void_reason text check(char_length(btrim(void_reason)) between 2 and 240),
 check((kind='payment' and bill_id is not null and method in ('cash','upi','bank','cheque','other') and due_date is null)
    or (kind in ('opening','bill') and bill_id is null and method='' and due_date is not null)),
 check(kind<>'bill' or btrim(reference)<>''),
 check((voided_at is null)=(voided_by is null) and (voided_at is null)=(void_reason is null))
);
create index supplier_history on public.supplier_entries(supplier_id,entry_date desc);
create index supplier_allocations on public.supplier_entries(bill_id);
create index supplier_recorded_by on public.supplier_entries(recorded_by);
create index supplier_voided_by on public.supplier_entries(voided_by);
create unique index supplier_opening on public.supplier_entries(supplier_id) where kind='opening' and voided_at is null;
create unique index supplier_bill_number on public.supplier_entries(supplier_id,lower(reference)) where kind='bill' and voided_at is null;
create unique index supplier_payment_reference on public.supplier_entries(supplier_id,lower(reference)) where kind='payment' and reference<>'' and voided_at is null;

alter table public.supplier_settings enable row level security;
alter table public.suppliers enable row level security;
alter table public.supplier_entries enable row level security;
create policy owner_supplier_settings on public.supplier_settings for select to authenticated using((select app_private.has_role('owner')));
create policy owner_supplier_directory on public.suppliers for select to authenticated using((select app_private.has_role('owner')));
create policy owner_supplier_ledger on public.supplier_entries for select to authenticated using((select app_private.has_role('owner')));

create view public.supplier_payables with(security_invoker=true) as
 select b.id,b.supplier_id,b.kind,b.entry_date,b.due_date,b.reference,b.amount,
  coalesce(p.paid,0) paid, b.amount-coalesce(p.paid,0) outstanding
 from public.supplier_entries b
 left join (select bill_id,sum(amount) paid from public.supplier_entries
  where kind='payment' and voided_at is null group by bill_id) p on p.bill_id=b.id
 where b.kind in ('bill','opening') and b.voided_at is null;
revoke all on public.supplier_settings,public.suppliers,public.supplier_entries,public.supplier_payables from public,anon,authenticated;
grant select on public.supplier_settings,public.suppliers,public.supplier_entries,public.supplier_payables to authenticated;

create function app_private.manage_supplier(p_action text,p_data jsonb)
 returns uuid language plpgsql security definer set search_path='' as $$
declare
 actor uuid:=auth.uid(); control public.supplier_settings; supplier public.suppliers; bill public.supplier_entries;
 sid uuid; previous jsonb:='{}'; change jsonb; part jsonb; rates jsonb:='[]'; keys text[]:='{}';
 key text; item text; unit text; product uuid; price numeric; amount numeric; entered date; due date;
 today date:=(now() at time zone 'Asia/Kolkata')::date; reason text; outstanding numeric; ref text;
begin
 if actor is null or not app_private.has_role('owner') then raise exception 'Owner access required';end if;
 if p_action is null or jsonb_typeof(p_data) is distinct from 'object' then raise exception 'Check the supplier request';end if;
 if p_action='toggle' then
  select * into strict control from public.supplier_settings where id=1 for update;
  if control.revision is distinct from (p_data->>'revision')::uuid then raise exception 'Settings changed. Refresh suppliers';end if;
  if jsonb_typeof(p_data->'enabled') is distinct from 'boolean' then raise exception 'Choose enabled or paused';end if;
  update public.supplier_settings set enabled=(p_data->>'enabled')::boolean,revision=gen_random_uuid() where id=1;
  insert into public.owner_control_audit(actor_id,section,previous_state,new_state)
   values(actor,'store',jsonb_build_object('suppliers_enabled',control.enabled),jsonb_build_object('suppliers_enabled',p_data->'enabled'));
  return control.revision;
 end if;
 select * into strict control from public.supplier_settings where id=1 for share;
 if not control.enabled then raise exception 'Supplier management is paused';end if;
 if p_action='create' then
  if control.revision is distinct from (p_data->>'revision')::uuid then raise exception 'Settings changed. Refresh suppliers';end if;
  sid:=(p_data->>'id')::uuid;
  if sid is null then raise exception 'Missing supplier ID';end if;
 else
  sid:=(p_data->>'id')::uuid;
  select * into supplier from public.suppliers where id=sid for update;
  if not found or supplier.revision is distinct from (p_data->>'revision')::uuid then
   raise exception 'Supplier or balance changed. Refresh before saving';end if;
 end if;
 change:=jsonb_build_object('supplier_action',p_action,'supplier_record',sid);
 if p_action in ('create','edit') then
  supplier.name:=btrim(p_data->>'name');
  supplier.contact:=btrim(coalesce(p_data->>'contact',''));
  supplier.phone:=regexp_replace(coalesce(p_data->>'phone',''),'[-().[:space:]]','','g');
  if supplier.phone ~ '^([+]?91)[6-9][0-9]{9}$' then supplier.phone:=right(supplier.phone,10);end if;
  supplier.email:=lower(btrim(coalesce(p_data->>'email','')));
  supplier.gstin:=upper(btrim(coalesce(p_data->>'gstin','')));
  supplier.address:=btrim(coalesce(p_data->>'address',''));
  supplier.notes:=btrim(coalesce(p_data->>'notes',''));
  if coalesce(p_data->>'terms_days','') !~ '^[0-9]{1,4}$' then raise exception 'Check payment terms';end if;
  supplier.terms_days:=(p_data->>'terms_days')::int;
  if jsonb_typeof(p_data->'quotes') is distinct from 'array' or jsonb_array_length(p_data->'quotes')>250 then raise exception 'Review supplied items';end if;
  for part in select value from jsonb_array_elements(p_data->'quotes') loop
   product:=nullif(part->>'product_id','')::uuid;
   item:=btrim(coalesce(part->>'item',''));
   if product is not null then
    select name_en into item from public.products where id=product;
    if not found then raise exception 'Select a current product or enter a custom item';end if;
   end if;
   unit:=btrim(coalesce(part->>'unit',''));
   if char_length(item) not between 1 and 120 or char_length(unit) not between 1 and 40 then raise exception 'Check item and unit';end if;
   key:=lower(item)||'|'||lower(unit);
   if key=any(keys) then raise exception 'Use each item and unit only once';end if;
   keys:=array_append(keys,key);
   price:=null;
   if coalesce(part->>'price','')<>'' then
    if part->>'price' !~ '^[0-9]{1,10}([.][0-9]{1,2})?$' then raise exception 'Check the buying price in rupees';end if;
    price:=(part->>'price')::numeric;
    if price<=0 then raise exception 'Enter a positive buying price or leave it empty';end if;
   end if;
   rates:=rates||jsonb_build_array(jsonb_build_object('product_id',product,'item',item,'unit',unit,'price',price));
  end loop;
  if p_action='create' then
   insert into public.suppliers(id,name,contact,phone,email,address,gstin,terms_days,notes,quotes)
    values(sid,supplier.name,supplier.contact,supplier.phone,supplier.email,supplier.address,supplier.gstin,supplier.terms_days,supplier.notes,rates);
  else
   update public.suppliers set name=supplier.name,contact=supplier.contact,phone=supplier.phone,email=supplier.email,
    address=supplier.address,gstin=supplier.gstin,terms_days=supplier.terms_days,notes=supplier.notes,quotes=rates where id=sid;
  end if;
 elsif p_action='status' then
  if jsonb_typeof(p_data->'active') is distinct from 'boolean' then raise exception 'Choose an active or paused supplier';end if;
  update public.suppliers set active=(p_data->>'active')::boolean where id=sid;
  change:=change||jsonb_build_object('supplier_active',p_data->'active');
 elsif p_action in ('bill','opening','payment') then
  if coalesce(p_data->>'amount','') !~ '^[0-9]{1,10}([.][0-9]{1,2})?$' or (p_data->>'amount')::numeric<=0
   then raise exception 'Enter a positive amount with up to two decimal places';end if;
  amount:=(p_data->>'amount')::numeric;
  entered:=(p_data->>'entry_date')::date;
  if entered is null or not isfinite(entered) or entered>today then raise exception 'Choose today or an earlier date';end if;
  ref:=btrim(coalesce(p_data->>'reference',''));
  if p_action='payment' then
   select * into bill from public.supplier_entries where id=(p_data->>'bill_id')::uuid and supplier_id=sid
    and kind in ('opening','bill') and voided_at is null;
   if not found or entered<bill.entry_date then raise exception 'Choose a valid supplier bill and payment date';end if;
   select v.outstanding into outstanding from public.supplier_payables v where v.id=bill.id;
   if outstanding is null or amount>outstanding then raise exception 'Payment exceeds the outstanding balance';end if;
  else
   if not supplier.active then raise exception 'Reactivate this supplier before adding bills';end if;
   due:=(p_data->>'due_date')::date;
   if due is null or due<entered or not isfinite(due) then raise exception 'Check the due date';end if;
   if p_action='bill' and ref='' then raise exception 'Enter a bill reference';end if;
  end if;
  insert into public.supplier_entries(supplier_id,kind,bill_id,amount,entry_date,due_date,reference,method,memo,recorded_by)
   values(sid,p_action,bill.id,amount,entered,due,ref,case when p_action='payment' then p_data->>'method' else '' end,btrim(coalesce(p_data->>'memo','')),actor);
 elsif p_action='void' then
  reason:=btrim(p_data->>'reason');
  if reason is null or length(reason) not between 2 and 240 then raise exception 'Record a reason for this correction';end if;
  select * into bill from public.supplier_entries where id=(p_data->>'entry_id')::uuid and supplier_id=sid and voided_at is null;
  if not found then raise exception 'Select a current entry';end if;
  if exists(select 1 from public.supplier_entries where bill_id=bill.id and voided_at is null)
   then raise exception 'Reverse its payment records before voiding a bill';end if;
  update public.supplier_entries set void_reason=reason,voided_at=clock_timestamp(),voided_by=actor where id=bill.id;
 else raise exception 'Unknown supplier action';
 end if;
 -- All financial entries and edits advance this revision while holding the supplier lock.
 update public.suppliers set revision=gen_random_uuid(),updated_at=clock_timestamp() where id=sid;
 insert into public.owner_control_audit(actor_id,section,previous_state,new_state) values(actor,'store',previous,change);
 return sid;
end $$;
create function public.manage_supplier(p_action text,p_data jsonb) returns uuid language sql security invoker set search_path='' as $$
 select app_private.manage_supplier(p_action,p_data)
$$;
revoke all on function app_private.manage_supplier(text,jsonb),public.manage_supplier(text,jsonb) from public,anon,authenticated;
grant execute on function app_private.manage_supplier(text,jsonb),public.manage_supplier(text,jsonb) to authenticated;
