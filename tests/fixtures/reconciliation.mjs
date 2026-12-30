import assert from "node:assert/strict";
import fs from "node:fs";
import {admin,run,who,id,one,today} from "./home-db.mjs";
export async function reconciliation({dir,call,setup,record,docs}){
 const sql=name=>fs.readFileSync(new URL(fs.readdirSync(dir).find(x=>x.endsWith('_'+name+'.sql')),dir),'utf8');
 const trigger=sql("catalogue_combos_inventory").match(/CREATE OR REPLACE FUNCTION app_private\.issue_bill\(\)[\s\S]*?end \$function\$;/)[0];
 await admin(`alter table orders add total_amount numeric,add payment_method text, add delivery_fee numeric default 0,
  add handling_fee numeric default 0,add surge_fee numeric default 0,add donation_amount numeric default 0,
  add delivered_at timestamptz,add cash_collected numeric,add delivery_address text,add area text,
  add pin_code text,add combo_discount numeric default 0,add coupon_discount numeric default 0,add coupon_code text;
 alter table combo_offers add id uuid;
 alter table settings add business_name text,add phone text,add email text;
 alter table subscriptions add interval_days int default 1,add deliveries int,add reward_used numeric default 0,
  add applied_credit numeric default 0,add discount_amount numeric default 0,add plan text;
 alter table order_items add id bigserial,add product_name text,add size text,add unit_price numeric,add combo_units int,add combo_price numeric;
 alter table billing_documents add invoice_order uuid,add business text,add address text,add area text,add contact text,
  add gross numeric,add fee numeric,add delivery_date date,add visit int,add coupon text,add refunded numeric default 0,
  add handling_fee numeric default 0,add surge_fee numeric default 0,add donation_refunded numeric default 0,add unique(order_id,kind);
 create table payments(order_id uuid,method text,status text,amount numeric,verified_at timestamptz);
 ${trigger}
 create trigger simulate_issue after update of status,payment_status on orders for each row execute function app_private.issue_bill();
 ${sql('invoice_reconciliation')}`);
 const query=async(op,args)=>(await one('select invoice_reconciliation($1,$2) doc',[op,JSON.stringify(args)])).doc;
 const month=(await one(`select to_char(${today},'YYYY-MM') m`)).m;
 const report=()=>query('month',{month});
 await who(1);await assert.rejects(report(),/paused/);
 await setup('reconciliation');
 for(const role of [0,2,3]){
  await who(role);await assert.rejects(report(),/permission|Owner/);
  await assert.rejects(query('draft',{}),/permission|Owner/);
 }
 await who(1);await assert.rejects(query("month",{month:"2027-14"}));
 const sale=async(n,method,amount,price,extras="")=>{
  await admin(`insert into orders(id,user_id,payment_status,status,delivery_date,payment_method,total_amount)
    values('${id(n)}','${id(2)}','unverified','pending_review',${today},'${method}',${amount});
    insert into order_items(order_id,variant_id,product_name,size,quantity,unit_price,line_total)
    values('${id(n)}','${id(21)}','Milk','500 ml',1,${price},${price});
    ${extras}
    update orders set status='accepted' where id='${id(n)}';`);
 };
 const lookup=async n=>{await who(1);return (await report()).invoices.find(x=>x.order===id(n));};
 await sale(810,'bank_transfer',98,100,`update orders set coupon_discount=10,delivery_fee=5,handling_fee=1,surge_fee=1,donation_amount=1 where id='${id(810)}';`);
 let bill=await lookup(810);
 assert.equal(bill.cost,9800);assert.equal(bill.phase,'Unpaid');assert.deepEqual(bill.issues,[]);
 const request={serial:bill.serial,place:'36',request_id:id(910)};
 await assert.rejects(query('draft',request),/paused/);
 const rule={mode:'exempt',rate:0};
 await setup('tax',{gstin:'36AAAAA0000A1Z1',state:'36',delivery:rule,handling:rule,surge:rule,donation:{mode:'outside',rate:0}},2);
 await record('tax',{product:id(11),hsn:'0000',rate:5,mode:'exclusive'});
 await admin(`update variants set price=899 where id='${id(21)}';
  insert into payments values('${id(810)}','bank_transfer','verified',98,now());
  update orders set payment_status='verified',status='payment_verified' where id='${id(810)}';`);
 bill=await lookup(810);assert.equal(bill.received,9800);assert.deepEqual(bill.issues,[]);
 await assert.rejects(query('draft',{...request,lines:[]}));
 const draft=await query('draft',request);
 assert.deepEqual(await query('draft',request),draft);
 await assert.rejects(query('draft',{...request,place:'37'}),/used/);
 assert.equal(draft.snapshot.original_due,9800);
 assert.equal(draft.snapshot.due,10250);
 assert.equal(draft.snapshot.gst,450);
 assert.equal(draft.snapshot.lines[0].unit,10000);
 assert.equal(draft.snapshot.lines[0].cgst,225);
 const out=await query('draft',{...request,place:'37',request_id:id(911)});
 assert.equal(out.snapshot.lines[0].igst,450);
 const cancel=await docs('cancel',{input:{serial:draft.serial,reason:'Test cancellation'},request_id:id(915)});
 assert.equal(cancel.snapshot.gst,450);
 assert.equal((await lookup(810)).cost,9800);
 await admin(`insert into payments values('${id(810)}','bank_transfer','verified',98,now())`);
 assert((await lookup(810)).issues.includes('Verified payment mismatch'));
 await sale(811,'cash',60,60);
 await admin(`insert into payments values('${id(811)}','cash','unverified',60,null);
  update orders set cash_collected=60,delivered_at=now(),payment_status='cash_due',status='delivered' where id='${id(811)}'`);
 let cash=await lookup(811);assert.equal(cash.phase,'Cash handover pending');assert.equal(cash.received,0);
 assert.equal(cash.receipts,1);assert.deepEqual(cash.issues,[]);
 await admin(`update payments set status='verified',verified_at=now() where order_id='${id(811)}';
  update orders set payment_status='paid_cash' where id='${id(811)}';
  insert into business_entries(booked_on,category,amount,invoice_order) values(${today},'refund',10,'${id(811)}');
  update billing_documents set refunded=10 where order_id='${id(811)}' and kind='invoice'`);
 cash=await lookup(811);assert.equal(cash.net,5000);assert.equal(cash.received,6000);assert.deepEqual(cash.issues,[]);
 await admin(`update business_entries set voided_at=now() where invoice_order='${id(811)}'`);
 assert((await lookup(811)).issues.includes('Refund ledger mismatch'));
 await sale(812,'manual_upi',110,60,`insert into subscriptions(id,user_id,invoice_id,deliveries,plan,applied_credit,reward_used,discount_amount)
   values('${id(912)}','${id(2)}','${id(812)}',2,'trial',5,2,3);
  update orders set subscription_id='${id(912)}',plan_day=1 where id='${id(812)}';`);
 await admin(`insert into payments values('${id(812)}','manual_upi','verified',110,now());
  update orders set status='delivered',delivered_at=now(),payment_status='verified' where id='${id(812)}';`);
 const plan=await lookup(812);assert.equal(plan.visits,2);assert.equal(plan.credit,500);assert.deepEqual(plan.issues,[]);
 const prepaid=await query('draft',{...request,serial:plan.serial,request_id:id(918)});
 assert.equal(prepaid.snapshot.lines[0].units,2);assert.equal(prepaid.snapshot.gst,575);assert.equal(prepaid.snapshot.due,11575);
 await admin(`update billing_documents set amount=amount+1 where kind='receipt' and order_id='${id(812)}';
  insert into payments values('${id(980)}','manual_upi','verified',81,now())`);
 assert((await lookup(812)).issues.includes("Delivery receipt mismatch"));
 assert.deepEqual((await report()).unallocated,{count:1,amount:8100});
 await admin(`update billing_documents set lines='[]' where kind='invoice' and order_id='${id(812)}'`);
 assert.equal((await lookup(812)).snapshot,false);
 await assert.rejects(query('draft',{...request,serial:plan.serial,request_id:id(919)}),/complete frozen/);
 await setup("reconciliation",{},1,false);await assert.rejects(report(),/paused/);
 assert.equal((await call("desk")).rules.reconciliation.on,false);
 console.log("PASS real billing trigger, original-price GST draft, credit, permissions, cash, bank, UPI, plan, refunds, orphan payments and mismatches");
}
