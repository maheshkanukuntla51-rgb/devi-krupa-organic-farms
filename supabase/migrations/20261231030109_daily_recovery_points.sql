-- Daily operational checkpoints inside this project. No role grants, account
-- credentials, device tokens, bank settings, live GPS or stored file contents.
-- Keep off-site exports separate from these same-database recovery points.
create table app_private.recovery_points(
 id uuid primary key default gen_random_uuid(),
 saved_day date not null unique,
 saved_at timestamptz not null default now(),
 counts jsonb not null,
 bytes integer not null check(bytes between 1 and 12582912),
 digest text not null,
 payload text not null
);
alter table app_private.recovery_points enable row level security;
create policy "No direct recovery access" on app_private.recovery_points as restrictive
 for all to public using (false) with check (false);
revoke all on app_private.recovery_points from public,anon,authenticated,service_role;

-- Only an independent file with a verified digest can satisfy the old export check.
-- A database operator uses no application user ID. Owner exports keep their actor.
alter table app_private.ops_backups
 add column origin text not null default 'owner',
 alter column creator drop not null,
 add constraint export_provenance check (
   (origin='owner' and creator is not null) or
   (origin='operator' and creator is null and checked_at is not null)
 );

-- STABLE keeps the same read snapshot across the table scans. Fail on any
-- missing table or when the size limit is reached. Never save a partial point.
create function app_private.recovery_payload() returns jsonb
 language plpgsql stable security invoker set search_path='' as $$
declare
 t text; part jsonb; data_ jsonb:='{}'; sizes jsonb:='{}'; used int:=0;
begin
 foreach t in array array[
    'public.billing_documents', 'public.bottle_movements', 'public.business_document_events',
    'public.business_documents', 'public.business_entries', 'public.categories',
    'public.combo_offers', 'public.daily_harvest', 'public.delivery_duties',
    'public.delivery_skips', 'public.delivery_waitlist', 'public.donation_entries',
    'public.expiry_batches', 'public.expiry_settings', 'public.family_bundles',
    'public.farm_labels', 'public.farm_plans', 'public.fssai_publication',
    'public.grocery_lines', 'public.home_controls', 'public.interest_lines',
    'public.notifications', 'public.order_coupons', 'public.order_items',
    'public.orders', 'public.pack_inventory', 'public.packaging_items',
    'public.packaging_moves', 'public.payments', 'public.plan_resumes',
    'public.product_available_dates', 'public.product_origin_labels', 'public.products',
    'public.profiles', 'public.purchase_lines', 'public.purchase_receipts',
    'public.purchase_settings', 'public.registrations', 'public.reward_awards',
    'public.reward_prizes', 'public.reward_program', 'public.reward_referral_codes',
    'public.reward_referrals', 'public.settings', 'public.stock_reservations',
    'public.stock_watches', 'public.subscriptions', 'public.supplier_entries',
    'public.supplier_settings', 'public.suppliers', 'public.variants',
    'public.vehicles', 'public.visit_credits', 'public.visit_packing',
    'public.waste_log', 'app_private.care_actions', 'app_private.care_rules',
    'app_private.closed_misses', 'app_private.faq_workspace', 'app_private.freshness_cases',
    'app_private.highlight_card', 'app_private.margin_rules', 'app_private.occasion_changes',
    'app_private.occasion_dates', 'app_private.occasion_offers', 'app_private.offer_changes',
    'app_private.pack_costs', 'app_private.product_reviews', 'app_private.refund_match',
    'app_private.review_events', 'app_private.service_area', 'app_private.service_log',
    'app_private.service_rules', 'app_private.stop_preferences', 'app_private.support_changes',
    'app_private.support_messages', 'app_private.support_tickets', 'app_private.tax_history',
    'app_private.team_rules'
 ] loop
   execute format('select coalesce(jsonb_agg(to_jsonb(r)),''[]''::jsonb) from %I.%I r',
     split_part(t,'.',1),split_part(t,'.',2)) into part;
   used:=used+octet_length(part::text);
   if used>12582912 then raise exception 'Recovery point exceeds 12 MiB';end if;
   data_:=data_||jsonb_build_object(t,part);
   sizes:=sizes||jsonb_build_object(t,jsonb_array_length(part));
 end loop;
 return jsonb_build_object('counts',sizes,'records',data_);
end $$;

create function app_private.capture_daily_recovery() returns boolean
 language plpgsql security definer set search_path='' as $$
declare
 today_ date:=(now() at time zone 'Asia/Kolkata')::date; enabled_ boolean;
 snap jsonb; blob_ text; sum_ text;
