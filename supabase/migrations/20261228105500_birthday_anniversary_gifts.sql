-- Calendar preferences stay out of profiles, shared order records and public settings.
create table app_private.occasion_offers(
 occasion text primary key check(occasion in ('birthday','anniversary')),
 enabled boolean not null default false,
 prize_id uuid references public.reward_prizes(id),
 days int not null default 7 check(days between 1 and 31),
 greeting text not null default '' check(char_length(greeting)<=160),
 revision uuid not null default gen_random_uuid(),
 check(not enabled or prize_id is not null)
);
insert into app_private.occasion_offers(occasion,greeting) values
 ('birthday','Happy birthday from Devi Krupa Organic Farms!'),
 ('anniversary','Happy anniversary from Devi Krupa Organic Farms!');
create table app_private.occasion_dates(
 user_id uuid not null references auth.users(id) on delete cascade,
 occasion text not null references app_private.occasion_offers(occasion),
 month_day integer not null check(month_day between 101 and 1231),
 accepted_prize uuid not null references public.reward_prizes(id),
 accepted_label text not null,
 revision uuid not null default gen_random_uuid(),
 primary key(user_id,occasion)
);
create index occasion_dates_offer on app_private.occasion_dates(occasion,accepted_prize);
create table app_private.occasion_changes(
 id bigint generated always as identity primary key,updated_at timestamptz not null default now(),
 actor uuid not null, occasion text not null, enabled boolean not null, gift text, days int not null
);
alter table app_private.occasion_offers enable row level security;
alter table app_private.occasion_dates enable row level security;
alter table app_private.occasion_changes enable row level security;
revoke all on app_private.occasion_offers,app_private.occasion_dates,app_private.occasion_changes from public,anon,authenticated;

-- The award snapshot references a physical prize, with one reservation per occasion year.
-- The qualifying year is distinct from the assignment year for windows spanning New Year.
alter table public.reward_awards
 drop constraint reward_awards_source_check,
 drop constraint reward_awards_check1,
 add column occasion_year int,
 add constraint reward_awards_source_check check(source in ('spin','daily','referrer','referee','birthday','anniversary')),
 add constraint reward_awards_prize_source check((source in ('spin','daily','birthday','anniversary'))=(prize_id is not null)),
 add constraint occasion_award_fields check((source in ('birthday','anniversary'))=(occasion_year is not null)
   and (occasion_year is null or kind='gift'));
create unique index occasion_award_once on public.reward_awards(user_id,source,occasion_year) where occasion_year is not null;

create function app_private.occasion_day(p_md int,p_year int) returns date language sql immutable strict security invoker set search_path='' as $$
 select case when p_md=229 then make_date(p_year,3,1)-1 else make_date(p_year,p_md/100,p_md%100) end
$$;
create function app_private.occasion_start(p_md int,p_day date) returns date language sql immutable strict security invoker set search_path='' as $$
 select app_private.occasion_day(p_md,y-case when app_private.occasion_day(p_md,y)>p_day then 1 else 0 end)
 from (select extract(year from p_day)::int as y) t
$$;

create function app_private.owner_occasion_offers() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare today date:=(now() at time zone 'Asia/Kolkata')::date;
begin
 if auth.uid() is null or not coalesce(app_private.has_role('owner'),false) then raise exception 'Owner access required';end if;
 return jsonb_build_object(
  'offers',(select jsonb_agg(to_jsonb(c)||jsonb_build_object(
   'enrolled',(select count(*) from app_private.occasion_dates d where d.occasion=c.occasion),
   'upcoming',(select count(*) from app_private.occasion_dates d join public.reward_prizes p on p.id=c.prize_id
    where d.occasion=c.occasion and d.accepted_prize=p.id and d.accepted_label=p.label
    and app_private.occasion_start(d.month_day,today+29)>=today),
   'pending',(select count(*) from public.reward_awards a where a.source=c.occasion and a.fulfilled_at is null),
   'handed',(select count(*) from public.reward_awards a where a.source=c.occasion and a.fulfilled_at is not null)
  ) order by c.occasion desc) from app_private.occasion_offers c),
  'changes',coalesce((select jsonb_agg(x order by x.id desc) from (select id,updated_at,occasion,enabled,gift,days
    from app_private.occasion_changes order by id desc limit 10) x),'[]'::jsonb));
end $$;

