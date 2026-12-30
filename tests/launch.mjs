// The store switch and calendar are exercised only inside an ephemeral database.
import {db,run,q,one,who,admin,id,today} from './fixtures/home-db.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const dir=new URL('../supabase/migrations/',import.meta.url);
const sql=s=>fs.readFileSync(new URL(fs.readdirSync(dir).find(n=>n.endsWith(s+'.sql')),dir),'utf8');
const area=sql('mancherial_delivery_and_waitlist');
const trigger=area.slice(area.indexOf('CREATE OR REPLACE FUNCTION app_private.validate_store_opening()')).split('end $function$;')[0]+'end $function$;';
await admin(`
 alter table public.settings add column delivery_fee numeric,add column ordering_open boolean default false,add column delivery_slots text[] default array['Morning'];
 create table app_private.service_area(id int,points jsonb,pins text[]);
 insert into app_private.service_area values (1,'[]','{}');
 create function public.delivery_area_state() returns jsonb language sql stable security definer as $$select to_jsonb(t) from app_private.service_area t$$;
 alter table auth.users add banned_until timestamptz;
 create table direct_payment_settings(id int,bank_enabled boolean,upi_enabled boolean);
 insert into direct_payment_settings values(1,false,false);
 create table vehicles(id int, active bool);
 alter table products add preorder_weekdays smallint[],add preorder_skips date[] default '{}';
 update products set availability=false;
 update products set availability=true,requires_preferred_date=true,preorder_weekdays='{3,7}' where id='${id(17)}';
 create view store_delivery_dates with(security_invoker=true) as
 select null::uuid as id,p.id as product_id,${today}+i as available_on from public.products p
 cross join generate_series(1,28) as i where extract(isodow from ${today}+i)=any(p.preorder_weekdays)
 and ${today}+i<>all(p.preorder_skips);
 grant select on store_delivery_dates to anon,authenticated;
 grant select,update on products,settings to authenticated;
 create policy owner_update on products for update to authenticated using(app_private.has_role('owner'));
 ${sql('final_store_readiness')}
 ${sql('launch_pack_review')}
 ${trigger}
 create trigger verify_store_before_opening before update of ordering_open on settings for each row
 when (new.ordering_open is distinct from old.ordering_open) execute function app_private.validate_store_opening();
`);
const ready=async()=>(await one("select owner_store_readiness() as r")).r;
const review=async()=>(await one("select owner_pack_review() as r")).r;
const compare=async()=>{
 const report=await review(),r=await ready();
 assert.equal(report.rows.filter(v=>v.priced).length,r.priced);
 assert.equal(report.rows.filter(v=>!v.issues.length).length,r.packs);
 return report.rows;
};
const schedule=(days,prior=[3,7],skip=[])=>q("select set_delivery_weekdays($1,$2,'{}',$3,$4)",[id(17),prior,days,skip]);
const original=(await q("select * from orders order by id"));
const open=()=>run('update public.settings set ordering_open=true');
await who(null);await assert.rejects(review(),/permission/);await assert.rejects(ready(),/permission/);
for(const uid of [2,3]){
 await who(uid);await assert.rejects(review(),/owner/);await assert.rejects(ready(),/Owner/);
 await assert.rejects(schedule([1]),/Owner/);
 await assert.rejects(q("select * from app_private.service_area"),/permission/);
}
await who(1);
assert.equal((await ready()).packs,1);
assert.equal((await ready()).priced,8);
const packs=await compare();assert.equal(packs.length,8);
assert.equal(packs.filter(x=>x.issues.includes('stock')).length,7);
assert(packs.find(x=>x.pack===id(27)).next_day);
assert(!JSON.stringify(packs).includes('source_note'));
await admin("update auth.users set banned_until=now()+interval '1 hour' where id='"+id(1)+"'");
await who(1);await assert.rejects(review(),/owner/);
await admin("update auth.users set banned_until=null");await who(1);
await assert.rejects(open(),/Mancherial/);
await admin("update app_private.service_area set points='[[1,2],[2,3],[4,5]]',pins='{504208}'");
await who(1);await assert.rejects(open(),/fee/);
await admin("update settings set delivery_fee=0");
await who(1);await assert.rejects(open(),/UPI/);
await admin("update direct_payment_settings set bank_enabled=true");
await who(1);await assert.rejects(open(),/vehicle/);
await admin("insert into vehicles values(1,true);update auth.users set banned_until=now()+interval '1 hour' where id='"+id(3)+"'");
await who(1);assert.equal((await ready()).drivers,0);await assert.rejects(open(),/delivery account/);
await admin("update auth.users set banned_until=null;update home_controls set hidden_ids='{15}'");
await who(1);assert.equal((await ready()).packs,0);await assert.rejects(open(),/priced pack/);
await compare();
assert((await compare()).find(x=>x.pack===id(27)).issues.includes("category"));
await admin("update home_controls set hidden_ids='{}';update pack_inventory set remaining=0");
await who(1);assert.equal((await ready()).packs,0);await assert.rejects(open(),/priced pack/);
await compare();
assert((await compare()).every(x=>x.issues.includes("empty")&&x.stock==="counted"));
await admin("update pack_inventory set remaining=null");
await who(1);
assert((await compare()).every(x=>x.stock==="unlimited"));
await assert.rejects(schedule([]),/weekdays/);
await schedule([2]);await assert.rejects(schedule([4]),/Schedule changed/);
const dates=(await q("select available_on::text d from store_delivery_dates")).map(r=>r.d);
assert.equal(dates.length,4);
await schedule([2],[2],dates);assert.equal((await ready()).waiting_dates,1);
assert.deepEqual((await compare()).find(x=>x.pack===id(27)).issues,['date']);
await assert.rejects(open(),/priced pack/);
await q("select set_delivery_weekdays($1,'{2}',$2,'{3,7}','{}')",[id(17),dates]);
await open();assert.equal((await ready()).open,true);
await run("update public.settings set ordering_open=false");
assert.equal((await ready()).open,false);
await admin(`update products set active=false where id='${id(11)}';
 update variants set price=null,available=false where id='${id(22)}';
 delete from pack_inventory where variant_id='${id(27)}';
 insert into products(id,category_id,name_en,name_te,display_order) values('${id(91)}',8,'No pack','',20)`);
await who(1);
const changed=await compare();
assert(changed.find(x=>x.product===id(91)).issues.includes("size"));
assert(changed.find(x=>x.pack===id(21)).issues.includes("product"));
assert.deepEqual(changed.find(x=>x.pack===id(22)).issues,["price","listing","stock"]);
assert.deepEqual(changed.find(x=>x.pack===id(27)).issues,["record"]);
assert.equal((await ready()).open,false);
console.log("PASS pack review matches launch rules for hidden, unpriced, disabled, scheduled, missing, empty and unlimited stock");
await admin("select 1");
assert.deepEqual(await q("select * from orders order by id"),original);
await db.close();
console.log("PASS isolated owner launch, pause, closed gates, schedule conflicts, stock, hidden categories and unchanged orders");
