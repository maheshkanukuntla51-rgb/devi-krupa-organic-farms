-- A signed-in customer can save interest without sending a private file.
-- Keep the existing HTTPS Google host check and require a link for every address.
alter table public.registrations add constraint registration_maps_required
 check (maps_url is not null and btrim(maps_url) <> '');

alter policy "registration authenticated own document" on public.registrations
 with check (
   user_id = (select auth.uid())
   and exists (select 1 from public.settings s where s.id=1 and s.registration_open)
   and (document_path is null or (
     split_part(document_path,'/',1) = (select auth.uid())::text
     and exists (select 1 from storage.objects f where f.bucket_id='registration-documents'
                 and f.name=registrations.document_path)
   ))
 );

-- A customer edit must keep the same ownership and file protections as an insert.
-- Leave the policy's existing USING clause and owner controls in place.
alter policy "registration self or owner update" on public.registrations
 with check (
   (select app_private.has_role('owner')) or (
     user_id = (select auth.uid())
     and (document_path is null or (
       split_part(document_path,'/',1) = (select auth.uid())::text
       and exists (select 1 from storage.objects f where f.bucket_id='registration-documents'
                   and f.name=registrations.document_path)
     ))
   )
 );
