-- Promotions are independent of existing subscription earning rules. Nothing is enabled on upgrade.
create table public.reward_prizes (
 id uuid primary key,
 label text not null check(char_length(btrim(label)) between 1 and 70),
 kind text not null check(kind in ('credit','gift')),
 credit_amount numeric(12,2) not null check(credit_amount>=0 and credit_amount<=10000),
 weight int not null check(weight between 1 and 1000),
 remaining int not null check(remaining between 0 and 1000000),
 enabled boolean not null default false,
 wheel boolean not null default false,
 created_at timestamptz not null default now(),
 check((kind='credit' and credit_amount>0) or (kind='gift' and credit_amount=0))
);
create table public.reward_program (
 id int primary key check(id=1),
 spin_enabled boolean not null default false,
 daily_enabled boolean not null default false,
 membership_enabled boolean not null default false,
 referral_enabled boolean not null default false,
 streak_days int not null default 3 check(streak_days between 2 and 30),
 daily_prize uuid references public.reward_prizes(id),
 silver_days int not null default 10 check(silver_days between 1 and 10000),
 gold_days int not null default 30 check(gold_days>silver_days and gold_days<=10000),
 referrer_amount numeric(12,2) not null default 0 check(referrer_amount between 0 and 10000),
 referee_amount numeric(12,2) not null default 0 check(referee_amount between 0 and 10000),
 referral_minimum numeric(12,2) not null default 0 check(referral_minimum>=0),
 referral_personal int not null default 10 check(referral_personal between 1 and 10000),
 referral_total int not null default 100 check(referral_total between 1 and 1000000),
 revision uuid not null default gen_random_uuid(),
 wheel_version uuid not null default gen_random_uuid(),
 check(not daily_enabled or daily_prize is not null),
 check(not referral_enabled or (referrer_amount>0 and referee_amount>0 and referral_minimum>=referrer_amount+referee_amount))
);
insert into public.reward_program(id) values(1);
create table public.reward_referral_codes (
 user_id uuid primary key references auth.users(id),
 code text unique not null check(code ~ '^[0-9A-F]{12}$'),
 created_at timestamptz not null default now()
);
create table public.reward_referrals (
 id uuid primary key default gen_random_uuid(),
 referrer uuid not null references auth.users(id),
 referee uuid not null unique references auth.users(id),
 referrer_amount numeric(12,2) not null check(referrer_amount>0),
 referee_amount numeric(12,2) not null check(referee_amount>0),
 minimum_products numeric(12,2) not null check(minimum_products>=referrer_amount+referee_amount),
 status text not null default 'pending' check(status in ('pending','approved','rejected')),
 qualifying_order uuid unique references public.orders(id),
 reviewed_at timestamptz,
 reviewed_by uuid references auth.users(id),
 created_at timestamptz not null default now(),
 check(referrer<>referee),
 check((status='pending' and reviewed_at is null and reviewed_by is null and qualifying_order is null)
   or (status<>'pending' and reviewed_at is not null and reviewed_by is not null and ((status='approved')=(qualifying_order is not null))))
);
create index reward_referrals_referrer on public.reward_referrals(referrer,status);
create index reward_referrals_review on public.reward_referrals(status,created_at,id);
create table public.reward_awards (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id),
 source text not null check(source in ('spin','daily','referrer','referee')),
 prize_id uuid references public.reward_prizes(id),
 label text not null check(char_length(btrim(label)) between 1 and 100),
 kind text not null check(kind in ('credit','gift')),
 credit_amount numeric(12,2) not null check(credit_amount>=0),
 earned_day date not null default (now() at time zone 'Asia/Kolkata')::date,
 qualifying_day date,
 request_key uuid,
 referral_id uuid references public.reward_referrals(id),
 fulfillment_order uuid references public.orders(id),
 fulfilled_at timestamptz,
 fulfilled_by uuid references auth.users(id),
 created_at timestamptz not null default now(),
 check((kind='credit' and credit_amount>0 and fulfillment_order is null and fulfilled_at is null)
   or (kind='gift' and credit_amount=0)),
 check((source in ('spin','daily'))=(prize_id is not null)),
 check((source='spin')=(request_key is not null)),
 check((source='daily')=(qualifying_day is not null)),
 check(source<>'daily' or kind='gift'),
 check((source in ('referrer','referee'))=(referral_id is not null)),
 check(source not in ('referrer','referee') or kind='credit'),
 check((fulfilled_at is null)=(fulfilled_by is null)),
 check(fulfilled_at is null or fulfillment_order is not null)
);
create unique index reward_spin_once_day on public.reward_awards(user_id,earned_day) where source='spin';
create unique index reward_spin_retry on public.reward_awards(user_id,request_key) where source='spin';
create unique index reward_daily_once_day on public.reward_awards(user_id,earned_day) where source='daily';
create unique index reward_daily_once_qualifier on public.reward_awards(user_id,qualifying_day) where source='daily';
create unique index reward_referral_once on public.reward_awards(referral_id,source) where referral_id is not null;
create unique index reward_one_gift_each_source on public.reward_awards(fulfillment_order,source) where kind='gift' and fulfillment_order is not null;
create index reward_awards_user on public.reward_awards(user_id,created_at desc,id);
create index reward_awards_queue on public.reward_awards(created_at,id) where kind='gift' and fulfilled_at is null;
create index reward_delivery_days on public.orders(user_id,delivered_at) where status='delivered' and payment_status in ('verified','paid_cash');
alter table public.reward_prizes enable row level security;
alter table public.reward_program enable row level security;
alter table public.reward_referral_codes enable row level security;
alter table public.reward_referrals enable row level security;
alter table public.reward_awards enable row level security;
revoke all on public.reward_prizes,public.reward_program,public.reward_referral_codes,public.reward_referrals,public.reward_awards from public,anon,authenticated;
grant select on public.reward_prizes,public.reward_program,public.reward_referral_codes,public.reward_referrals,public.reward_awards to authenticated;
create policy "Owner reads prize definitions" on public.reward_prizes for select to authenticated using((select app_private.has_role('owner')));
create policy "Owner reads reward program" on public.reward_program for select to authenticated using((select app_private.has_role('owner')));
create policy "Owner reads referral codes" on public.reward_referral_codes for select to authenticated using((select app_private.has_role('owner')));
create policy "Owner reads referral review" on public.reward_referrals for select to authenticated using((select app_private.has_role('owner')));
create policy "Owner or customer reads reward awards" on public.reward_awards for select to authenticated
 using(user_id=(select auth.uid()) or (select app_private.has_role('owner')));
