-- Only categorical incident signals. No raw client errors, payloads, search strings, IPs or stack traces.
create table app_private.ops_rules(
 id int primary key check(id=1),revision uuid not null default gen_random_uuid(),
 monitor boolean not null default false,logs boolean not null default false,reports boolean not null default false,
 alerts boolean not null default false,recover boolean not null default false,backups boolean not null default false,
 target text not null default 'preview' check(target in ('preview','domain')),last_probe timestamptz
);
insert into app_private.ops_rules(id) values(1);
create table app_private.ops_cases(
 id uuid primary key default gen_random_uuid(),source text not null,screen text not null,code text not null,
 state text not null default 'open' check(state in ('open','investigating','resolved')),
 occurrences int not null default 1,opened_at timestamptz not null default now(),last_at timestamptz not null default now(),
 resolved_at timestamptz,revision uuid not null default gen_random_uuid()
);
create unique index ops_open_case on app_private.ops_cases(source,screen,code) where state<>'resolved';
create table app_private.ops_limits(actor uuid primary key,starts timestamptz not null,attempts int not null);
create table app_private.ops_probes(
 screen text primary key,request_id bigint,requested timestamptz,checked timestamptz,
 code integer,ok boolean,failures int not null default 0,healed timestamptz
);
create table app_private.ops_backups(
 id uuid primary key,created_at timestamptz not null,creator uuid not null,
 digest text not null,counts jsonb not null,checked_at timestamptz,checked_by uuid
);
alter table app_private.ops_rules enable row level security;
alter table app_private.ops_cases enable row level security;
alter table app_private.ops_limits enable row level security;
alter table app_private.ops_probes enable row level security;
alter table app_private.ops_backups enable row level security;
revoke all on app_private.ops_rules,app_private.ops_cases,app_private.ops_limits,app_private.ops_probes,app_private.ops_backups from public,anon,authenticated;

create function app_private.incident(src text,page text,issue text) returns void language plpgsql security invoker set search_path='' as $$
declare ref_id uuid;
begin
 insert into app_private.ops_cases(source,screen,code) values(src,page,issue)
  on conflict(source,screen,code) where state<>'resolved' do update set occurrences=ops_cases.occurrences+1,last_at=clock_timestamp()
  returning id into ref_id;
 if (select alerts from app_private.ops_rules where id=1) then
  insert into app_private.team_events(kind,ref) values('health',ref_id) on conflict do nothing;
 end if;
end $$;
create function app_private.close_incident(src text,page text,issue text) returns void language plpgsql security invoker set search_path='' as $$
declare ref_id uuid;
begin
 update app_private.ops_cases set state='resolved',resolved_at=clock_timestamp(),revision=gen_random_uuid()
  where source=src and screen=page and code=issue and state<>'resolved' returning id into ref_id;
 delete from app_private.team_events where kind='health' and ref=ref_id;
end $$;
-- Existing owner inbox and device delivery use the same read status and deduplication.
do $signals$
declare body text:=pg_get_functiondef('app_private.team_signals(uuid,boolean)'::regprocedure);
begin
 if position('where kind=any(c.topics)' in body)=0 then raise exception 'Review the staff signal integration';end if;
 body:=replace(body,'if is_owner and cardinality(c.topics)>0 then','if is_owner then');
 execute replace(body,'where kind=any(c.topics)','where (kind=any(c.topics) or (kind=''health'' and (select alerts from app_private.ops_rules where id=1)))');
end $signals$;

