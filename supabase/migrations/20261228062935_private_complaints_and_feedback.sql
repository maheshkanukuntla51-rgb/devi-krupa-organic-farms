-- These switches control intake only. A customer can always follow up on an existing case.
alter table public.settings
 add column complaints_enabled boolean not null default false,
 add column feedback_enabled boolean not null default false,
 add column support_revision uuid not null default gen_random_uuid();

create table app_private.support_tickets (
 id uuid primary key default gen_random_uuid(),
 ref bigint generated always as identity unique,
 user_id uuid not null references auth.users(id) on delete cascade,
 order_id uuid references public.orders(id) on delete set null,
 kind text not null check(kind in ('complaint','feedback')),
 topic text not null check(topic in ('quality','safety','delivery','payment','subscription','website','other')),
 subject text not null check(char_length(subject) between 1 and 100),
 rating integer check(rating is null or (rating between 1 and 5 and kind='feedback')),
 state text not null default 'open' check(state in ('open','progress','waiting','resolved')),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 revision uuid not null default gen_random_uuid()
);
create index tickets_by_customer on app_private.support_tickets(user_id,updated_at desc);
create index tickets_by_order on app_private.support_tickets(order_id);
create index tickets_by_state on app_private.support_tickets(state,updated_at desc);
create table app_private.support_messages (
 id bigint generated always as identity primary key,
 ticket_id uuid not null references app_private.support_tickets(id) on delete cascade,
 author uuid references auth.users(id) on delete set null,
 request_key uuid not null,
 from_owner boolean not null,
 action text not null check(action in ('new','reply','reopen','progress','waiting','resolved')),
 body text not null check(char_length(body) between 1 and 2000),
 sent_at timestamptz not null default now(),
 unique(author,request_key)
);
create index messages_by_ticket on app_private.support_messages(ticket_id,id);
create table app_private.support_changes (
 id bigint generated always as identity primary key,
 actor uuid not null, changed_at timestamptz not null default now(),
 complaints boolean not null, feedback boolean not null
);
alter table app_private.support_tickets enable row level security;
alter table app_private.support_messages enable row level security;
alter table app_private.support_changes enable row level security;
-- No client table access, including authenticated staff. Access is checked inside each operation.
revoke all on app_private.support_tickets,app_private.support_messages,app_private.support_changes from public,anon,authenticated;

create function app_private.support_access(p_owner boolean) returns uuid language plpgsql stable security invoker set search_path='' as $$
declare uid uuid:=auth.uid();
begin
 if uid is null or p_owner is null then raise exception 'Sign in to use support';end if;
 if p_owner then
  if not coalesce(app_private.has_role('owner'),false) then raise exception 'Owner access required';end if;
 elsif not coalesce(app_private.reward_customer_ok(uid),false) then
  raise exception 'Use a verified customer account';
 end if;
 return uid;
end $$;

create function app_private.owner_support_settings(p_revision uuid,p_complaints boolean,p_feedback boolean)
returns void language plpgsql security definer set search_path='' as $$
declare uid uuid:=app_private.support_access(true);
begin
 update public.settings set complaints_enabled=p_complaints,feedback_enabled=p_feedback,support_revision=gen_random_uuid()
 where id=1 and support_revision=p_revision;
 if not found then raise exception 'Settings changed. Refresh before saving';end if;
 insert into app_private.support_changes(actor,complaints,feedback) values(uid,p_complaints,p_feedback);
end $$;

