-- Add only new rows. Existing products, historical orders and customer details stay intact.
with flavours(en,te,descr,pos) as (values
 ('Chinthakaya Pachadi','చింతకాయ పచ్చడి','Raw green tamarind pickle.',1),
 ('Gongura Pachadi','గోంగూర పచ్చడి','Tangy red sorrel leaf pickle.',2),
 ('Pandu Mirchi Pachadi','పండుమిర్చి పచ్చడి','Fiery ripe red chilli pickle.',3),
 ('Usirikaya Pachadi','ఉసిరికాయ పచ్చడి','Indian gooseberry (amla) pickle.',4)
), added as (
 insert into public.products(category_id,name_en,name_te,description,display_order,active,availability,requires_preferred_date)
 select c.id,en,te,descr,11100+pos,true,false,false from flavours cross join public.categories c
 where c.slug='pickles' and not exists(select from public.products p where p.category_id=c.id
 and (lower(trim(p.name_en))=lower(en) or p.name_te=te)) returning id
)
insert into public.variants(product_id,size,price,available)
 select id,grams||' g',null,false from added cross join unnest(array[50,100,200,250,500,1000]) grams;
update public.pack_inventory i set remaining=0 from public.variants v join public.products p on p.id=v.product_id
 where v.id=i.variant_id and p.created_at=now() and p.display_order between 11101 and 11104 and v.price is null;

create table app_private.service_rules (
 feature text primary key, enabled boolean not null default false, config jsonb not null default '{}',
 revision int not null default 0, updated timestamptz not null default now()
);
insert into app_private.service_rules(feature) select unnest(array[
 'preferences','statement','daily','compliance','tax','branding','status','qr','labels','survey',
 'season','group','bulk','story','visit','attendance','salary','vehicle']);
create table app_private.service_log(
 id uuid primary key default gen_random_uuid(),feature text not null,actor uuid not null,
 day date not null, key text, detail jsonb not null, state text not null default 'recorded',
 created timestamptz not null default now(), unique(feature,key)
);
create index service_by_customer on app_private.service_log(actor,created desc);
create index service_by_day on app_private.service_log(feature,day desc);
create table app_private.stop_preferences(order_id uuid primary key,detail jsonb not null);
alter table app_private.service_rules enable row level security;
alter table app_private.service_log enable row level security;
alter table app_private.stop_preferences enable row level security;
revoke all on app_private.service_rules,app_private.service_log,app_private.stop_preferences from public,anon,authenticated;
-- The first assignment freezes instructions. Reassignment changes access, not the snapshot.
create function app_private.freeze_stop() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.driver_id is not null and exists(select from app_private.service_rules where feature='preferences' and enabled) then
  insert into app_private.stop_preferences select new.id, detail from app_private.service_log
   where feature='preferences' and key=new.user_id::text on conflict do nothing;
 end if;
 return new;
end $$;
revoke all on function app_private.freeze_stop() from public,anon,authenticated;
create trigger freeze_delivery_note after insert or update of driver_id on public.orders for each row execute function app_private.freeze_stop();

