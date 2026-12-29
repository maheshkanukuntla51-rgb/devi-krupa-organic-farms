-- Controls the GitHub Pages preview only. A code deployment never restores the database.
create table app_private.release_rules(
 id int primary key check(id=1),managed boolean not null default false,revision uuid not null default gen_random_uuid(),
 live text,observed timestamptz
);
insert into app_private.release_rules(id) values(1);
create table app_private.releases(
 id uuid primary key default gen_random_uuid(),sha text not null check(sha~'^[a-f0-9]{40}$'),
 prior text,kind text not null check(kind in ('observed','upgrade','rollback')),
 state text not null check(state in ('queued','checking','healthy','failed','cancelled')),
 created_at timestamptz not null default now(),approved_by uuid,planned timestamptz not null,
 observed timestamptz,completed timestamptz,backup uuid references app_private.ops_backups(id)
);
create unique index one_pending_release on app_private.releases((true)) where state in ('queued','checking');
create index releases_backup on app_private.releases(backup);
create index releases_planned on app_private.releases(planned desc);
alter table app_private.releases enable row level security;
alter table app_private.release_rules enable row level security;
revoke all on app_private.releases,app_private.release_rules from public,anon,authenticated;

create function app_private.preview_ready(allow_degraded boolean default false) returns boolean language sql stable security invoker set search_path='' as $$
 select exists(select from app_private.ops_rules where monitor and backups and target='preview')
  and ((allow_degraded and exists(select from app_private.ops_probes where screen='release' and ok and checked>now()-interval '30 minutes'))
    or ((select count(*)=9 from app_private.ops_probes where ok and checked>now()-interval '30 minutes')
  and not exists(select from app_private.ops_cases where source='monitor' and state<>'resolved')))
$$;
create or replace function app_private.accept_release(body text) returns boolean language plpgsql security invoker set search_path='' as $$
declare v jsonb;version_id text;old_version text;
begin
 if body is null or length(body)>1024 then return false;end if;
 begin v:=body::jsonb;exception when invalid_text_representation then return false;end;
 version_id:=v->>'sha';
 if coalesce(version_id,'') !~ '^[a-f0-9]{40}$' or v->>'contract' is distinct from 'farm-v5' then return false;end if;
 if (select target from app_private.ops_rules)='domain' then return true;end if;
 select live into old_version from app_private.release_rules for update;
 if old_version is distinct from version_id then
  update app_private.releases set state='checking',observed=now()
   where state='queued' and planned<=now() and sha=version_id and prior=old_version;
  if not found then
   update app_private.releases set state='failed',completed=now() where state in ('queued','checking');
   insert into app_private.releases(sha,prior,kind,state,planned,observed)
    values(version_id,old_version,'observed','checking',now(),now());
  end if;
  update app_private.release_rules set live=version_id,observed=now(),revision=gen_random_uuid();
 end if;
 return true;
end $$;
create function app_private.release_watch() returns void language plpgsql security definer set search_path='' as $$
declare job app_private.releases;ver text;
begin
 if not exists(select from app_private.ops_rules where target='preview') then return;end if;
 select live into ver from app_private.release_rules for update;
 select * into job from app_private.releases where state in ('queued','checking') for update;
 if not found then return;end if;
 if job.state='checking' and job.sha=ver and (select count(*)=9 from app_private.ops_probes where ok
   and checked>=job.observed-interval '90 seconds' and checked>now()-interval '30 minutes') then
   update app_private.releases set state='healthy',completed=now() where id=job.id;
   perform app_private.close_incident('release','preview','deployment');
 elsif now()>coalesce(job.observed,job.planned)+(case when job.state='checking' then interval '40 minutes' else interval '3 hours' end) then
   update app_private.releases set state='failed',completed=now() where id=job.id;
   perform app_private.incident('release','preview','deployment');
 end if;
end $$;
-- The CI runner reads only a public commit identifier and a baseline, never an account or secret.
create function app_private.release_gate() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare r app_private.release_rules;job app_private.releases;
begin
 select * into strict r from app_private.release_rules;
 if not r.managed then return '{"managed":false}';end if;
 select * into job from app_private.releases j where j.state='queued' and j.prior=r.live
  and j.planned between now()-interval '3 hours' and now() and exists(
    select from app_private.ops_backups b where b.id=j.backup and b.created_at>now()-interval '7 days' and b.checked_at is not null);
 if not found or not app_private.preview_ready(job.kind='rollback') then return '{"managed":true}';end if;
 return jsonb_build_object('managed',true,'sha',job.sha,'baseline',job.prior,'kind',job.kind);
