-- Independent switches let the owner moderate privately before publishing.
alter table public.settings
 add column reviews_enabled boolean not null default false,
 add column reviews_public boolean not null default false,
 add column review_revision uuid not null default gen_random_uuid();

create table app_private.product_reviews (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id) on delete cascade,
 product_id uuid not null references public.products(id) on delete cascade,
 order_id uuid not null references public.orders(id) on delete cascade,
 rating integer not null check (rating between 1 and 5),
 body text not null check (char_length(body) between 1 and 600),
 state text not null default 'pending' check(state in ('pending','approved','hidden')),
 reason text,
 revised_at timestamptz not null default now(),
 moderated_at timestamptz,
 revision uuid not null default gen_random_uuid(),
 unique(user_id,product_id),
 check ((state='pending')=(moderated_at is null)),
 check ((state='hidden')=(reason is not null))
);
create index review_order on app_private.product_reviews(order_id);
create index review_product on app_private.product_reviews(product_id,state,moderated_at desc,id);
create index review_queue on app_private.product_reviews(state,revised_at desc,id);
-- Retain a moderation log without retaining withdrawn text or customer details.
create table app_private.review_events (
 id bigint generated always as identity primary key,
 occurred_at timestamptz not null default now(),
 actor uuid,
 action text not null,
 review_id uuid,
 product_id uuid,
 reason text,
 accepting boolean,
 published boolean
);
alter table app_private.product_reviews enable row level security;
alter table app_private.review_events enable row level security;
revoke all on app_private.product_reviews,app_private.review_events from public,anon,authenticated;

-- Orders contain the physical packs, including packs delivered in a combo.
create function app_private.purchased_products(p_user uuid)
returns table(product_id uuid,order_id uuid) language sql stable security invoker set search_path='' as $$
 select distinct on (v.product_id) v.product_id,o.id
 from public.orders o join public.order_items i on i.order_id=o.id
 join public.variants v on v.id=i.variant_id
 where o.user_id=p_user and o.status='delivered' and o.delivered_at<=now()
   and o.payment_status in ('verified','paid_cash') and not app_private.route_skipped(o.id)
 order by v.product_id,o.delivered_at desc,o.id
$$;

create function app_private.my_product_reviews() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare uid uuid:=auth.uid(); enabled boolean;
begin
 if uid is null then raise exception 'Sign in to see reviews';end if;
 select reviews_enabled and app_private.reward_customer_ok(uid) into enabled from public.settings where id=1;
 return jsonb_build_object('enabled',enabled,'products',coalesce((
  select jsonb_agg(jsonb_build_object('id',p.id,'name',p.name_en,'te',p.name_te,
    'eligible',enabled and p.active and b.order_id is not null,'state',r.state,'rating',r.rating,
    'body',r.body,'reason',r.reason,'revision',r.revision) order by r.revised_at desc nulls last,p.name_en)
  from app_private.purchased_products(uid) b
  full join (select * from app_private.product_reviews where user_id=uid) r using(product_id)
  join public.products p on p.id=coalesce(b.product_id,r.product_id)
  where r.id is not null or (enabled and p.active)
 ),'[]'::jsonb));
end $$;

create function app_private.save_product_review(p_product uuid,p_revision uuid,p_rating int,p_body text,p_withdraw boolean)
returns void language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); allowed boolean; purchase uuid; current_row app_private.product_reviews;
 clean text:=regexp_replace(p_body,'^[[:space:]]+|[[:space:]]+$','','g');