create function app_private.support_queue(p_owner boolean,p_state text,p_kind text,p_topic text,p_ref text,p_offset int)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare uid uuid:=app_private.support_access(p_owner);result jsonb; config public.settings;
begin
 if p_offset is null or p_offset<0 or coalesce(p_state,'') not in ('all','open','progress','waiting','resolved')
   or coalesce(p_kind,'') not in ('all','complaint','feedback')
   or coalesce(p_topic,'') not in ('all','quality','safety','delivery','payment','subscription','website','other')
   or coalesce(p_ref,'') !~ '^[0-9]{0,18}$' then raise exception 'Check the ticket filters';end if;
 select * into strict config from public.settings where id=1;
 with filtered as (
  select t.id,t.ref,t.state,t.topic,t.kind,t.subject,t.updated_at,t.rating
  from app_private.support_tickets t
  where (p_owner or t.user_id=uid) and (p_kind='all' or t.kind=p_kind)
    and (p_topic='all' or t.topic=p_topic) and (coalesce(p_ref,'')='' or t.ref=nullif(p_ref,'')::bigint)
 ),numbers as (
  select count(*) as total,count(*) filter(where state='open') as open,count(*) filter(where state='waiting') as waiting,
   count(*) filter(where state='progress') as progress,count(*) filter(where state='resolved') as resolved from filtered
 ),page as (
  select * from filtered where p_state='all' or state=p_state
  order by (state='resolved'),updated_at desc,ref desc limit 10 offset p_offset
 )
 select jsonb_build_object('counts',(select to_jsonb(numbers) from numbers),
   'items',coalesce((select jsonb_agg(page order by (state='resolved'),updated_at desc,ref desc) from page),'[]'::jsonb),
   'complaints',config.complaints_enabled,'feedback',config.feedback_enabled,
   'has_history',exists(select from app_private.support_tickets where p_owner or user_id=uid)) into result;
 if p_owner then
  result:=result||jsonb_build_object('revision',config.support_revision,'changes',coalesce(
   (select jsonb_agg(x order by x.id desc) from (select id,changed_at,complaints,feedback from app_private.support_changes order by id desc limit 10) x),'[]'::jsonb));
 elsif config.complaints_enabled or config.feedback_enabled then
  result:=result||jsonb_build_object('orders',coalesce(
   (select jsonb_agg(x order by x.created_at desc,x.id) from (select id,created_at,delivery_date from public.orders
    where user_id=uid order by created_at desc,id limit 50) x),'[]'::jsonb));
 end if;
 return result;
end $$;

create function app_private.support_thread(p_owner boolean,p_ticket uuid,p_before bigint)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare uid uuid:=app_private.support_access(p_owner);ticket app_private.support_tickets;
begin
 select * into ticket from app_private.support_tickets where id=p_ticket and (p_owner or user_id=uid);
 if not found then raise exception 'Ticket unavailable';end if;
 return jsonb_build_object('id',ticket.id,'ref',ticket.ref,'subject',ticket.subject,'state',ticket.state,'topic',ticket.topic,
  'kind',ticket.kind,'rating',ticket.rating,'revision',ticket.revision,'order_id',ticket.order_id,
  'customer',case when p_owner then (select first_name from public.profiles where id=ticket.user_id) end,
  'messages',coalesce((select jsonb_agg(m order by m.id desc) from (
   select id,from_owner,action,body,sent_at from app_private.support_messages
   where ticket_id=p_ticket and (p_before is null or id<p_before) order by id desc limit 31) m),'[]'::jsonb));
end $$;

-- Idempotent requests, one ticket per opening message, and no payment or order mutations.
create function app_private.support_post(p_owner boolean,p_ticket uuid,p_revision uuid,p_action text,p_body text,p_details jsonb,p_key uuid)
returns uuid language plpgsql security definer set search_path='' as $$
declare
 uid uuid:=app_private.support_access(p_owner);
 record_row app_private.support_tickets; previous app_private.support_messages;
 cfg public.settings; body_text text:=regexp_replace(p_body,'^[[:space:]]+|[[:space:]]+$','','g');
 order_key uuid; stars integer; heading text; next_state text;