create policy "Assigned driver reads parcel gifts" on public.reward_awards for select to authenticated
 using(kind='gift' and fulfillment_order is not null and (select app_private.has_role('delivery'))
  and exists(select 1 from public.orders o where o.id=fulfillment_order and o.driver_id=(select auth.uid())));

-- Keep existing prepaid credits, rewards, and reservations exactly as they were. Promotional awards add
-- to the same non-cash reward balance, including for a customer who has never held a subscription.
create or replace view public.plan_balances with (security_invoker=true) as
 select user_id,sum(available_credit) as available_credit,sum(available_reward) as available_reward
 from (
  select user_id,earned_credit-case when status='ended' then 0 else applied_credit end as available_credit,
   case when payment_status='verified' then reward_on_verification else 0 end
    -case when status='ended' then 0 else reward_used end as available_reward from public.plan_progress
  union all
  select user_id,0::numeric,credit_amount from public.reward_awards where kind='credit'
 ) ledger group by user_id;

-- Internal eligibility. The caller always checks the signed-in identity; no user-supplied target
-- can claim an award or referral. Staff, deleted, banned, anonymous and unverified accounts cannot earn.
create function app_private.reward_customer_ok(p_user uuid) returns boolean language sql stable security invoker set search_path='' as $$
 select exists(select 1 from auth.users u join public.profiles p on p.id=u.id where u.id=p_user
   and u.email_confirmed_at is not null and u.deleted_at is null and not coalesce(u.is_anonymous,false)
   and (u.banned_until is null or u.banned_until<=now())
   and not exists(select 1 from public.user_roles r where r.user_id=u.id and r.role in ('owner','delivery')))
$$;

create function app_private.reward_delivery_streak(p_user uuid,p_days int) returns date
language sql stable security invoker set search_path='' as $$
 with today as (select (now() at time zone 'Asia/Kolkata')::date d),
 days as (select distinct (o.delivered_at at time zone 'Asia/Kolkata')::date d from public.orders o,today t
  where o.user_id=p_user and o.status='delivered' and o.payment_status in ('verified','paid_cash')
   and o.delivered_at>=((t.d-31)::timestamp at time zone 'Asia/Kolkata') and o.delivered_at<=now()),
 anchor as (select max(d) d from days)
 select a.d from anchor a,today t where a.d>=t.d-1 and a.d<=t.d
  and (select count(*) from days x where x.d between a.d-p_days+1 and a.d)=p_days
$$;

create function app_private.reward_qualifying_order(p_user uuid,p_minimum numeric) returns uuid
language sql stable security invoker set search_path='' as $$
 select o.id from public.orders o join public.billing_documents b on b.order_id=o.id and b.kind='invoice'
 where o.user_id=p_user and o.subscription_id is null and o.status='delivered'
  and o.payment_status in ('verified','paid_cash') and o.delivered_at is not null and b.settled_at is not null
  -- Qualification uses net product spend after discounts and recorded sales refunds;
  -- delivery, handling, surge and donations never count.
  and b.gross-b.discount-b.refunded>=p_minimum and b.gross-b.discount-b.refunded>0
 order by o.delivered_at,o.id limit 1
