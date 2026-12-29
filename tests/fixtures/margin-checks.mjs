import assert from 'node:assert/strict';
export async function margins({admin,q,who,sql,day,monthBox,quarterBox,a,b}){
 await admin(`
  insert into billing_documents(kind,order_id,invoice_order,user_id,customer,address,area,business,payment_method,delivery_date,plan,
   visits,visit,lines,gross,fee,discount,reward,credit,amount,settled_at)
   select 'receipt',order_id,invoice_order,user_id,customer,address,area,business,payment_method,delivery_date,plan,visits,
    1,lines,gross/visits,0,(gross-amount)/visits,0,0,amount/visits,now()
    from billing_documents where kind='invoice' and order_id in ('${monthBox}','${quarterBox}');
  ${sql("product_contribution")}
 `);
 const accounts=async(action,data={})=>(await q('select product_accounts($1,$2) a',[action,JSON.stringify(data)]))[0].a;
 const today=(await q('select '+day+'::text as d'))[0].d,report=()=>accounts('report',{from:today,to:today});
 for(const id of [2,7]){await who(id);await assert.rejects(report(),/Owner/);await assert.rejects(q('select * from app_private.pack_costs'));}
 await who(1);let r=await report();
 assert(!r.enabled);assert.equal(r.changes.find(x=>x.order_id===quarterBox).credit,42.5);
 const toggle={enabled:true,revision:r.revision};
 await accounts('switch',toggle);await assert.rejects(accounts('switch',toggle),/changed/);
 r=await report();assert(r.rows.find(x=>x.variant_id===a).profit===null);
 for(const [variant,cost] of [[a,20],[b,10]]){
  r=await report();await accounts('cost',{variant,since:today,cost,revision:r.revision});
 }
 r=await report();const refund=r.pending[0];assert.equal(refund.amount,40);
 const match={revision:r.revision,ticket:refund.ticket,confirmed:true};
 await accounts('reconcile',match);await assert.rejects(accounts('reconcile',match));
 r=await report();assert.equal(r.pending.length,0);
 const milk=r.rows.find(x=>x.variant_id===a),eggs=r.rows.find(x=>x.variant_id===b);
 assert.equal(milk.units,3);assert.equal(milk.refunds,40);assert.equal(milk.cost,60);
 assert.equal(milk.profit,32.5);assert.equal(eggs.replaced,1);assert.equal(eggs.cost,30);
 console.log('PASS dated product margin, replacement costs, owner access, missing rates, linked refund, partial delivery and duplicate protection');
}
