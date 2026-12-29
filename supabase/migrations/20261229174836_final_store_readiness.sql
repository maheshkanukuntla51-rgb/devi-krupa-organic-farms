-- The district boundary and unpublished route draft are read only through the existing guarded functions.
alter table app_private.service_area enable row level security;
revoke all on app_private.service_area from public,anon,authenticated;

-- Use the same shelves, inventory and dated packs that a customer can buy.
-- Keep the RPC contract used by the launch trigger and by earlier owner clients.
create function app_private.launch_readiness() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare
 s public.settings; methods jsonb; details jsonb; area jsonb;
 day_ist date:=(now() at time zone 'Asia/Kolkata')::date;
begin
 if auth.uid() is null or not coalesce(app_private.has_role('owner'),false) then raise exception 'Owner access required'; end if;
 select * into strict s from public.settings where id=1;
 select jsonb_build_object('upi',upi_enabled,'bank',bank_enabled) into methods
   from public.direct_payment_settings where id=1;
 area:=public.delivery_area_state();
 with priced as (
  select p.id, p.availability and app_private.category_shown(p.category_id)
    and i.variant_id is not null and coalesce(i.remaining,1)>0 as in_stock,
   not p.requires_preferred_date or exists(
     select from public.store_delivery_dates d where d.product_id=p.id and d.available_on>=day_ist
   ) as dated
  from public.products p join public.variants v on v.product_id=p.id
  left join public.pack_inventory i on i.variant_id=v.id
  where p.active and v.available and v.price>0 and v.price=round(v.price,2)
 )
 select jsonb_build_object('packs',count(*) filter(where in_stock and dated),
  'products',count(distinct id) filter(where in_stock and dated),
  'waiting_dates',count(distinct id) filter(where in_stock and not dated),
  'priced',count(*),'unavailable',count(*) filter(where in_stock is not true)) into details from priced;
 return details||jsonb_build_object(
  'area_ready',coalesce(jsonb_array_length(area->'points')>=3 and jsonb_array_length(area->'pins')>0,false),
  'open',s.ordering_open,'fee',s.delivery_fee,'slots',s.delivery_slots,'payments',methods,
  'drivers',(select count(*) from public.user_roles r join auth.users u on u.id=r.user_id
    where r.role='delivery' and u.email_confirmed_at is not null and u.deleted_at is null
      and not coalesce(u.is_anonymous,false) and (u.banned_until is null or u.banned_until<=now())),
  'vehicles',(select count(*) from public.vehicles where active),
  'fssai',exists(select from public.business_documents where kind='fssai' and archived_at is null
    and issued_on<=day_ist and expires_on>=day_ist),
  'checked_at',now());
end $$;
create or replace function public.owner_store_readiness() returns jsonb
language sql stable security invoker set search_path='' as $$select app_private.launch_readiness()$$;
revoke all on function public.owner_store_readiness(),app_private.launch_readiness() from public,anon,authenticated;
grant execute on function public.owner_store_readiness(),app_private.launch_readiness() to authenticated;

-- Edit a rolling schedule without changing confirmed deliveries or the historical manual date list.
create function public.set_delivery_weekdays(p_product uuid,p_previous smallint[],p_old_skips date[],p_days smallint[],p_skips date[])
 returns boolean language plpgsql security invoker set search_path='' as $$
declare day_ist date:=(now() at time zone 'Asia/Kolkata')::date;
begin
 if auth.uid() is null or not coalesce(app_private.has_role('owner'),false) then raise exception 'Owner access required'; end if;
 if p_days is null or cardinality(p_days) not between 1 and 7 or array_position(p_days,null) is not null
   or not (p_days <@ array[1,2,3,4,5,6,7]::smallint[]) or cardinality(p_days)<>(select count(distinct d) from unnest(p_days) d)
   or p_skips is null or cardinality(p_skips)>365 or exists(select from unnest(p_skips) d where d is null or d<day_ist)
  then raise exception 'Check delivery weekdays and skipped dates';end if;
 update public.products set preorder_weekdays=p_days,preorder_skips=p_skips
  where id=p_product and requires_preferred_date and preorder_weekdays=p_previous and preorder_skips=p_old_skips;
 if not found then raise exception 'Schedule changed. Reload before saving.';end if;
 return true;
end $$;
revoke all on function public.set_delivery_weekdays(uuid,smallint[],date[],smallint[],date[]) from public,anon,authenticated;
grant execute on function public.set_delivery_weekdays(uuid,smallint[],date[],smallint[],date[]) to authenticated;