$$;

-- Owner writes use the program's row lock and optimistic revision; no direct client writes.
create function app_private.owner_save_reward_prize(p_id uuid,p_label text,p_kind text,p_credit numeric,
 p_weight int,p_remaining int,p_enabled boolean,p_wheel boolean,p_revision uuid) returns uuid
language plpgsql security definer set search_path='' as $$
declare cfg public.reward_program; old public.reward_prizes; label_text text:=btrim(p_label);
begin
 if auth.uid() is null or not app_private.has_role('owner') then raise exception 'Owner access required';end if;
 if p_id is null or label_text is null or char_length(label_text) not between 1 and 70 or p_kind is null or p_kind not in ('credit','gift')
  or p_credit is null or p_credit<>round(p_credit,2) or p_credit<0 or p_credit>10000
  or (p_kind='credit' and p_credit=0) or (p_kind='gift' and p_credit<>0)
  or p_weight is null or p_weight not between 1 and 1000 or p_remaining is null or p_remaining not between 0 and 1000000
  or p_enabled is null or p_wheel is null then raise exception 'Check reward name, type, amount, weight and available quantity';end if;
 select * into strict cfg from public.reward_program where id=1 for update;
 if p_revision is distinct from cfg.revision then raise exception 'Reward stock or settings changed. Refresh first';end if;
 select * into old from public.reward_prizes where id=p_id;
 if found and old.kind<>p_kind then raise exception 'Create a new prize to change its type';end if;
 if not found and (select count(*) from public.reward_prizes)>=60 then raise exception 'Maximum 60 prize definitions';end if;
 if p_enabled and p_wheel and (select count(*) from public.reward_prizes where enabled and wheel and id<>p_id)>=12
 then raise exception 'Enable no more than 12 wheel prizes';end if;
 insert into public.reward_prizes(id,label,kind,credit_amount,weight,remaining,enabled,wheel)
 values(p_id,label_text,p_kind,p_credit,p_weight,p_remaining,p_enabled,p_wheel)
 on conflict(id) do update set label=excluded.label,credit_amount=excluded.credit_amount,weight=excluded.weight,
 remaining=excluded.remaining,enabled=excluded.enabled,wheel=excluded.wheel;
 update public.reward_program set revision=gen_random_uuid(),wheel_version=gen_random_uuid() where id=1;
 return p_id;
end $$;

create function app_private.owner_set_reward_program(p_spin boolean,p_daily boolean,p_membership boolean,p_referral boolean,
 p_streak int,p_daily_prize uuid,p_silver int,p_gold int,p_referrer numeric,p_referee numeric,p_minimum numeric,
 p_personal int,p_total int,p_revision uuid) returns uuid
language plpgsql security definer set search_path='' as $$
declare cfg public.reward_program; rev uuid;
begin
 if auth.uid() is null or not app_private.has_role('owner') then raise exception 'Owner access required';end if;
 if p_spin is null or p_daily is null or p_membership is null or p_referral is null or p_streak is null or p_streak not between 2 and 30
  or p_silver is null or p_gold is null or p_silver<1 or p_gold<=p_silver or p_gold>10000
  or p_referrer is null or p_referee is null or p_minimum is null or p_referrer<>round(p_referrer,2)
  or p_referee<>round(p_referee,2) or p_minimum<>round(p_minimum,2)
  or p_referrer not between 0 and 10000 or p_referee not between 0 and 10000 or p_minimum not between 0 and 9999999999.99
  or p_personal is null or p_personal not between 1 and 10000 or p_total is null or p_total not between 1 and 1000000
  or (p_referral and (p_referrer<=0 or p_referee<=0 or p_minimum<p_referrer+p_referee))
 then raise exception 'Check reward thresholds, gift streak and referral limits';end if;
 select * into strict cfg from public.reward_program where id=1 for update;
 if cfg.revision is distinct from p_revision then raise exception 'Reward stock or settings changed. Refresh first';end if;
 if p_spin and not exists(select 1 from public.reward_prizes where enabled and wheel and remaining>0) then
  raise exception 'Add an enabled wheel prize with stock before enabling spins';end if;
 if p_daily_prize is not null and not exists(select 1 from public.reward_prizes where id=p_daily_prize and kind='gift') then
  raise exception 'Select a physical gift';end if;
 if p_daily and not exists(select 1 from public.reward_prizes where id=p_daily_prize and kind='gift' and enabled and remaining>0) then
  raise exception 'Choose an enabled daily gift with available stock';end if;
 update public.reward_program set spin_enabled=p_spin,daily_enabled=p_daily,membership_enabled=p_membership,referral_enabled=p_referral,
  streak_days=p_streak,daily_prize=p_daily_prize,silver_days=p_silver,gold_days=p_gold,referrer_amount=p_referrer,
  referee_amount=p_referee,referral_minimum=p_minimum,referral_personal=p_personal,referral_total=p_total,
  revision=gen_random_uuid(),wheel_version=gen_random_uuid() where id=1 returning revision into rev;
 return rev;
