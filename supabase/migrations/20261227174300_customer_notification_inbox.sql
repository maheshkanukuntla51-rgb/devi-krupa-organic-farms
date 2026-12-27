-- Keep business events and their dashboard entries in the same transaction.
-- A receipt belongs to one authenticated customer. No outbound provider is involved.
alter table public.notifications
 add column read_at timestamptz,
 add column related_id uuid,
 add column reminder_day date;
create index notifications_customer_time on public.notifications(user_id,created_at desc,id desc)
 where delivery_channel='in_app';
create unique index notifications_reminder_once on public.notifications(user_id,related_id,reminder_day)
 where reminder_day is not null;
create unique index notifications_invitation on public.notifications(user_id,kind)
 where kind='launch_invitation' and delivery_channel='in_app';

create function app_private.invite_registered(p_user uuid) returns void
language sql security definer set search_path='' as $$
 insert into public.notifications(user_id,kind,message,related_id)
 select r.user_id,'launch_invitation','The farm is ready to review your selections. Please confirm or update your interest. This does not place an order.',r.id
 from public.registrations r
 where (p_user is null or r.user_id=p_user) and r.response is null
 and exists(select from public.settings where id=1 and launch_announced and registration_open)
 on conflict(user_id,kind) where kind='launch_invitation' and delivery_channel='in_app'
 do update set read_at=null,status='queued',related_id=excluded.related_id,created_at=clock_timestamp()
$$;
revoke all on function app_private.invite_registered(uuid) from public,anon,authenticated;

create function app_private.registration_notice() returns trigger
language plpgsql security definer set search_path='' as $$
declare reply text;
begin
 if tg_op='INSERT' then
  insert into public.notifications(user_id,kind,message,related_id)
  values(new.user_id,'registration','Your pre-launch registration is saved. No order or payment was created.',new.id);
  perform app_private.invite_registered(new.user_id);
 elsif new.response is distinct from old.response then
  reply:=case new.response when 'interested' then 'Interested' when 'not_interested' then 'Not interested'
    when 'modify_products' then 'Modify products' when 'contact_me' then 'Contact me' end;
  insert into public.notifications(user_id,kind,message,related_id)
  values(new.user_id,'interest',coalesce('Your response was saved as “'||reply||'”.','Your launch response was cleared.'),new.id);
  if new.response is null then perform app_private.invite_registered(new.user_id);end if;
 end if;
 return new;
end $$;
revoke all on function app_private.registration_notice() from public,anon,authenticated;
create trigger registration_notice after insert or update of response on public.registrations
 for each row execute function app_private.registration_notice();

create function app_private.launch_notice() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if new.id=1 and new.launch_announced and new.registration_open and not (old.launch_announced and old.registration_open) then
   perform app_private.invite_registered(null);
 end if;
 if new.id=1 and new.ordering_open and not old.ordering_open then
   insert into public.notifications(user_id,kind,message,related_id)
   select user_id,'store_open','Orders have opened. Review your saved selections and prices before placing a request.',id
   from public.registrations where response='interested';
 end if;
 return new;
end $$;
revoke all on function app_private.launch_notice() from public,anon,authenticated;
create trigger launch_notice after update of launch_announced,registration_open,ordering_open on public.settings
 for each row execute function app_private.launch_notice();

create function app_private.order_notice() returns trigger
language plpgsql security definer set search_path='' as $$
declare topic text; detail text; ref text; slot text;
begin
 if tg_op='INSERT' and new.plan_day>1 then return new;end if;
 ref:=case when new.subscription_id is null then 'Order '||left(new.id::text,8)
   else 'Plan '||left(new.subscription_id::text,8)||' · Day '||new.plan_day end;
 slot:=to_char(new.delivery_date,'DD Mon YYYY')||' · '||coalesce(new.delivery_slot,'Time pending')||' IST';
 if tg_op='INSERT' then
  topic:='order_requested';detail:='Your request is saved for owner review.';
 elsif new.status is distinct from old.status then
  case new.status
   when 'accepted' then topic:='order_accepted';detail:='The farm accepted your request. Check the bill for payment details.';
   when 'rejected' then topic:='order_rejected';detail:='The farm declined this request. Please contact the farm if you need help.';
   when 'assigned' then topic:='scheduled';detail:='A driver was assigned for '||slot||'.';
   when 'out_for_delivery' then topic:='on_route';detail:='Your delivery is on the way for '||slot||'.';
   when 'delivered' then topic:='completed';detail:='Delivery recorded for '||to_char(new.delivery_date,'DD Mon YYYY')||'. You can review the parcel photo in your account.';
   when 'not_delivered' then topic:='missed';detail:='Delivery could not be completed. Review the reason in your account.';
   else null;
  end case;
 elsif new.status='assigned' and (new.driver_id is distinct from old.driver_id
    or new.delivery_date is distinct from old.delivery_date or new.delivery_slot is distinct from old.delivery_slot) then
  topic:='scheduled';detail:='Your delivery assignment changed for '||slot||'.';
 end if;
 if topic is not null then
  insert into public.notifications(user_id,kind,message,related_id)
   values(new.user_id,topic,ref||' · '||detail,coalesce(new.subscription_id,new.id));
 end if;
 if tg_op='UPDATE' and new.payment_status in ('verified','paid_cash')
    and old.payment_status not in ('verified','paid_cash') and coalesce(new.plan_day,1)=1 then
  insert into public.notifications(user_id,kind,message,related_id)
   values(new.user_id,'payment_confirmed',ref||case when new.payment_method='plan_credit'
     then ' · Plan credit applied.' else ' · Payment verified.' end||
     case when new.subscription_id is null then ' Delivery window · ' else ' First delivery · ' end||slot||'.',
     coalesce(new.subscription_id,new.id));
 end if;
 return new;
