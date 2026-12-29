// A real disposable database for Owner Desk forms. Only fixed statements run here.
import {createInterface} from "node:readline";
import {db,run,id,q,who,read,post,setup,receive,migration} from "./purchase-db.mjs";
await run(`grant select on public.products to authenticated;create table orders(id int primary key,delivery_date date,status text,subscription_id uuid);
 create table order_items(order_id int,variant_id uuid,quantity integer);
 create table delivery_skips(order_id int primary key);
 insert into orders values(1,(now() at time zone 'Asia/Kolkata')::date+1,'assigned','${id(72)}'),
 (2,(now() at time zone 'Asia/Kolkata')::date-6,'delivered',null);
 insert into order_items values(1,'${id(8)}',3),(2,'${id(8)}',5);`);
await run(migration('_owner_expiry_wastage.sql'));
await run(migration('_private_farm_operations.sql'));
await who(1);await setup(true);
await post('toggle',{revision:(await read()).revision,enabled:true});
await post('create',{revision:(await read()).revision,id:id(5),name:'Test supplier',terms_days:10,quotes:[]});
await receive();
const tables=['expiry_settings','expiry_overview','waste_log','farm_labels','farm_plans','packaging_items','packaging_moves','variants','pack_inventory','products'];
console.log('ready');
for await(const line of createInterface({input:process.stdin})){
 try{
  const [role,name,v]=JSON.parse(line);
  await who(role==="owner"?1:role==="delivery"?3:role==="guest"?0:2);
  let data;
  if(tables.includes(name))data=(await q('select to_jsonb(x) as entry from '+name+' x')).map(r=>r.entry);
  else if(['manage_wastage','farm_change'].includes(name))data=(await q('select public.'+name+'($1,$2) as result',[v.p_action,JSON.stringify(v.p_data)]))[0].result;
  else if(name==='farm_demand')data=(await q('select public.farm_demand($1) info',[v.p_date]))[0].info;
  else if(name==='read_farm_label')data=(await q('select public.read_farm_label($1) info',[v.p_token]))[0].info;
  else throw Error('Unknown fixture');
  console.log(JSON.stringify({data}));
 }catch(e){console.log(JSON.stringify({error:{code:e.code,message:e.message}}));}
}
await db.close();