end $$;

-- Draw an unbiased integer from a cryptographically generated v4 UUID's first 32 random bits.
-- The program lock serializes all stock reservations and wheel edits.
create function app_private.spin_customer_reward(p_request uuid,p_version uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); cfg public.reward_program; p public.reward_prizes; a public.reward_awards;
 today date:=(now() at time zone 'Asia/Kolkata')::date; total bigint; bits bigint; pick bigint; ceiling bigint;
begin
 if uid is null or not app_private.reward_customer_ok(uid) then raise exception 'Verified customer account required';end if;
 if p_request is null then raise exception 'Missing spin request ID';end if;
 -- Same customer row lock as new prepaid-plan requests so new credit and its use serialize.
 perform 1 from public.profiles where id=uid for update;
 select * into a from public.reward_awards where user_id=uid and source='spin' and request_key=p_request;
 if found then return to_jsonb(a);end if;
 select * into a from public.reward_awards where user_id=uid and source='spin' and earned_day=today;
 if found then return to_jsonb(a);end if;
 select * into strict cfg from public.reward_program where id=1 for update;
 if not cfg.spin_enabled then raise exception 'The spin wheel is paused';end if;
 if cfg.wheel_version is distinct from p_version then raise exception 'Wheel rewards changed. Refresh and review the available prizes';end if;
 select sum(weight) into total from public.reward_prizes where enabled and wheel and remaining>0;
 if coalesce(total,0)=0 then raise exception 'No wheel prizes are currently available';end if;
 ceiling:=4294967296-mod(4294967296,total);
 loop
  bits:=('x'||substr(gen_random_uuid()::text,1,8))::bit(32)::bigint;
  exit when bits<ceiling;
 end loop;
 pick:=mod(bits,total)+1;
 select r.* into strict p from public.reward_prizes r join
 (select id,sum(weight) over(order by id) as running from public.reward_prizes where enabled and wheel and remaining>0) w on w.id=r.id
 where w.running>=pick order by w.running limit 1;
 insert into public.reward_awards(user_id,source,prize_id,label,kind,credit_amount,request_key)
 values(uid,'spin',p.id,p.label,p.kind,p.credit_amount,p_request) returning * into a;
 update public.reward_prizes set remaining=remaining-1 where id=p.id;
 update public.reward_program set revision=gen_random_uuid(),
 wheel_version=case when p.remaining=1 then gen_random_uuid() else wheel_version end where id=1;
 return to_jsonb(a);
end $$;

-- Referral codes have no contact details. The reward is reserved when an eligible new account
-- enters a code before its first order; the owner reviews only after an actual verified delivery.
create function app_private.get_customer_referral_code() returns text
language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); v text; cfg public.reward_program;
begin
 if uid is null or not app_private.reward_customer_ok(uid) then raise exception 'Verified customer account required';end if;
 perform 1 from public.profiles where id=uid for update;
 select code into v from public.reward_referral_codes where user_id=uid;if found then return v;end if;
 select * into strict cfg from public.reward_program where id=1 for update;
 if not cfg.referral_enabled then raise exception 'New referrals are paused';end if;
 for i in 1..5 loop
  v:=upper(substr(replace(gen_random_uuid()::text,'-',''),1,12));
  insert into public.reward_referral_codes(user_id,code) values(uid,v) on conflict do nothing;
  if found then return v;end if;
 end loop;
 raise exception 'Unable to generate referral code. Retry';
end $$;

create function app_private.apply_customer_referral(p_code text,p_version uuid) returns uuid
language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); inviter uuid; cfg public.reward_program; r public.reward_referrals; code_text text:=upper(btrim(p_code));
begin
 if uid is null or not app_private.reward_customer_ok(uid) then raise exception 'Verified customer account required';end if;
 if code_text is null or code_text !~ '^[0-9A-F]{12}$' then raise exception 'Enter a valid referral code';end if;
 perform 1 from public.profiles where id=uid for update;
 select user_id into inviter from public.reward_referral_codes where code=code_text;
 if not found or inviter=uid or not app_private.reward_customer_ok(inviter) then raise exception 'Referral code not eligible';end if;
 select * into r from public.reward_referrals where referee=uid;
 if found then
  if r.referrer=inviter then return r.id;end if;
  raise exception 'A referral is already recorded for your account';
 end if;
 if exists(select 1 from public.orders where user_id=uid) then raise exception 'Enter a referral before your first order request';end if;
 select * into strict cfg from public.reward_program where id=1 for update;
 if not cfg.referral_enabled then raise exception 'New referrals are paused';end if;
 if cfg.revision is distinct from p_version then raise exception 'Reward rules changed. Refresh before applying your code';end if;
 if (select count(*) from public.reward_referrals where referrer=inviter and status<>'rejected')>=cfg.referral_personal
 or (select count(*) from public.reward_referrals where status<>'rejected')>=cfg.referral_total
 then raise exception 'Referral capacity is currently full';end if;
 insert into public.reward_referrals(referrer,referee,referrer_amount,referee_amount,minimum_products)
 values(inviter,uid,cfg.referrer_amount,cfg.referee_amount,cfg.referral_minimum) returning * into r;
 return r.id;
