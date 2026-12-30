-- One owner-only decision for the Launch tab, receiving methods and the existing write triggers.
-- This migration neither changes a switch nor makes an assertion about the owner's legal status.
create function app_private.collection_review() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare
 today date:=(now() at time zone 'Asia/Kolkata')::date;
 reviewed timestamptz;
 valid_fssai boolean;
 gst_state text;
 blocked integer;
 last_edit timestamptz;
 confirmed boolean;
begin
 perform app_private.owner_only();
 select updated into reviewed from app_private.service_rules
  where feature='compliance' and enabled and config->>'reviewed'='yes';
 select exists(select from public.business_documents where kind='fssai' and archived_at is null
  and issued_on<=today and expires_on>=today) into valid_fssai;
 select case
   when detail->>'applies'='Required' then 'required'
   when detail->>'applies' in ('Exempt','Not applicable') and jsonb_typeof(detail->'note')='string'
    and detail->>'note' ~ '[^[:space:]]' then 'documented'
   else 'pending' end into gst_state
  from app_private.service_log where feature='compliance' and key='GST';
 gst_state:=coalesce(gst_state,'pending');
 -- Other registrations can be perpetual. Reject future issues, expired, missing or archived evidence.
 select max(l.created),count(*) filter(where l.key<>'GST' and (
    l.detail->>'applies'='Check' or
    (l.detail->>'applies'='Required' and (
      d.id is null or d.archived_at is not null or d.kind='farm_photo'
      or d.issued_on>today or d.expires_on<today
      or (l.key='FSSAI' and (d.kind is distinct from 'fssai' or d.issued_on is null or d.expires_on is null))
      or (l.key='Organic certification' and d.kind is distinct from 'organic')
    )))) into last_edit,blocked
  from app_private.service_log l left join public.business_documents d on d.id=nullif(l.detail->>'document','')::uuid
  where l.feature='compliance';
 confirmed:=reviewed is not null and (last_edit is null or last_edit<=reviewed);
 return jsonb_build_object('fssai',valid_fssai,'gst',gst_state,'unresolved',blocked,
  'confirmed',confirmed,'ready',valid_fssai and gst_state='documented' and blocked=0 and confirmed);
end $$;
revoke all on function app_private.collection_review() from public,anon,authenticated;
grant execute on function app_private.collection_review() to authenticated;

create or replace function public.owner_store_readiness() returns jsonb
language sql stable security invoker set search_path='' as $$
 select app_private.launch_readiness()||jsonb_build_object('review',app_private.collection_review())
$$;
revoke all on function public.owner_store_readiness() from public,anon,authenticated;
grant execute on function public.owner_store_readiness() to authenticated;

create or replace function app_private.review_before_collection() returns trigger
language plpgsql security definer set search_path='' as $$
declare review jsonb;
begin
 if tg_table_name='settings' then
  if not new.ordering_open or old.ordering_open then return new;end if;
 else
  if not ((new.upi_enabled and not old.upi_enabled) or (new.bank_enabled and not old.bank_enabled)
    or (new.cod_enabled and not old.cod_enabled)) then return new;end if;
 end if;
 review:=app_private.collection_review();
 if review->'ready' is distinct from 'true'::jsonb then
  if review->'fssai' is distinct from 'true'::jsonb then
   raise exception 'Review compliance and a current dated FSSAI document before enabling collection.';
  elsif review->>'gst' is distinct from 'documented' then
   raise exception 'GST collection is locked. Review GST applicability with your adviser in the compliance register.';
  else
   raise exception 'Resolve pending registrations and confirm the latest compliance review in Farm services.';
  end if;
 end if;
 return new;
end $$;
revoke all on function app_private.review_before_collection() from public,anon,authenticated;
