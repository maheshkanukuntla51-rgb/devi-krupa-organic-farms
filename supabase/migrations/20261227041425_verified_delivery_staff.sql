-- Only a signed-in owner can check an exact, confirmed sign-in address.
-- Read the Auth identity here because customers can edit their profile fields.
create function app_private.verified_delivery_candidate(p_email text)
returns uuid language plpgsql stable security definer set search_path = '' as $$
declare
  candidate uuid;
  address text := lower(btrim(p_email));
begin
  if auth.uid() is null or not app_private.has_role('owner') then
    raise exception 'Owner access required' using errcode = '42501';
  end if;
  if address is null or length(address) not between 3 and 320 then return null; end if;
  select u.id into strict candidate
    from auth.users u join public.profiles p on p.id=u.id
    where lower(u.email)=address and u.email_confirmed_at is not null
      and u.deleted_at is null and not coalesce(u.is_anonymous,false)
      and (u.banned_until is null or u.banned_until <= now())
      and not exists (select 1 from public.user_roles r where r.user_id=u.id);
  return candidate;
exception when no_data_found or too_many_rows then return null;
end;
$$;

create function public.verified_delivery_candidate(p_email text)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object('id',p.id,'first_name',p.first_name,'last_name',p.last_name)
  from public.profiles p where p.id=(select app_private.verified_delivery_candidate(p_email))
$$;

-- A fresh check ties the owner's confirmation to the same account. Keep the
-- existing owner-only INSERT policy and never replace a role that already exists.
create function public.grant_verified_delivery(p_email text,p_user_id uuid)
returns boolean language plpgsql security invoker set search_path = '' as $$
begin
  if p_user_id is null or p_user_id is distinct from app_private.verified_delivery_candidate(p_email) then
    raise exception 'This account is no longer eligible. Check the email again.';
  end if;
  insert into public.user_roles (user_id,role) values (p_user_id,'delivery')
    on conflict (user_id) do nothing;
  if not found then raise exception 'This account already has a role. Refresh staff.'; end if;
  return true;
end;
$$;

revoke all on function app_private.verified_delivery_candidate(text),
  public.verified_delivery_candidate(text), public.grant_verified_delivery(text,uuid)
  from public,anon;
grant execute on function app_private.verified_delivery_candidate(text),
  public.verified_delivery_candidate(text), public.grant_verified_delivery(text,uuid)
  to authenticated;