end $$;

create function app_private.owner_review_referral(p_id uuid,p_approve boolean) returns void
language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); r public.reward_referrals; qualifying uuid;
begin
 if uid is null or not app_private.has_role('owner') then raise exception 'Owner access required';end if;
 if p_approve is null then raise exception 'Select a review decision';end if;
 select * into r from public.reward_referrals where id=p_id;
 if not found then raise exception 'Referral not found';end if;
 -- Stable lock order across both credit balances and prepaid-order reservations.
 perform 1 from public.profiles where id in (r.referrer,r.referee) order by id for update;
 select * into strict r from public.reward_referrals where id=p_id for update;
 if r.status<>'pending' then
  if (r.status='approved')=p_approve then return;end if;
  raise exception 'Referral was already reviewed';
 end if;
 if p_approve then
  if not app_private.reward_customer_ok(r.referrer) or not app_private.reward_customer_ok(r.referee) then raise exception 'Accounts are no longer eligible';end if;
  qualifying:=app_private.reward_qualifying_order(r.referee,r.minimum_products);
  if qualifying is null then raise exception 'A verified qualifying delivered one-time purchase is required';end if;
  perform 1 from public.billing_documents where order_id=qualifying and kind='invoice' for share;
  if app_private.reward_qualifying_order(r.referee,r.minimum_products) is distinct from qualifying then raise exception 'Qualifying purchase changed; review again';end if;
  insert into public.reward_awards(user_id,source,label,kind,credit_amount,referral_id) values
   (r.referrer,'referrer','Referral appreciation credit','credit',r.referrer_amount,r.id),
   (r.referee,'referee','Referral welcome credit','credit',r.referee_amount,r.id);
 end if;
 update public.reward_referrals set status=case when p_approve then 'approved' else 'rejected' end,
  qualifying_order=qualifying,reviewed_at=now(),reviewed_by=uid where id=p_id;
end $$;

-- Reserve a daily gift at assignment for today's or tomorrow's delivery. No product price or bill
-- is modified. The same helper is used if the owner needs to check an already assigned stop.
create function app_private.reserve_daily_reward(p_order uuid) returns uuid
language plpgsql security invoker set search_path='' as $$
declare o public.orders; cfg public.reward_program; p public.reward_prizes; qualifying date; result uuid;
 today date:=(now() at time zone 'Asia/Kolkata')::date;
begin
 select * into o from public.orders where id=p_order;
 if not found or o.status<>'assigned' or o.driver_id is null or o.delivery_date not between today and today+1
 or o.payment_status not in ('verified','cash_due') or not app_private.reward_customer_ok(o.user_id) then return null;end if;
 select * into strict cfg from public.reward_program where id=1 for update;
 if not cfg.daily_enabled then return null;end if;
 qualifying:=app_private.reward_delivery_streak(o.user_id,cfg.streak_days);
 if qualifying is null then return null;end if;
 if exists(select 1 from public.reward_awards where source='daily' and user_id=o.user_id
  and (earned_day=today or qualifying_day=qualifying or fulfillment_order=o.id)) then return null;end if;
 select * into p from public.reward_prizes where id=cfg.daily_prize and enabled and kind='gift' and remaining>0;
 if not found then return null;end if;
 insert into public.reward_awards(user_id,source,prize_id,label,kind,credit_amount,qualifying_day,fulfillment_order)
 values(o.user_id,'daily',p.id,p.label,'gift',0,qualifying,o.id) returning id into result;
 update public.reward_prizes set remaining=remaining-1 where id=p.id;
 update public.reward_program set revision=gen_random_uuid(),wheel_version=case when p.remaining=1 and p.wheel then gen_random_uuid() else wheel_version end where id=1;
 return result;
end $$;

