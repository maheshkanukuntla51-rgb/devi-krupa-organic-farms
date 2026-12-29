-- Persist interleaved shelf positions. Validate every original category, product and switch as before.
create or replace function app_private.save_home(p_revision uuid,p_data jsonb) returns uuid language plpgsql security definer set search_path='' as $$
declare h public.home_controls;part jsonb;seen bigint[]:='{}';hidden bigint[]:='{}';ids uuid[]:='{}';pid uuid;cid bigint;
 clean jsonb:='[]';img text;next_revision uuid:=gen_random_uuid();en text;te text;item_ids uuid[];watch uuid;
begin
 if auth.uid() is null or not coalesce(app_private.has_role('owner'),false) then raise exception 'Owner access required';end if;
 select * into strict h from public.home_controls where id=1 for update;
 if h.revision is distinct from p_revision then raise exception 'Homepage changed. Reload before saving';end if;
 if jsonb_typeof(p_data->'sections') is distinct from 'array' or jsonb_typeof(p_data->'lists_enabled') is distinct from 'boolean'
   or jsonb_typeof(p_data->'reminders_enabled') is distinct from 'boolean' then raise exception 'Invalid homepage preferences';end if;
 img:=p_data->>'cover';
 if img is null or (img not in ('default','none') and (img !~ '^[a-f0-9-]{36}[.](webp|jpg|png)$' or
  not exists(select from storage.objects where bucket_id='homepage-covers' and name=img))) then raise exception 'Check cover upload';end if;
 for part in select * from jsonb_array_elements(p_data->'sections') loop
  cid:=(part->>'id')::bigint;en:=btrim(part->>'en');te:=btrim(part->>'te');
  if cid is null or cid=any(seen) or not exists(select from public.categories where id=cid)
    or jsonb_typeof(part->'hidden') is distinct from 'boolean' or jsonb_typeof(part->'items') is distinct from 'array'
    or coalesce(length(en),0) not between 1 and 80 or coalesce(length(te),0) not between 1 and 80
    then raise exception 'Check categories and bilingual names';end if;
  seen:=array_append(seen,cid);
  if (part->>'hidden')::boolean then hidden:=array_append(hidden,cid);end if;
  item_ids:='{}';
  for pid in select value::uuid from jsonb_array_elements_text(part->'items') loop
   if pid is null or pid=any(ids) or not exists(select from public.products where id=pid and category_id=cid)
     then raise exception 'Products changed. Reload before saving';end if;
   ids:=array_append(ids,pid);item_ids:=array_append(item_ids,pid);
  end loop;
  if part ? 'positions' and (jsonb_typeof(part->'positions') is distinct from 'array'
   or jsonb_array_length(part->'positions')<>cardinality(item_ids)
   or exists(select from jsonb_array_elements(part->'positions') z where jsonb_typeof(z)<>'number' or z::text !~ '^[0-9]{1,7}$'))
  then raise exception 'Check product positions';end if;
  clean:=clean||jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('id',cid,'en',en,'te',te,'items',item_ids,'positions',part->'positions')));
 end loop;
 if cardinality(seen)<>(select count(*) from public.categories) or cardinality(ids)<>(select count(*) from public.products)
   then raise exception 'Catalogue changed. Reload before saving';end if;
 update public.home_controls set sections=clean,hidden_ids=hidden,cover=img,revision=next_revision,
   lists_enabled=(p_data->>'lists_enabled')::boolean,reminders_enabled=(p_data->>'reminders_enabled')::boolean where id=1;
 insert into public.owner_control_audit(actor_id,section,previous_state,new_state)
 values(auth.uid(),'store',jsonb_build_object('hidden_categories',h.hidden_ids,'cover',h.cover),
 jsonb_build_object('hidden_categories',hidden,'cover',img,'grocery_lists',p_data->'lists_enabled','refills',p_data->'reminders_enabled','homepage_updated',true));
 if not h.hidden_ids <@ hidden then
  for watch in select distinct w.variant_id from public.stock_watches w join public.variants v on v.id=w.variant_id
    join public.products p on p.id=v.product_id where p.category_id=any(h.hidden_ids) and not p.category_id=any(hidden)
  loop perform app_private.deliver_stock_alerts(watch);end loop;
 end if;
 return next_revision;
end $$;
