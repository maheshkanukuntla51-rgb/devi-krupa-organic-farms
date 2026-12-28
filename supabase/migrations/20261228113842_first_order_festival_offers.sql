-- Keep the original order coupon, pricing, usage limits and immutable bill snapshot.
alter table public.order_coupons
 add column offer_type text not null default 'regular' check (offer_type in ('regular','welcome','festival')),
 add column offer_title text not null default '' check (char_length(offer_title)<=60),
 add constraint special_offer_terms check (
   (offer_type='regular' or (isfinite(starts_on) and isfinite(ends_on)))
   and (offer_type<>'welcome' or per_customer=1)
   and (offer_type<>'festival' or char_length(btrim(offer_title))>0));
-- Existing owner-only RLS applies. The type, like the code, cannot be changed after creation.
grant update(offer_title) on public.order_coupons to authenticated;

create or replace view public.owner_coupon_usage with (security_invoker=true) as
 select c.id,c.code,c.kind,c.value,c.minimum,c.starts_on,c.ends_on,c.per_customer,c.total_limit,c.active,c.revision,
 count(o.id)::int as reserved_uses,c.offer_type,c.offer_title,coalesce(sum(o.coupon_discount),0) as reserved_discount
 from public.order_coupons c left join public.orders o on o.coupon_id=c.id and o.status<>'rejected'
 group by c.id;
revoke all on public.owner_coupon_usage from public,anon,authenticated;
grant select on public.owner_coupon_usage to authenticated;

create table app_private.offer_changes(
 id bigint generated always as identity primary key,
 changed_at timestamptz not null default now(), actor uuid,
 code text not null, offer_type text not null, offer_title text not null, active boolean not null,
 kind text not null, value numeric not null, minimum numeric not null, starts_on date not null,
 ends_on date not null, per_customer int not null, total_limit int
);
alter table app_private.offer_changes enable row level security;
revoke all on app_private.offer_changes from public,anon,authenticated;
create function app_private.note_offer_change() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if tg_op='UPDATE' and new.offer_type is distinct from old.offer_type then
  raise exception 'Offer type is fixed. Create a new code instead';
 end if;
 insert into app_private.offer_changes(actor,code,offer_type,offer_title,active,kind,value,minimum,starts_on,ends_on,per_customer,total_limit)
 values(auth.uid(),new.code,new.offer_type,new.offer_title,new.active,new.kind,new.value,new.minimum,new.starts_on,new.ends_on,new.per_customer,new.total_limit);
 return new;
end $$;
create trigger keep_offer_history after insert or update on public.order_coupons
 for each row execute function app_private.note_offer_change();

create function app_private.owner_offer_changes() returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or not coalesce(app_private.has_role('owner'),false) then raise exception 'Owner access required';end if;
 return coalesce((select jsonb_agg(to_jsonb(x)-'actor' order by x.id desc)
   from (select * from app_private.offer_changes order by id desc limit 20) x),'[]'::jsonb);
end $$;
create function public.owner_offer_changes() returns jsonb
language sql stable security invoker set search_path='' as $$select app_private.owner_offer_changes()$$;

-- A pending request reserves the first purchase. A rejected request releases it.
-- Plans with a rejected invoice are ignored, as are explicitly rejected plan payments.
create function app_private.first_purchase_available(p_user uuid) returns boolean
language sql stable security invoker set search_path='' as $$
 select not exists(select 1 from public.orders where user_id=p_user and status is distinct from 'rejected')
 and not exists(select 1 from public.subscriptions s where s.user_id=p_user
   and s.payment_status is distinct from 'rejected'
   and not exists(select 1 from public.orders o where o.id=s.invoice_id and o.user_id=p_user and o.status='rejected'))
$$;

create or replace function app_private.available_order_coupons() returns jsonb
language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('code',c.code,'kind',c.kind,'value',c.value,
   'minimum',c.minimum,'ends_on',c.ends_on,'offer_type',c.offer_type,'offer_title',c.offer_title)
   order by case c.offer_type when 'welcome' then 0 when 'festival' then 1 else 2 end,c.ends_on,c.code),'[]'::jsonb)
 from public.order_coupons c cross join lateral (
   select count(*) as used,count(*) filter(where o.user_id=(select auth.uid())) as personal
   from public.orders o where o.coupon_id=c.id and o.status<>'rejected'
 ) tally
 where (select auth.uid()) is not null and c.active and exists(select 1 from public.settings where id=1 and coupons_enabled)
   and (now() at time zone 'Asia/Kolkata')::date between c.starts_on and c.ends_on
   and tally.personal<c.per_customer and (c.total_limit is null or tally.used<c.total_limit)
   and (c.offer_type='regular' or (select app_private.reward_customer_ok(auth.uid())))
   and (c.offer_type<>'welcome' or (select app_private.first_purchase_available(auth.uid())))
$$;

-- create_direct_order already locks the profile and code and verifies the full price.
-- Enforce eligibility even for a stale cart or a code sent without opening checkout.
create function app_private.check_special_offer() returns trigger
language plpgsql security definer set search_path='' as $$
declare c public.order_coupons;
begin
 select * into strict c from public.order_coupons where id=new.coupon_id for share;
 if c.offer_type='regular' then return new;end if;
 if tg_op='UPDATE' then raise exception 'Request a new order for this offer';end if;
 if new.user_id is null or new.subscription_id is not null or new.coupon_code is distinct from c.code
    or not c.active or (clock_timestamp() at time zone 'Asia/Kolkata')::date not between c.starts_on and c.ends_on
    or not app_private.reward_customer_ok(new.user_id)
 then raise exception 'Offer unavailable. Refresh and review your order';end if;
 if c.offer_type='welcome' then
   perform 1 from public.profiles where id=new.user_id for update;
   if not app_private.first_purchase_available(new.user_id) then
    raise exception 'Welcome offers are for your first order only. Refresh and choose another offer';
   end if;
 end if;
 return new;
end $$;
create trigger check_special_offer before insert on public.orders for each row
 when (new.coupon_id is not null) execute function app_private.check_special_offer();
create trigger prevent_reusing_rejected_offer before update of status on public.orders for each row
 when (old.status='rejected' and new.status<>'rejected' and old.coupon_id is not null)
 execute function app_private.check_special_offer();
revoke all on function app_private.first_purchase_available(uuid),app_private.note_offer_change(),
 app_private.check_special_offer(),app_private.owner_offer_changes(),public.owner_offer_changes()
 from public,anon,authenticated;
grant execute on function app_private.owner_offer_changes(),public.owner_offer_changes() to authenticated;