create function app_private.owner_save_occasion(p_occasion text,p_enabled boolean,p_prize uuid,p_days int,p_greeting text,p_revision uuid)
returns void language plpgsql security definer set search_path='' as $$
declare gift public.reward_prizes;
begin
 if auth.uid() is null or not coalesce(app_private.has_role('owner'),false) then raise exception 'Owner access required';end if;
 if p_enabled is null or p_days is null or p_days not between 1 and 31 or char_length(p_greeting)>160
 then raise exception 'Choose 1 to 31 days and a greeting of up to 160 characters';end if;
 perform 1 from public.reward_program where id=1 for update;
 select * into gift from public.reward_prizes where id=p_prize and kind='gift';
 if (p_prize is not null and gift.id is null) or (p_enabled and not coalesce(gift.enabled,false))
 then raise exception 'Choose an enabled physical gift';end if;
 update app_private.occasion_offers set enabled=p_enabled,prize_id=p_prize,days=p_days,
  greeting=btrim(coalesce(p_greeting,'')),revision=gen_random_uuid()
 where occasion=p_occasion and revision=p_revision;
 if not found then raise exception 'Offer changed. Refresh before saving';end if;
 insert into app_private.occasion_changes(actor,occasion,enabled,gift,days) values(auth.uid(),p_occasion,p_enabled,gift.label,p_days);
end $$;

create function app_private.my_occasions() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare uid uuid:=auth.uid();
begin
 if uid is null or not app_private.reward_customer_ok(uid) then return '[]'::jsonb;end if;
 return coalesce((select jsonb_agg(jsonb_build_object('occasion',c.occasion,'enabled',c.enabled and coalesce(p.enabled,false),
   'gift',case when c.enabled and p.enabled then p.label end,'available',c.enabled and p.enabled and p.remaining>0,
   'days',c.days,'offer_revision',c.revision,'month_day',d.month_day,'revision',d.revision,
   'accepted',coalesce(d.accepted_prize=p.id and d.accepted_label=p.label,false)) order by c.occasion desc)
  from app_private.occasion_offers c left join public.reward_prizes p on p.id=c.prize_id
  left join app_private.occasion_dates d on d.occasion=c.occasion and d.user_id=uid
  where (c.enabled and p.enabled) or d.user_id is not null),'[]'::jsonb);
end $$;

-- A null month/day deletes consent even if the offer is paused. The client cannot set the recipient.
create function app_private.save_occasion_date(p_occasion text,p_month_day int,p_revision uuid,p_offer_revision uuid,p_label text)
returns void language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); cfg app_private.occasion_offers; gift public.reward_prizes;
begin
 if uid is null then raise exception 'Sign in first';end if;
 if p_month_day is null then
  delete from app_private.occasion_dates where user_id=uid and occasion=p_occasion and revision=p_revision;
  if not found then raise exception 'Date changed. Refresh before removing';end if;
  return;
 end if;
 if not app_private.reward_customer_ok(uid) then raise exception 'Verified customer account required';end if;
 begin
  perform make_date(2000,p_month_day/100,p_month_day%100);
 exception when datetime_field_overflow then raise exception 'Choose a valid month and day';end;
 perform 1 from public.reward_program where id=1 for share;
 select * into cfg from app_private.occasion_offers where occasion=p_occasion and enabled and revision=p_offer_revision;
 if not found then raise exception 'Offer changed or paused. Refresh before saving';end if;
 select * into gift from public.reward_prizes where id=cfg.prize_id and enabled and kind='gift' and label=p_label;
 if not found then raise exception 'Gift changed. Refresh before agreeing';end if;
 if p_revision is null then
  insert into app_private.occasion_dates(user_id,occasion,month_day,accepted_prize,accepted_label)
   values(uid,p_occasion,p_month_day,gift.id,gift.label) on conflict do nothing;
 else
  update app_private.occasion_dates set month_day=p_month_day,accepted_prize=gift.id,accepted_label=gift.label,revision=gen_random_uuid()
  where user_id=uid and occasion=p_occasion and revision=p_revision;
 end if;
 if not found then raise exception 'Date changed. Refresh before saving';end if;
end $$;

