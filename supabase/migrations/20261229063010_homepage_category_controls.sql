-- Presentation preferences are separate from products, sale prices and stock.
create table public.home_controls(
 id smallint primary key check(id=1),
 revision uuid not null default gen_random_uuid(),
 sections jsonb not null default '[]',
 hidden_ids bigint[] not null default '{}',
 cover text not null default 'default',
 lists_enabled boolean not null default false,
 reminders_enabled boolean not null default false
);
insert into public.home_controls(id) values(1);
alter table public.home_controls enable row level security;
revoke all on public.home_controls from public,anon,authenticated;
grant select on public.home_controls to authenticated;
create policy owner_layout on public.home_controls for select to authenticated using((select app_private.has_role('owner')));
create function app_private.category_shown(cid bigint) returns boolean
 language sql stable security definer set search_path='' as $$
 select not (cid=any(hidden_ids)) from public.home_controls where id=1
$$;
create function app_private.shop_layout() returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('revision',revision,'lists_enabled',lists_enabled,'reminders_enabled',reminders_enabled,
  'cover',cover,'sections',coalesce((select jsonb_agg(s order by pos) from jsonb_array_elements(sections) with ordinality x(s,pos)
   where not (s->>'id')::bigint=any(hidden_ids)),'[]'::jsonb),
  'hidden_ids',hidden_ids)
 from public.home_controls where id=1
$$;
create function public.shop_layout() returns jsonb language sql stable security invoker set search_path='' as $$
 select app_private.shop_layout()
$$;
revoke all on function app_private.category_shown(bigint),app_private.shop_layout(),public.shop_layout() from public;
grant execute on function app_private.category_shown(bigint),app_private.shop_layout(),public.shop_layout() to anon,authenticated;

-- Keep archives, deliveries and billing readable. Filter the sale catalogue only.
create policy category_visibility on public.categories as restrictive for select to anon,authenticated
 using((select app_private.has_role('owner')) or app_private.category_shown(id));
create policy product_visibility on public.products as restrictive for select to anon,authenticated
 using((select app_private.has_role('owner')) or app_private.category_shown(category_id));
create policy date_visibility on public.product_available_dates as restrictive for select to anon,authenticated
 using((select app_private.has_role('owner')) or exists(select from public.products p where p.id=product_id));
create function app_private.visible_bundle(parts jsonb) returns boolean language sql stable security definer set search_path='' as $$
 select not exists(select from jsonb_array_elements(parts) x left join public.variants v on v.id=(x->>'variant_id')::uuid
  left join public.products p on p.id=v.product_id where p.active is not true or app_private.category_shown(p.category_id) is not true)
$$;
revoke all on function app_private.visible_bundle(jsonb) from public;
grant execute on function app_private.visible_bundle(jsonb) to anon,authenticated;
create policy combo_visibility on public.combo_offers as restrictive for select to anon,authenticated
 using((select app_private.has_role('owner')) or app_private.visible_bundle(components));
create policy family_visibility on public.family_bundles as restrictive for select to anon,authenticated
 using((select app_private.has_role('owner')) or app_private.visible_bundle(packs));

create or replace function app_private.catalogue_stock() returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_object_agg(i.variant_id,least(i.remaining,90000)),'{}'::jsonb)
 from public.pack_inventory i join public.variants v on v.id=i.variant_id join public.products p on p.id=v.product_id
 where p.active and i.remaining is not null and (app_private.has_role('owner') or app_private.category_shown(p.category_id))
$$;
create or replace function app_private.pack_ready(vid uuid) returns boolean language sql stable security invoker set search_path='' as $$
 select exists(select from public.variants v join public.products p on p.id=v.product_id
 join public.pack_inventory i on i.variant_id=v.id where v.id=vid and p.active and p.availability and v.available and v.price>0
 and coalesce(i.remaining,1)>0 and not p.requires_preferred_date and app_private.category_shown(p.category_id))
$$;
revoke all on function app_private.pack_ready(uuid) from public,anon,authenticated;
revoke all on function app_private.catalogue_stock() from public;
grant execute on function app_private.catalogue_stock() to anon,authenticated;