begin
 select backups into strict enabled_ from app_private.ops_rules where id=1 for update;
 if not enabled_ then return false;end if;
 if exists(select from app_private.recovery_points where saved_day=today_) then return true;end if;
 begin
  snap:=app_private.recovery_payload();
  blob_:=jsonb_build_object('format','farm-daily-v1','created',now(),'records',snap->'records')::text;
  sum_:=encode(sha256(convert_to(blob_,'UTF8')),'hex');
  insert into app_private.recovery_points(saved_day,counts,bytes,digest,payload)
   values(today_,snap->'counts',octet_length(blob_),sum_,blob_);
  if not exists(select from app_private.recovery_points where saved_day=today_
     and digest=encode(sha256(convert_to(payload,'UTF8')),'hex')
     and (payload::jsonb)->'records'=snap->'records') then
    raise exception 'Recovery readback failed';
  end if;
  -- The last seven successful days survive any failed retry.
  delete from app_private.recovery_points where saved_day in
    (select saved_day from app_private.recovery_points order by saved_day desc offset 7);
  perform app_private.close_incident('monitor','backup','archive');
  return true;
 exception when others then
  perform app_private.incident('monitor','backup','archive');
  return false;
 end;
end $$;
revoke all on function app_private.recovery_payload(),app_private.capture_daily_recovery()
 from public,anon,authenticated,service_role;

-- Run at 00:35 IST and retry hourly. Once today's copy exists there are no more scans.
select cron.schedule('dko-daily-recovery','5 * * * *','select app_private.capture_daily_recovery()');

-- Registration is checked on the customer host. Preview approval still requires its nine original probes.
create or replace function app_private.ops_check(force_check boolean) returns void
 language plpgsql security definer set search_path='' as $$
declare r app_private.ops_rules;path text;url text;page text;job bigint;prev app_private.ops_probes;
begin
 select * into strict r from app_private.ops_rules where id=1 for update;
 if not force_check and (not r.monitor or r.last_probe>now()-interval '9 minutes') then return;end if;
 if force_check and r.last_probe>now()-interval '45 seconds' then raise exception 'Wait one minute between checks';end if;
 url:=case when r.target='preview' then 'https://maheshkanukuntla51-rgb.github.io/devi-krupa-organic-farms/'
  when r.target='netlify' then 'https://devikrupaorganicfarm.netlify.app/'
  when r.target='domain' then 'https://devikrupaorganicfarm.in/' end;
 if url is null then raise exception 'Select an approved site';end if;
 foreach page in array array['home','account','owner','delivery','checkout','payment','core','catalogue','release'] || case when r.target='preview' then '{}'::text[] else array['register'] end loop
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

create or replace function app_private.ops_collect() returns void
 language plpgsql security definer set search_path='' as $$
declare row_check record;good boolean;idx int;mon boolean;
begin
 select monitor into mon from app_private.ops_rules;
 for row_check in select p.*,n.status_code,n.content,n.error_msg from app_private.ops_probes p
  left join net._http_response n on n.id=p.request_id
  where p.request_id is not null and (n.id is not null or p.requested<now()-interval '90 seconds') for update of p skip locked loop
  good:=coalesce(row_check.status_code=200 and row_check.error_msg is null and case row_check.screen
   when 'register' then position('id="registrationForm"' in row_check.content)>0
     and position('save_prelaunch_registration' in row_check.content)>0
     and position('id="maps"' in row_check.content)>0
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

-- Owner Desk receives only timing, totals and scheduler status for daily copies.
create or replace function app_private.maintenance(op text,d jsonb) returns jsonb
 language plpgsql security definer set search_path='' as $$
declare uid uuid:=app_private.owner_only();r app_private.ops_rules;c app_private.ops_cases;prior jsonb;answer jsonb;
begin
 if op='board' then
  select * into r from app_private.ops_rules;
  return jsonb_build_object('rules',to_jsonb(r),
   'daily',jsonb_build_object('retained',(select count(*) from app_private.recovery_points),
    'latest',(select jsonb_build_object('at',saved_at,'bytes',bytes,'tables',(select count(*) from jsonb_object_keys(counts)))
       from app_private.recovery_points order by saved_day desc limit 1),
    'scheduled',exists(select from cron.job where jobname='dko-daily-recovery' and active)),
   'checks',(select coalesce(jsonb_agg(to_jsonb(p)-'request_id'||jsonb_build_object('pending',p.request_id is not null) order by p.screen),'[]') from app_private.ops_probes p),
   'cases',(select coalesce(jsonb_agg(x),'[]') from (select * from app_private.ops_cases order by (state='resolved'),last_at desc limit 100) x),
   'files',(select coalesce(jsonb_agg(x),'[]') from (select id,created_at,checked_at,counts,origin from app_private.ops_backups order by created_at desc limit 10)x),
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
revoke all on function app_private.ops_check(boolean),app_private.ops_collect() from public,anon,authenticated;
