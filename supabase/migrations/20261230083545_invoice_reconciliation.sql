-- Read-only reconciliation and private GST comparisons. No checkout or payment activation.
insert into app_private.service_rules(feature) values('reconciliation');
create or replace function app_private.tax_record() returns trigger language plpgsql security definer set search_path='' as $$
declare source_ jsonb;
begin
 -- Snapshot pack IDs in issue_bill's line order. No contact details, references or proof URLs.
 if new.kind='invoice' then
  select jsonb_agg(jsonb_build_object('pack',i.variant_id,'product',v.product_id,
    'item',i.product_name||' · '||i.size,'qty',i.quantity,'price',i.unit_price*100)
    order by i.product_name,i.size,i.id) into source_
  from public.order_items i left join public.variants v on v.id=i.variant_id where i.order_id=new.order_id;
 end if;
 insert into app_private.tax_history(serial_no,snapshot) values(new.serial_no,
 jsonb_build_object('kind',new.kind,'method',new.payment_method,'plan',new.plan,'amount',new.amount,
 'discount',new.discount,'credit',new.credit,'gst',0,'treatment','No GST collected','date',new.issued_at,
 'gross',new.gross,'visits',new.visits,'fee',new.fee,'handling',new.handling_fee,'surge',new.surge_fee,
 'contribution',new.donation_amount,'reward',new.reward,'source',source_));
 return new;
end $$;
revoke all on function app_private.tax_record() from public,anon,authenticated;

-- One calculation for manual practice quotes and frozen invoices. Only trusted server code
-- can supply frozen amounts. The ordinary RPC always looks up live catalogue prices.
create function app_private.gst_calculation(input jsonb,frozen jsonb) returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare
 cfg jsonb; line jsonb; rule jsonb; lines jsonb:='[]'; breakdown jsonb:='[]'; n int; price numeric;
 rate numeric; gross numeric:=0; base numeric; amount numeric; gst numeric; cg numeric; sg numeric; ig numeric;
 charged numeric:=0; total numeric:=0; cumulative numeric:=0; allocated numeric:=0; portion numeric;
 visits int:=coalesce((input->>'visits')::int,1); discount numeric:=coalesce((input->>'discount')::numeric,0);
 credit numeric:=coalesce((input->>'credit')::numeric,0); refund numeric:=coalesce((input->>'refund')::numeric,0);
 place text:=input->>'place'; fee text; v text; label text;