begin
 if uid is null then raise exception 'Sign in to manage reviews';end if;
 select reviews_enabled into allowed from public.settings where id=1 for share;
 select * into current_row from app_private.product_reviews where user_id=uid and product_id=p_product for update;
 if current_row.revision is distinct from p_revision then raise exception 'Review changed. Refresh before saving';end if;
 if p_withdraw then
  if current_row.id is null then raise exception 'Review no longer exists';end if;
  delete from app_private.product_reviews where id=current_row.id;
  insert into app_private.review_events(action,review_id,product_id) values('withdrawn',current_row.id,p_product);
  return;
 end if;
 if not coalesce(allowed,false) then raise exception 'New reviews are paused';end if;
 if not app_private.reward_customer_ok(uid) then raise exception 'A verified customer account is required';end if;
 if p_rating is null or p_rating not between 1 and 5 or clean is null or char_length(clean) not between 1 and 600
 then raise exception 'Select 1 to 5 stars and write up to 600 characters';end if;
 if clean ~* '(@|https?://|www[.]|[0-9]([ .()+-]*[0-9]){9})'
 then raise exception 'Remove contact details, long numbers and links before submitting';end if;
 select b.order_id into purchase from app_private.purchased_products(uid) b join public.products p on p.id=b.product_id
 where b.product_id=p_product and p.active;
 if purchase is null then raise exception 'A paid, delivered purchase of this product is required';end if;
 if current_row.id is null then
  insert into app_private.product_reviews(user_id,product_id,order_id,rating,body)
    values(uid,p_product,purchase,p_rating,clean) on conflict(user_id,product_id) do nothing;
  if not found then raise exception 'Review already submitted. Refresh before saving';end if;
 else
  update app_private.product_reviews set rating=p_rating,body=clean,order_id=purchase,state='pending',reason=null,
   revised_at=now(),moderated_at=null,revision=gen_random_uuid() where id=current_row.id;
 end if;
end $$;

create function app_private.review_dashboard(p_state text,p_offset int) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or not coalesce(app_private.has_role('owner'),false) then raise exception 'Owner access required';end if;
 if p_state is null or p_state not in ('pending','approved','hidden') or p_offset is null or p_offset<0 then raise exception 'Invalid review page';end if;
 return jsonb_build_object(
  'settings',(select jsonb_build_object('enabled',reviews_enabled,'published',reviews_public,'revision',review_revision) from public.settings where id=1),
  'counts',(select jsonb_build_object('pending',count(*) filter(where state='pending'),'approved',count(*) filter(where state='approved'),
             'hidden',count(*) filter(where state='hidden')) from app_private.product_reviews),
  'items',coalesce((select jsonb_agg(t order by t.revised_at desc,t.id) from (
    select r.id,r.revision,p.name_en as product,r.rating,r.body,r.revised_at,r.reason,p.active
    from app_private.product_reviews r join public.products p on p.id=r.product_id
    where r.state=p_state order by r.revised_at desc,r.id limit 10 offset p_offset) t),'[]'::jsonb),
  'history',coalesce((select jsonb_agg(t order by t.id desc) from (
    select e.id,e.action,e.occurred_at,p.name_en as product,e.reason,e.accepting,e.published
    from app_private.review_events e left join public.products p on p.id=e.product_id order by e.id desc limit 20) t),'[]'::jsonb));
end $$;

create function app_private.owner_review_settings(p_revision uuid,p_enabled boolean,p_public boolean)
returns void language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or not coalesce(app_private.has_role('owner'),false) then raise exception 'Owner access required';end if;
 update public.settings set reviews_enabled=p_enabled,reviews_public=p_public,review_revision=gen_random_uuid()
  where id=1 and review_revision=p_revision;
 if not found then raise exception 'Settings changed. Refresh before saving';end if;
 insert into app_private.review_events(actor,action,accepting,published) values(auth.uid(),'settings',p_enabled,p_public);
end $$;

create function app_private.moderate_review(p_id uuid,p_revision uuid,p_approve boolean,p_reason text)
returns void language plpgsql security definer set search_path='' as $$
declare r app_private.product_reviews; title text;
begin
 if auth.uid() is null or not coalesce(app_private.has_role('owner'),false) then raise exception 'Owner access required';end if;
 if p_approve is null or (not p_approve and coalesce(p_reason,'') not in ('Personal details','Off topic','Spam or advertising','Abusive content','Needs clarification'))
 then raise exception 'Choose a moderation reason';end if;
 update app_private.product_reviews set state=case when p_approve then 'approved' else 'hidden' end,
   reason=case when not p_approve then p_reason end,moderated_at=now(),revision=gen_random_uuid()
 where id=p_id and revision=p_revision and state<>case when p_approve then 'approved' else 'hidden' end returning * into r;
 if not found then raise exception 'Review changed or withdrawn. Refresh before moderating';end if;
 select name_en into title from public.products where id=r.product_id;
 insert into app_private.review_events(actor,action,review_id,product_id,reason) values(auth.uid(),r.state,r.id,r.product_id,r.reason);
 insert into public.notifications(user_id,kind,message,related_id)
 values(r.user_id,'product_review','Your review of '||title||case when p_approve then ' was approved.' else ' is hidden. Reason: '||r.reason||'.' end,r.product_id);
