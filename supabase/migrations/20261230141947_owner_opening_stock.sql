-- Opening counts are separate from the switches that list packs or open sales.
-- One transaction, with the same revision field as reservations and stock edits.
create function app_private.owner_opening_stock(p_counts jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  actor uuid:=auth.uid();
  store_open boolean;
  changed int:=0;
  item record;
  inventory jsonb;
begin
  if actor is null or not coalesce(app_private.has_role('owner'),false) or not exists(
    select from auth.users where id=actor and email_confirmed_at is not null and deleted_at is null
    and not coalesce(is_anonymous,false) and (banned_until is null or banned_until<=now())
  ) then raise exception 'Verified owner required'; end if;

  select ordering_open into strict store_open from public.settings where id=1 for share;
  if store_open is distinct from false then
    if p_counts is null then return jsonb_build_object('open',true,'rows','[]'::jsonb,'saved',0);end if;
    raise exception 'Opening counts are closed while ordering is open';
  end if;

  if p_counts is not null then
    if jsonb_typeof(p_counts) is distinct from 'array' then raise exception 'Expected pack counts'; end if;
    if jsonb_array_length(p_counts) not between 1 and 500 or exists(
      select from jsonb_array_elements(p_counts) e
      where jsonb_typeof(e->'units') is distinct from 'number'
      or (e->>'units') !~ '^[0-9]{1,9}$'
      or jsonb_typeof(e->'price') is distinct from 'number'
    ) then raise exception 'Enter whole pack counts from 0 to 100000000';end if;
    if exists(select 1 from jsonb_array_elements(p_counts) e group by (e->>'pack')::uuid having count(*)>1)
      then raise exception 'Duplicate pack';end if;
    for item in
      select * from jsonb_to_recordset(p_counts)
        as x(pack uuid,revision uuid,units int,product uuid,name text,size text,price numeric)
      order by pack
    loop
      if item.units not between 0 and 100000000 then raise exception 'Invalid pack count';end if;
      -- Lock the actual product and size, including the quoted price. The
      -- revision also detects a previous save, even for the same quantity.
      perform 1 from public.products p join public.variants v on v.product_id=p.id
        join public.pack_inventory i on i.variant_id=v.id
        where p.id=item.product and p.name_en=item.name and p.active and p.availability is false
          and v.id=item.pack and v.size=item.size and v.available and v.price=item.price
          and v.price>0 and v.price=round(v.price,2) and i.revision=item.revision
          and i.remaining is distinct from item.units
          and not exists(select 1 from public.stock_reservations h where h.variant_id=v.id and not h.released)
        for share of p,v for update of i;
      if not found then raise exception 'Pack changed or reserved. Reload and review the counts.';end if;
      update public.pack_inventory set remaining=item.units,revision=gen_random_uuid()
        where variant_id=item.pack and revision=item.revision;
      if not found then raise exception 'Stock changed. Reload and review the counts.';end if;
      changed:=changed+1;
    end loop;
  end if;

  select coalesce(jsonb_agg(jsonb_build_object('pack',v.id,'product',p.id,'name',p.name_en,
      'size',v.size,'price',v.price,'remaining',i.remaining,'revision',i.revision)
      order by p.name_en,v.size,v.id),'[]'::jsonb) into inventory
    from public.pack_inventory i join public.variants v on v.id=i.variant_id
    join public.products p on p.id=v.product_id
    where p.active and p.availability is false and v.available and v.price>0 and v.price=round(v.price,2)
      and not exists(select 1 from public.stock_reservations h where h.variant_id=v.id and not h.released);
  return jsonb_build_object('open',false,'rows',inventory,'saved',changed);
end $$;
create function public.owner_opening_stock(p_counts jsonb default null) returns jsonb
language sql security invoker set search_path='' as $$
  select app_private.owner_opening_stock(p_counts)
$$;
revoke all on function app_private.owner_opening_stock(jsonb),public.owner_opening_stock(jsonb) from public,anon,authenticated;
grant execute on function app_private.owner_opening_stock(jsonb),public.owner_opening_stock(jsonb) to authenticated;