begin
 if p_key is null or p_action is null or body_text is null or char_length(body_text) not between 1 and 2000
 then raise exception 'Write a message of 1 to 2000 characters';end if;
 -- Serialize retries for this account, including the first submission before a ticket exists.
 perform 1 from public.profiles where id=uid for update;
 select * into previous from app_private.support_messages where author=uid and request_key=p_key;
 if found then
  if previous.action<>p_action or previous.body<>body_text or previous.from_owner<>p_owner
    or (p_action<>'new' and previous.ticket_id is distinct from p_ticket) then raise exception 'Request changed. Refresh your tickets';end if;
  return previous.ticket_id;
 end if;
 if p_action='new' then
  if p_owner or p_ticket is not null or p_revision is not null or jsonb_typeof(p_details) is distinct from 'object'
    or coalesce(p_details->>'kind','') not in ('complaint','feedback')
    or coalesce(p_details->>'topic','') not in ('quality','safety','delivery','payment','subscription','website','other')
    then raise exception 'Choose a ticket type and topic';end if;
  select * into strict cfg from public.settings where id=1 for share;
  if (p_details->>'kind'='complaint' and not cfg.complaints_enabled) or (p_details->>'kind'='feedback' and not cfg.feedback_enabled)
   then raise exception 'New submissions of this type are paused';end if;
  heading:=btrim(regexp_replace(p_details->>'subject','[[:space:]]+',' ','g'));
  if heading is null or char_length(heading) not between 1 and 100 then raise exception 'Enter a short subject';end if;
  if p_details->>'rating' is not null then
   if p_details->>'kind'<>'feedback' or p_details->>'rating' !~ '^[1-5]$' then raise exception 'Check the feedback rating';end if;
   stars:=(p_details->>'rating')::integer;
  end if;
  order_key:=(p_details->>'order_id')::uuid;
  if order_key is not null and not exists(select from public.orders where id=order_key and user_id=uid)
   then raise exception 'Choose an order from your account';end if;
  insert into app_private.support_tickets(user_id,order_id,kind,topic,subject,rating)
  values(uid,order_key,p_details->>'kind',p_details->>'topic',heading,stars) returning * into record_row;
 else
  select * into record_row from app_private.support_tickets where id=p_ticket and (p_owner or user_id=uid) for update;
  if not found then raise exception 'Ticket unavailable';end if;
  if record_row.revision is distinct from p_revision then raise exception 'This conversation changed. Refresh it before replying';end if;
  if p_owner then
   if p_action not in ('progress','waiting','resolved') or record_row.state='resolved' then raise exception 'Choose a valid support action';end if;
   next_state:=p_action;
  else
   if p_action<>(case when record_row.state='resolved' then 'reopen' else 'reply' end) then raise exception 'Choose reply or reopen';end if;
   next_state:='open';
  end if;
  update app_private.support_tickets set state=next_state,updated_at=clock_timestamp(),revision=gen_random_uuid()
    where id=record_row.id;
 end if;
 insert into app_private.support_messages(ticket_id,author,request_key,from_owner,action,body)
 values(record_row.id,uid,p_key,p_owner,p_action,body_text);
 if p_owner then
  insert into public.notifications(user_id,kind,message,related_id)
  values(record_row.user_id,'support_ticket','Ticket #'||record_row.ref||
    case p_action when 'resolved' then ' was marked resolved. Reopen it if you still need help.'
    when 'waiting' then ' needs your reply.' else ' has a new reply from the farm.' end,record_row.id);
 end if;
 return record_row.id;
end $$;

create function public.owner_support_settings(p_revision uuid,p_complaints boolean,p_feedback boolean)
returns void language sql security invoker set search_path='' as $$select app_private.owner_support_settings(p_revision,p_complaints,p_feedback)$$;
create function public.support_queue(p_owner boolean,p_state text,p_kind text,p_topic text,p_ref text,p_offset int)
returns jsonb language sql stable security invoker set search_path='' as $$select app_private.support_queue(p_owner,p_state,p_kind,p_topic,p_ref,p_offset)$$;
create function public.support_thread(p_owner boolean,p_ticket uuid,p_before bigint)
returns jsonb language sql stable security invoker set search_path='' as $$select app_private.support_thread(p_owner,p_ticket,p_before)$$;
create function public.support_post(p_owner boolean,p_ticket uuid,p_revision uuid,p_action text,p_body text,p_details jsonb,p_key uuid)
returns uuid language sql security invoker set search_path='' as $$select app_private.support_post(p_owner,p_ticket,p_revision,p_action,p_body,p_details,p_key)$$;
revoke all on function app_private.support_access(boolean),
 app_private.owner_support_settings(uuid,boolean,boolean),public.owner_support_settings(uuid,boolean,boolean),
 app_private.support_queue(boolean,text,text,text,text,int),public.support_queue(boolean,text,text,text,text,int),
 app_private.support_thread(boolean,uuid,bigint),public.support_thread(boolean,uuid,bigint),
 app_private.support_post(boolean,uuid,uuid,text,text,jsonb,uuid),public.support_post(boolean,uuid,uuid,text,text,jsonb,uuid)
 from public,anon,authenticated;
grant execute on function app_private.owner_support_settings(uuid,boolean,boolean),public.owner_support_settings(uuid,boolean,boolean),
 app_private.support_queue(boolean,text,text,text,text,int),public.support_queue(boolean,text,text,text,text,int),
 app_private.support_thread(boolean,uuid,bigint),public.support_thread(boolean,uuid,bigint),
 app_private.support_post(boolean,uuid,uuid,text,text,jsonb,uuid),public.support_post(boolean,uuid,uuid,text,text,jsonb,uuid)
 to authenticated;