-- IST periods use half-open boundaries. Invoices are purchases, receipts are fulfilment.
create function app_private.farm_totals(report_user uuid,first_day date,after_day date)
 returns jsonb language sql stable security invoker set search_path='' as $$
 with d as (
 select b.*,(issued_at at time zone 'Asia/Kolkata')::date issued,(settled_at at time zone 'Asia/Kolkata')::date paid,
 (cash_collected_at at time zone 'Asia/Kolkata')::date collected
 from public.billing_documents b where (report_user is null or b.user_id=report_user)
 and b.issued_at < (after_day::timestamp at time zone 'Asia/Kolkata')
 ), inv as (select * from d where kind='invoice'),
 refunds as (
 select e.booked_on,e.amount,i.serial_no from public.business_entries e join inv i on i.order_id=e.invoice_order
 where e.category='refund' and e.voided_at is null
 union all select e.booked_on,e.amount,i.serial_no from public.donation_entries e join inv i on i.order_id=e.invoice_order
 where e.kind='donation_refund'
 ), fulfilled as (
 select r.order_id,r.amount-r.donation_amount-coalesce((select sum(c.amount) from public.packing_items pi
 join public.visit_credits c on c.item_id=pi.id where pi.order_id=r.order_id),0) sales
 from d r where r.kind='receipt' and r.issued>=first_day
 )
 select jsonb_build_object(
 'billed',coalesce(sum(amount) filter(where issued>=first_day),0),
 'verified',coalesce(sum(amount) filter(where paid>=first_day and paid<after_day),0),
 'credits',coalesce(sum(credit) filter(where issued>=first_day),0),
 'savings',coalesce(sum(discount+reward) filter(where issued>=first_day),0),
 'cash',coalesce(sum(amount) filter(where collected<after_day and payment_method='cash' and (paid is null or paid>=after_day)),0),
 'due',coalesce(sum(amount) filter(where (paid is null or paid>=after_day) and
   (payment_method is distinct from 'cash' or collected is null or collected>=after_day)),0),
 'refunds',coalesce((select sum(amount) from refunds where booked_on>=first_day and booked_on<after_day),0),
 'sales',coalesce((select sum(sales) from fulfilled),0),
 'expenses',case when report_user is null then coalesce((select sum(e.amount) from public.business_entries e
 where e.category<>'refund' and e.booked_on>=first_day and e.booked_on<after_day and e.voided_at is null),0) end,
 'pending',case when report_user is null then (select count(*) from public.orders o where o.delivery_date<after_day
 and o.status in ('payment_verified','assigned','out_for_delivery','not_delivered','accepted')) end,
 'rows',case when report_user is not null then coalesce((select jsonb_agg(t order by t.day,t.serial_no) from (
 select issued as day,serial_no,'Purchase' event,amount,lines,visits from inv where issued>=first_day
 union all select paid,serial_no,'Verified payment',amount,null,null from inv where paid>=first_day and paid<after_day
 union all select booked_on,serial_no,'Refund',amount,null,null from refunds where booked_on>=first_day and booked_on<after_day
 ) t),'[]') end) from inv
$$;
revoke all on function app_private.farm_totals(uuid,date,date) from public,anon,authenticated;


-- Review calculator only. No tax activation endpoint. All amounts in this calculator are paise.
create function app_private.gst_preview(input jsonb) returns jsonb language plpgsql stable security invoker set search_path='' as $$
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
 for line in select value from jsonb_array_elements(input->'lines') loop
  n:=(line->>'qty')::int;
  select round(vt.price*100),p.name_en||' · '||vt.size,p.id::text into price,label,v
   from public.variants vt join public.products p on vt.product_id=p.id where vt.id=(line->>'pack')::uuid;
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
revoke all on function app_private.gst_preview(jsonb) from public,anon,authenticated;
-- Immutable record of the actual treatment for future bills, including plan invoices and receipts.
create table app_private.tax_history(
 serial_no bigint primary key, created timestamptz not null default now(), snapshot jsonb not null
);
alter table app_private.tax_history enable row level security;
revoke all on app_private.tax_history from public,anon,authenticated;
create function app_private.tax_record() returns trigger language plpgsql security definer set search_path='' as $$
begin
 insert into app_private.tax_history(serial_no,snapshot) values(new.serial_no,
 jsonb_build_object('kind',new.kind,'method',new.payment_method,'plan',new.plan,'amount',new.amount,
 'discount',new.discount,'credit',new.credit,'gst',0,'treatment','No GST collected','date',new.issued_at));
 return new;
end $$;
revoke all on function app_private.tax_record() from public,anon,authenticated;
create trigger freeze_tax after insert on public.billing_documents for each row execute function app_private.tax_record();

-- Only explicitly published fields can be read without signing in.
create function app_private.farm_public() returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_object_agg(feature,case when feature='story' then
  jsonb_build_object('en',config->>'en','te',config->>'te')
  else jsonb_build_object('path',config->>'path','revision',revision) end),'{}')
 from app_private.service_rules where enabled and feature in ('story','branding')
$$;
create function public.farm_public() returns jsonb language sql stable security invoker set search_path='' as $$
 select app_private.farm_public()
$$;
revoke all on function app_private.farm_public(),public.farm_public() from public;
grant execute on function app_private.farm_public(),public.farm_public() to authenticated,anon;


