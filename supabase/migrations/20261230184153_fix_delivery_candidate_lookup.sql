-- Keep the sign-in email separate from profiles.address. Preserve the existing grants.
-- Only a signed-in owner can check an exact, confirmed sign-in address.
-- Read the Auth identity here because customers can edit their profile fields.
create or replace function app_private.verified_delivery_candidate(p_email text)
returns uuid language plpgsql stable security definer set search_path = '' as $$
declare
  candidate uuid;
begin
  if auth.uid() is null or not app_private.has_role('owner') then
    raise exception 'Owner access required' using errcode = '42501';
  end if;
  if p_email is null or length(btrim(p_email)) not between 3 and 320 then return null; end if;
  select u.id into strict candidate
    from auth.users u join public.profiles p on p.id=u.id
    where lower(u.email)=lower(btrim(p_email)) and u.email_confirmed_at is not null
      and u.deleted_at is null and not coalesce(u.is_anonymous,false)
      and (u.banned_until is null or u.banned_until <= now())
      and not exists (select 1 from public.user_roles r where r.user_id=u.id);
  return candidate;
exception when no_data_found or too_many_rows then return null;
end;
$$;
