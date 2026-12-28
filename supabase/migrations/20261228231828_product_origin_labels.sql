-- Original documents stay in the private vault. A food licence alone cannot create an organic label.
alter table public.business_documents drop constraint business_documents_kind_check,
 add constraint business_documents_kind_check check(kind in ('fssai','registration','licence','tax','insurance','farm_photo','other','organic')),
 add constraint organic_evidence check(kind<>'organic' or (issued_on is not null and expires_on is not null and reference_number is not null));

CREATE OR REPLACE FUNCTION app_private.register_business_document(p_id uuid, p_kind text, p_title text, p_reference text, p_issued date, p_expires date, p_notes text, p_extension text, p_supersedes uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare uid uuid:=auth.uid(); d public.business_documents; old_doc public.business_documents; pub public.fssai_publication;
 ref text:=nullif(btrim(p_reference),''); label text:=btrim(p_title); note text:=btrim(coalesce(p_notes,''));
begin
 if uid is null or not app_private.has_role('owner') then raise exception 'Owner access required';end if;
 if p_id is null or p_kind is null or p_kind not in ('fssai','registration','licence','tax','insurance','farm_photo','other','organic')
 or label is null or char_length(label) not between 1 and 100 or char_length(ref)>100 or char_length(note)>500
 or p_extension is null or p_extension not in ('pdf','jpg','png','webp')
 or (p_issued is not null and not isfinite(p_issued)) or (p_expires is not null and not isfinite(p_expires))
 or (p_issued is not null and p_expires is not null and p_expires<p_issued)
 or (p_kind='organic' and (p_issued is null or p_expires is null or ref is null))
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
end $function$;

create table public.product_origin_labels (
 product_id uuid primary key references public.products(id) on delete cascade,
 classification text not null check(classification in ('none','organic','natural','fresh','traditional','homemade','regular')),
 certificate_id uuid references public.business_documents(id),
 revision uuid not null default gen_random_uuid(),
 check((classification='organic')=(certificate_id is not null))
);
create index product_origin_cert on public.product_origin_labels(certificate_id) where certificate_id is not null;
alter table public.product_origin_labels enable row level security;
revoke all on public.product_origin_labels from public,anon,authenticated;
grant select,insert(product_id,classification,certificate_id),update(classification,certificate_id) on public.product_origin_labels to authenticated;
create policy manage_product_origin on public.product_origin_labels for all to authenticated
 using((select app_private.has_role('owner'))) with check((select app_private.has_role('owner')));

create function app_private.validate_origin_label() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if auth.uid() is null or not app_private.has_role('owner') then raise exception 'Owner access required';end if;
 if new.classification='organic' and not exists(
  select 1 from public.business_documents d where d.id=new.certificate_id and d.kind='organic'
  and d.archived_at is null and (now() at time zone 'Asia/Kolkata')::date between d.issued_on and d.expires_on)
 then raise exception 'Select a current organic certificate that covers this product';end if;
 new.revision:=gen_random_uuid();
 return new;
end $$;
revoke all on function app_private.validate_origin_label() from public,anon,authenticated;
create trigger validate_product_origin before insert or update on public.product_origin_labels
 for each row execute function app_private.validate_origin_label();

-- The public result deliberately contains no private document identifiers, files or free text.
create function app_private.visible_product_labels()
returns table(product_id uuid,classification text,valid_until date)
language sql stable security definer set search_path='' as $$
 select l.product_id,l.classification,d.expires_on
 from public.product_origin_labels l join public.products p on p.id=l.product_id
 left join public.business_documents d on l.certificate_id=d.id
 where p.active and l.classification<>'none' and
 (l.classification<>'organic' or (d.kind='organic' and d.archived_at is null
 and (now() at time zone 'Asia/Kolkata')::date between d.issued_on and d.expires_on))
$$;
create function public.visible_product_labels()
returns table(product_id uuid,classification text,valid_until date)
language sql stable security invoker set search_path='' as $$select * from app_private.visible_product_labels()$$;
revoke all on function app_private.visible_product_labels(),public.visible_product_labels() from public;
grant execute on function app_private.visible_product_labels(),public.visible_product_labels() to anon,authenticated;
