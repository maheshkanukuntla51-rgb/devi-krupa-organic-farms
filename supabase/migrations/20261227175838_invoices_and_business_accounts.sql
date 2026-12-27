-- One invoice per approved bill and one receipt per completed visit.
-- The receipt is evidence of service. It is never an additional payment.
create table public.billing_documents(
 serial_no bigint generated always as identity primary key,
 kind text not null check(kind in ('invoice','receipt')),
 order_id uuid not null references public.orders(id),
 invoice_order uuid not null references public.orders(id),
 user_id uuid not null references auth.users(id),
 issued_at timestamptz not null default now(),
 settled_at timestamptz,
 customer text not null, address text not null, area text not null,
 business text not null, contact text,
 payment_method text not null, delivery_date date not null,
 plan text, visits integer not null, visit integer,
 lines jsonb not null, gross numeric(16,2) not null,
 fee numeric(16,2) not null, discount numeric(16,2) not null,
 coupon text, reward numeric(16,2) not null, credit numeric(16,2) not null,
 amount numeric(16,2) not null check(amount>=0),
 refunded numeric(16,2) not null default 0 check(refunded>=0 and refunded<=amount),
 unique(order_id,kind),
 check(kind<>'invoice' or invoice_order=order_id),
 check(amount=gross+fee-discount-reward-credit)
);
create index billing_documents_account on public.billing_documents(user_id,serial_no desc);
create index billing_documents_parent on public.billing_documents(invoice_order,kind);
create index billing_documents_issue on public.billing_documents(issued_at);
alter table public.billing_documents enable row level security;
revoke all on public.billing_documents from public,anon,authenticated;
grant select on public.billing_documents to authenticated;
create policy "Account holder and owner read bills" on public.billing_documents for select to authenticated
 using(user_id=(select auth.uid()) or (select app_private.has_role('owner')));

create function app_private.issue_bill() returns trigger language plpgsql security definer set search_path='' as $$
declare
 s public.subscriptions; bill public.billing_documents; farm public.settings;
 source_id uuid:=new.id; times integer:=1; n integer:=1;
 who text; items jsonb; products numeric; paid timestamptz;
 offer numeric:=coalesce(new.coupon_discount,0); total numeric; share numeric;
begin
 if new.status='rejected' or new.status='pending_review' then return new; end if;
 if new.subscription_id is not null then
  select * into strict s from public.subscriptions where id=new.subscription_id and user_id=new.user_id;
  source_id:=s.invoice_id;times:=s.deliveries;offer:=s.discount_amount;
  n:=1+(new.plan_day-1)/s.interval_days;
 end if;
 if source_id=new.id and (new.status='accepted' or new.payment_status in ('verified','paid_cash')) then
  if new.payment_status in ('verified','paid_cash') then
   select max(verified_at) into paid from public.payments where order_id=new.id and status='verified';
   paid:=coalesce(paid,now());
  end if;
  if not exists(select from public.billing_documents where order_id=new.id and kind='invoice') then
   select * into strict farm from public.settings where id=1;
   select concat_ws(' ',first_name,last_name) into who from public.profiles where id=new.user_id;
   select jsonb_agg(jsonb_build_object('product',product_name,'size',size,'quantity',quantity,'price',unit_price)
     order by product_name,size,id),sum(quantity*unit_price)
     into items,products from public.order_items where order_id=new.id;
   if items is null then raise exception 'Missing invoice items. Review the order before confirming.';end if;
   insert into public.billing_documents(kind,order_id,invoice_order,user_id,settled_at,customer,address,area,business,contact,
    payment_method,delivery_date,plan,visits,lines,gross,fee,discount,coupon,reward,credit,amount)
   values('invoice',new.id,new.id,new.user_id,paid,coalesce(nullif(btrim(who),''),'Customer'),
    concat_ws(', ',new.delivery_address,new.area,new.pin_code),new.area,coalesce(farm.business_name,'Devi Krupa Organic Farms'),
    concat_ws(' · ',nullif(farm.phone,''),nullif(farm.email,'')),new.payment_method,new.delivery_date,s.plan,times,
    items,products*times,coalesce(new.delivery_fee,0),offer,new.coupon_code,coalesce(s.reward_used,0),
    coalesce(s.applied_credit,0),new.total_amount);
  elsif paid is not null then
   update public.billing_documents set settled_at=paid,delivery_date=new.delivery_date
    where order_id=new.id and kind='invoice' and settled_at is null;
  end if;
 end if;
 if new.status='delivered' and old.status is distinct from 'delivered' then
  select * into strict bill from public.billing_documents where order_id=source_id and kind='invoice' and user_id=new.user_id;
  if bill.settled_at is null or new.delivered_at is null or n not between 1 and bill.visits then
   raise exception 'Verify the bill and delivery before issuing a receipt.';end if;
  -- Allocate in the same order and with the same rounding as plan_progress.
  -- Carried delivery credit is tender. A promotional reward reduces earned sales.
  total:=bill.amount+bill.credit;
  share:=round(total*n/bill.visits,2)-round(total*(n-1)/bill.visits,2);
  products:=round(bill.gross/bill.visits,2);
  insert into public.billing_documents(kind,order_id,invoice_order,user_id,issued_at,settled_at,customer,address,area,business,contact,
   payment_method,delivery_date,plan,visits,visit,lines,gross,fee,discount,coupon,reward,credit,amount)
  values('receipt',new.id,source_id,new.user_id,new.delivered_at,bill.settled_at,bill.customer,bill.address,bill.area,bill.business,bill.contact,
   bill.payment_method,new.delivery_date,bill.plan,bill.visits,n,bill.lines,products,bill.fee,
   products+bill.fee-share,bill.coupon,0,0,share)
  on conflict(order_id,kind) do nothing;
 end if;
 return new;
