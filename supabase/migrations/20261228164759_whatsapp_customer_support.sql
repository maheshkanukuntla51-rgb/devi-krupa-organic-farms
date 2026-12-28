-- Keep the existing public contact and owner-only UPDATE policy. New setups start off.
alter table public.settings
 add column whatsapp_enabled boolean not null default false,
 add constraint valid_whatsapp_contact check (
   not whatsapp_enabled or
   regexp_replace(coalesce(whatsapp,''), '[ ()-]', '', 'g') ~ '^([+]?91|0)?[6-9][0-9]{9}$'
 );

-- Preserve the existing My Account service for farms with a valid published contact.
update public.settings set whatsapp_enabled=true
 where id=1 and regexp_replace(coalesce(whatsapp,''), '[ ()-]', '', 'g') ~ '^([+]?91|0)?[6-9][0-9]{9}$';

-- Record the change without copying the phone number or any customer details.
create function app_private.audit_whatsapp_settings() returns trigger
language plpgsql security definer set search_path='' as $$
declare previous jsonb:=jsonb_build_object('whatsapp_enabled',old.whatsapp_enabled);
        current_state jsonb:=jsonb_build_object('whatsapp_enabled',new.whatsapp_enabled);
begin
 if new.whatsapp is distinct from old.whatsapp then
   current_state:=current_state||jsonb_build_object('whatsapp_contact','updated');
 end if;
 insert into public.owner_control_audit(actor_id,section,previous_state,new_state)
   values(auth.uid(),'store',previous,current_state);
 return new;
end $$;
revoke all on function app_private.audit_whatsapp_settings() from public,anon,authenticated;
create trigger audit_whatsapp_settings after update of whatsapp,whatsapp_enabled on public.settings
 for each row when (old.id=1 and (old.whatsapp_enabled is distinct from new.whatsapp_enabled or old.whatsapp is distinct from new.whatsapp))
 execute function app_private.audit_whatsapp_settings();