begin
 perform app_private.owner_only();
 select config into cfg from app_private.service_rules where feature='tax' and enabled;
 if cfg is null or coalesce(place,'')!~'^[0-9]{2}$' or coalesce(cfg->>'state','')!~'^[0-9]{2}$'
  or visits not between 1 and 366 or coalesce(jsonb_array_length(input->'lines'),0) not between 1 and 100
  or least(discount,credit,refund)<0 or discount<>round(discount) or credit<>round(credit) or refund<>round(refund)
  then raise exception 'Review the simulation inputs';end if;
 for line in select value from jsonb_array_elements(coalesce(frozen,input->'lines')) loop
  n:=(line->>'qty')::int;
  if frozen is null then
   select round(vt.price*100),p.name_en||' · '||vt.size,p.id::text into price,label,v
   from public.variants vt join public.products p on vt.product_id=p.id where vt.id=(line->>'pack')::uuid;
  else
   price:=(line->>'price')::numeric;label:=line->>'item';v:=line->>'product';
   if price<>round(price) then raise exception 'Check invoice precision';end if;
  end if;
  select detail into rule from app_private.service_log where feature='hsn' and key=v;
  if price is null or price<=0 or rule is null or n is null or n not between 1 and 1000 then raise exception 'Set a real price and HSN for every pack first';end if;
  amount:=price*n*visits;gross:=gross+amount;
  lines:=lines||jsonb_build_object('item',label,'amount',amount,'rule',rule);
 end loop;
 if discount>gross then raise exception 'Discount exceeds goods';end if;
 foreach fee in array array['delivery','handling','surge','donation'] loop
  amount:=coalesce((input->>fee)::numeric,0);
  if amount<0 or amount<>round(amount) then raise exception 'Invalid fee';end if;
  if amount>0 then
   rule:=cfg->fee;
   if rule is null then raise exception 'Review charges with your tax adviser';end if;
   lines:=lines||jsonb_build_object('item',fee,'amount',amount,'rule',rule,'fee',true);
  end if;
 end loop;
 for line in select value from jsonb_array_elements(lines) loop
  amount:=(line->>'amount')::numeric;rule:=line->'rule';rate:=(rule->>'rate')::numeric;
  if rate is null or rate not between 0 and 100 or coalesce(rule->>'mode','') not in ('exempt','outside','inclusive','exclusive')
   then raise exception 'Check tax treatment';end if;
  portion:=0;
  if not line?'fee' then
   cumulative:=cumulative+amount;
   portion:=round(discount*cumulative/gross)-allocated;allocated:=allocated+portion;amount:=amount-portion;
  end if;
  if rule->>'mode' in ('exempt','outside') then rate:=0;end if;
  if rule->>'mode'='inclusive' then gst:=round(amount*rate/(100+rate));base:=amount-gst;
  else base:=amount;gst:=round(base*rate/100);end if;
  ig:=case when place=cfg->>'state' then 0 else gst end;cg:=floor((gst-ig)/2);sg:=gst-ig-cg;
  charged:=charged+gst;total:=total+base+gst;
  breakdown:=breakdown||jsonb_build_object('item',line->>'item','hsn',rule->>'hsn','mode',rule->>'mode',
   'base',base,'rate',rate,'discount',portion,'cgst',cg,'sgst',sg,'igst',ig);
 end loop;
 if credit>total or refund>total then raise exception 'Credit or refund too high';end if;
 return jsonb_build_object('preview',true,'lines',breakdown,'gst',charged,'total',total,'due',total-credit,
  'refund',refund,'refunded_tax_estimate',coalesce(round(charged*refund/nullif(total,0)),0));
end $$;
create or replace function app_private.gst_preview(input jsonb) returns jsonb
 language sql stable security invoker set search_path='' as $$
 select app_private.gst_calculation(input,null)
$$;
create function app_private.invoice_basis(d jsonb,cfg jsonb,frozen jsonb) returns jsonb
 language plpgsql stable security invoker set search_path='' as $$
declare
  quote jsonb; src jsonb; part jsonb; rows_ jsonb:='[]'; seq int:=0;
  visits int:=coalesce((d->>'visits')::int,1); units int; gross numeric; amt numeric; k text;
begin
  if (coalesce(d->>'method','') not in ('manual_upi','manual_bank','cash')
        and (frozen is null or coalesce(d->>'method','') not in ('bank_transfer','plan_credit')))
    or coalesce(d->>'place','') !~ '^(0[1-9]|[12][0-9]|3[0-8]|9[67])$'
    or coalesce(jsonb_array_length(d->'lines'),0) not between 1 and 100
    or (d->>'method'='cash' and visits<>1)
    or (d-'method'-'lines'-'place'-'visits'-'credit'-'discount'-'delivery'-'handling'-'surge'-'donation')<>'{}'
    then raise exception 'Check the state, packs and payment method. Prepaid plans require UPI or bank transfer.';end if;
  foreach k in array array['delivery','handling','surge','donation','discount','credit'] loop
    if d?k and (jsonb_typeof(d->k)<>'number' or (d->>k)::numeric not between 0 and 99999999999)
      then raise exception 'Enter valid non-negative amounts';end if;
  end loop;
  if frozen is null and exists(select from jsonb_array_elements(d->'lines') x group by (x->>'pack')::uuid having count(*)>1)
    then raise exception 'Combine duplicate pack quantities on one line';end if;
  quote:=app_private.gst_calculation(d,frozen);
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
create or replace function app_private.review_invoice(d jsonb,cfg jsonb) returns jsonb
 language sql stable security invoker set search_path='' as $$
 select app_private.invoice_basis(d,cfg,null)
