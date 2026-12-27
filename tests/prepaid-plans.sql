-- Run on a test project after the migration. All fixture changes roll back.
begin;
set local lock_timeout='2s';
do $test$
declare
 u uuid:=gen_random_uuid(); boss uuid:=gen_random_uuid(); driver uuid:=gen_random_uuid();
 prod uuid:=gen_random_uuid(); v uuid:=gen_random_uuid(); k uuid:=gen_random_uuid(); vehicle uuid:=gen_random_uuid();
 today date:=(now() at time zone 'Asia/Kolkata')::date;
 items jsonb; inv uuid; pay uuid; receipt text; sid uuid; renew uuid;
begin
 insert into auth.users(id) values (u),(boss),(driver);
 insert into public.user_roles(user_id,role) values(boss,'owner'),(driver,'delivery');
 insert into public.vehicles(id,plate_number) values(vehicle,'TEST'||left(vehicle::text,6));
 update public.profiles set first_name='Fixture',phone='0000000000',address='Example address',area='Demo',pin_code='000000' where id=u;
 insert into public.products(id,category_id,name_en,availability) select prod,id,'Fixture',true from public.categories limit 1;
 insert into public.variants(id,product_id,size,price,available) values(v,prod,'test pack',25.50,true);
 items:=jsonb_build_array(jsonb_build_object('variant_id',v,'quantity',2));
 perform set_config('request.jwt.claim.sub',boss::text,true);
 update public.settings set ordering_open=false,delivery_fee=4,delivery_slots=array['AM'],monthly_discount_pct=10,quarterly_discount_pct=15 where id=1;
 set local role authenticated;
 update public.direct_payment_settings set account_holder='Example only',upi_id='example@demo',upi_enabled=true,qr_path=null,bank_enabled=true,bank_name='Fixture',account_number='00000000',ifsc='TEST0000001' where id=1;
 if not found then raise exception 'owner editor blocked';end if;
 perform set_config('request.jwt.claim.sub',u::text,true);
 if exists(select from public.direct_payment_settings) then raise exception 'private settings leaked';end if;
 if (public.direct_payment_methods()->>'upi')::boolean then raise exception 'prelaunch leak';end if;
 begin
  perform public.request_prepaid_plan(k,items,today+1,'AM','manual_upi',null,385,'trial7',1);
  raise exception 'closed store accepted bill';
 exception when others then if sqlerrm<>'Ordering is closed' then raise;end if;end;
 reset role;
 perform set_config('request.jwt.claim.sub',boss::text,true);
 update public.settings set ordering_open=true where id=1;
 set local role authenticated;
 perform set_config('request.jwt.claim.sub',u::text,true);
 begin
  perform public.request_prepaid_plan(k,items,today+1,'AM','manual_upi',null,1,'trial7',1);
  raise exception 'wrong amount accepted';
 exception when others then if sqlerrm not like 'The bill changed%' then raise;end if;end;
 inv:=public.request_prepaid_plan(k,items,today+1,'AM','manual_upi',null,385,'trial7',1);
 if inv<>public.request_prepaid_plan(k,items,today+1,'AM','manual_upi',null,385,'trial7',1) then raise exception 'duplicate request';end if;
 select subscription_id into strict sid from public.orders where id=inv;
 if exists(select from public.order_payment_instructions where order_id=inv) then raise exception 'early instructions';end if;
 begin
  perform public.review_direct_order(inv,true);
  raise exception 'customer approved order';
 exception when others then if sqlerrm<>'Owner access required' then raise;end if;end;
 perform set_config('request.jwt.claim.sub',boss::text,true);
 perform public.review_direct_order(inv,true);
 begin
  perform public.assign_delivery_order(inv,'accepted',(select delivery_updated_at from public.orders where id=inv),driver,vehicle);
  raise exception 'unpaid delivery';
 exception when others then if sqlerrm not like 'Order changed%' then raise;end if;end;
 perform set_config('request.jwt.claim.sub',u::text,true);
 if not exists(select from public.order_payment_instructions where order_id=inv and method='manual_upi') then raise exception 'missing instructions';end if;
 receipt:=inv::text||'/'||gen_random_uuid()::text||'.jpg';
 insert into storage.objects(bucket_id,name) values('payment-proofs',receipt);
 pay:=public.submit_direct_payment(inv,replace(k::text,'-',''),receipt);
 if (select count(*) from public.orders where subscription_id=sid)<>1 then raise exception 'receipt activated plan';end if;
 perform set_config('request.jwt.claim.sub',boss::text,true);
 perform public.review_direct_payment(pay,true,null);
 if (select count(*) from public.orders where subscription_id=sid and payment_status='verified')<>7 or
  (select sum(total_amount) from public.orders where subscription_id=sid)<>385 or
  (select count(*) from public.order_items i join public.orders o on o.id=i.order_id where o.subscription_id=sid and i.quantity=2)<>7 then raise exception 'wrong packing lists or double bill';end if;
 perform public.assign_delivery_order(inv,'payment_verified',(select delivery_updated_at from public.orders where id=inv),driver,vehicle);
 perform set_config('request.jwt.claim.sub',driver::text,true);
 if exists(select from public.plan_progress where id=sid) then raise exception 'plan leaked';end if;
 begin
  update public.orders set status='out_for_delivery' where id=inv;
  raise exception 'premature delivery';
 exception when others then if sqlerrm not like 'Wait for the scheduled%' then raise;end if;end;
 perform set_config('request.jwt.claim.sub',u::text,true);
 if not exists(select from public.plan_progress where id=sid and phase='scheduled' and not auto_renew and discount_amount=0) then raise exception 'scheduled state';end if;
 reset role;
 update public.subscriptions set start_date=today-5,end_date=today+1 where id=sid;
 if not exists(select from public.plan_progress where id=sid and trial_reminder) then raise exception 'day six';end if;
 update public.subscriptions set start_date=today-7,end_date=today-1 where id=sid;
 if not exists(select from public.plan_progress where id=sid and phase='expired' and not trial_reminder)
  or (select count(*) from public.subscriptions where user_id=u)<>1 then raise exception 'expiry or auto renewal';end if;
 set local role authenticated;
 renew:=public.request_prepaid_plan(gen_random_uuid(),items,today+1,'AM','bank_transfer',null,748.50,'monthly30',2);
 if not exists(select from public.plan_progress where invoice_id=renew and deliveries=15 and discount_amount=76.50 and phase='pending') then raise exception 'renewal total';end if;
 perform set_config('request.jwt.claim.sub',boss::text,true);
 perform public.review_direct_order(renew,false);
 perform set_config('request.jwt.claim.sub',u::text,true);
 renew:=public.request_prepaid_plan(gen_random_uuid(),items,today+2,'AM','bank_transfer',null,4261.50,'quarterly90',1);
 if not exists(select from public.plan_progress where invoice_id=renew and deliveries=90 and discount_amount=688.50) then raise exception 'quarterly total';end if;
 reset role;
end $test$;
select 'Prepaid plan checks passed' as result;
rollback;
