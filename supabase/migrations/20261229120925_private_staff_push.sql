-- A device belongs to one authenticated staff session. Nothing is sent by default.
create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;
create table app_private.team_devices(
 id uuid primary key default gen_random_uuid(), actor uuid not null references auth.users(id) on delete cascade,
 role text not null check(role in ('owner','delivery')), login uuid not null, endpoint text not null unique, keys jsonb not null,
 delivered text[] not null default '{}', pending text[] not null default '{}',
 lease uuid, retry_at timestamptz not null default now(), failures int not null default 0
);
create index staff_device_user on app_private.team_devices(actor);
create table app_private.push_tickets(ticket uuid primary key, expires timestamptz not null);
alter table app_private.team_devices enable row level security;
alter table app_private.push_tickets enable row level security;
revoke all on app_private.team_devices,app_private.push_tickets from public,anon,authenticated;

create function app_private.device_active(d app_private.team_devices) returns boolean language sql stable security invoker set search_path='' as $$
 select exists(select from auth.sessions s join auth.users u on u.id=s.user_id
  join public.user_roles r on r.user_id=s.user_id where s.user_id=d.actor and s.id=d.login and r.role::text=d.role
  and (s.not_after is null or s.not_after>now()) and u.deleted_at is null and (u.banned_until is null or u.banned_until<=now()))
