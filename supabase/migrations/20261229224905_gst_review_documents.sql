-- Private, append-only simulations. No accounting entries, checkout or collection switches.
create table app_private.gst_examples (
  serial bigint generated always as identity primary key,
  actor uuid not null,
  request_id uuid not null unique,
  created timestamptz not null default clock_timestamp(),
  parent bigint references app_private.gst_examples(serial),
  kind text not null check(kind in ('invoice','return','cancel')),
  inputs jsonb not null,
  snapshot jsonb not null,
  constraint example_parent check((kind='invoice')=(parent is null))
);
create index gst_examples_parent on app_private.gst_examples(parent,serial);
alter table app_private.gst_examples enable row level security;
revoke all on app_private.gst_examples from public,anon,authenticated;
revoke all on sequence app_private.gst_examples_serial_seq from public,anon,authenticated;

-- Quote in integer paise, using catalogue prices and the active review rules only.
create function app_private.review_invoice(d jsonb,cfg jsonb) returns jsonb
 language plpgsql stable security invoker set search_path='' as $$
declare
  quote jsonb; src jsonb; part jsonb; rows_ jsonb:='[]'; seq int:=0;
  visits int:=coalesce((d->>'visits')::int,1); units int; gross numeric; amt numeric; k text;
begin
  if coalesce(d->>'method','') not in ('manual_upi','manual_bank','cash')
    or coalesce(d->>'place','') !~ '^(0[1-9]|[12][0-9]|3[0-8]|9[67])$'
    or coalesce(jsonb_array_length(d->'lines'),0) not between 1 and 100
    or (d->>'method'='cash' and visits<>1)
    or (d-'method'-'lines'-'place'-'visits'-'credit'-'discount'-'delivery'-'handling'-'surge'-'donation')<>'{}'
    then raise exception 'Check the state, packs and payment method. Prepaid plans require UPI or bank transfer.';end if;
  foreach k in array array['delivery','handling','surge','donation','discount','credit'] loop
    if d?k and (jsonb_typeof(d->k)<>'number' or (d->>k)::numeric not between 0 and 99999999999)
      then raise exception 'Enter valid non-negative amounts';end if;
  end loop;
  if exists(select from jsonb_array_elements(d->'lines') x group by (x->>'pack')::uuid having count(*)>1)
    then raise exception 'Combine duplicate pack quantities on one line';end if;
  quote:=app_private.gst_preview(d);
  if (quote->>'total')::numeric>9999999999999 then raise exception 'Review total is too high';end if;
  for part in select value from jsonb_array_elements(quote->'lines') loop
    src:=d->'lines'->seq;
    units:=case when src is null then 1 else (src->>'qty')::int*visits end;
    amt:=(part->>'base')::numeric+(part->>'cgst')::numeric+(part->>'sgst')::numeric+(part->>'igst')::numeric;
    gross:=(part->>'discount')::numeric+case when part->>'mode'='exclusive' then (part->>'base')::numeric else amt end;
    seq:=seq+1;
    rows_:=rows_||jsonb_build_object('line',seq,'pack',src->>'pack','units',units,'unit',gross/units,'amount',amt,
      'item',part->>'item','hsn',part->>'hsn','mode',part->>'mode','rate',part->'rate',
      'base',part->'base','discount',part->'discount','cgst',part->'cgst','sgst',part->'sgst','igst',part->'igst');
  end loop;
  return jsonb_build_object('lines',rows_,'method',d->>'method','visits',visits,'place',d->>'place',
    'gstin',cfg->>'gstin','state',cfg->>'state','seller',left(cfg->>'seller',160),'address',left(cfg->>'address',300),
    'gst',quote->'gst','total',quote->'total','credit',coalesce((d->>'credit')::numeric,0),'due',quote->'due');
end $$;
revoke all on function app_private.review_invoice(jsonb,jsonb) from public,anon,authenticated;

-- Read the original and previous credit notes, never today's rates. Subtract rounded
-- cumulative amounts to absorb residual paise on the final unit of each component.
create function app_private.review_adjustment(invoice bigint,action text,d jsonb) returns jsonb
 language plpgsql volatile security invoker set search_path='' as $$
declare
 original jsonb; line_ jsonb; change_ jsonb; rows_ jsonb:='[]'; k text;
 copies int; n int; previous int; seq int; components numeric; amt numeric;
 total numeric:=0; gst numeric:=0; outstanding numeric; delta numeric; reason text:=btrim(d->>'reason');