create function app_private.attach_rewards_at_assignment() returns trigger
language plpgsql security definer set search_path='' as $$
declare today date:=(now() at time zone 'Asia/Kolkata')::date; pending_id uuid;
begin
 if new.status<>'assigned' or new.driver_id is null or new.delivery_date not between today and today+1
 or new.payment_status not in ('verified','cash_due') then return new;end if;
 if not exists(select 1 from public.reward_program where id=1 and daily_enabled)
  and not exists(select 1 from public.reward_awards where user_id=new.user_id and source='spin' and kind='gift' and fulfillment_order is null)
 then return new;end if;
 perform 1 from public.reward_program where id=1 for update;
 if not exists(select 1 from public.reward_awards where fulfillment_order=new.id and source='spin') then
  select id into pending_id from public.reward_awards where user_id=new.user_id and source='spin' and kind='gift' and fulfillment_order is null
   order by created_at,id limit 1;
  if found then update public.reward_awards set fulfillment_order=new.id where id=pending_id;end if;
 end if;
 perform app_private.reserve_daily_reward(new.id);
 return new;
end $$;
create trigger attach_rewards_at_assignment after update of status,driver_id on public.orders
 for each row when (new.status='assigned' and (old.status is distinct from new.status or old.driver_id is distinct from new.driver_id))
 execute function app_private.attach_rewards_at_assignment();

create function app_private.owner_reserve_daily_reward(p_order uuid) returns uuid
language plpgsql security definer set search_path='' as $$
declare answer uuid;
begin
 if auth.uid() is null or not app_private.has_role('owner') then raise exception 'Owner access required';end if;
 perform 1 from public.orders where id=p_order for update;
 if not found then raise exception 'Delivery not found';end if;
 answer:=app_private.reserve_daily_reward(p_order);
 if answer is null then raise exception 'No new daily gift available for this delivery. Check the streak, stock, dates and prior award';end if;
 return answer;
end $$;

create function app_private.owner_attach_reward_gift(p_award uuid,p_order uuid) returns void
language plpgsql security definer set search_path='' as $$
declare a public.reward_awards; o public.orders; former text;
begin
 if auth.uid() is null or not app_private.has_role('owner') then raise exception 'Owner access required';end if;
 -- Same order then program lock order as assignment trigger.
 select * into o from public.orders where id=p_order for update;
 if not found or o.status not in ('accepted','payment_verified','assigned') or o.delivery_date<(now() at time zone 'Asia/Kolkata')::date
 or o.payment_status not in ('verified','cash_due') then raise exception 'Choose an upcoming approved, paid or cash-due delivery';end if;
 perform 1 from public.reward_program where id=1 for update;
 select * into a from public.reward_awards where id=p_award for update;
 if not found or a.kind<>'gift' or a.fulfilled_at is not null or a.user_id<>o.user_id then raise exception 'Gift does not belong to this delivery';end if;
 if a.fulfillment_order=o.id then return;end if;
 if a.fulfillment_order is not null then
  select status into former from public.orders where id=a.fulfillment_order;
  if former not in ('not_delivered','rejected') then raise exception 'Gift is already attached to a delivery';end if;
 end if;
 if exists(select 1 from public.reward_awards where fulfillment_order=o.id and source=a.source and id<>a.id) then
  raise exception 'One gift of this type per delivery';end if;
 update public.reward_awards set fulfillment_order=o.id where id=a.id;
end $$;

create function app_private.owner_confirm_reward_gift(p_award uuid) returns void
language plpgsql security definer set search_path='' as $$
declare a public.reward_awards; uid uuid:=auth.uid();
begin
 if uid is null or not app_private.has_role('owner') then raise exception 'Owner access required';end if;
 select * into a from public.reward_awards where id=p_award;
 if not found or a.kind<>'gift' or a.fulfillment_order is null then raise exception 'Attach the gift to a delivery first';end if;
 perform 1 from public.orders where id=a.fulfillment_order and status='delivered' for update;
 if not found then raise exception 'Confirm the gift only after its delivery was completed';end if;
 perform 1 from public.reward_program where id=1 for update;
 select * into strict a from public.reward_awards where id=p_award for update;
 if a.fulfilled_at is not null then return;end if;
 if not exists(select 1 from public.orders where id=a.fulfillment_order and status='delivered') then raise exception 'Delivery changed. Refresh gift list';end if;
 update public.reward_awards set fulfilled_at=now(),fulfilled_by=uid where id=a.id;
end $$;

-- Only the caller's own reward information plus the current available prize projection.
create function app_private.customer_reward_overview() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare uid uuid:=auth.uid(); cfg public.reward_program; today date:=(now() at time zone 'Asia/Kolkata')::date;
 prizes jsonb:='[]'; awards jsonb:='[]'; spun jsonb; days int:=0; anchor date; gift_label text; code_text text; incoming jsonb;
 pending int; approved int; reward numeric:=0;
