-- Owner-only management accounting. Cost rates never post a second expense.
create table app_private.margin_rules(
 id int primary key check(id=1),enabled boolean not null default false,revision uuid not null default gen_random_uuid()
);
insert into app_private.margin_rules(id) values(1);
create table app_private.pack_costs(
 variant_id uuid not null references public.variants(id),since date not null,
 cost numeric(14,2) not null check(cost>=0),actor uuid not null,updated_at timestamptz not null default clock_timestamp(),
 primary key(variant_id,since)
);
create table app_private.refund_match(
 entry uuid primary key references public.business_entries(id),ticket uuid not null references app_private.freshness_cases(ticket),
 actor uuid not null,matched_at timestamptz not null default clock_timestamp()
);
create index matched_ticket on app_private.refund_match(ticket);
alter table app_private.margin_rules enable row level security;
alter table app_private.pack_costs enable row level security;
alter table app_private.refund_match enable row level security;
revoke all on app_private.margin_rules,app_private.pack_costs,app_private.refund_match from public,anon,authenticated;

create function app_private.owner_only() returns uuid language plpgsql stable security invoker set search_path='' as $$
begin
 if auth.uid() is null or not coalesce(app_private.has_role('owner'),false) then raise exception 'Owner access required';end if;
 return auth.uid();
end $$;

-- A completed visit can have fewer packs than the immutable prepaid invoice.
create function app_private.pack_report(start_day date,end_day date,enabled boolean)
 returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare changes jsonb;rows_out jsonb;catalog jsonb;unmatched numeric;pending jsonb;
begin
 if start_day is null or end_day is null or start_day>end_day or end_day>(now() at time zone 'Asia/Kolkata')::date
  then raise exception 'Check report dates';end if;
 select coalesce(jsonb_agg(x),'[]') into changes from (
  select b.order_id,sum(coalesce(c.amount,0)) credit,
   jsonb_agg(jsonb_build_object('product',i.product_name,'size',i.size,'price',i.unit_price,'quantity',i.quantity)
    order by i.product_name,i.size,i.id) filter(where i.quantity>0) as lines
  from public.billing_documents b join public.packing_items i on i.order_id=b.order_id
  left join public.visit_credits c on c.item_id=i.id where b.kind='receipt'
   and b.issued_at<((end_day+1)::timestamp at time zone 'Asia/Kolkata')
  group by b.order_id having bool_or(i.quantity<>i.billed_quantity)
 ) x;
 select coalesce(jsonb_agg(x),'[]') into pending from (
  select f.ticket,t.ref,f.amount,(f.completed_at at time zone 'Asia/Kolkata')::date as day,b.serial_no,
   (select jsonb_agg(e.id) from public.business_entries e where e.category='refund' and e.invoice_order=b.invoice_order
     and e.amount=f.amount and e.voided_at is null and not exists(select from app_private.refund_match m where m.entry=e.id)) candidates
  from app_private.freshness_cases f join app_private.support_tickets t on t.id=f.ticket
   join public.billing_documents b on b.order_id=t.order_id and b.kind='receipt'
  where f.state='completed' and f.remedy='refund' and not exists(
   select from app_private.refund_match m join public.business_entries e on e.id=m.entry where m.ticket=f.ticket and e.voided_at is null)
  order by f.completed_at
 ) x;
 if not enabled then return jsonb_build_object('changes',changes,'pending',pending);end if;
 select coalesce(jsonb_agg(x order by x.name,x.size),'[]') into catalog from (
  select v.id,p.name_en name,v.size,
   (select jsonb_agg(jsonb_build_object('since',k.since,'cost',k.cost) order by k.since desc) from app_private.pack_costs k where k.variant_id=v.id) costs
   from public.variants v join public.products p on p.id=v.product_id
 ) x;
 -- Refunds without a confirmed line remain explicitly unallocated.
 select coalesce(sum(e.amount),0) into unmatched from public.business_entries e
 where e.booked_on between start_day and end_day and e.voided_at is null and e.category='refund'
  and not exists(select from app_private.refund_match m where m.entry=e.id);
 with movements as (
  select i.variant_id,i.product_name,i.size,(b.issued_at at time zone 'Asia/Kolkata')::date as day,
   i.quantity units,0 replaced,app_private.care_value(i.id,i.quantity) net,0::numeric refund
  from public.billing_documents b join public.packing_items i on i.order_id=b.order_id
  where b.kind='receipt' and (b.issued_at at time zone 'Asia/Kolkata')::date between start_day and end_day and i.quantity>0
  union all
  select i.variant_id,i.product_name,i.size,e.booked_on,0,0,0,e.amount
   from app_private.refund_match m join app_private.freshness_cases f on f.ticket=m.ticket
   join public.order_items i on i.id=f.item join public.business_entries e on e.id=m.entry
   where e.voided_at is null and e.booked_on between start_day and end_day
  union all
  select i.variant_id,i.product_name,i.size,(f.completed_at at time zone 'Asia/Kolkata')::date,0,f.units,0,0
   from app_private.freshness_cases f join public.order_items i on i.id=f.item
   where f.state='completed' and f.remedy='replacement' and (f.completed_at at time zone 'Asia/Kolkata')::date between start_day and end_day
 ), grouped as (
  select h.variant_id,max(coalesce(p.name_en,h.product_name)) name,h.size,sum(h.units) units,sum(h.replaced) replaced,
   sum(h.net) sales,sum(h.refund) refunds,sum((h.units+h.replaced)*coalesce(k.cost,0)) cost,
   sum(case when k.cost is null then h.units+h.replaced else 0 end) missing
  from movements h left join public.variants v on v.id=h.variant_id left join public.products p on p.id=v.product_id
   left join lateral (select cost from app_private.pack_costs where variant_id=h.variant_id and since<=h.day order by since desc limit 1) k on true
  group by h.variant_id,h.size
 )
 select coalesce(jsonb_agg(x order by x.name,x.size),'[]') into rows_out from
  (select g.*,case when missing=0 then sales-refunds-cost end profit from grouped g) x;
 return jsonb_build_object('changes',changes,'pending',pending,'rows',rows_out,'catalog',catalog,'unallocated',unmatched);
