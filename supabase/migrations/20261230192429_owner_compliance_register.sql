-- This dedicated owner view is independent of the 600-entry activity feed.
-- Writes reuse the existing register, owner checks and collection decision.
create function app_private.owner_compliance_register(p_action text,p_expected text,p_entry jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor uuid:=app_private.owner_only();
  snapshot jsonb;
  stamp text;
  review jsonb;
  category text;
  decision text;
  basis text;
  linked uuid;
  gov_day date:=(now() at time zone 'Asia/Kolkata')::date;
begin
  if not exists(select from auth.users u where u.id=actor and u.email_confirmed_at is not null
    and u.deleted_at is null and not coalesce(u.is_anonymous,false) and (u.banned_until is null or u.banned_until<=now()))
    then raise exception 'Verified owner required';end if;
  if p_action is null or p_action not in ('read','record','confirm') then raise exception 'Unknown register action';end if;
  if p_action<>'read' then
    -- All existing farm_service writers take this lock first. Protect the
    -- linked originals against archiving or replacement during this check.
    perform 1 from app_private.service_rules r where r.feature='compliance' for update;
    perform 1 from public.business_documents d where d.archived_at is null and d.kind<>'farm_photo' order by d.id for share;
  end if;
  select jsonb_build_object('day',gov_day,'enabled',r.enabled,'revision',r.revision,
    'review',app_private.collection_review(),
    'entries',(select coalesce(jsonb_agg(jsonb_build_object(
      'type',l.key,'applies',l.detail->>'applies','note',coalesce(l.detail->>'note',''),
      'document',coalesce(l.detail->>'document',''),'day',l.day,'edited',l.created)
      order by l.key),'[]'::jsonb) from app_private.service_log l where l.feature='compliance'),
    'documents',(select coalesce(jsonb_agg(jsonb_build_object(
      'id',d.id,'title',d.title,'ref',d.reference_number,'kind',d.kind,'issue',d.issued_on,'expiry',d.expires_on)
      order by d.id),'[]'::jsonb) from public.business_documents d where d.archived_at is null and d.kind<>'farm_photo'))
    into strict snapshot from app_private.service_rules r where r.feature='compliance';
  stamp:=encode(sha256(convert_to(snapshot::text,'UTF8')),'hex');
  if p_action='read' then return snapshot||jsonb_build_object('version',stamp);end if;
  if p_expected is distinct from stamp then raise exception 'Register or documents changed. Refresh and review the latest records.';end if;
  if (snapshot->>'enabled')::boolean is not true then raise exception 'Compliance register paused';end if;
  review:=snapshot->'review';
  if p_action='confirm' then
    if p_entry is not null or review->>'fssai' is distinct from 'true' or review->>'gst' is distinct from 'documented'
      or review->>'unresolved' is distinct from '0' or review->>'confirmed'='true' then
      raise exception 'Check the current licence, GST decision and other open items before confirming';end if;
    perform app_private.farm_service('configure',jsonb_build_object('feature','compliance','enabled',true,
      'rev',snapshot->'revision','data',jsonb_build_object('reviewed','yes')));
    if app_private.collection_review()->>'ready' is distinct from 'true' then
      raise exception 'Review changed. Refresh the register.';end if;
    return 'true'::jsonb;
  end if;
  if jsonb_typeof(p_entry) is distinct from 'object' or octet_length(p_entry::text)>4096 then
    raise exception 'Check the registration entry';end if;
  category:=btrim(p_entry->>'type');
  decision:=p_entry->>'applies';
  basis:=btrim(coalesce(p_entry->>'note',''));
  linked:=nullif(p_entry->>'document','')::uuid;
  if coalesce(length(category),0) not between 2 and 100 or length(basis)>300
    or coalesce(decision,'') not in ('Check','Required','Exempt','Not applicable')
    or (category not in ('FSSAI','GST','Trade licence','Shops and Establishments','Organic certification',
      'Udyam / MSME','Trademark','Legal Metrology','Weighing verification','Meat and fish permissions',
      'Lab reports','EPF','ESI','Pollution permissions','Other') and not exists(
        select from app_private.service_log l where l.feature='compliance' and l.key=category))
    then raise exception 'Check the registration entry';end if;
  if category='GST' and decision in ('Exempt','Not applicable') and basis !~ '[^[:space:]]' then
    raise exception 'Record the basis for the GST decision';end if;
  if linked is not null and not exists(
    select from public.business_documents d where d.id=linked and d.archived_at is null and d.kind<>'farm_photo'
    and (category<>'FSSAI' or d.kind='fssai') and (category<>'Organic certification' or d.kind='organic'))
    then raise exception 'Select a matching private document';end if;
  perform app_private.farm_service('record',jsonb_build_object('feature','compliance','data',
    jsonb_build_object('type',category,'applies',decision,'note',basis,'document',coalesce(linked::text,''))));
  return 'true'::jsonb;
end $$;

create function public.owner_compliance_register(p_action text default 'read',p_expected text default null,p_entry jsonb default null)
returns jsonb language sql security invoker set search_path='' as $$
 select app_private.owner_compliance_register(p_action,p_expected,p_entry)
$$;
revoke all on function app_private.owner_compliance_register(text,text,jsonb),
 public.owner_compliance_register(text,text,jsonb) from public,anon,authenticated;
grant execute on function app_private.owner_compliance_register(text,text,jsonb),
 public.owner_compliance_register(text,text,jsonb) to authenticated;