$$;
create function app_private.team_device(p_action text,p_data jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid();sid uuid:=(auth.jwt()->>'session_id')::uuid;address text:=p_data->>'endpoint';k jsonb:=p_data->'keys';
 kind text:=case when app_private.has_role('owner') then 'owner' when app_private.has_role('delivery') then 'delivery' end;
begin
 if uid is null or kind is null or sid is null then raise exception 'Staff session required';end if;
 if p_action='off' then
  delete from app_private.team_devices where endpoint=address and actor=uid;
  return 'false';
 elsif p_action='status' then
  return to_jsonb(exists(select from app_private.team_devices d where actor=uid and login=sid and endpoint=address and app_private.device_active(d)));
 end if;
 if p_action is distinct from 'on' or not exists(select from app_private.team_rules where push and public_key is not null)
  or not exists(select from auth.sessions s where s.id=sid and s.user_id=uid and (s.not_after is null or s.not_after>now()))
  then raise exception 'Device alerts unavailable';end if;
 if length(address)>1800 or coalesce(address,'') !~ '^https://(fcm[.]googleapis[.]com|([a-z0-9-]+[.])?push[.]services[.]mozilla[.]com|([a-z0-9-]+[.])?web[.]push[.]apple[.]com|([a-z0-9-]+[.])?notify[.]windows[.]com)/[a-zA-Z0-9._~%+/=?:&-]+$'
  or coalesce(k->>'p256dh','') !~ '^B[A-Za-z0-9_-]{86}$' or coalesce(k->>'auth','') !~ '^[A-Za-z0-9_-]{22}$'
  then raise exception 'Unsupported browser subscription';end if;
 delete from app_private.team_devices d where (actor=uid or endpoint=address) and not app_private.device_active(d);
 if (select count(*) from app_private.team_devices where actor=uid and endpoint<>address)>=10 then raise exception 'Device limit reached';end if;
 insert into app_private.team_devices(actor,role,login,endpoint,keys)
  values(uid,kind,sid,address,jsonb_build_object('p256dh',k->>'p256dh','auth',k->>'auth'))
 on conflict(endpoint) do update set login=sid,keys=excluded.keys,role=kind,failures=0,retry_at=now()
 where team_devices.actor=uid;
 if not found then raise exception 'Use a separate browser profile for this desk';end if;
 return 'true';
end $$;
create function public.team_device(p_action text,p_data jsonb) returns jsonb language sql security invoker set search_path='' as $$
 select app_private.team_device(p_action,p_data)
$$;
revoke all on function public.team_device(text,jsonb),app_private.team_device(text,jsonb) from public,anon,authenticated;
grant execute on function public.team_device(text,jsonb),app_private.team_device(text,jsonb) to authenticated;

create function app_private.notification_keys(actor uuid,boss boolean) returns text[] language sql stable security invoker set search_path='' as $$
 with feed as materialized (select app_private.team_signals(actor,boss) j)
 select array(
  select e->>'id' from feed,jsonb_array_elements(j->'events') e
  union all select concat_ws('/',d->>'ref',d->>'attempt',d->>'tick') from feed,jsonb_array_elements(j->'due') d
  union all select concat_ws('/',k,j->>'today',j->>k) from feed,unnest(array['stock','expiry']) k where (j->>k)::int>0
 )
$$;
-- Sender can redeem a ticket once. Private signing material stays in Vault.
create function app_private.team_worker(p_action text,p_data jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare c app_private.team_rules;batch jsonb;d app_private.team_devices;status_code int;ids text[];
begin
 if p_action='result' then
  for d in select t.* from app_private.team_devices t join jsonb_array_elements(p_data) x on t.lease=(x->>'lease')::uuid for update of t loop
   select (x->>'status')::int into status_code from jsonb_array_elements(p_data) x where x->>'lease'=d.lease::text;
   if status_code in (404,410) then delete from app_private.team_devices where id=d.id;
   elsif status_code between 200 and 299 then
    update app_private.team_devices set delivered=pending,pending='{}',retry_at=now(),failures=0,lease=null where id=d.id;
   else
    update app_private.team_devices set lease=null,failures=failures+1,
     retry_at=now()+make_interval(mins=>least(60,1<<least(failures,6))) where id=d.id;
   end if;
  end loop;
  return 'true';
 end if;
 if p_action is distinct from 'claim' then raise exception 'Unknown worker action';end if;
 delete from app_private.push_tickets where ticket=(p_data->>'ticket')::uuid and expires>now();
 if not found then raise exception 'Invalid ticket';end if;
 select * into strict c from app_private.team_rules where id=1 for update;
 if c.public_key is null then
  if coalesce(p_data->>'publicKey','') !~ '^B[A-Za-z0-9_-]{86}$' or coalesce(p_data->>'privateKey','') !~ '^[A-Za-z0-9_-]{43}$'
   then raise exception 'Invalid signing keys';end if;
  perform vault.create_secret(p_data->>'privateKey','dko_team_signing');
  update app_private.team_rules set public_key=p_data->>'publicKey' where id=1;
  return '{}';
 end if;
 if not c.push then return '{}';end if;
 batch:='[]';
 for d in select * from app_private.team_devices t where t.retry_at<=now() and cardinality(t.pending)>0
   and app_private.device_active(t) order by retry_at limit 20 for update skip locked loop
  ids:=app_private.notification_keys(d.actor,d.role='owner');
  if ids <@ d.delivered then
   update app_private.team_devices set pending='{}',lease=null where id=d.id;
   continue;
  end if;
  update app_private.team_devices set lease=gen_random_uuid(),retry_at=now()+interval '2 minutes',pending=ids where id=d.id returning lease into d.lease;
  batch:=batch||jsonb_build_object('lease',d.lease,'role',d.role,'endpoint',d.endpoint,'keys',d.keys);
 end loop;
 return jsonb_build_object('jobs',batch,'publicKey',c.public_key,'privateKey',
  (select decrypted_secret from vault.decrypted_secrets where name='dko_team_signing'));
end $$;
create function public.team_worker(p_action text,p_data jsonb) returns jsonb language sql security invoker set search_path='' as $$
 select app_private.team_worker(p_action,p_data)
$$;
-- Poll only active subscriptions, and call the sender only for setup or outstanding alerts.
create function app_private.team_tick() returns void language plpgsql security definer set search_path='' as $$
declare c app_private.team_rules;d app_private.team_devices;ids text[];token uuid;needed boolean:=false;
begin
 delete from app_private.live_routes where updated_at<=now()-interval '2 minutes' or not app_private.on_duty(driver);
 delete from app_private.push_tickets where expires<=now();
 delete from app_private.team_events where created_at<now()-interval '30 days';
 delete from app_private.team_devices t where not app_private.device_active(t);
 select * into strict c from app_private.team_rules where id=1;
 if not c.push then return;end if;
 for d in select * from app_private.team_devices where retry_at<=now() for update skip locked loop
  ids:=app_private.notification_keys(d.actor,d.role='owner');
  if not (ids <@ d.delivered) then
   update app_private.team_devices set pending=ids,lease=null where id=d.id;
   needed:=true;
  end if;
 end loop;
 if needed or c.public_key is null then
  token:=gen_random_uuid();
  insert into app_private.push_tickets values(token,now()+interval '90 seconds');
  perform net.http_post(url:='https://vtvephfhepofkqvvsjwz.supabase.co/functions/v1/team-push',
   headers:=jsonb_build_object('Content-Type','application/json','x-team-ticket',token::text),
   body:='{}'::jsonb,timeout_milliseconds:=30000);
 end if;
end $$;
revoke all on function app_private.device_active(app_private.team_devices),app_private.notification_keys(uuid,boolean),
 app_private.team_tick(),public.team_worker(text,jsonb),app_private.team_worker(text,jsonb) from public,anon,authenticated;
grant usage on schema app_private to service_role;
grant execute on function public.team_worker(text,jsonb),app_private.team_worker(text,jsonb) to service_role;
select cron.schedule('dko-private-alerts','* * * * *','select app_private.team_tick()');