begin
 select snapshot into strict original from app_private.gst_examples where serial=invoice and kind='invoice' for update;
 if coalesce(length(reason),0) not between 2 and 160
  or (action='return' and (coalesce((d->>'line')::int,0) not between 1 and jsonb_array_length(original->'lines')
   or coalesce((d->>'units')::int,0)<=0))
  then raise exception 'Choose a valid line and quantity and enter a reason';end if;
 outstanding:=(original->>'due')::numeric-coalesce((select sum((snapshot->>'due')::numeric) from app_private.gst_examples where parent=invoice),0);
 for line_ in select value from jsonb_array_elements(original->'lines') loop
  seq:=(line_->>'line')::int;
  if action='return' and seq<>(d->>'line')::int then continue;end if;
  copies:=(line_->>'units')::int;
  select coalesce(sum((l->>'units')::int),0) into previous from app_private.gst_examples e
   cross join lateral jsonb_array_elements(e.snapshot->'lines') l
   where e.parent=invoice and (l->>'line')::int=seq;
  n:=case when action='cancel' then copies-previous else (d->>'units')::int end;
  if n>copies-previous then raise exception 'Quantity exceeds the uncredited units on this invoice';end if;
  if n=0 then continue;end if;
  change_:=line_||jsonb_build_object('units',n);
  amt:=0;
  foreach k in array array['discount','base','cgst','sgst','igst'] loop
   components:=(line_->>k)::numeric;
   delta:=round(components*(previous+n)/copies)-round(components*previous/copies);
   change_:=change_||jsonb_build_object(k,delta);
   if k<>'discount' then amt:=amt+delta;end if;
   if k in ('cgst','sgst','igst') then gst:=gst+delta;end if;
  end loop;
  total:=total+amt;
  rows_:=rows_||(change_||jsonb_build_object('amount',amt));
 end loop;
 if rows_='[]' then raise exception 'All lines have already been credited';end if;
 return original||jsonb_build_object('lines',rows_,'reason',reason,'total',total,'gst',gst,
  'due',least(outstanding,total),'credit',greatest(0,total-outstanding));
end $$;
revoke all on function app_private.review_adjustment(bigint,text,jsonb) from public,anon,authenticated;

create function app_private.gst_documents(action text,payload jsonb) returns jsonb
 language plpgsql security definer set search_path='' as $$
declare
 uid uuid:=app_private.owner_only(); enabled_ boolean; cfg jsonb; result jsonb; ref bigint;
 token uuid; prev app_private.gst_examples; d jsonb:=payload->'input'; source_id bigint;
begin
 if not exists(select from auth.users where id=uid and email_confirmed_at is not null and deleted_at is null
   and not coalesce(is_anonymous,false) and (banned_until is null or banned_until<=now())) then raise exception 'Verified owner required';end if;
 if jsonb_typeof(payload) is distinct from 'object' or octet_length(payload::text)>18000 then raise exception 'Check request';end if;
 -- The owner can reconcile real entries separately from simulated documents, even while previews are paused.
 if action='ledger' then
   return (select coalesce(jsonb_agg(e order by e.day,e.serial_no,e.event),'[]') from (
    select b.serial_no,j.booked_on as day,'Sales refund' as event,-j.amount as amount
    from public.business_entries j join public.billing_documents b on b.order_id=j.invoice_order and b.kind='invoice'
    where j.category='refund'
    union all
    select b.serial_no,(j.voided_at at time zone 'Asia/Kolkata')::date,'Sales refund reversed',j.amount
    from public.business_entries j join public.billing_documents b on b.order_id=j.invoice_order and b.kind='invoice'
    where j.category='refund' and j.voided_at is not null
    union all
    select b.serial_no,j.booked_on,'Contribution refund',-j.amount
    from public.donation_entries j join public.billing_documents b on b.order_id=j.invoice_order and b.kind='invoice'
    where j.kind='donation_refund'
   ) e);
 end if;
 select enabled,config into strict enabled_,cfg from app_private.service_rules where feature='tax' for update;
 if not enabled_ then raise exception 'Private GST simulations are paused';end if;
 if action='history' then
  return (select coalesce(jsonb_agg(x order by x.serial desc),'[]') from (
   select serial,kind,parent,created,snapshot->'total' as total from app_private.gst_examples
   where serial<coalesce((payload->>'before')::bigint,9223372036854775807) order by serial desc limit 30
  ) x);
 elsif action='read' then
  ref:=(payload->>'serial')::bigint;
 elsif action in ('invoice','return','cancel') then
  token:=(payload->>'request_id')::uuid;
  if token is null or jsonb_typeof(d) is distinct from 'object' then raise exception 'Check document inputs';end if;
  select * into prev from app_private.gst_examples where request_id=token;
  if found then
   if prev.actor<>uid or prev.kind<>action or prev.inputs<>d then raise exception 'Request already used';end if;
   ref:=prev.serial;
  else
   if action='invoice' then
    result:=app_private.review_invoice(d,cfg);
   else
    source_id:=(d->>'serial')::bigint;
    result:=app_private.review_adjustment(source_id,action,d);
   end if;
   insert into app_private.gst_examples(actor,kind,request_id,parent,inputs,snapshot)
    values(uid,action,token,source_id,d,result) returning serial into ref;
  end if;
 else raise exception 'Unknown document action';end if;
 select jsonb_build_object('serial',serial,'created',created,'kind',kind,'parent',parent,'snapshot',snapshot)
 into strict result from app_private.gst_examples where serial=ref;
 if result->>'kind'='invoice' then
  result:=result||jsonb_build_object('used',coalesce((select jsonb_object_agg(seq,qty) from (
   select l->>'line' seq,sum((l->>'units')::int) as qty from app_private.gst_examples e
   cross join lateral jsonb_array_elements(e.snapshot->'lines') l where parent=ref group by 1
  ) q),'{}'));
 end if;
 return result;
end $$;
create function public.gst_documents(action text,payload jsonb default '{}') returns jsonb
 language sql security invoker set search_path='' as $$ select app_private.gst_documents(action,payload) $$;
revoke all on function public.gst_documents(text,jsonb),app_private.gst_documents(text,jsonb) from public,anon,authenticated;
grant execute on function public.gst_documents(text,jsonb),app_private.gst_documents(text,jsonb) to authenticated;
