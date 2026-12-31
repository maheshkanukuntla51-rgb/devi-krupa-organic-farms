-- Preserve the existing role membership check, privileges and owner.
-- Until the first authenticator is confirmed, setup can be cancelled safely.
-- A confirmed owner needs a current two-step session for owner policies and RPCs.
create or replace function app_private.has_role(p_role text)
returns boolean language sql stable security definer set search_path = ''
as $role$
  select exists (
    select 1 from public.user_roles ur
    where ur.user_id = (select auth.uid()) and ur.role = p_role
      and (
        ur.role <> 'owner'
        or not exists (
          select 1 from auth.mfa_factors f
          where f.user_id = ur.user_id and f.status = 'verified'
        )
        or (
          (select auth.jwt() ->> 'aal') = 'aal2'
          and exists (
            select 1 from auth.sessions s
            where s.id::text = (select auth.jwt() ->> 'session_id')
              and s.user_id = ur.user_id and s.aal = 'aal2'
              and (s.not_after is null or s.not_after > now())
          )
        )
      )
  )
$role$;