$$;
revoke all on function app_private.gst_calculation(jsonb,jsonb),app_private.invoice_basis(jsonb,jsonb,jsonb),
 app_private.gst_preview(jsonb),app_private.review_invoice(jsonb,jsonb) from public,anon,authenticated;

-- Distinguish external tender from account credit and from evidence of delivery.
-- The report returns no bank details, customer contact data, proofs or UTRs.
create function app_private.invoice_match(b public.billing_documents) returns jsonb
 language plpgsql stable security invoker set search_path='' as $$
declare
 o public.orders; t jsonb; line_ jsonb; item jsonb; n integer:=0; gross_ numeric:=0;
 problems text[]:='{}'; confirmed int; pending int; received numeric; incorrect boolean;
 refunds numeric; contributions numeric; receipts int; visits_ int; bad_receipt boolean;
 phase text; expected numeric; immutable boolean;
begin
 select * into o from public.orders where id=b.order_id;
 if o.id is null or o.user_id is distinct from b.user_id or o.total_amount is distinct from b.amount
  or o.payment_method is distinct from b.payment_method then problems:=array_append(problems,'Order mismatch');end if;
 select snapshot into t from app_private.tax_history where serial_no=b.serial_no;
 immutable:=coalesce(t->>'kind'='invoice' and t->>'method'=b.payment_method
  and (t->>'gst')::numeric=0 and (t->>'amount')::numeric=b.amount
  and (t->>'gross')::numeric=b.gross and (t->>'fee')::numeric=b.fee
  and (t->>'handling')::numeric=b.handling_fee and (t->>'surge')::numeric=b.surge_fee
  and (t->>'contribution')::numeric=b.donation_amount and (t->>'reward')::numeric=b.reward
  and (t->>'credit')::numeric=b.credit and (t->>'discount')::numeric=b.discount
  and (t->>'visits')::int=b.visits and jsonb_typeof(t->'source')='array',false);
 if jsonb_typeof(b.lines)='array' then
  for line_ in select value from jsonb_array_elements(b.lines) loop
   item:=t->'source'->n;
   if (item->>'price')::numeric is distinct from (line_->>'price')::numeric*100
     or (item->>'qty')::int is distinct from (line_->>'quantity')::int
     or item->>'item' is distinct from (line_->>'product')||' · '||(line_->>'size')
     or item->>'product' is null or item->>'pack' is null then immutable:=false;end if;
   gross_:=gross_+(line_->>'price')::numeric*(line_->>'quantity')::int*b.visits;
   n:=n+1;
  end loop;
 end if;
 if immutable and n<>jsonb_array_length(t->'source') then immutable:=false;end if;
 if not immutable then problems:=array_append(problems,'Original invoice snapshot incomplete or changed');end if;
 expected:=b.gross+b.fee+b.handling_fee+b.surge_fee+b.donation_amount-b.discount-b.reward-b.credit;
 if n=0 or b.visits<1 or gross_ is distinct from b.gross or expected is distinct from b.amount then
  problems:=array_append(problems,'Invoice arithmetic');immutable:=false;
 end if;
 select count(*) filter(where status='verified'),count(*) filter(where status='unverified'),
  coalesce(sum(amount) filter(where status='verified'),0),
  coalesce(bool_or(method is distinct from b.payment_method or verified_at is null) filter(where status='verified'),false)
 into confirmed,pending,received,incorrect from public.payments where order_id=b.order_id;
 if b.payment_method='plan_credit' then
  phase:='Credit covered';
  if b.amount<>0 or b.settled_at is null or confirmed+pending>0 then problems:=array_append(problems,'Credit settlement');end if;
 elsif b.settled_at is not null then
  phase:='Verified';
  if confirmed<>1 or pending>0 or received<>b.amount or incorrect then problems:=array_append(problems,'Verified payment mismatch');end if;
 elsif b.payment_method='cash' and b.cash_collected_at is not null then
  phase:='Cash handover pending';
  if confirmed>0 or pending<>1 or o.cash_collected is distinct from b.amount or
   not exists(select from public.payments where order_id=b.order_id and status='unverified' and method='cash' and amount=b.amount)
   then problems:=array_append(problems,'Cash record mismatch');end if;
 else
  phase:=case when pending>0 then 'Verification pending' else 'Unpaid' end;
  if confirmed>0 then problems:=array_append(problems,'Settlement missing');end if;
 end if;
 if pending>1 or exists(select from public.payments where order_id=b.order_id and status='unverified'
  and (amount<>b.amount or method<>b.payment_method)) then problems:=array_append(problems,'Pending payment mismatch');end if;
 if (b.settled_at is not null) is distinct from (o.payment_status in ('verified','paid_cash')) then
  problems:=array_append(problems,'Order payment status');end if;
 select coalesce(sum(amount),0) into refunds from public.business_entries
  where category='refund' and invoice_order=b.order_id and voided_at is null;
 select coalesce(sum(amount),0) into contributions from public.donation_entries
  where kind='donation_refund' and invoice_order=b.order_id;
 if refunds is distinct from b.refunded or contributions is distinct from b.donation_refunded
  or refunds+contributions>b.amount or (b.settled_at is null and refunds+contributions>0) then
  problems:=array_append(problems,'Refund ledger mismatch');end if;
 -- For a prepaid visit, the allocated delivery value includes carried credit.
 select count(*),count(distinct r.visit),coalesce(bool_or(r.user_id is distinct from b.user_id or r.visit is null
  or r.visits<>b.visits or r.visit not between 1 and b.visits or r.payment_method<>b.payment_method
  or r.amount is distinct from round((b.amount+b.credit)*r.visit/nullif(b.visits,0),2)
    -round((b.amount+b.credit)*(r.visit-1)/nullif(b.visits,0),2)
  or d.status is distinct from 'delivered' or d.user_id is distinct from b.user_id),false)
 into receipts,visits_,bad_receipt from public.billing_documents r left join public.orders d on d.id=r.order_id
 where r.kind='receipt' and r.invoice_order=b.order_id;
 if bad_receipt or receipts<>visits_ or receipts>b.visits or (o.status='delivered' and
  not exists(select from public.billing_documents r where r.kind='receipt' and r.order_id=b.order_id and r.invoice_order=b.order_id))
 then problems:=array_append(problems,'Delivery receipt mismatch');end if;
 return jsonb_build_object('serial',b.serial_no,'order',b.order_id,'day',(b.issued_at at time zone 'Asia/Kolkata')::date,
  'method',b.payment_method,'phase',phase,'cost',b.amount*100,'credit',b.credit*100,'received',received*100,
  'sales_refund',refunds*100,'donation_refund',contributions*100,'net',(received-refunds-contributions)*100,
  'receipts',receipts,'visits',b.visits,'issues',problems,'snapshot',immutable,
  'settled',b.settled_at is not null,'gst',t->'gst');
