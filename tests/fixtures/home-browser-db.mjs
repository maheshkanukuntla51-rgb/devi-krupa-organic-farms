import {db,q,one,who,admin,id,save,change,layout,sug,today} from "./home-db.mjs";
import {createInterface} from "node:readline";
import './faq-db.mjs';
const tables=['home_controls','categories','products','variants','product_available_dates','grocery_lines'];
console.log("ready");
for await(const l of createInterface({input:process.stdin})){
 try{
  const [role,k,a]=JSON.parse(l);
  await who(({owner:1,delivery:3,customer:2,guest:0})[role]);
  let data;
  if(tables.includes(k))data=(await q("select to_jsonb(x) as v from "+k+" x")).map(r=>r.v);
  else if(k==="daily_highlight")data=(await one("select daily_highlight() r")).r;
  else if(k==="owner_highlight")data=(await one("select owner_highlight($1,$2,$3,$4) r",[a.op,a.expected,a.slot,JSON.stringify(a.item)])).r;
  else if(k==="customer_faq")data=(await one("select customer_faq() r")).r;
  else if(k==="owner_faq")data=(await one("select owner_faq($1,$2,$3) r",[a.op,a.expected,JSON.stringify(a.items)])).r;
  else if(k==="shop_layout")data=await layout();
  else if(k==="save_home")data=(await save(a.p_revision,a.p_data)).rev;
  else if(k==="grocery_suggestions")data=await sug();
  else if(k==="grocery_update")data=(await change(a.p_variant,a.p_revision,a.p_action,a.p_value)).ok;
  else if(k==="upload")data=await q("insert into storage.objects values('homepage-covers',$1)",[a]);
  else if(k==="remove")data=await q("delete from storage.objects where name=$1",[a]);
  else if(k==="tomorrow")data=await admin(`update grocery_lines set due_on=${today} where user_id='${id(2)}'`);
  else throw Error("Unknown test statement");
  console.log(JSON.stringify({data}));
 }catch(e){console.log(JSON.stringify({error:{message:e.message,code:e.code}}));}
}
await db.close();
