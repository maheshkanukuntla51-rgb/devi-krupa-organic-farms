import assert from "node:assert/strict";
import {db,id,q,run,admin,one,who,save,change,layout,sug,list,today} from "./fixtures/home-db.mjs";
import {sectionsFor,visibleCatalog,changePosition,groupedSections,expandGroups} from "../shop-layout.js";
const cat={categories:await q("select * from categories"),products:await q("select * from products"),variants:await q("select * from variants"),dates:[]};
const sections=sectionsFor(cat);
assert.deepEqual(sections.map(s=>s.key),["cow-milk","ghee","honey","vegetables","spices","mutton","section-16"]);
const base=await layout();
assert(!base.lists_enabled&&!base.reminders_enabled);
const update={sections,cover:"default",lists_enabled:true,reminders_enabled:true};
for(const role of [0,2,3]){
 await who(role);
 await assert.rejects(save(base.revision,update),/Owner access|permission denied/);
 await assert.rejects(run("update home_controls set cover='none'"),/permission denied/);
 if(role!==2)await assert.rejects(change(id(21),null,"save",2),/customer|permission denied/);
 else await assert.rejects(change(id(21),null,"save",2),/paused/);
}
await who(1);
await assert.rejects(save(base.revision,{...update,cover:"../../x"}),/cover/);
await assert.rejects(save(base.revision,{...update,sections:sections.slice(1)}),/Catalogue changed/);
await assert.rejects(save(base.revision,{...update,sections:[sections[0],...sections]}),/categories/);
const veggies=sections.find(x=>x.id===8);
changePosition(veggies.items,1,-1);changePosition(sections,2,-1);
veggies.en="Market garden";veggies.te="కూరగాయలు";
const v1=(await save(base.revision,update)).rev;
await assert.rejects(save(base.revision,update),/changed/);
assert.equal(sectionsFor(cat,await layout())[1].key,'honey');
assert.equal(sectionsFor(cat,await layout()).find(s=>s.id===8).items[0],id(15));
await who(2);
assert.equal((await sug())[0].quantity,2);
await change(id(21),null,'save',3);
assert.equal((await sug()).length,0);
await assert.rejects(change(id(21),null,'save',2),/changed/);
const initial=(await list())[0];
assert.equal(initial.due_on,null);
await change(id(21),initial.revision,'remind',7);
assert.equal((await one('select due_on-'+today+' days from grocery_lines')).days,7);
await assert.rejects(change(id(22),null,'save',0),/invalid/);
await assert.rejects(change(id(22),null,'remind',366),/invalid/);
await who(4);
assert.deepEqual(await list(),[]);
assert.deepEqual(await sug(),[]);
await assert.rejects(change(id(21),initial.revision,'clear'),/changed/);
await admin('update grocery_lines set due_on='+today);
await who(2);
await change(id(21),(await list())[0].revision,'later');
assert.equal((await one('select due_on-'+today+' days from grocery_lines')).days,1);
await change(id(21),(await list())[0].revision,'refilled');
assert.equal((await one('select due_on-'+today+' days from grocery_lines')).days,7);
await who(1);
veggies.hidden=true;
const v2=(await save(v1,update)).rev;
assert.equal((await q("select * from products")).length,8);
for(const role of [0,2]){
 await who(role);
 const l=await layout();
 assert(!l.sections.some(s=>s.id===8));
 assert.equal(visibleCatalog(cat,l).products.length,6);
 for(const t of ['product_available_dates','combo_offers','family_bundles'])assert.equal((await q('select * from '+t)).length,0);
 assert.equal((await q('select * from categories')).length,6);
 assert.equal((await q('select * from products')).length,6);
 assert.equal((await q('select * from variants')).length,6);
 assert.equal((await one("select catalogue_stock() v")).v[id(24)],undefined);
}
await assert.rejects(change(id(24),null,'save',2),/unavailable/);
await admin('');
assert.deepEqual(await q('select * from app_private.visible_product_labels()'),[]);
assert.deepEqual((await one('select app_private.product_ratings() ratings')).ratings,{});
assert.deepEqual((await one('select app_private.published_reviews($1,0) reviews',[id(14)])).reviews,[]);
for(const sql of [
 `insert into order_items values('${id(43)}','${id(24)}',1,120,null)`,
 `insert into order_items values('${id(45)}','${id(24)}',4,0,null)`,
 `insert into order_items values('${id(46)}','${id(24)}',5,0,null)`,
 `insert into stock_watches values('${id(2)}','${id(24)}')`,
 `insert into interest_lines values('${id(24)}')`
])await assert.rejects(run(sql),/category is unavailable/);
await run(`insert into order_items values('${id(46)}','${id(24)}',4,0,null)`);
assert.equal((await q("select * from order_items")).length,5);
await who(1);
veggies.hidden=false;
await save(v2,{...update,lists_enabled:false,reminders_enabled:false});
await who(2);
assert.equal((await q("select * from variants")).length,8);
await assert.rejects(change(id(22),null,'remind',4),/paused/);
await change(id(21),(await list())[0].revision,'stop');
assert.equal((await list())[0].quantity,3);
await change(id(21),(await list())[0].revision,'remove');
assert.equal((await list()).length,0);
await who(1);
const merged=groupedSections(cat);
const dairy=merged.find(s=>s.key==="dairy");
assert.deepEqual(dairy.ids,[1,3]);dairy.items.reverse();dairy.hidden=true;
const r3=(await layout()).revision;
const r4=(await save(r3,{...update,sections:expandGroups(merged,cat)})).rev;
await who(0);
assert.equal((await q("select * from products where category_id in (1,3)")).length,0);
assert.equal((await q("select * from products where category_id=6")).length,1);
await who(1);
dairy.hidden=false;
await save(r4,{...update,sections:expandGroups(merged,cat)});
assert.equal(groupedSections(cat,await layout())[0].items[0],id(12));
await db.close();
console.log("PASS owner ordering, future categories, private visibility, purchase path guards, paid plan, suggestions and opt-in refills");