create function app_private.farm_service(action text, payload jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare
 uid uuid:=auth.uid(); owner boolean:=coalesce(app_private.has_role('owner'),false);
 today date:=(now() at time zone 'Asia/Kolkata')::date;
 f text:=payload->>'feature'; data jsonb:=payload->'data'; result jsonb; k text; r app_private.service_rules;
 day_ date; a numeric; n int; total int; item text; rec app_private.service_log; cost numeric;
begin
 if uid is null or not exists(select from auth.users where id=uid and email_confirmed_at is not null
  and deleted_at is null and not coalesce(is_anonymous,false) and (banned_until is null or banned_until<=now()))
  then raise exception 'Verified account required';end if;
 if payload is null or jsonb_typeof(payload)<>'object' or octet_length(payload::text)>24000 then raise exception 'Invalid request';end if;
 if action='stops' then
  if not coalesce(app_private.has_role('delivery'),false) then raise exception 'Assigned driver required';end if;
  return (select coalesce(jsonb_object_agg(o.id,x.detail),'{}') from app_private.stop_preferences x
   join public.orders o on o.id=x.order_id where o.driver_id=uid and o.status in ('assigned','out_for_delivery')
   and exists(select from app_private.service_rules where feature='preferences' and enabled));
 end if;
 if action='desk' then
  perform app_private.owner_only();
  return jsonb_build_object(
   'rules',(select jsonb_object_agg(feature,jsonb_build_object('on',enabled,'data',config,'rev',revision)) from app_private.service_rules),
   'logs',(select coalesce(jsonb_agg(t order by t.created desc),'[]') from (
    select l.id,l.feature,l.day,l.detail,l.created,l.state,
     case when l.feature in ('season','group','bulk','visit') then concat_ws(' ',p.first_name,p.last_name,p.phone) end contact
    from app_private.service_log l left join public.profiles p on p.id=l.actor
    where l.feature not in ('preferences','rule') order by l.created desc limit 600
   ) t),
   'documents',(select coalesce(jsonb_agg(jsonb_build_object('id',id,'title',title,'kind',kind,'ref',reference_number,'expiry',expires_on,'issue',issued_on)),'[]')
      from public.business_documents where archived_at is null),
   'staff',(select coalesce(jsonb_agg(jsonb_build_object('id',u.user_id,'title',concat_ws(' ',p.first_name,p.last_name))),'[]')
    from public.user_roles u left join public.profiles p on p.id=u.user_id where u.role='delivery'),
   'vehicles',(select coalesce(jsonb_agg(jsonb_build_object('id',id,'title',plate_number)),'[]') from public.vehicles where active),
   'tax',(select coalesce(jsonb_agg(t),'[]') from (select serial_no,snapshot from app_private.tax_history order by serial_no desc limit 500) t));
 end if;
 if action='account' then
  return jsonb_build_object('features',(select coalesce(jsonb_object_agg(feature,jsonb_build_object(
   'rev',revision,'title',config->>'title','te',config->>'te','day',config->>'day',
   'min',config->'min','saving',config->'saving','price',config->'price','questions',config->'questions',
   'participants',case when feature='group' then (select count(*) from app_private.service_log where feature='group'
    and detail->>'rev'=r0.revision::text and state in ('requested','approved')) end)),'{}')
   from app_private.service_rules r0 where enabled and feature in ('preferences','statement','season','group','bulk','visit','survey')
    and (feature not in ('season','group','bulk','visit') or (config->>'day')::date>today)
    and (feature not in ('season','group','bulk') or exists(select from public.variants v join public.products p on p.id=v.product_id
     join public.pack_inventory i on i.variant_id=v.id where v.id=(config->>'pack')::uuid and p.active and p.availability
      and app_private.category_shown(p.category_id) and v.available and v.price>0 and v.price=(config->>'price')::numeric
      and coalesce(i.remaining,1)>0 and (not p.requires_preferred_date or exists(select from public.store_delivery_dates dates where dates.product_id=p.id and dates.available_on=(config->>'day')::date))))),
   'preferences',(select detail from app_private.service_log where actor=uid and feature='preferences'),
   'requests',(select coalesce(jsonb_agg(t),'[]') from (select id,feature,day,state,detail from app_private.service_log
    where actor=uid and feature in ('survey','season','group','bulk','visit') order by created desc limit 100) t));
 end if;
 if action='gst' then return app_private.gst_preview(payload);end if;
 if action='decision' or action='cancel' then
  select * into strict rec from app_private.service_log where id=(payload->>'id')::uuid for update;
  if rec.feature not in ('visit','season','group','bulk') or rec.state<>'requested' then raise exception 'Request already resolved';end if;
  if action='cancel' then
   if rec.actor<>uid then raise exception 'Own request required';end if;k:='cancelled';
  else
   perform app_private.owner_only();k:=payload->>'state';
   if coalesce(k,'') not in ('approved','declined') then raise exception 'Review decision';end if;
   if k='approved' and (rec.day<=today or not exists(select from app_private.service_rules where feature=rec.feature and enabled
    and revision=(rec.detail->>'rev')::int)) then raise exception 'Offer closed or changed';end if;
   if rec.feature='group' and k='approved' and (select count(*) from app_private.service_log where feature='group'
     and detail->>'rev'=rec.detail->>'rev' and state in ('requested','approved'))<(rec.detail->>'min')::int then raise exception 'Group target not reached';end if;
  end if;
  update app_private.service_log set state=k where id=rec.id;
  return to_jsonb(k);
 end if;
 select * into strict r from app_private.service_rules where feature=f for update;
 if action='summary' then
  if not r.enabled or f not in ('daily','statement') or (f='daily' and not owner) then raise exception 'Report unavailable';end if;
  day_:=(payload->>'day')::date;
  if day_ is null or day_>today or day_<date '2000-01-01' then raise exception 'Check date';end if;
  if f='daily' then return app_private.farm_totals(null,day_,day_+1);end if;
  day_:=date_trunc('month',day_)::date;
  return app_private.farm_totals(uid,day_,least(today+1,(day_+interval '1 month')::date));
 end if;
 if action='configure' then
  perform app_private.owner_only();
  if (payload->>'rev')::int is distinct from r.revision or jsonb_typeof(data) is distinct from 'object'
    or jsonb_typeof(payload->'enabled') is distinct from 'boolean' then raise exception 'Refresh before editing';end if;
  if (payload->>'enabled')::boolean then
   if f='branding' and coalesce(data->>'path','')!~'^[a-f0-9-]{36}$' then raise exception 'Upload an app icon';end if;
   if f='story' and (coalesce(length(trim(data->>'en')),0) not between 2 and 1800 or
    coalesce(length(trim(data->>'te')),0) not between 2 and 1800) then raise exception 'Provide both languages';end if;
   if f='survey' and (coalesce(jsonb_array_length(data->'questions'),0) not between 1 and 6
     or exists(select from jsonb_array_elements_text(data->'questions') q where length(trim(q)) not between 1 and 160))
     then raise exception 'Provide one to six questions';end if;
   if f in ('season','group','bulk','visit') then
    if coalesce((data->>'day')::date,today)<=today or coalesce(length(trim(data->>'title')),0) not between 2 and 120
      or coalesce((data->>'capacity')::int,0) not between 1 and 100000 then raise exception 'Review offer date and capacity';end if;
    if f<>'visit' then
     select v.price,p.name_en||' · '||v.size into cost,item from public.variants v join public.products p on p.id=v.product_id
      join public.pack_inventory i on i.variant_id=v.id where v.id=(data->>'pack')::uuid and p.active and p.availability
      and app_private.category_shown(p.category_id) and v.available and v.price>0 and coalesce(i.remaining,1)>0 and (not p.requires_preferred_date or exists(select from public.store_delivery_dates dates where dates.product_id=p.id and dates.available_on=(data->>'day')::date));
     if cost is null or coalesce((data->>'saving')::numeric,-1) not between 0 and 100
       or coalesce((data->>'min')::int,0) not between 1 and (data->>'capacity')::int then raise exception 'Choose an available pack and check offer terms';end if;
     data:=data||jsonb_build_object('title',(data->>'title')||' · '||item,'price',cost);
    end if;
   end if;
   if f in ('season','group','bulk','visit') and exists(select from app_private.service_log where feature=f and state='requested') then raise exception 'Resolve previous requests before publishing a new intake';end if;
   if f='tax' and (coalesce(data->>'gstin','')!~'^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][0-9A-Z]Z[0-9A-Z]$' or
     left(data->>'gstin',2) is distinct from data->>'state') then raise exception 'Check GSTIN and state code';end if;
  end if;
  update app_private.service_rules set enabled=(payload->>'enabled')::boolean,config=data,revision=revision+1,updated=now() where feature=f;
  insert into app_private.service_log(feature,actor,day,detail) values('rule',uid,today,jsonb_build_object('feature',f,'rev',r.revision,'previous',r.config,'enabled',r.enabled));
  return 'true';
 end if;
 if not r.enabled or jsonb_typeof(data) is distinct from 'object' then raise exception 'Feature unavailable';end if;
 if action='request' and f='preferences' then
  if coalesce(data->>'mode','') not in ('Doorstep','Ring bell','Call first') or length(coalesce(data->>'note',''))>200 then raise exception 'Check instructions';end if;
  insert into app_private.service_log(feature,actor,day,key,detail) values(f,uid,today,uid::text,jsonb_build_object('mode',data->>'mode','note',left(data->>'note',200)))
  on conflict(feature,key) do update set detail=excluded.detail,day=excluded.day,created=now();
  return 'true';
 end if;
 if action='request' and f in ('survey','season','group','bulk','visit') then
  if (payload->>'rev')::int is distinct from r.revision then raise exception 'Offer changed. Refresh first';end if;
  k:=uid::text||':'||r.revision;
  if f='survey' then
   if (data->>'consent') is distinct from 'yes' or jsonb_array_length(data->'ratings') is distinct from jsonb_array_length(r.config->'questions')
    or exists(select from jsonb_array_elements_text(data->'ratings') x where coalesce(x,'')!~'^[1-5]$')
    then raise exception 'Please opt in and rate each question';end if;
   data:=jsonb_build_object('questions',r.config->'questions','ratings',data->'ratings','feedback',left(data->>'feedback',500),'rev',r.revision);
   insert into app_private.service_log(feature,actor,day,key,detail) values(f,uid,today,k,data);
  else
   day_:=(r.config->>'day')::date;n:=coalesce((data->>'qty')::int,0);
   select coalesce(sum((detail->>'qty')::int),0) into total from app_private.service_log where feature=f
    and detail->>'rev'=r.revision::text and state in ('requested','approved');
   if day_<=today or n not between 1 and 1000 or total+n>(r.config->>'capacity')::int
    or (f in ('bulk','season') and n<(r.config->>'min')::int) then raise exception 'Check date, minimum or remaining capacity';end if;
   if f<>'visit' and not exists(select from public.variants v join public.products p on p.id=v.product_id
      join public.pack_inventory i on i.variant_id=v.id where v.id=(r.config->>'pack')::uuid and p.active and p.availability
      and app_private.category_shown(p.category_id) and v.available and v.price=(r.config->>'price')::numeric and coalesce(i.remaining,total+n)>=total+n and (not p.requires_preferred_date or exists(select from public.store_delivery_dates dates where dates.product_id=p.id and dates.available_on=day_)))
      then raise exception 'Stock or price changed';end if;
   data:=jsonb_build_object('title',r.config->>'title','rev',r.revision,'qty',n,'note',left(data->>'note',200),
    'min',r.config->'min','saving',r.config->'saving','estimate',round((r.config->>'price')::numeric*n*(1-(r.config->>'saving')::numeric/100),2));
   insert into app_private.service_log(feature,actor,day,key,detail,state) values(f,uid,day_,k,data,'requested');
  end if;
  return 'true';
 end if;


 perform app_private.owner_only();
 if action<>'record' then raise exception 'Unknown action';end if;
 day_:=coalesce((data->>'day')::date,today);
 if day_>today or day_<date '2000-01-01' then raise exception 'Check date';end if;
 if f='tax' then
  f:='hsn';k:=data->>'product';
  if not exists(select from public.products where id=k::uuid) or coalesce(data->>'hsn','')!~'^[0-9]{4}([0-9]{2}){0,2}$'
   or coalesce(data->>'mode','') not in ('inclusive','exclusive','exempt','outside')
   or coalesce((data->>'rate')::numeric,-1) not between 0 and 100 then raise exception 'Check HSN and treatment';end if;
 elsif f='compliance' then
  k:=data->>'type';
  if coalesce(length(k),0) not between 2 and 100 or coalesce(data->>'applies','') not in ('Check','Required','Exempt','Not applicable')
   or (nullif(data->>'document','') is not null and not exists(select from public.business_documents where id=(data->>'document')::uuid and archived_at is null))
   then raise exception 'Check compliance record';end if;
 elsif f in ('attendance','salary') then
  if not exists(select from public.user_roles where role='delivery' and user_id=(data->>'staff')::uuid) then raise exception 'Choose a staff member';end if;
  k:=(data->>'staff')||':'||day_;
  if f='attendance' then
   if coalesce((data->>'hours')::numeric,-1) not between 0 and 24 then raise exception 'Invalid hours';end if;
  else
   day_:=date_trunc('month',day_)::date;k:=(data->>'staff')||':'||day_;
   select coalesce(sum((detail->>'hours')::numeric),0) into a from app_private.service_log where feature='attendance'
    and detail->>'staff'=data->>'staff' and day>=day_ and day<day_+interval '1 month';
   cost:=round(a*(data->>'rate')::numeric+coalesce((data->>'adjustment')::numeric,0),2);
   if cost is null or cost not between 0 and 10000000 or (data->>'rate')::numeric<=0 then raise exception 'Check salary calculation';end if;
   data:=data||jsonb_build_object('hours',a,'due',cost);
  end if;
 elsif f='vehicle' then
  if not exists(select from public.vehicles where active and id=(data->>'vehicle')::uuid)
   or coalesce((data->>'km')::numeric,-1) not between 0 and 10000 or coalesce((data->>'litres')::numeric,-1) not between 0 and 5000
   or coalesce((data->>'fuel')::numeric,-1) not between 0 and 1000000 or coalesce((data->>'maintenance')::numeric,-1) not between 0 and 1000000
   then raise exception 'Check vehicle details';end if;
 elsif f not in ('status','labels') then raise exception 'Invalid record';end if;
 if f in ('hsn','compliance') then
  insert into app_private.service_log(feature,actor,day,key,detail) values(f,uid,day_,k,data)
   on conflict(feature,key) do update set detail=excluded.detail,day=excluded.day,created=now(),actor=uid;
 else
  insert into app_private.service_log(feature,actor,day,key,detail) values(f,uid,day_,k,data);
 end if;
 return 'true';
end $$;
create function public.farm_service(action text,payload jsonb default '{}') returns jsonb language sql security invoker set search_path='' as $$
 select app_private.farm_service(action,payload)
$$;
revoke all on function app_private.farm_service(text,jsonb),public.farm_service(text,jsonb) from public,anon,authenticated;
grant execute on function app_private.farm_service(text,jsonb),public.farm_service(text,jsonb) to authenticated;


-- Enabling a method and opening checkout are separate, intentional owner actions.
-- Closing either one always remains possible, including after a licence expires.
create function app_private.review_before_collection() returns trigger language plpgsql security definer set search_path='' as $$
declare
 today date:=(now() at time zone 'Asia/Kolkata')::date;
 reviewed timestamptz;
begin
 if tg_table_name='settings' then
  if not new.ordering_open or old.ordering_open then return new;end if;
 else
  if not ((new.upi_enabled and not old.upi_enabled) or (new.bank_enabled and not old.bank_enabled)
   or (new.cod_enabled and not old.cod_enabled)) then return new;end if;
 end if;
 perform app_private.owner_only();
 select updated into reviewed from app_private.service_rules where feature='compliance' and enabled and config->>'reviewed'='yes';
 if reviewed is null or not exists(select from public.business_documents where kind='fssai' and archived_at is null
  and issued_on<=today and expires_on>=today) then raise exception 'Review compliance and a current FSSAI document in Farm services first';end if;
 if not exists(select from app_private.service_log where feature='compliance' and key='GST'
  and detail->>'applies' in ('Exempt','Not applicable') and length(trim(detail->>'note'))>0) then
  raise exception 'GST collection is locked. Document and independently review whether GST applies before non-GST sales.';end if;
 if exists(select from app_private.service_log l left join public.business_documents d on d.id=nullif(l.detail->>'document','')::uuid
  where l.feature='compliance' and (l.created>reviewed or l.detail->>'applies'='Check' or
   (l.detail->>'applies'='Required' and (d.id is null or d.archived_at is not null or d.expires_on<today or d.issued_on>today))))
 then raise exception 'Review the latest registration records and confirm applicability';end if;
 return new;
end $$;
revoke all on function app_private.review_before_collection() from public,anon,authenticated;
create trigger check_store_compliance before update of ordering_open on public.settings
 for each row execute function app_private.review_before_collection();
create trigger check_payment_compliance before update of upi_enabled,bank_enabled,cod_enabled on public.direct_payment_settings
 for each row execute function app_private.review_before_collection();