end $$;
revoke all on function app_private.invoice_match(public.billing_documents) from public,anon,authenticated;

create function app_private.invoice_reconciliation(op text, args jsonb) returns jsonb
 language plpgsql security definer set search_path='' as $$
declare
 uid uuid:=app_private.owner_only(); start_ date; from_ timestamptz; until_ timestamptz; cursor_ bigint;
 b public.billing_documents; result jsonb; extra jsonb; source_ jsonb; draft jsonb; d jsonb;
 cfg jsonb; token uuid; prev app_private.gst_examples; ref bigint; place_ text;
begin
 if not exists(select from auth.users where id=uid and email_confirmed_at is not null and deleted_at is null
   and not coalesce(is_anonymous,false) and (banned_until is null or banned_until<=now())) then raise exception 'Verified owner required';end if;
 if jsonb_typeof(args) is distinct from 'object' or octet_length(args::text)>1000 then raise exception 'Invalid review request';end if;
 if not exists(select from app_private.service_rules where feature='reconciliation' and enabled)
   then raise exception 'Payment reconciliation is paused';end if;
 if op='month' then
  if coalesce(args->>'month','') !~ '^20[0-9]{2}-(0[1-9]|1[0-2])$' then raise exception 'Choose a valid month';end if;
  start_:=(args->>'month'||'-01')::date;
  from_:=start_::timestamp at time zone 'Asia/Kolkata';
  until_:=(start_+interval '1 month') at time zone 'Asia/Kolkata';
  cursor_:=coalesce((args->>'before')::bigint,9223372036854775807);
  select coalesce(jsonb_agg(app_private.invoice_match(x.bill) order by (x.bill).serial_no desc),'[]') into result
   from (select bd as bill from public.billing_documents bd where kind='invoice' and issued_at>=from_ and issued_at<until_
    and serial_no<cursor_ order by serial_no desc limit 25) x;
  select jsonb_build_object('count',count(*),'amount',coalesce(sum(p.amount),0)*100)
   into extra from public.payments p where status='verified' and verified_at>=from_ and verified_at<until_
    and not exists(select from public.billing_documents b0 where b0.kind='invoice' and b0.order_id=p.order_id);
  return jsonb_build_object('invoices',result,'unallocated',extra);
 elsif op='draft' then
  if (args-'serial'-'place'-'request_id')<>'{}' or coalesce(args->>'place','') !~ '^(0[1-9]|[12][0-9]|3[0-8]|9[67])$'
   or args->>'request_id' is null then raise exception 'Select invoice and supply state';end if;
  token:=(args->>'request_id')::uuid;place_:=args->>'place';
  select config into cfg from app_private.service_rules where feature='tax' and enabled for update;
  if cfg is null then raise exception 'GST simulations are paused';end if;
  select * into prev from app_private.gst_examples where request_id=token;
  if found then
   if prev.actor<>uid or prev.kind<>'invoice' or prev.inputs<>args-'request_id' then raise exception 'Request already used';end if;
   ref:=prev.serial;
  else
   select * into b from public.billing_documents where serial_no=(args->>'serial')::bigint and kind='invoice';
   if not found or (app_private.invoice_match(b)->'snapshot') is distinct from 'true'::jsonb then
    raise exception 'A complete frozen invoice is required';end if;
   select snapshot->'source' into strict source_ from app_private.tax_history where serial_no=b.serial_no;
   d:=jsonb_build_object('method',b.payment_method,'place',place_,'visits',b.visits,'lines',source_,
     'delivery',b.fee*100,'handling',b.handling_fee*100,'surge',b.surge_fee*100,'donation',b.donation_amount*100,
     'discount',(b.discount+b.reward)*100,'credit',b.credit*100);
   draft:=app_private.invoice_basis(d,cfg,source_)||jsonb_build_object('source_serial',b.serial_no,'original_due',b.amount*100);
   insert into app_private.gst_examples(actor,kind,request_id,inputs,snapshot)
    values(uid,'invoice',token,args-'request_id',draft) returning serial into ref;
  end if;
  return app_private.gst_documents('read',jsonb_build_object('serial',ref));
 end if;
 raise exception 'Unknown reconciliation action';
end $$;
create function public.invoice_reconciliation(op text,args jsonb) returns jsonb
 language sql security invoker set search_path='' as $$select app_private.invoice_reconciliation(op,args)$$;
revoke all on function app_private.invoice_reconciliation(text,jsonb),public.invoice_reconciliation(text,jsonb) from public,anon,authenticated;
grant execute on function app_private.invoice_reconciliation(text,jsonb),public.invoice_reconciliation(text,jsonb) to authenticated;