end $$;

create function app_private.product_accounts(p_action text,p_data jsonb) returns jsonb
 language plpgsql security definer set search_path='' as $$
declare uid uuid:=app_private.owner_only();r app_private.margin_rules;prior jsonb;vid uuid;start_day date;price numeric;
 f app_private.freshness_cases;b public.billing_documents;e public.business_entries;entry_id uuid;
begin
 if p_action='report' then
  select * into strict r from app_private.margin_rules;
  return to_jsonb(r)||app_private.pack_report((p_data->>'from')::date,(p_data->>'to')::date,r.enabled);
 end if;
 select * into strict r from app_private.margin_rules for update;
 if r.revision is distinct from (p_data->>'revision')::uuid then raise exception 'Report changed. Refresh accounts';end if;
 prior:=to_jsonb(r);
 if p_action='switch' and jsonb_typeof(p_data->'enabled')='boolean' then
  update app_private.margin_rules set enabled=(p_data->>'enabled')::boolean;
 elsif p_action='cost' and r.enabled then
  vid:=(p_data->>'variant')::uuid;start_day:=(p_data->>'since')::date;price:=(p_data->>'cost')::numeric;
  if not isfinite(start_day) or start_day>(now() at time zone 'Asia/Kolkata')::date or price<>round(price,2) or price<0 or price>99999999.99
   or price is null or start_day is null then raise exception 'Check pack cost and date';end if;
  prior:=prior||jsonb_build_object('old_cost',(select cost from app_private.pack_costs where variant_id=vid and since=start_day));
  insert into app_private.pack_costs(variant_id,since,cost,actor) values(vid,start_day,price,uid)
   on conflict(variant_id,since) do update set cost=excluded.cost,actor=uid,updated_at=clock_timestamp();
 elsif p_action='reconcile' then
  select * into f from app_private.freshness_cases where ticket=(p_data->>'ticket')::uuid
   and state='completed' and remedy='refund' for update;
  if not found or exists(select from app_private.refund_match m join public.business_entries j on m.entry=j.id
    where m.ticket=f.ticket and j.voided_at is null) then raise exception 'Refund unavailable or already posted';end if;
  select doc.* into strict b from public.billing_documents doc join app_private.support_tickets t on t.order_id=doc.order_id
    where t.id=f.ticket and doc.kind='receipt';
  entry_id:=(p_data->>'entry')::uuid;
  if entry_id is null then
   if p_data->'confirmed' is distinct from 'true'::jsonb or exists(select from public.business_entries j where j.invoice_order=b.invoice_order
      and j.category='refund' and j.amount=f.amount and j.voided_at is null and not exists(select from app_private.refund_match m where m.entry=j.id))
    then raise exception 'Review matching journal entries first';end if;
   entry_id:=gen_random_uuid();
   perform app_private.book_entry(entry_id,(f.completed_at at time zone 'Asia/Kolkata')::date,'refund',f.amount,
    'Freshness refund #'||(select ref from app_private.support_tickets where id=f.ticket),b.invoice_order,false);
  end if;
  select * into e from public.business_entries j where j.id=entry_id and j.invoice_order=b.invoice_order
   and j.category='refund' and j.voided_at is null and j.amount=f.amount for update;
  if not found then raise exception 'Choose the matching refund for this invoice';end if;
  insert into app_private.refund_match values(entry_id,f.ticket,uid,clock_timestamp());
 else raise exception 'Check the accounting action';end if;
 update app_private.margin_rules set revision=gen_random_uuid() returning * into r;
 insert into public.owner_control_audit(actor_id,section,previous_state,new_state)
  values(uid,'store',prior,to_jsonb(r)||jsonb_build_object('account_action',p_action,'cost',price,'variant',vid,'since',start_day,'entry',entry_id));
 return to_jsonb(r);
end $$;
create function public.product_accounts(p_action text,p_data jsonb) returns jsonb language sql security invoker set search_path='' as $$
 select app_private.product_accounts(p_action,p_data)
$$;
revoke all on function app_private.owner_only(),app_private.pack_report(date,date,boolean),app_private.product_accounts(text,jsonb),
 public.product_accounts(text,jsonb) from public,anon,authenticated;
grant execute on function app_private.product_accounts(text,jsonb),public.product_accounts(text,jsonb) to authenticated;