begin
 if uid is null or not app_private.reward_customer_ok(uid) then return null;end if;
 select * into strict cfg from public.reward_program where id=1;
 if cfg.spin_enabled then
  select coalesce(jsonb_agg(jsonb_build_object('id',id,'label',label,'kind',kind,'credit_amount',credit_amount,'weight',weight) order by id),'[]')
   into prizes from public.reward_prizes where enabled and wheel and remaining>0;
 end if;
 select to_jsonb(a) into spun from public.reward_awards a where user_id=uid and source='spin' and earned_day=today;
 select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc,x.id),'[]') into awards from
  (select id,source,label,kind,credit_amount,earned_day,fulfillment_order,fulfilled_at,created_at from public.reward_awards
   where user_id=uid order by (kind='gift' and fulfilled_at is null) desc,created_at desc,id limit 60) x;
 if cfg.membership_enabled then
  select count(distinct (delivered_at at time zone 'Asia/Kolkata')::date)::int into days from public.orders
   where user_id=uid and status='delivered' and payment_status in ('verified','paid_cash') and delivered_at is not null and delivered_at<=now();
 end if;
 if cfg.daily_enabled then
  anchor:=app_private.reward_delivery_streak(uid,cfg.streak_days);
  select label into gift_label from public.reward_prizes where id=cfg.daily_prize and enabled and kind='gift' and remaining>0;
 end if;
 select code into code_text from public.reward_referral_codes where user_id=uid;
 select jsonb_build_object('status',status,'credit',referee_amount,'minimum',minimum_products) into incoming from public.reward_referrals where referee=uid;
 select count(*) filter(where status='pending'),count(*) filter(where status='approved') into pending,approved from public.reward_referrals where referrer=uid;
 select coalesce(available_reward,0) into reward from public.plan_balances where user_id=uid;
 return jsonb_build_object('today',today,'revision',cfg.revision,'wheel_version',cfg.wheel_version,'spin_enabled',cfg.spin_enabled,
  'prizes',prizes,'today_spin',spun,'awards',awards,
  'membership_enabled',cfg.membership_enabled,'delivery_days',days,'silver_days',cfg.silver_days,'gold_days',cfg.gold_days,
  'membership',case when days>=cfg.gold_days then 'Gold' when days>=cfg.silver_days then 'Silver' else 'Green' end,
  'daily_enabled',cfg.daily_enabled,'daily_label',gift_label,'streak_days',cfg.streak_days,
  'daily_eligible',anchor is not null and gift_label is not null and not exists(select 1 from public.reward_awards where user_id=uid and source='daily' and (earned_day=today or qualifying_day=anchor)),
  'referral_enabled',cfg.referral_enabled,'referrer_amount',cfg.referrer_amount,'referee_amount',cfg.referee_amount,'minimum',cfg.referral_minimum,
  'referral_code',code_text,'incoming_referral',incoming,'pending_referrals',pending,'approved_referrals',approved,
  'can_enter_referral',cfg.referral_enabled and incoming is null and not exists(select 1 from public.orders where user_id=uid),
  'available_reward',coalesce(reward,0));
end $$;

create function app_private.owner_reward_referrals(p_offset int) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or not app_private.has_role('owner') then raise exception 'Owner access required';end if;
 if p_offset is null or p_offset<0 then raise exception 'Invalid page';end if;
 return coalesce((select jsonb_agg(to_jsonb(x) order by (x.status='pending') desc,x.created_at,x.id) from
  (select r.*,case when r.status='pending' then app_private.reward_qualifying_order(r.referee,r.minimum_products) else r.qualifying_order end as qualifying_candidate,
   c.code as referral_code from public.reward_referrals r join public.reward_referral_codes c on c.user_id=r.referrer
   order by (r.status='pending') desc,r.created_at,r.id offset p_offset limit 50) x),'[]');
end $$;

create function public.owner_save_reward_prize(p_id uuid,p_label text,p_kind text,p_credit numeric,
 p_weight int,p_remaining int,p_enabled boolean,p_wheel boolean,p_revision uuid) returns uuid
language sql security invoker set search_path='' as $$select app_private.owner_save_reward_prize(p_id,p_label,p_kind,p_credit,p_weight,p_remaining,p_enabled,p_wheel,p_revision)$$;
create function public.owner_set_reward_program(p_spin boolean,p_daily boolean,p_membership boolean,p_referral boolean,
 p_streak int,p_daily_prize uuid,p_silver int,p_gold int,p_referrer numeric,p_referee numeric,p_minimum numeric,
 p_personal int,p_total int,p_revision uuid) returns uuid