create function app_private.client_health(op text,d jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare r app_private.ops_rules;uid uuid:=auth.uid();n int;p text:=d->>'screen';k text:=d->>'code';
begin
 select * into strict r from app_private.ops_rules where id=1;
 if op='flags' then return jsonb_build_object('recover',r.recover,'logs',r.logs and uid is not null,'reports',r.reports and uid is not null);end if;
 if uid is null or not exists(select from auth.users where id=uid and email_confirmed_at is not null and deleted_at is null and not coalesce(is_anonymous,false)
    and (banned_until is null or banned_until<=now())) then raise exception 'Verified sign-in required';end if;
 if length(d::text)>132 or (d-'screen'-'code')<>'{}'::jsonb or p is null or p not in ('home','invoice','register','account','checkout','payment','area','owner','delivery','batch')
   or (p='owner' and not app_private.has_role('owner')) or (p='delivery' and not app_private.has_role('delivery'))
   or not coalesce((op='log' and r.logs and k in ('script','asset','request','offline')) or
    (op='report' and r.reports and k in ('loading','missing','totals','payment','sign-in','navigation','other')),false) then
    raise exception 'Unavailable report type';end if;
 insert into app_private.ops_limits as lim values(uid,now(),1) on conflict(actor) do update set
  starts=case when lim.starts<now()-interval '15 minutes' then now() else lim.starts end,
  attempts=case when lim.starts<now()-interval '15 minutes' then 1 else lim.attempts+1 end returning attempts into n;
 if n>8 then raise exception 'Please wait before reporting again';end if;
 perform app_private.incident(op,p,k);
 return 'true';
end $$;
create function public.client_health(op text,d jsonb) returns jsonb language sql security invoker set search_path='' as $$
 select app_private.client_health(op,d)
$$;

-- Only fixed public targets. One observation at a time, bounded retries and no order/payment writes.
create function app_private.ops_check(force_check boolean) returns void language plpgsql security definer set search_path='' as $$
declare r app_private.ops_rules;path text;url text;page text;job bigint;prev app_private.ops_probes;
begin
 select * into strict r from app_private.ops_rules where id=1 for update;
 if not force_check and (not r.monitor or r.last_probe>now()-interval '9 minutes') then return;end if;
 if force_check and r.last_probe>now()-interval '45 seconds' then raise exception 'Wait one minute between checks';end if;
 url:=case when r.target='preview' then 'https://maheshkanukuntla51-rgb.github.io/devi-krupa-organic-farms/'
  else 'https://devikrupaorganicfarm.in/' end;
 foreach page in array array['home','account','owner','delivery','checkout','payment','core','catalogue','release'] loop
  select * into prev from app_private.ops_probes where screen=page;
  if prev.request_id is not null then continue;end if;
  path:=case page when 'home' then 'index.html' when 'core' then 'farm-core.js'
    when 'catalogue' then 'catalog-live.js' when 'release' then 'release.json?check='||floor(extract(epoch from now())/60)::bigint else page||'.html' end;
  job:=net.http_get(url:=url||path,timeout_milliseconds:=16000);
  insert into app_private.ops_probes(screen,requested,request_id) values(page,now(),job)
   on conflict(screen) do update set requested=now(),request_id=excluded.request_id;
 end loop;
 update app_private.ops_rules set last_probe=now();
end $$;
create function app_private.accept_release(body text) returns boolean language sql security invoker set search_path='' as $$
 select false
$$;
create function app_private.ops_collect() returns void language plpgsql security definer set search_path='' as $$
declare row_check record;good boolean;idx int;mon boolean;
begin
 select monitor into mon from app_private.ops_rules;
 for row_check in select p.*,n.status_code,n.content,n.error_msg from app_private.ops_probes p
  left join net._http_response n on n.id=p.request_id
  where p.request_id is not null and (n.id is not null or p.requested<now()-interval '90 seconds') for update of p skip locked loop
  good:=coalesce(row_check.status_code=200 and row_check.error_msg is null and case row_check.screen
   when 'release' then app_private.accept_release(row_check.content)
   when 'core' then position('createClient' in row_check.content)>0
   when 'catalogue' then position('productGrid' in row_check.content)>0
   else position('<html' in lower(row_check.content))>0 and position('devi krupa' in lower(row_check.content))>0
     and position('pwa.js' in row_check.content)>0 end,false);
  idx:=case when good then 0 else row_check.failures+1 end;
  update app_private.ops_probes set request_id=null,checked=now(),code=coalesce(row_check.status_code,0),
   ok=good,failures=idx,healed=case when good and failures>0 then now() else healed end where screen=row_check.screen;
  if good then perform app_private.close_incident('monitor',row_check.screen,'probe');
  elsif idx>=2 then perform app_private.incident('monitor',row_check.screen,'probe');
  end if;
 end loop;
 delete from app_private.ops_limits where starts<now()-interval '1 day';
 delete from app_private.ops_cases where resolved_at<now()-interval '90 days';
 if mon then
  if exists(select from public.orders o where o.status='delivered' and not exists(
   select from public.billing_documents b where b.order_id=o.id and b.kind='receipt')) then
   perform app_private.incident('monitor','invoice','receipt');
  else perform app_private.close_incident('monitor','invoice','receipt');end if;
  if exists(select from public.settings s where s.ordering_open and not exists(
     select from public.direct_payment_settings p where p.id=s.id and (p.upi_enabled or p.bank_enabled or p.cod_enabled))) then
   perform app_private.incident('monitor','payment','methods');
  else perform app_private.close_incident('monitor','payment','methods');end if;
  if exists(select from app_private.ops_rules where backups) and not exists(
    select from app_private.ops_backups where checked_at is not null and created_at>now()-interval '7 days') then
    perform app_private.incident('monitor','backup','stale');
  else perform app_private.close_incident('monitor','backup','stale');end if;
  perform app_private.ops_check(false);
 end if;
end $$;

-- Optional portable business-record snapshot. No credentials, auth identities, device keys, or storage objects.
create function app_private.business_snapshot(uid uuid) returns jsonb language plpgsql security invoker set search_path='' as $$
declare k text;part jsonb;payload text;result jsonb:='{}';size_map jsonb:='{}';ident uuid:=gen_random_uuid();stamp timestamptz:=clock_timestamp();
begin
 if not (select backups from app_private.ops_rules) then raise exception 'Enable recovery exports first';end if;
 foreach k in array array['categories','products','variants','orders','order_items','subscriptions','delivery_skips','billing_documents',
 'business_entries','donation_entries','purchase_receipts','purchase_lines','pack_inventory','stock_reservations','visit_packing','visit_credits',
 'bottle_movements','expiry_batches','waste_log','packaging_items','packaging_moves','supplier_entries'] loop
  execute format('select coalesce(jsonb_agg(to_jsonb(t)),''[]'') from public.%I t',k) into part;
  result:=result||jsonb_build_object(k,part);size_map:=size_map||jsonb_build_object(k,jsonb_array_length(part));
 end loop;
 payload:=jsonb_build_object('format','farm-records-v1','id',ident,'created',stamp,'records',result,
  'rates',(select coalesce(jsonb_agg(c),'[]') from app_private.pack_costs c))::text;
 if octet_length(payload)>12582912 then raise exception 'Use a full provider backup. This export exceeds 12 MB';end if;
 insert into app_private.ops_backups(id,created_at,creator,digest,counts) values(ident,stamp,uid,encode(sha256(convert_to(payload,'UTF8')),'hex'),size_map);
 return jsonb_build_object('id',ident,'text',payload);
end $$;
create function app_private.maintenance(op text,d jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=app_private.owner_only();r app_private.ops_rules;c app_private.ops_cases;prior jsonb;answer jsonb;
begin
 if op='board' then
  select * into r from app_private.ops_rules;
  return jsonb_build_object('rules',to_jsonb(r),
   'checks',(select coalesce(jsonb_agg(to_jsonb(p)-'request_id'||jsonb_build_object('pending',p.request_id is not null) order by p.screen),'[]') from app_private.ops_probes p),
   'cases',(select coalesce(jsonb_agg(x),'[]') from (select * from app_private.ops_cases order by (state='resolved'),last_at desc limit 100) x),
   'files',(select coalesce(jsonb_agg(x),'[]') from (select id,created_at,checked_at,counts from app_private.ops_backups order by created_at desc limit 10)x),
   'now',clock_timestamp(),'scheduler',(select max(end_time) from cron.job_run_details j join cron.job k using(jobid)
     where k.jobname='dko-service-checks' and j.status='succeeded'),
   'orders',(select ordering_open from public.settings where id=1),
   'awaiting',(select count(*) from public.payments where status='unverified'),
   'problems',(select count(*) from app_private.support_tickets where topic='website' and state<>'resolved'));
 end if;
 select * into strict r from app_private.ops_rules where id=1 for update;
 if op='settings' then
  if r.revision is distinct from (d->>'revision')::uuid or exists(select from unnest(array['monitor','logs','reports','alerts','recover','backups']) k
    where jsonb_typeof(d->k) is distinct from 'boolean') then raise exception 'Check settings or reload';end if;
  if d->>'target' is distinct from r.target then
   delete from app_private.ops_probes;
   update app_private.ops_cases set state='resolved',resolved_at=now() where source='monitor' and code='probe' and state<>'resolved';
  end if;
  prior:=to_jsonb(r);
  update app_private.ops_rules set revision=gen_random_uuid(),monitor=(d->>'monitor')::boolean,logs=(d->>'logs')::boolean,
    reports=(d->>'reports')::boolean,alerts=(d->>'alerts')::boolean,recover=(d->>'recover')::boolean,backups=(d->>'backups')::boolean,
    target=d->>'target' returning * into r;
  answer:=to_jsonb(r);
 elsif op='case' then
  select * into c from app_private.ops_cases where id=(d->>'id')::uuid for update;
  if not found or c.revision is distinct from (d->>'revision')::uuid or c.state='resolved'
    or coalesce(d->>'state','') not in ('investigating','resolved') then raise exception 'Refresh the issue first';end if;
  prior:=to_jsonb(c);
  if d->>'state'='resolved' then perform app_private.close_incident(c.source,c.screen,c.code);
  else update app_private.ops_cases set state='investigating',revision=gen_random_uuid() where id=c.id;end if;
  answer:=jsonb_build_object('case',c.id,'state',d->>'state');
 elsif op='check' then
  perform app_private.ops_check(true);answer:='{"requested":true}';
 elsif op='snapshot' and d->'confirmed'='true'::jsonb then
  return app_private.business_snapshot(uid);
 elsif op='verify' and r.backups then
  update app_private.ops_backups set checked_at=now(),checked_by=uid where id=(d->>'id')::uuid and digest=d->>'digest';
  if not found then raise exception 'File differs from the recorded export or belongs to another store';end if;
  answer:=jsonb_build_object('verified',d->>'id');
 else raise exception 'Invalid maintenance action';end if;
 insert into public.owner_control_audit(actor_id,section,previous_state,new_state) values(uid,'store',coalesce(prior,'{}'),answer);
 return answer;
end $$;
create function public.maintenance(op text,d jsonb) returns jsonb language sql security invoker set search_path='' as $$
 select app_private.maintenance(op,d)
$$;
revoke all on function app_private.client_health(text,jsonb),public.client_health(text,jsonb),app_private.incident(text,text,text),
 app_private.close_incident(text,text,text),app_private.ops_check(boolean),app_private.ops_collect(),app_private.business_snapshot(uuid),
 app_private.accept_release(text),app_private.maintenance(text,jsonb),public.maintenance(text,jsonb) from public,anon,authenticated;
grant execute on function app_private.client_health(text,jsonb),public.client_health(text,jsonb) to anon,authenticated;
grant execute on function app_private.maintenance(text,jsonb),public.maintenance(text,jsonb) to authenticated;
select cron.schedule('dko-service-checks','* * * * *','select app_private.ops_collect()');
