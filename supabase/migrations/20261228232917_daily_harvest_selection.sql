-- This one-day shortlist does not modify prices, pack availability or inventory.
create table public.daily_harvest(
 id smallint primary key default 1 check(id=1),
 harvest_day date not null,
 product_ids uuid[] not null default '{}',
 enabled boolean not null default false,
 revision uuid not null default gen_random_uuid(),
 check(cardinality(product_ids)<=24 and (not enabled or cardinality(product_ids)>0))
);
insert into public.daily_harvest(harvest_day) values((now() at time zone 'Asia/Kolkata')::date);
alter table public.daily_harvest enable row level security;
revoke all on public.daily_harvest from public,anon,authenticated;
grant select on public.daily_harvest to anon,authenticated;
grant update(harvest_day,product_ids,enabled) on public.daily_harvest to authenticated;
create policy public_harvest on public.daily_harvest for select to anon
 using(enabled and harvest_day=(now() at time zone 'Asia/Kolkata')::date);
create policy signed_in_harvest on public.daily_harvest for select to authenticated
 using((select app_private.has_role('owner')) or (enabled and harvest_day=(now() at time zone 'Asia/Kolkata')::date));
create policy change_harvest on public.daily_harvest for update to authenticated
 using((select app_private.has_role('owner'))) with check((select app_private.has_role('owner')));
create function app_private.validate_harvest() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if new.harvest_day is distinct from (now() at time zone 'Asia/Kolkata')::date then
  raise exception 'A new day has started in India. Refresh and confirm the harvest again';end if;
 if coalesce(array_ndims(new.product_ids),1)<>1 or cardinality(new.product_ids)>24 or
  cardinality(new.product_ids)<>(select count(*) from public.products p where p.id=any(new.product_ids) and p.active)
 then raise exception 'Select up to 24 distinct active products';end if;
 new.revision:=gen_random_uuid();
 return new;
end $$;
revoke all on function app_private.validate_harvest() from public,anon,authenticated;
create trigger check_daily_harvest before update on public.daily_harvest for each row execute function app_private.validate_harvest();

create function app_private.audit_harvest() returns trigger language plpgsql security definer set search_path='' as $$
begin
 insert into public.owner_control_audit(actor_id,section,previous_state,new_state)
 values(auth.uid(),'store',jsonb_build_object('harvest_enabled',old.enabled,'harvest_count',cardinality(old.product_ids)),
  jsonb_build_object('harvest_enabled',new.enabled,'harvest_count',cardinality(new.product_ids),'harvest_revision',new.revision));
 return new;
end $$;
revoke all on function app_private.audit_harvest() from public,anon,authenticated;
create trigger audit_daily_harvest after update on public.daily_harvest for each row execute function app_private.audit_harvest();
