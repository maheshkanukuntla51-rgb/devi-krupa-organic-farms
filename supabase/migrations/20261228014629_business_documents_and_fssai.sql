-- Separate private document vault; never reuse public product image storage.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('business-documents','business-documents',false,10485760,
 array['application/pdf','image/jpeg','image/png','image/webp']);

create table public.business_documents (
 id uuid primary key,
 kind text not null check(kind in ('fssai','registration','licence','tax','insurance','farm_photo','other')),
 title text not null check(char_length(btrim(title)) between 1 and 100),
 reference_number text check(char_length(reference_number) between 1 and 100),
 issued_on date check(issued_on is null or isfinite(issued_on)),
 expires_on date check(expires_on is null or isfinite(expires_on)),
 notes text not null default '' check(char_length(notes)<=500),
 extension text not null check(extension in ('pdf','jpg','png','webp')),
 object_path text generated always as ('private/'||id::text||'.'||extension) stored unique,
 supersedes_id uuid unique references public.business_documents(id),
 archived_at timestamptz,
 created_at timestamptz not null default now(),
 created_by uuid not null references auth.users(id),
 check(issued_on is null or expires_on is null or expires_on>=issued_on),
 check(kind<>'fssai' or (reference_number is not null and reference_number ~ '^[0-9]{14}$')),
 check(supersedes_id is distinct from id)
);
create index business_documents_active_expiry on public.business_documents(expires_on,id) where archived_at is null;
create index business_documents_history on public.business_documents(created_at desc,id);
alter table public.business_documents enable row level security;
revoke all on public.business_documents from public,anon,authenticated;
grant select on public.business_documents to authenticated;
create policy "Owner reads business documents" on public.business_documents for select to authenticated
 using((select app_private.has_role('owner')));

-- This singleton is a public projection only: never contains the original path,
-- notes, private titles, owner identity, other document metadata or private attachments.
create table public.fssai_publication (
 id int primary key check(id=1),
 visible boolean not null default false,
 document_id uuid references public.business_documents(id),
 license_number text check(license_number ~ '^[0-9]{14}$'),
 issued_on date,
 expires_on date,
 copy_path text,
 published_at timestamptz,
 revision uuid not null default gen_random_uuid(),
 check(not visible or (document_id is not null and license_number is not null and issued_on is not null
   and expires_on is not null and expires_on>=issued_on and published_at is not null)),
 check(copy_path is null or (document_id is not null and copy_path ~
   ('^certificate-copy/'||document_id::text||'/[0-9a-f-]{36}[.](pdf|jpg|png|webp)$')))
);
insert into public.fssai_publication(id) values(1);
alter table public.fssai_publication enable row level security;
revoke all on public.fssai_publication from public,anon,authenticated;
grant select on public.fssai_publication to anon,authenticated;
create policy "Public reads current owner-published certificate" on public.fssai_publication
 for select to anon,authenticated using(visible and issued_on<=(now() at time zone 'Asia/Kolkata')::date
 and expires_on>=(now() at time zone 'Asia/Kolkata')::date);
create policy "Owner reads publication controls" on public.fssai_publication for select to authenticated
 using((select app_private.has_role('owner')));

create table public.business_document_events (
 id bigint generated always as identity primary key,
 document_id uuid not null references public.business_documents(id),
 action text not null check(action in ('registered','replaced','archived','published','hidden')),
 actor_id uuid not null references auth.users(id),
 occurred_at timestamptz not null default clock_timestamp()
);
create index business_document_events_document on public.business_document_events(document_id,id desc);
alter table public.business_document_events enable row level security;
revoke all on public.business_document_events from public,anon,authenticated;
grant select on public.business_document_events to authenticated;
create policy "Owner reads document history" on public.business_document_events for select to authenticated
 using((select app_private.has_role('owner')));

-- Private bucket: clients upload immutable random object paths; no UPDATE/DELETE policy.
-- Owner can download private originals and publication copies. Public cannot list or sign URLs:
-- the documented operation-aware helper only permits the authenticated download endpoints.
create policy "Owner uploads business documents" on storage.objects for insert to authenticated
 with check(bucket_id='business-documents' and (select app_private.has_role('owner')) and
  (name ~ '^private/[0-9a-f-]{36}[.](pdf|jpg|png|webp)$'
   or name ~ '^certificate-copy/[0-9a-f-]{36}/[0-9a-f-]{36}[.](pdf|jpg|png|webp)$'));
create policy "Owner reads business document objects" on storage.objects for select to authenticated
 using(bucket_id='business-documents' and (select app_private.has_role('owner')));