end $$;
revoke all on function app_private.issue_bill() from public,anon,authenticated;
create trigger issue_bill after update of status,payment_status on public.orders
 for each row when (old.status is distinct from new.status or old.payment_status is distinct from new.payment_status)
 execute function app_private.issue_bill();

-- Owner bookkeeping only. Neither posting nor reversing an entry moves money.
create table public.business_entries(
 id uuid primary key,
 booked_on date not null, category text not null check(category in ('goods','delivery','other','refund')),
 amount numeric(14,2) not null check(amount>0),
 note text not null check(length(btrim(note)) between 1 and 200),
 invoice_order uuid references public.orders(id),
 recorded_by uuid not null references auth.users(id),created_at timestamptz not null default now(),
 voided_at timestamptz,voided_by uuid references auth.users(id),
 check((category='refund')=(invoice_order is not null))
);
create index business_entries_date on public.business_entries(booked_on,id);
create index business_entries_bill on public.business_entries(invoice_order) where invoice_order is not null;
alter table public.business_entries enable row level security;
revoke all on public.business_entries from public,anon,authenticated;
grant select on public.business_entries to authenticated;
create policy "Only owners review the journal" on public.business_entries for select to authenticated
 using((select app_private.has_role('owner')));

create function app_private.book_entry(p_id uuid,p_day date,p_category text,p_amount numeric,p_note text,p_invoice uuid,p_void boolean)
 returns void language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); entry public.business_entries; bill public.billing_documents; available numeric;
begin
 if uid is null or not app_private.has_role('owner') then raise exception 'Owner access required.';end if;
 if p_id is null or p_void is null then raise exception 'Missing entry ID.';end if;
 if p_void then
  update public.business_entries set voided_at=now(),voided_by=uid where id=p_id and voided_at is null returning * into entry;
  if not found then raise exception 'This entry is missing or already voided. Refresh reports.';end if;
  if entry.category='refund' then
   update public.billing_documents set refunded=refunded-entry.amount where kind='invoice' and order_id=entry.invoice_order;
  end if;
  return;
 end if;
 if p_day is null or p_day>(now() at time zone 'Asia/Kolkata')::date or p_amount is null or p_amount<=0 or
    p_amount>999999999999.99 or p_amount<>round(p_amount,2) or nullif(btrim(p_note),'') is null or
    length(btrim(p_note))>200 then raise exception 'Check the date, amount and description.';end if;
 if p_category='refund' then
  select * into bill from public.billing_documents where kind='invoice' and order_id=p_invoice for update;
  if not found or bill.settled_at is null or (bill.settled_at at time zone 'Asia/Kolkata')::date>p_day then
   raise exception 'Select an invoice paid by the refund date.';end if;
  select coalesce(sum(amount),0) into available from public.billing_documents
   where kind='receipt' and invoice_order=p_invoice and (issued_at at time zone 'Asia/Kolkata')::date<=p_day;
  if p_amount+bill.refunded>least(available,bill.amount) then
   raise exception 'Sales refunds cannot exceed the amount collected and delivered by that date.';end if;
  update public.billing_documents set refunded=refunded+p_amount where order_id=p_invoice and kind='invoice';
 end if;
 insert into public.business_entries(id,booked_on,category,amount,note,invoice_order,recorded_by)
 values(p_id,p_day,p_category,p_amount,btrim(p_note),p_invoice,uid);
end $$;
create function public.book_entry(p_id uuid,p_day date,p_category text,p_amount numeric,p_note text,p_invoice uuid,p_void boolean)
 returns void language sql security invoker set search_path='' as $$
 select app_private.book_entry(p_id,p_day,p_category,p_amount,p_note,p_invoice,p_void)
$$;
revoke all on function app_private.book_entry(uuid,date,text,numeric,text,uuid,boolean),public.book_entry(uuid,date,text,numeric,text,uuid,boolean) from public,anon,authenticated;
grant execute on function app_private.book_entry(uuid,date,text,numeric,text,uuid,boolean),public.book_entry(uuid,date,text,numeric,text,uuid,boolean) to authenticated;