-- Share the program lock with the spin wheel, daily prizes, owner edits and delivery handover.
create function app_private.reserve_occasion_gifts(p_order uuid) returns int language plpgsql security invoker set search_path='' as $$
declare o public.orders; offer record; start_day date; yr int; awarded uuid; n int:=0;
begin
 select * into o from public.orders where id=p_order;
 if not found or o.status is distinct from 'assigned' or o.driver_id is null or o.user_id is null
  or o.delivery_date is null or not isfinite(o.delivery_date) or o.delivery_date<(now() at time zone 'Asia/Kolkata')::date
  or coalesce(o.payment_status,'') not in ('verified','cash_due') then return 0;end if;
 if not exists(select from app_private.occasion_dates d join app_private.occasion_offers c using(occasion)
   where d.user_id=o.user_id and c.enabled) then return 0;end if;
 if not app_private.reward_customer_ok(o.user_id) or app_private.route_skipped(o.id) then return 0;end if;
 perform 1 from public.reward_program where id=1 for update;
 for offer in select c.occasion,c.days,c.greeting,d.month_day,p.id,p.label,p.wheel
   from app_private.occasion_dates d join app_private.occasion_offers c using(occasion)
   join public.reward_prizes p on p.id=c.prize_id and p.id=d.accepted_prize and p.label=d.accepted_label
   where d.user_id=o.user_id and c.enabled and p.enabled and p.kind='gift' order by c.occasion desc for share of d
 loop
  start_day:=app_private.occasion_start(offer.month_day,o.delivery_date);
  if o.delivery_date>=start_day+offer.days then continue;end if;
  yr:=extract(year from start_day)::int;
  if not exists(select from public.reward_prizes where id=offer.id and remaining>0) then continue;end if;
  insert into public.reward_awards(user_id,source,prize_id,label,kind,credit_amount,fulfillment_order,occasion_year)
   values(o.user_id,offer.occasion,offer.id,offer.label,'gift',0,o.id,yr) on conflict do nothing returning id into awarded;
  if not found then continue;end if;
  update public.reward_prizes set remaining=remaining-1 where id=offer.id;
  update public.reward_program set revision=gen_random_uuid(),wheel_version=case
    when offer.wheel and (select remaining from public.reward_prizes where id=offer.id)=0 then gen_random_uuid() else wheel_version end where id=1;
  insert into public.notifications(user_id,kind,message,related_id)
   values(o.user_id,'occasion_gift',concat_ws(' ',nullif(offer.greeting,''),'Free '||offer.occasion||' gift reserved for order '||left(o.id::text,8)||' · '||offer.label||'. No extra charge.'),awarded);
  n:=n+1;
 end loop;
 return n;
end $$;

create function app_private.assign_occasion_gifts() returns trigger language plpgsql security definer set search_path='' as $$
begin perform app_private.reserve_occasion_gifts(new.id);return new;end $$;
create trigger assign_occasion_gifts after insert or update of status,driver_id,delivery_date,payment_status on public.orders
 for each row when (new.status='assigned' and new.driver_id is not null)
 execute function app_private.assign_occasion_gifts();

create function app_private.owner_check_occasion_gifts(p_order uuid) returns int language plpgsql security definer set search_path='' as $$
declare n int;
begin
 if auth.uid() is null or not coalesce(app_private.has_role('owner'),false) then raise exception 'Owner access required';end if;
 perform 1 from public.orders where id=p_order for update;
 n:=app_private.reserve_occasion_gifts(p_order);
 if n=0 then raise exception 'No new gifts due. Check the delivery date, consent, stock and prior reservations';end if;
 return n;
end $$;

create function public.my_occasions() returns jsonb language sql stable security invoker set search_path='' as $$select app_private.my_occasions()$$;
create function public.save_occasion_date(p_occasion text,p_month_day int,p_revision uuid,p_offer_revision uuid,p_label text) returns void
language sql security invoker set search_path='' as $$select app_private.save_occasion_date(p_occasion,p_month_day,p_revision,p_offer_revision,p_label)$$;
create function public.owner_occasion_offers() returns jsonb language sql stable security invoker set search_path='' as $$select app_private.owner_occasion_offers()$$;
create function public.owner_save_occasion(p_occasion text,p_enabled boolean,p_prize uuid,p_days int,p_greeting text,p_revision uuid) returns void
language sql security invoker set search_path='' as $$select app_private.owner_save_occasion(p_occasion,p_enabled,p_prize,p_days,p_greeting,p_revision)$$;
create function public.owner_check_occasion_gifts(p_order uuid) returns int language sql security invoker set search_path='' as $$select app_private.owner_check_occasion_gifts(p_order)$$;

revoke all on function app_private.occasion_day(int,int),app_private.occasion_start(int,date),app_private.assign_occasion_gifts(),app_private.reserve_occasion_gifts(uuid),
 app_private.my_occasions(),public.my_occasions(),app_private.save_occasion_date(text,int,uuid,uuid,text),public.save_occasion_date(text,int,uuid,uuid,text),
 app_private.owner_occasion_offers(),public.owner_occasion_offers(),app_private.owner_save_occasion(text,boolean,uuid,int,text,uuid),public.owner_save_occasion(text,boolean,uuid,int,text,uuid),
 app_private.owner_check_occasion_gifts(uuid),public.owner_check_occasion_gifts(uuid) from public,anon,authenticated;
grant execute on function app_private.my_occasions(),public.my_occasions(),
 app_private.save_occasion_date(text,int,uuid,uuid,text),public.save_occasion_date(text,int,uuid,uuid,text),
 app_private.owner_occasion_offers(),public.owner_occasion_offers(),app_private.owner_save_occasion(text,boolean,uuid,int,text,uuid),public.owner_save_occasion(text,boolean,uuid,int,text,uuid),
 app_private.owner_check_occasion_gifts(uuid),public.owner_check_occasion_gifts(uuid) to authenticated;