language sql security invoker set search_path='' as $$select app_private.owner_set_reward_program(p_spin,p_daily,p_membership,p_referral,p_streak,p_daily_prize,p_silver,p_gold,p_referrer,p_referee,p_minimum,p_personal,p_total,p_revision)$$;
create function public.spin_customer_reward(p_request uuid,p_version uuid) returns jsonb
language sql security invoker set search_path='' as $$select app_private.spin_customer_reward(p_request,p_version)$$;
create function public.get_customer_referral_code() returns text
language sql security invoker set search_path='' as $$select app_private.get_customer_referral_code()$$;
create function public.apply_customer_referral(p_code text,p_version uuid) returns uuid
language sql security invoker set search_path='' as $$select app_private.apply_customer_referral(p_code,p_version)$$;
create function public.owner_review_referral(p_id uuid,p_approve boolean) returns void
language sql security invoker set search_path='' as $$select app_private.owner_review_referral(p_id,p_approve)$$;
create function public.owner_reserve_daily_reward(p_order uuid) returns uuid
language sql security invoker set search_path='' as $$select app_private.owner_reserve_daily_reward(p_order)$$;
create function public.owner_attach_reward_gift(p_award uuid,p_order uuid) returns void
language sql security invoker set search_path='' as $$select app_private.owner_attach_reward_gift(p_award,p_order)$$;
create function public.owner_confirm_reward_gift(p_award uuid) returns void
language sql security invoker set search_path='' as $$select app_private.owner_confirm_reward_gift(p_award)$$;
create function public.customer_reward_overview() returns jsonb
language sql security invoker stable set search_path='' as $$select app_private.customer_reward_overview()$$;
create function public.owner_reward_referrals(p_offset int) returns jsonb
language sql security invoker stable set search_path='' as $$select app_private.owner_reward_referrals(p_offset)$$;
revoke all on function
 app_private.reward_customer_ok(uuid),
 app_private.reward_delivery_streak(uuid,int),
 app_private.reward_qualifying_order(uuid,numeric),
 app_private.reserve_daily_reward(uuid),
 app_private.attach_rewards_at_assignment(),
 app_private.owner_save_reward_prize(uuid,text,text,numeric,int,int,boolean,boolean,uuid),
 public.owner_save_reward_prize(uuid,text,text,numeric,int,int,boolean,boolean,uuid),
 app_private.owner_set_reward_program(boolean,boolean,boolean,boolean,int,uuid,int,int,numeric,numeric,numeric,int,int,uuid),
 public.owner_set_reward_program(boolean,boolean,boolean,boolean,int,uuid,int,int,numeric,numeric,numeric,int,int,uuid),
 app_private.spin_customer_reward(uuid,uuid),
 public.spin_customer_reward(uuid,uuid),
 app_private.get_customer_referral_code(),
 public.get_customer_referral_code(),
 app_private.apply_customer_referral(text,uuid),
 public.apply_customer_referral(text,uuid),
 app_private.owner_review_referral(uuid,boolean),
 public.owner_review_referral(uuid,boolean),
 app_private.owner_reserve_daily_reward(uuid),
 public.owner_reserve_daily_reward(uuid),
 app_private.owner_attach_reward_gift(uuid,uuid),
 public.owner_attach_reward_gift(uuid,uuid),
 app_private.owner_confirm_reward_gift(uuid),
 public.owner_confirm_reward_gift(uuid),
 app_private.customer_reward_overview(),
 public.customer_reward_overview(),
 app_private.owner_reward_referrals(int),
 public.owner_reward_referrals(int)
 from public,anon,authenticated;
grant execute on function
 app_private.owner_save_reward_prize(uuid,text,text,numeric,int,int,boolean,boolean,uuid),
 public.owner_save_reward_prize(uuid,text,text,numeric,int,int,boolean,boolean,uuid),
 app_private.owner_set_reward_program(boolean,boolean,boolean,boolean,int,uuid,int,int,numeric,numeric,numeric,int,int,uuid),
 public.owner_set_reward_program(boolean,boolean,boolean,boolean,int,uuid,int,int,numeric,numeric,numeric,int,int,uuid),
 app_private.spin_customer_reward(uuid,uuid),
 public.spin_customer_reward(uuid,uuid),
 app_private.get_customer_referral_code(),
 public.get_customer_referral_code(),
 app_private.apply_customer_referral(text,uuid),
 public.apply_customer_referral(text,uuid),
 app_private.owner_review_referral(uuid,boolean),
 public.owner_review_referral(uuid,boolean),
 app_private.owner_reserve_daily_reward(uuid),
 public.owner_reserve_daily_reward(uuid),
 app_private.owner_attach_reward_gift(uuid,uuid),
 public.owner_attach_reward_gift(uuid,uuid),
 app_private.owner_confirm_reward_gift(uuid),
 public.owner_confirm_reward_gift(uuid),
 app_private.customer_reward_overview(),
 public.customer_reward_overview(),
 app_private.owner_reward_referrals(int),
 public.owner_reward_referrals(int)
 to authenticated;
