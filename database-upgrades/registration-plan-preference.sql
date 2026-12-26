begin;
alter table public.registrations add column if not exists plan_preference text check (plan_preference in ('trial_7','monthly_30','quarterly','occasional'));
CREATE OR REPLACE FUNCTION public.save_prelaunch_registration(p_delivery_address text, p_area text, p_pin_code text, p_maps_url text, p_document_path text, p_location_path text, p_comments text, p_items jsonb, p_plan_preference text)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  current_user_id uuid := (select auth.uid());
  saved_registration_id uuid;
begin
  if p_plan_preference is null or p_plan_preference not in ('trial_7','monthly_30','quarterly','occasional') then
    raise exception 'Choose a valid plan preference.';
  end if;
  if current_user_id is null then
    raise exception 'Please sign in before registering interest.';
  end if;
  if not exists (select 1 from public.settings where id = 1 and registration_open) then
    raise exception 'Pre-launch registration is currently closed.';
  end if;
  if p_document_path is not null and split_part(p_document_path, '/', 1) <> current_user_id::text then
    raise exception 'Your private document must belong to your own account.';
  end if;
  if p_location_path is not null and split_part(p_location_path, '/', 1) <> current_user_id::text then
    raise exception 'Your location attachment must belong to your own account.';
  end if;
  if p_document_path is not null and not exists (
    select 1 from storage.objects
    where bucket_id = 'registration-documents' and name = p_document_path
  ) then
    raise exception 'Upload your private registration document before saving.';
  end if;
  if p_location_path is not null and not exists (
    select 1 from storage.objects
    where bucket_id = 'location-files' and name = p_location_path
  ) then
    raise exception 'Upload your location attachment before saving.';
  end if;
  insert into public.registrations (
    user_id, delivery_address, area, pin_code, maps_url,
    document_path, location_path, comments, updated_at
  ) values (
    current_user_id, p_delivery_address, p_area, p_pin_code,
    nullif(btrim(p_maps_url), ''), p_document_path,
    p_location_path, nullif(btrim(p_comments), ''), now()
  )
  on conflict (user_id) do update
  set delivery_address = excluded.delivery_address,
      area = excluded.area,
      pin_code = excluded.pin_code,
      maps_url = excluded.maps_url,
      document_path = coalesce(excluded.document_path, public.registrations.document_path),
      location_path = excluded.location_path,
      comments = excluded.comments,
      updated_at = now()
  returning id into saved_registration_id;
  
  -- Both the registration and product interests commit together, or neither commits.
  perform public.replace_registration_interests(saved_registration_id, p_items);
  update public.registrations set plan_preference = p_plan_preference where id = saved_registration_id and user_id = current_user_id;
  return saved_registration_id;
end;
$function$
;

revoke all on function public.save_prelaunch_registration(text,text,text,text,text,text,text,jsonb,text) from public, anon;
grant execute on function public.save_prelaunch_registration(text,text,text,text,text,text,text,jsonb,text) to authenticated;
commit;
