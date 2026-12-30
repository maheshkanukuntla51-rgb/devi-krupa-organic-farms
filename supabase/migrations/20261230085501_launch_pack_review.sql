-- On-demand owner view of launch eligibility. No writes, activation, or restock notifications.
-- An inventory row with no limit differs from a missing row and from zero packs left.
create function app_private.launch_pack_review() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare
 today_ist date:=(now() at time zone 'Asia/Kolkata')::date;
 result jsonb;
begin
 if auth.uid() is null or not coalesce(app_private.has_role('owner'),false) or not exists(
   select from auth.users where id=auth.uid() and email_confirmed_at is not null and deleted_at is null
   and not coalesce(is_anonymous,false) and (banned_until is null or banned_until<=now())
 ) then raise exception 'Verified owner required';end if;
 with dates as (
  select product_id,min(available_on) as next_day from public.store_delivery_dates
  where available_on>=today_ist group by product_id
 ), packs as (
  select p.id as product,p.name_en as name,p.name_te as telugu,c.name_en as category,
   p.display_order as position,c.sort_order as shelf,p.active is true as active,
   p.availability is true as available,p.requires_preferred_date is true as scheduled,
   app_private.category_shown(p.category_id) is true as shown,
   v.id as pack,v.size,v.price,v.available is true as listed,
   coalesce(v.price>0 and v.price=round(v.price,2),false) as valid_price,
   i.variant_id is not null as recorded,i.remaining,
   case when p.requires_preferred_date then d.next_day end as next_day
  from public.products p left join public.categories c on c.id=p.category_id
  left join public.variants v on v.product_id=p.id
  left join public.pack_inventory i on i.variant_id=v.id
  left join dates d on d.product_id=p.id
 ), report as (
  select *,active and listed and valid_price as priced,
   array_remove(array[
    case when not shown then 'category' end,
    case when not active then 'product' end,
    case when pack is null then 'size' end,
    case when pack is not null and not valid_price then 'price' end,
    case when pack is not null and not listed then 'listing' end,
    case when not available then 'stock' end,
    case when pack is not null and not recorded then 'record' end,
    case when remaining<=0 then 'empty' end,
    case when scheduled and next_day is null then 'date' end
   ],null) as issues
  from packs
 )
 select jsonb_build_object('day',today_ist,'checked_at',now(),'rows',
  coalesce(jsonb_agg(jsonb_build_object(
   'product',product,'name',name,'telugu',telugu,'category',category,
   'pack',pack,'size',size,'price',price,'priced',priced,'issues',issues,
   'stock',case when not recorded then 'missing' when remaining is null then 'unlimited' else 'counted' end,
   'remaining',remaining,'next_day',next_day
  ) order by priced desc,shelf,position,name,size,pack),'[]'::jsonb)) into result from report;
 return result;
end $$;

create function public.owner_pack_review() returns jsonb
language sql stable security invoker set search_path='' as $$select app_private.launch_pack_review()$$;
revoke all on function app_private.launch_pack_review(),public.owner_pack_review() from public,anon,authenticated;
grant execute on function app_private.launch_pack_review(),public.owner_pack_review() to authenticated;