end $$;
create function public.release_gate() returns jsonb language sql stable security invoker set search_path='' as $$
 select app_private.release_gate()
$$;

create function app_private.owner_releases(op text,d jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=app_private.owner_only();r app_private.release_rules;target text:=d->>'sha';stamp timestamptz;
 snap uuid;detail jsonb;previous jsonb;
begin
 select id into snap from app_private.ops_backups where checked_at is not null and created_at>now()-interval '7 days' order by created_at desc limit 1;
 if op='board' then
  return jsonb_build_object('rules',(select to_jsonb(a) from app_private.release_rules a),
   'preflight',app_private.preview_ready(),'backup',snap is not null,
   'history',(select coalesce(jsonb_agg(to_jsonb(x)-'approved_by'-'backup' order by x.created_at desc),'[]') from
    (select * from app_private.releases order by created_at desc limit 40)x));
 end if;
 select * into strict r from app_private.release_rules for update;
 if r.revision is distinct from (d->>'revision')::uuid then raise exception 'Reload releases and review the active version';end if;
 previous:=to_jsonb(r);
 if op='managed' and jsonb_typeof(d->'enabled')='boolean' then
  if (d->>'enabled')::boolean and (not app_private.preview_ready() or r.live is null or snap is null)
    then raise exception 'Enable monitoring and verify a recent backup and healthy release';end if;
  if exists(select from app_private.releases where state in ('queued','checking')) then raise exception 'Wait for the current release or cancel it';end if;
  update app_private.release_rules set managed=(d->>'enabled')::boolean;
 elsif op='cancel' then
  update app_private.releases set state='cancelled',completed=now() where id=(d->>'id')::uuid and state='queued' and planned>now();
  if not found then raise exception 'Only future releases can be cancelled';end if;
 elsif op in ('upgrade','rollback') then
  if not r.managed or r.live is null or snap is null or not app_private.preview_ready(op='rollback') or d->'confirm' is distinct from 'true'::jsonb
    then raise exception 'Verify the site, owner approval and recent backup';end if;
  if target=r.live or coalesce(target,'')!~'^[a-f0-9]{40}$' then raise exception 'Choose a different tested release';end if;
  if op='rollback' and not exists(select from app_private.releases where sha=target and state='healthy')
   then raise exception 'Rollback requires a previously healthy compatible release';end if;
  stamp:=coalesce((d->>'at')::timestamptz,now());
  if stamp<now()-interval '1 minute' or stamp>now()+interval '6 days' or
    not exists(select from app_private.ops_backups where id=snap and created_at>stamp-interval '7 days')
   then raise exception 'Choose a future time within the backup window';end if;
  insert into app_private.releases(sha,prior,kind,state,approved_by,planned,backup) values(target,r.live,op,'queued',uid,stamp,snap);
 else raise exception 'Invalid release action';end if;
 update app_private.release_rules set revision=gen_random_uuid() returning to_jsonb(release_rules) into detail;
 insert into public.owner_control_audit(actor_id,section,previous_state,new_state)
  values(uid,'store',previous,detail||jsonb_build_object('release_action',op,'sha',target,'at',stamp));
 return detail;
end $$;
create function public.owner_releases(op text,d jsonb) returns jsonb language sql security invoker set search_path='' as $$
 select app_private.owner_releases(op,d)
$$;
revoke all on function app_private.release_gate(),public.release_gate(),app_private.owner_releases(text,jsonb),public.owner_releases(text,jsonb),
 app_private.release_watch(),app_private.preview_ready(boolean) from public,anon,authenticated;
grant execute on function app_private.release_gate(),public.release_gate() to anon,authenticated;
grant execute on function app_private.owner_releases(text,jsonb),public.owner_releases(text,jsonb) to authenticated;
select cron.schedule('dko-release-followup','* * * * *','select app_private.release_watch()');
