-- Preserve the chosen target and switches. Only an owner can request a target change.
alter table app_private.ops_rules drop constraint ops_rules_target_check,
 add constraint ops_rules_target_check check(target in ('preview','netlify','domain'));

create or replace function app_private.ops_check(force_check boolean) returns void language plpgsql security definer set search_path='' as $$
declare r app_private.ops_rules;path text;url text;page text;job bigint;prev app_private.ops_probes;
begin
 select * into strict r from app_private.ops_rules where id=1 for update;
 if not force_check and (not r.monitor or r.last_probe>now()-interval '9 minutes') then return;end if;
 if force_check and r.last_probe>now()-interval '45 seconds' then raise exception 'Wait one minute between checks';end if;
 url:=case when r.target='preview' then 'https://maheshkanukuntla51-rgb.github.io/devi-krupa-organic-farms/'
  when r.target='netlify' then 'https://devikrupaorganicfarm.netlify.app/'
  when r.target='domain' then 'https://devikrupaorganicfarm.in/' end;
 if url is null then raise exception 'Select an approved site';end if;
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

-- A healthy Netlify deployment must never approve a GitHub Pages release or overwrite its history.
create or replace function app_private.accept_release(body text) returns boolean language plpgsql security invoker set search_path='' as $$
declare v jsonb;version_id text;old_version text;
begin
 if body is null or length(body)>1024 then return false;end if;
 begin v:=body::jsonb;exception when invalid_text_representation then return false;end;
 version_id:=v->>'sha';
 if coalesce(version_id,'') !~ '^[a-f0-9]{40}$' or v->>'contract' is distinct from 'farm-v5' then return false;end if;
 if (select target from app_private.ops_rules) is distinct from 'preview' then return true;end if;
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
revoke all on function app_private.ops_check(boolean),app_private.accept_release(text) from public,anon,authenticated;