create policy "Download only active public FSSAI copy" on storage.objects for select to anon,authenticated
 using(bucket_id='business-documents'
  and storage.allow_any_operation(array['object.get_authenticated_info','object.get_authenticated'])
  and exists(select 1 from public.fssai_publication p where p.id=1 and p.visible
   and p.issued_on<=(now() at time zone 'Asia/Kolkata')::date and p.expires_on>=(now() at time zone 'Asia/Kolkata')::date
   and p.copy_path=storage.objects.name));

-- Confirm Storage has accepted the specific immutable object and its MIME/size metadata
-- before making it a business record or serving the optional redacted publication copy.
create function app_private.document_object_matches(p_name text,p_ext text) returns boolean
language sql stable security invoker set search_path='' as $$
 select exists(select 1 from storage.objects o where o.bucket_id='business-documents' and o.name=p_name
  and o.metadata->>'mimetype'=case p_ext when 'pdf' then 'application/pdf' when 'jpg' then 'image/jpeg'
   when 'png' then 'image/png' when 'webp' then 'image/webp' end
  and case when o.metadata->>'size' ~ '^[0-9]{1,10}$' then (o.metadata->>'size')::bigint between 1 and 10485760 else false end)
$$;
revoke all on function app_private.document_object_matches(text,text) from public,anon,authenticated;

create function app_private.register_business_document(p_id uuid,p_kind text,p_title text,p_reference text,p_issued date,
 p_expires date,p_notes text,p_extension text,p_supersedes uuid) returns uuid
language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); d public.business_documents; old_doc public.business_documents; pub public.fssai_publication;
 ref text:=nullif(btrim(p_reference),''); label text:=btrim(p_title); note text:=btrim(coalesce(p_notes,''));
begin
 if uid is null or not app_private.has_role('owner') then raise exception 'Owner access required';end if;
 if p_id is null or p_kind is null or p_kind not in ('fssai','registration','licence','tax','insurance','farm_photo','other')
 or label is null or char_length(label) not between 1 and 100 or char_length(ref)>100 or char_length(note)>500
 or p_extension is null or p_extension not in ('pdf','jpg','png','webp')
 or (p_issued is not null and not isfinite(p_issued)) or (p_expires is not null and not isfinite(p_expires))
 or (p_issued is not null and p_expires is not null and p_expires<p_issued)
 or (p_kind='fssai' and coalesce(ref,'') !~ '^[0-9]{14}$') or p_supersedes=p_id
 then raise exception 'Check the document details, dates and file type';end if;
 -- One lock order for all document lifecycle/publication changes.
 select * into strict pub from public.fssai_publication where id=1 for update;
 select * into d from public.business_documents where id=p_id;
 if found then
  if (d.kind,d.title,d.reference_number,d.issued_on,d.expires_on,d.notes,d.extension,d.supersedes_id,d.created_by) is distinct from
     (p_kind,label,ref,p_issued,p_expires,note,p_extension,p_supersedes,uid)
  then raise exception 'Document request ID already used with different details';end if;
  return d.id;
 end if;
 if p_supersedes is not null then
  select * into old_doc from public.business_documents where id=p_supersedes for update;
  if not found or old_doc.archived_at is not null or old_doc.kind<>p_kind then
   raise exception 'Previous version is no longer active or is a different document type. Refresh.';
  end if;
 end if;
 if not app_private.document_object_matches('private/'||p_id::text||'.'||p_extension,p_extension) then
  raise exception 'Uploaded file not found or not an allowed document. Retry the upload.';
 end if;
 insert into public.business_documents(id,kind,title,reference_number,issued_on,expires_on,notes,extension,supersedes_id,created_by)
 values(p_id,p_kind,label,ref,p_issued,p_expires,note,p_extension,p_supersedes,uid);
 insert into public.business_document_events(document_id,action,actor_id) values(p_id,case when p_supersedes is null then 'registered' else 'replaced' end,uid);
 if p_supersedes is not null then
  update public.business_documents set archived_at=now() where id=p_supersedes;
  insert into public.business_document_events(document_id,action,actor_id) values(p_supersedes,'archived',uid);
  if pub.document_id=p_supersedes and pub.visible then
   update public.fssai_publication set visible=false,document_id=null,license_number=null,issued_on=null,expires_on=null,
    copy_path=null,published_at=null,revision=gen_random_uuid() where id=1;
   insert into public.business_document_events(document_id,action,actor_id) values(p_supersedes,'hidden',uid);
  end if;
 end if;
 return p_id;
end $$;