end $$;
revoke all on function app_private.order_notice() from public,anon,authenticated;
create trigger order_notice after insert or update of status,payment_status,driver_id,delivery_date,delivery_slot
 on public.orders for each row execute function app_private.order_notice();

create function app_private.payment_notice() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if new.status='rejected' and old.status is distinct from new.status then
  insert into public.notifications(user_id,kind,message,related_id)
  select o.user_id,'payment_review','Bill '||left(o.id::text,8)||' · Your payment could not be verified. Review the bill before trying again.',coalesce(o.subscription_id,o.id)
  from public.orders o where o.id=new.order_id and o.payment_status='unverified';
 end if;
 return new;
end $$;
revoke all on function app_private.payment_notice() from public,anon,authenticated;
create trigger payment_notice after update of status on public.payments
 for each row execute function app_private.payment_notice();

-- Evaluate plan dates on the server when the dashboard opens or refreshes.
-- Old prompts disappear when the customer renews, the term ends or a request is pending.
create function app_private.customer_inbox(p_account uuid,p_read uuid[],p_unread boolean,p_offset integer)
 returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); today date:=(now() at time zone 'Asia/Kolkata')::date;
 term public.subscriptions; due uuid; result jsonb;
begin
 if uid is null or uid is distinct from p_account then raise exception 'Sign in again to view your updates.';end if;
 if p_offset is null or p_offset<0 or p_unread is null or cardinality(p_read)>10 then
   raise exception 'Refresh your updates.';end if;

 if not exists(select from public.subscriptions where user_id=uid and status='pending') then
  select * into term from public.subscriptions where user_id=uid and payment_status='verified' and invoice_id is not null
   order by created_at desc,id desc limit 1;
  if found and term.status='active' and today between greatest(term.start_date,term.end_date-2) and term.end_date then
   due:=term.id;
   if not exists(select from public.notifications where user_id=uid and related_id=due and reminder_day=today) then
    insert into public.notifications(user_id,kind,message,related_id,reminder_day)
    values(uid,case when term.plan='trial7' then 'trial_ending' else 'renewal' end,
     case when term.plan='trial7' then 'Your trial' else 'Your subscription' end||
     case when term.end_date=today then ' ends today.' when term.end_date=today+1 then ' ends tomorrow.' else ' ends in two days.' end||
     ' Review a new plan to continue or let this one end. There is no automatic charge.',due,today)
    on conflict do nothing;
   end if;
  end if;
 end if;

 if cardinality(p_read)>0 then
  update public.notifications set read_at=clock_timestamp(),status='delivered'
   where user_id=uid and delivery_channel='in_app' and status in ('queued','delivered')
     and read_at is null and id=any(p_read);
 end if;

 with visible as materialized (
  select n.id,n.kind,n.message,n.created_at,n.read_at,n.related_id
  from public.notifications n
  where n.user_id=uid and n.delivery_channel='in_app' and n.status in ('queued','delivered')
    and (n.reminder_day is null or (n.reminder_day=today and n.related_id=due))
    and (n.kind<>'launch_invitation' or exists(
      select from public.registrations r join public.settings s on s.id=1
      where r.user_id=uid and r.response is null and r.id=n.related_id and s.registration_open and s.launch_announced))
    and (n.kind<>'store_open' or exists(select from public.settings s where s.id=1 and s.ordering_open))
 ), page as (
  select * from visible where not p_unread or read_at is null order by created_at desc,id desc limit 10 offset p_offset
 )
 select jsonb_build_object(
   'unread',(select count(*) from visible where read_at is null),
   'total',(select count(*) from visible where not p_unread or read_at is null),
   'items',coalesce((select jsonb_agg(to_jsonb(page) order by created_at desc,id desc) from page),'[]'::jsonb)
 ) into result;
 return result;
end $$;
create function public.customer_inbox(p_account uuid,p_read uuid[] default '{}',p_unread boolean default false,p_offset integer default 0)
 returns jsonb language sql security invoker set search_path='' as $$
 select app_private.customer_inbox(p_account,p_read,p_unread,p_offset)
$$;
revoke all on function app_private.customer_inbox(uuid,uuid[],boolean,integer),public.customer_inbox(uuid,uuid[],boolean,integer)
 from public,anon,authenticated;
grant execute on function app_private.customer_inbox(uuid,uuid[],boolean,integer),public.customer_inbox(uuid,uuid[],boolean,integer)
 to authenticated;