-- Definer checkout functions bypass RLS. Check every new line before stock is taken.
create function app_private.block_hidden_pack() returns trigger language plpgsql security definer set search_path='' as $$
declare hidden bigint[];
begin
 if tg_table_name='order_items' then
  -- The prepaid scheduler copies a verified invoice to later zero-charge deliveries.
  if new.line_total=0 and exists(
    select from public.orders o join public.subscriptions s on s.id=o.subscription_id
    join public.order_items original on original.order_id=s.invoice_id
    where o.id=new.order_id and o.plan_day>1 and o.payment_status='verified' and o.user_id=s.user_id
      and original.variant_id=new.variant_id and original.quantity=new.quantity
  ) then return new;end if;
 end if;
 select hidden_ids into strict hidden from public.home_controls where id=1 for share;
 if not exists(select from public.variants v join public.products p on p.id=v.product_id
    where v.id=new.variant_id and not p.category_id=any(hidden))
 then raise exception 'This category is unavailable. Refresh the catalogue and review your selection.';end if;
 if tg_table_name='order_items' then
  if new.combo_id is not null and exists(select from public.combo_offers c where c.id=new.combo_id and not app_private.visible_bundle(c.components))
   then raise exception 'This bundle is unavailable. Refresh the catalogue.';end if;
 end if;
 return new;
end $$;
revoke all on function app_private.block_hidden_pack() from public,anon,authenticated;
create trigger category_order_guard before insert on public.order_items for each row execute function app_private.block_hidden_pack();
create trigger category_interest_guard before insert or update of variant_id on public.interest_lines for each row execute function app_private.block_hidden_pack();
create trigger category_watch_guard before insert on public.stock_watches for each row execute function app_private.block_hidden_pack();

-- Dedicated public covers bucket. Product files are never replaced or deleted here.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
 values('homepage-covers','homepage-covers',true,5242880,array['image/webp','image/jpeg','image/png']);
create policy cover_upload on storage.objects for insert to authenticated with check(
 bucket_id='homepage-covers' and (select app_private.has_role('owner')) and name ~ '^[a-f0-9-]{36}[.](webp|jpg|png)$');
create policy cover_read on storage.objects for select to authenticated using(bucket_id='homepage-covers' and (select app_private.has_role('owner')));
create policy cover_delete on storage.objects for delete to authenticated using(bucket_id='homepage-covers' and (select app_private.has_role('owner'))
 and not exists(select from public.home_controls h where h.cover=name));

create function app_private.save_home(p_revision uuid,p_data jsonb) returns uuid language plpgsql security definer set search_path='' as $$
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
  clean:=clean||jsonb_build_array(jsonb_build_object('id',cid,'en',en,'te',te,'items',item_ids));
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
create function public.save_home(p_revision uuid,p_data jsonb) returns uuid language sql security invoker set search_path='' as $$
 select app_private.save_home(p_revision,p_data)
$$;
revoke all on function public.save_home(uuid,jsonb),app_private.save_home(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.save_home(uuid,jsonb),app_private.save_home(uuid,jsonb) to authenticated;

-- Public label and review lookups also respect category visibility.
create or replace function app_private.visible_product_labels()
returns table(product_id uuid,classification text,valid_until date)
language sql stable security definer set search_path='' as $$
 select l.product_id,l.classification,d.expires_on
 from public.product_origin_labels l join public.products p on p.id=l.product_id
 left join public.business_documents d on l.certificate_id=d.id
 where p.active and app_private.category_shown(p.category_id) and l.classification<>'none' and
 (l.classification<>'organic' or (d.kind='organic' and d.archived_at is null
 and (now() at time zone 'Asia/Kolkata')::date between d.issued_on and d.expires_on))
$$;
create or replace function app_private.product_ratings() returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_object_agg(t.product_id,jsonb_build_object('average',t.average,'count',t.n)),'{}'::jsonb)
 from (select r.product_id,round(avg(r.rating),1) as average,count(*) as n
  from app_private.product_reviews r join public.products p on p.id=r.product_id
  where (select reviews_public from public.settings where id=1) and p.active and app_private.category_shown(p.category_id) and r.state='approved' group by r.product_id) t
$$;
create or replace function app_private.published_reviews(p_product uuid,p_offset int) returns jsonb
language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('rating',t.rating,'body',t.body) order by t.moderated_at desc,t.id),'[]'::jsonb)
 from (select r.rating,r.body,r.moderated_at,r.id from app_private.product_reviews r join public.products p on p.id=r.product_id
  where (select reviews_public from public.settings where id=1) and p.active and app_private.category_shown(p.category_id) and r.state='approved' and r.product_id=p_product
   and p_offset>=0 order by r.moderated_at desc,r.id limit 11 offset greatest(0,p_offset)) t
$$;