create function app_private.archive_business_document(p_id uuid) returns void
language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); pub public.fssai_publication; d public.business_documents;
begin
 if uid is null or not app_private.has_role('owner') then raise exception 'Owner access required';end if;
 select * into strict pub from public.fssai_publication where id=1 for update;
 select * into d from public.business_documents where id=p_id for update;
 if not found then raise exception 'Document not found';end if;
 if d.archived_at is not null then return;end if;
 update public.business_documents set archived_at=now() where id=p_id;
 insert into public.business_document_events(document_id,action,actor_id) values(p_id,'archived',uid);
 if pub.document_id=p_id and pub.visible then
  update public.fssai_publication set visible=false,document_id=null,license_number=null,issued_on=null,expires_on=null,
    copy_path=null,published_at=null,revision=gen_random_uuid() where id=1;
  insert into public.business_document_events(document_id,action,actor_id) values(p_id,'hidden',uid);
 end if;
end $$;

create function app_private.set_fssai_publication(p_document uuid,p_visible boolean,p_copy_path text,p_revision uuid) returns uuid
language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); pub public.fssai_publication; d public.business_documents; rev uuid; ext text;
 today date:=(now() at time zone 'Asia/Kolkata')::date;
begin
 if uid is null or not app_private.has_role('owner') then raise exception 'Owner access required';end if;
 if p_visible is null or p_revision is null then raise exception 'Refresh publication settings';end if;
 select * into strict pub from public.fssai_publication where id=1 for update;
 if pub.revision is distinct from p_revision then raise exception 'Publication changed elsewhere. Refresh first';end if;
 if p_visible then
  select * into d from public.business_documents where id=p_document for update;
  if not found or d.kind<>'fssai' or d.archived_at is not null or d.issued_on is null or d.expires_on is null
    or d.issued_on>today or d.expires_on<today then
   raise exception 'Choose an active FSSAI certificate with recorded dates covering today';
  end if;
  if p_copy_path is not null then
   if p_copy_path !~ ('^certificate-copy/'||d.id::text||'/[0-9a-f-]{36}[.](pdf|jpg|png|webp)$') then
    raise exception 'Use a separate reviewed public copy for this certificate';
   end if;
   ext:=regexp_replace(p_copy_path,'^.*[.]','');
   if not app_private.document_object_matches(p_copy_path,ext) then raise exception 'Public copy not found or invalid';end if;
  end if;
  if pub.visible and pub.document_id is distinct from p_document then
   insert into public.business_document_events(document_id,action,actor_id) values(pub.document_id,'hidden',uid);
  end if;
  update public.fssai_publication set visible=true,document_id=d.id,license_number=d.reference_number,
   issued_on=d.issued_on,expires_on=d.expires_on,copy_path=p_copy_path,published_at=now(),revision=gen_random_uuid()
   where id=1 returning revision into rev;
  insert into public.business_document_events(document_id,action,actor_id) values(d.id,'published',uid);
 else
  if pub.visible then
   insert into public.business_document_events(document_id,action,actor_id) values(pub.document_id,'hidden',uid);
  end if;
  update public.fssai_publication set visible=false,document_id=null,license_number=null,issued_on=null,expires_on=null,
   copy_path=null,published_at=null,revision=gen_random_uuid() where id=1 returning revision into rev;
 end if;
 return rev;
end $$;

create function public.register_business_document(p_id uuid,p_kind text,p_title text,p_reference text,p_issued date,
 p_expires date,p_notes text,p_extension text,p_supersedes uuid) returns uuid
language sql security invoker set search_path='' as $$
 select app_private.register_business_document(p_id,p_kind,p_title,p_reference,p_issued,p_expires,p_notes,p_extension,p_supersedes)
$$;
create function public.archive_business_document(p_id uuid) returns void
language sql security invoker set search_path='' as $$
 select app_private.archive_business_document(p_id)
$$;
create function public.set_fssai_publication(p_document uuid,p_visible boolean,p_copy_path text,p_revision uuid) returns uuid
language sql security invoker set search_path='' as $$
 select app_private.set_fssai_publication(p_document,p_visible,p_copy_path,p_revision)
$$;
revoke all on function
 app_private.register_business_document(uuid,text,text,text,date,date,text,text,uuid),
 app_private.archive_business_document(uuid),
 app_private.set_fssai_publication(uuid,boolean,text,uuid),
 public.register_business_document(uuid,text,text,text,date,date,text,text,uuid),
 public.archive_business_document(uuid),
 public.set_fssai_publication(uuid,boolean,text,uuid)
 from public,anon,authenticated;
grant execute on function
 app_private.register_business_document(uuid,text,text,text,date,date,text,text,uuid),
 app_private.archive_business_document(uuid),
 app_private.set_fssai_publication(uuid,boolean,text,uuid),
 public.register_business_document(uuid,text,text,text,date,date,text,text,uuid),
 public.archive_business_document(uuid),
 public.set_fssai_publication(uuid,boolean,text,uuid)
 to authenticated;
