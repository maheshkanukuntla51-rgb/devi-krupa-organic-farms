-- Run on a test project after the migration. All fixture changes roll back.
begin;
set local lock_timeout='2s';
do $test$
declare
 u uuid:=gen_random_uuid(); boss uuid:=gen_random_uuid(); driver uuid:=gen_random_uuid();
 prod uuid:=gen_random_uuid(); v uuid:=gen_random_uuid(); k uuid:=gen_random_uuid(); vehicle uuid:=gen_random_uuid();
 today date:=(now() at time zone 'Asia/Kolkata')::date;
 code text:='TEST_'||upper(left(k::text,8)); deal jsonb; items jsonb; inv uuid; pay uuid; receipt text; sid uuid; renew uuid; hist uuid:=gen_random_uuid();
begin
 insert into auth.users(id) values (u),(boss),(driver);
 insert into public.user_roles(user_id,role) values(boss,'owner'),(driver,'delivery');
 insert into public.vehicles(id,plate_number) values(vehicle,'TEST'||left(vehicle::text,6));
 update public.profiles set first_name='Fixture',phone='0000000000',address='Example address',area='Demo',pin_code='504208',maps_url='https://maps.google.com/?q=18.871000,79.444000' where id=u;
 insert into public.products(id,category_id,name_en,availability) select prod,id,'Fixture',true from public.categories limit 1;
 insert into public.variants(id,product_id,size,price,available) values(v,prod,'test pack',25.50,true);
 items:=jsonb_build_array(jsonb_build_object('variant_id',v,'quantity',2));
 perform set_config('request.jwt.claim.sub',boss::text,true);
 update public.settings set ordering_open=false,delivery_fee=4,delivery_slots=array['6:00 AM - 9:00 AM'],delivery_slot_minutes=60,plan_delivery_start='06:00',plan_delivery_end='09:00',free_delivery_minimum=51,free_delivery_from=today+1,free_delivery_until=today+1,monthly_discount_pct=10,quarterly_discount_pct=15,monthly_reward=0,quarterly_reward=0 where id=1;
 set local role authenticated;
 update public.direct_payment_settings set account_holder='Example only',upi_id='example@demo',upi_enabled=true,qr_path=null,bank_enabled=true,bank_name='Fixture',account_number='00000000',ifsc='TEST0000001' where id=1;
 if not found then raise exception 'owner editor blocked';end if;
 perform set_config('request.jwt.claim.sub',u::text,true);
 if exists(select from public.direct_payment_settings) then raise exception 'private settings leaked';end if;
 if (public.direct_payment_methods()->>'upi')::boolean then raise exception 'prelaunch leak';end if;
 begin
  perform public.request_prepaid_plan(k,items,today+1,'6:00 AM - 9:00 AM','manual_upi',null,357,'trial7',1);
  raise exception 'closed store accepted bill';
 exception when others then if sqlerrm<>'Ordering is closed' then raise;end if;end;
 reset role;
 perform set_config('request.jwt.claim.sub',boss::text,true);
 perform public.save_delivery_area('approve',(public.delivery_area_state()->>'revision')::uuid,
  '[[18.865,79.435],[18.865,79.46],[18.883,79.46],[18.883,79.435]]',array['504208']);
 update public.settings set ordering_open=true where id=1;
 set local role authenticated;
 perform set_config('request.jwt.claim.sub',u::text,true);
 -- One promo use is reserved even while its order is awaiting approval.
 perform set_config('request.jwt.claim.sub',boss::text,true);
 insert into public.order_coupons(code,kind,value,minimum,starts_on,ends_on,active)
 values(code,'percent',12.50,51,today,today,true);
 perform set_config('request.jwt.claim.sub',u::text,true);
 if exists(select from public.order_coupons) then raise exception 'private coupon rules exposed';end if;
 deal:=jsonb_set(jsonb_set(items,'{0,coupon_code}',to_jsonb(code)),'{0,expected_coupon_discount}','6.38');
 inv:=public.create_direct_order(gen_random_uuid(),deal,today+1,'6:00 AM - 7:00 AM','manual_upi',null,44.62);
 if not exists(select from public.orders where id=inv and coupon_discount=6.38 and delivery_fee=0) then raise exception 'coupon or free delivery';end if;
 if public.available_order_coupons() @> jsonb_build_array(jsonb_build_object('code',code)) then raise exception 'used coupon still available';end if;
 perform set_config('request.jwt.claim.sub',boss::text,true);
 perform public.review_direct_order(inv,false);
 perform set_config('request.jwt.claim.sub',u::text,true);
 if not (public.available_order_coupons() @> jsonb_build_array(jsonb_build_object('code',code))) then raise exception 'rejected order held coupon';end if;
 -- A one-time order reaches the minimum on the last eligible date.
 inv:=public.create_direct_order(gen_random_uuid(),items,today+1,'6:00 AM - 7:00 AM','manual_upi',null,51);
 if not exists(select from public.orders where id=inv and delivery_fee=0 and total_amount=51) then raise exception 'minimum missed';end if;
 inv:=public.create_direct_order(gen_random_uuid(),items,today+2,'6:00 AM - 7:00 AM','manual_upi',null,55);
 if not exists(select from public.orders where id=inv and delivery_fee=4 and total_amount=55) then raise exception 'promotion outside date';end if;
 begin
  perform public.request_prepaid_plan(k,items,today+1,'6:00 AM - 7:00 AM','manual_upi',null,357,'trial7',1);
  raise exception 'subscription accepted individual slot';
 exception when others then if sqlerrm not like 'Check the plan, start date%' then raise;end if;end;
 begin
  perform public.request_prepaid_plan(k,items,today+1,'6:00 AM - 9:00 AM','manual_upi',null,1,'trial7',1);
  raise exception 'wrong amount accepted';
 exception when others then if sqlerrm not like 'The bill changed%' then raise;end if;end;
 inv:=public.request_prepaid_plan(k,items,today+1,'6:00 AM - 9:00 AM','manual_upi',null,357,'trial7',1);
 if inv<>public.request_prepaid_plan(k,items,today+1,'6:00 AM - 9:00 AM','manual_upi',null,357,'trial7',1) then raise exception 'duplicate request';end if;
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
  (select sum(total_amount) from public.orders where subscription_id=sid)<>357 or
  (select count(*) from public.order_items i join public.orders o on o.id=i.order_id where o.subscription_id=sid and i.quantity=2)<>7 then raise exception 'wrong packing lists or double bill';end if;
 -- Verify a duplicate stop rolls back the first assignment too.
 deal:=jsonb_build_object('id',inv,'status','payment_verified','updated_at',(select delivery_updated_at from public.orders where id=inv));
 begin
  perform public.assign_delivery_area(today+1,'Demo','504208',jsonb_build_array(deal,deal),driver,vehicle);
  raise exception 'duplicate stop accepted';
 exception when others then if sqlerrm not like 'A stop changed%' then raise;end if;end;
 if exists(select from public.orders where id=inv and driver_id is not null) then raise exception 'partial dispatch';end if;
 if public.assign_delivery_area(today+1,' demo ','504208',jsonb_build_array(deal),driver,vehicle)<>1 then raise exception 'area assignment';end if;
 perform set_config('request.jwt.claim.sub',driver::text,true);
 if exists(select from public.plan_progress where id=sid) then raise exception 'plan leaked';end if;
 if not exists(select from public.dispatch_stops where id=inv) then raise exception 'missing driver stop';end if;
 begin
  perform public.finish_delivery_duty(today,array[inv]);
  raise exception 'closed a future duty';
 exception when others then if sqlerrm not like 'No duty stops%' then raise;end if;end;
 begin
  update public.orders set status='out_for_delivery' where id=inv;
  raise exception 'premature delivery';
 exception when others then if sqlerrm not like 'Wait for the scheduled%' then raise;end if;end;
 perform set_config('request.jwt.claim.sub',u::text,true);
 if not exists(select from public.plan_progress where id=sid and phase='scheduled' and not auto_renew and discount_amount=0) then raise exception 'scheduled state';end if;
 reset role;
 set local role authenticated;
 perform set_config('request.jwt.claim.sub',driver::text,true);
 begin
  perform public.pause_deliveries(sid,today+1,today+2);
  raise exception 'another user paused plan';
 exception when others then if sqlerrm not like 'Choose dates inside%' then raise;end if;end;
 perform set_config('request.jwt.claim.sub',u::text,true);
 if public.pause_deliveries(sid,today+1,today+2)<>2 or public.pause_deliveries(sid,today+1,today+2)<>0
  then raise exception 'duplicate skip';end if;
 if (select available_credit from public.plan_balances where user_id=u) is distinct from 102::numeric then raise exception '2 skips credit';end if;
 perform set_config('request.jwt.claim.sub',driver::text,true);
 if exists(select from public.orders where id=inv) then raise exception 'skipped route still visible';end if;
 if exists(select from public.dispatch_stops where id=inv) then raise exception 'skipped stop on duty';end if;
 perform set_config('request.jwt.claim.sub',boss::text,true);
 begin
  perform public.assign_delivery_order(inv,'assigned',(select delivery_updated_at from public.orders where id=inv),driver,vehicle);
  raise exception 'skipped route assigned';
 exception when others then if sqlerrm not like 'This delivery was skipped%' then raise;end if;end;
 perform set_config('request.jwt.claim.sub',u::text,true);
 reset role;
 update public.subscriptions set start_date=today-5,end_date=today+1 where id=sid;
 if not exists(select from public.plan_progress where id=sid and trial_reminder) then raise exception 'day six';end if;
 update public.subscriptions set start_date=today-7,end_date=today-1 where id=sid;
 if not exists(select from public.plan_progress where id=sid and phase='expired' and not trial_reminder)
  or (select count(*) from public.subscriptions where user_id=u)<>1 then raise exception 'expiry or auto renewal';end if;
 -- Verify the expired trial credits only its seven visits, including the two skips.
 if (select available_credit from public.plan_balances where user_id=u)<>357 then raise exception 'missed visits';end if;
 -- Simulate an older paid month with 25 completed deliveries at 50 each.
 insert into public.subscriptions(id,user_id,plan,status,payment_status,start_date,end_date,price,deliveries)
 values(hist,u,'monthly30','active','verified',today-40,today-11,1500,30);
 insert into public.orders(subscription_id,plan_day,user_id,delivery_address,area,pin_code,maps_url,delivery_date,delivery_slot,total_amount,payment_method,status,payment_status)
 select hist,i,u,'Test only','Area','504208','https://maps.google.com/?q=18.871000,79.444000',today-41+i,'6:00 AM - 9:00 AM',0,'manual_upi',case when i<=25 then 'delivered' else 'not_delivered' end,'verified' from generate_series(1,30) i;
 if not exists(select from public.plan_progress where id=hist and credited_deliveries=5 and delivered_count=25 and earned_credit=250)
  then raise exception '25 of 30 calculation';end if;
 set local role authenticated;
 begin
  perform public.request_prepaid_plan(gen_random_uuid(),items,today+1,'6:00 AM - 9:00 AM','bank_transfer',null,81.50,'monthly30',2);
  raise exception 'credit applied without review';
 exception when others then if sqlerrm not like 'Your credit changed%' then raise;end if;end;
 items:=jsonb_set(items,'{0,expected_credit}','607'::jsonb);
 renew:=public.request_prepaid_plan(gen_random_uuid(),items,today+1,'6:00 AM - 9:00 AM','bank_transfer',null,81.50,'monthly30',2);
 if not exists(select from public.plan_progress where invoice_id=renew and deliveries=15 and discount_amount=76.50 and applied_credit=607 and phase='pending') then raise exception 'renewal total';end if;
 perform set_config('request.jwt.claim.sub',boss::text,true);
 perform public.review_direct_order(renew,false);
 perform set_config('request.jwt.claim.sub',u::text,true);
 renew:=public.request_prepaid_plan(gen_random_uuid(),items,today+2,'6:00 AM - 9:00 AM','bank_transfer',null,3294.50,'quarterly90',1);
 if not exists(select from public.plan_progress where invoice_id=renew and deliveries=90 and discount_amount=688.50 and applied_credit=607) then raise exception 'quarterly total';end if;
 if (select available_credit from public.plan_balances where user_id=u)<>0 then raise exception 'reserved credit';end if;
 perform set_config('request.jwt.claim.sub',boss::text,true);
 perform public.review_direct_order(renew,false);
 perform set_config('request.jwt.claim.sub',u::text,true);
 items:=jsonb_build_array(jsonb_build_object('variant_id',v,'quantity',1,'expected_credit',344.25));
 renew:=public.request_prepaid_plan(gen_random_uuid(),items,today+2,'6:00 AM - 9:00 AM','plan_credit',null,0,'monthly30',2);
 if not exists(select from public.orders where id=renew and payment_method='plan_credit' and status='pending_review') then raise exception 'full credit request';end if;
 perform set_config('request.jwt.claim.sub',boss::text,true);
 perform public.review_direct_order(renew,true);
 if not exists(select from public.plan_progress where invoice_id=renew and applied_credit=344.25 and payment_status='verified' and deliveries=15)
  or exists(select from public.payments where order_id=renew) then raise exception 'false payment';end if;
 if (select available_credit from public.plan_balances where user_id=u)<>262.75 then raise exception 'balance carry forward';end if;
 -- The remaining 262.75 in credit applies before the loyalty threshold.
 update public.settings set monthly_reward=50,monthly_reward_minimum=81.50 where id=1;
 perform set_config('request.jwt.claim.sub',u::text,true);
 items:=jsonb_build_array(jsonb_build_object('variant_id',v,'quantity',1,'expected_credit',262.75,'expected_reward_earned',50));
 renew:=public.request_prepaid_plan(gen_random_uuid(),items,today+32,'6:00 AM - 9:00 AM','bank_transfer',null,81.50,'monthly30',2);
 if not exists(select from public.plan_progress where invoice_id=renew and reward_on_verification=50)
  or (select available_reward from public.plan_balances where user_id=u)<>0 then raise exception 'unverified plan reward';end if;
 perform set_config('request.jwt.claim.sub',boss::text,true);
 perform public.review_direct_order(renew,false);
 if (select available_credit from public.plan_balances where user_id=u)<>262.75 then raise exception 'rejected renewal held credit';end if;
 reset role;
end $test$;
select 'Prepaid plan checks passed' as result;
rollback;