end $$;

-- Public calls may only read anonymized, explicitly approved content on active products.
create function app_private.product_ratings() returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_object_agg(t.product_id,jsonb_build_object('average',t.average,'count',t.n)),'{}'::jsonb)
 from (select r.product_id,round(avg(r.rating),1) as average,count(*) as n
  from app_private.product_reviews r join public.products p on p.id=r.product_id
  where (select reviews_public from public.settings where id=1) and p.active and r.state='approved' group by r.product_id) t
$$;
create function app_private.published_reviews(p_product uuid,p_offset int) returns jsonb
language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('rating',t.rating,'body',t.body) order by t.moderated_at desc,t.id),'[]'::jsonb)
 from (select r.rating,r.body,r.moderated_at,r.id from app_private.product_reviews r join public.products p on p.id=r.product_id
  where (select reviews_public from public.settings where id=1) and p.active and r.state='approved' and r.product_id=p_product
   and p_offset>=0 order by r.moderated_at desc,r.id limit 11 offset greatest(0,p_offset)) t
$$;

create function public.my_product_reviews() returns jsonb language sql stable security invoker set search_path='' as $$select app_private.my_product_reviews()$$;
create function public.save_product_review(p_product uuid,p_revision uuid,p_rating int,p_body text,p_withdraw boolean) returns void language sql security invoker set search_path='' as $$select app_private.save_product_review(p_product,p_revision,p_rating,p_body,p_withdraw)$$;
create function public.review_dashboard(p_state text,p_offset int) returns jsonb language sql stable security invoker set search_path='' as $$select app_private.review_dashboard(p_state,p_offset)$$;
create function public.owner_review_settings(p_revision uuid,p_enabled boolean,p_public boolean) returns void language sql security invoker set search_path='' as $$select app_private.owner_review_settings(p_revision,p_enabled,p_public)$$;
create function public.moderate_review(p_id uuid,p_revision uuid,p_approve boolean,p_reason text) returns void language sql security invoker set search_path='' as $$select app_private.moderate_review(p_id,p_revision,p_approve,p_reason)$$;
create function public.product_ratings() returns jsonb language sql stable security invoker set search_path='' as $$select app_private.product_ratings()$$;
create function public.published_reviews(p_product uuid,p_offset int) returns jsonb language sql stable security invoker set search_path='' as $$select app_private.published_reviews(p_product,p_offset)$$;

revoke all on function app_private.purchased_products(uuid),
 app_private.my_product_reviews(),public.my_product_reviews(),
 app_private.save_product_review(uuid,uuid,int,text,boolean),public.save_product_review(uuid,uuid,int,text,boolean),
 app_private.review_dashboard(text,int),public.review_dashboard(text,int),
 app_private.owner_review_settings(uuid,boolean,boolean),public.owner_review_settings(uuid,boolean,boolean),
 app_private.moderate_review(uuid,uuid,boolean,text),public.moderate_review(uuid,uuid,boolean,text),
 app_private.product_ratings(),public.product_ratings(),app_private.published_reviews(uuid,int),public.published_reviews(uuid,int)
 from public,anon,authenticated;
grant execute on function app_private.my_product_reviews(),public.my_product_reviews(),
 app_private.save_product_review(uuid,uuid,int,text,boolean),public.save_product_review(uuid,uuid,int,text,boolean),
 app_private.review_dashboard(text,int),public.review_dashboard(text,int),
 app_private.owner_review_settings(uuid,boolean,boolean),public.owner_review_settings(uuid,boolean,boolean),
 app_private.moderate_review(uuid,uuid,boolean,text),public.moderate_review(uuid,uuid,boolean,text) to authenticated;
grant execute on function app_private.product_ratings(),public.product_ratings(),app_private.published_reviews(uuid,int),public.published_reviews(uuid,int)
 to anon,authenticated;
