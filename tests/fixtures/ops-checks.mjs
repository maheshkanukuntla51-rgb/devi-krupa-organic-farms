import assert from "node:assert/strict";
import fs from "node:fs";
import {createHash} from "node:crypto";
export async function opsChecks({admin,run,q,one,who,id,dir,rpc}){
 const sql=key=>fs.readFileSync(new URL(fs.readdirSync(dir).find(n=>n.endsWith(key+".sql")),dir),"utf8");
 const profit=sql("product_contribution");
 await admin(`
  ${profit.slice(profit.indexOf("create function app_private.owner_only"),profit.indexOf("-- A completed visit"))}
  create table cron.job(jobid int,jobname text);create table cron.job_run_details(jobid int,end_time timestamptz,status text);
  create sequence net.calls;create table net.request_urls(url text);
  create function net.http_get(url text,timeout_milliseconds int) returns bigint language sql as $$ insert into net.request_urls values($1);select nextval('net.calls') $$;
  create table net._http_response(id bigint,status_code int,content text,error_msg text);
  alter table app_private.support_tickets add column topic text,add column state text;
  alter table settings add column ordering_open boolean default false;
  create table direct_payment_settings(id int,upi_enabled boolean,bank_enabled boolean,cod_enabled boolean);
  create table billing_documents(order_id uuid,kind text);
  insert into billing_documents select id,'receipt' from orders where status='delivered';
  create table app_private.pack_costs(variant_id uuid,cost numeric);
  ${["business_entries","donation_entries","purchase_receipts","purchase_lines","stock_reservations","visit_packing","visit_credits","bottle_movements","expiry_batches","waste_log","packaging_items","packaging_moves","supplier_entries"].map(x=>"create table if not exists "+x+"(id int);").join("\n")}
  ${sql('owner_health_and_maintenance')}
  ${sql('controlled_store_releases')}
  ${sql('netlify_health_target')}
 `);
 const count=(await q("select * from orders")).length;
 const desk=rpc('maintenance'),health=rpc('client_health'),releases=rpc("owner_releases");
 const gate=async()=>(await one("select public.release_gate() r")).r;
 await who(null);assert.equal((await health("flags")).recover,false);
 await assert.rejects(desk('board'),/permission/);
 await assert.rejects(health("report",{screen:"home",code:"loading"}));
 await who(2);await assert.rejects(desk('board'),/Owner/);await assert.rejects(releases('board'),/Owner/);
 await who(1);
 const original=(await desk('board')).rules;
 for(const k of ['monitor','logs','reports','recover','alerts','backups'])assert.equal(original[k],false);
 const settings={...original,logs:true,monitor:true,reports:true,alerts:true,recover:true,backups:true};
 await desk("settings",settings);await assert.rejects(desk("settings",settings));
 await who(2);await assert.rejects(health("log",{screen:"home",code:"script",payload:"hidden"}));
 await assert.rejects(health("report",{screen:"owner",code:"other"}));
 for(let i=0;i<8;i++)await health("log",{screen:"home",code:"asset"});
 await assert.rejects(health("log",{screen:"home",code:"asset"}),/wait/);
 await who(1);
 const x=(await desk('board')).cases[0];
 assert.equal(x.occurrences,8);
 assert((await rpc("team_panel")("feed")).events.some(e=>e.kind==="health"));
 await desk('case',{id:x.id,state:"investigating",revision:x.revision});
 await assert.rejects(desk('case',{id:x.id,state:"resolved",revision:x.revision}),/Refresh/);
 const ticket=(await desk('board')).cases[0];
 await desk('case',{id:x.id,state:"resolved",revision:ticket.revision});
 const file=await desk("snapshot",{confirmed:true});
 assert.equal(JSON.parse(file.text).records.orders.length,count);
 assert(!file.text.includes("privateKey"));
 // Exercise restore into empty isolated copies only. Compare complete row multisets.
 const doc=JSON.parse(file.text);
 await admin("select 1");
 for(const name of ["products","variants","pack_inventory","orders","order_items","billing_documents"]){
  const copy="probe_"+name;
  await run("create temp table "+copy+" (like public."+name+")");
  await q("insert into "+copy+" select * from jsonb_populate_recordset(null::public."+name+",$1)",[JSON.stringify(doc.records[name])]);
  const diff=await one("select exists((select * from "+copy+" except all select * from public."+name+") union all (select * from public."+name+" except all select * from "+copy+")) as different");
  assert.equal(diff.different,false,name);
 }
 assert.equal((await one("select count(*) n from probe_order_items i left join probe_orders o on o.id=i.order_id where o.id is null")).n,0);
 await who(1);
 console.log("PASS isolated export restoration and comparison of six operational tables");
 const sha=s=>createHash('sha256').update(s).digest('hex');
 await assert.rejects(desk("verify",{id:file.id,digest:sha(file.text+" ")}));
 await desk("verify",{id:file.id,digest:sha(file.text)});
 const first='a'.repeat(40),second='b'.repeat(40);
 const response=async (version,ok=true)=>{
  await admin(`update app_private.ops_rules set last_probe=null;select app_private.ops_check(false);
    insert into net._http_response select request_id,case when screen='payment' and ${!ok} then 503 else 200 end,
     case screen when 'core' then 'createClient' when 'catalogue' then 'productGrid' when 'release' then '{"contract":"farm-v5","sha":"${version}"}'
      else '<html>Devi Krupa pwa.js' end,null from app_private.ops_probes;
    select app_private.ops_collect();select app_private.release_watch();`);
  await who(1);
 };
 await response(first,false);await response(first,false);
 assert((await desk("board")).cases.some(z=>z.code==="probe"&&z.screen==="payment"&&z.state==="open"));
 await response(first);
 assert((await desk("board")).cases.some(z=>z.code==="probe"&&z.state==="resolved"));
 const board=()=>releases("board");
 assert.equal((await board()).history[0].state,'healthy');
 await releases("managed",{revision:(await board()).rules.revision,enabled:true});
 const order=async(op,sha,at=null)=>releases(op,{sha,at,confirm:true,revision:(await board()).rules.revision});
 await assert.rejects(order("rollback",second),/healthy/);
 const at=(await one("select now()+interval '1 hour' ts")).ts;
 await order("upgrade",second,at);
 assert.deepEqual(await gate(),{managed:true});
 await releases("cancel",{revision:(await board()).rules.revision,id:(await board()).history[0].id});
 await order("upgrade",second);assert.equal((await gate()).sha,second);
 await response(second);assert.equal((await board()).rules.live,second);
 await response(second,false);await response(second,false);
 await assert.rejects(order("upgrade",first),/Verify/);
 await order("rollback",first);assert.equal((await gate()).sha,first);
 await response(first);assert.deepEqual(await gate(),{managed:true});
 assert.equal((await board()).history[0].state,'healthy');
 // Test Netlify in isolation from the managed GitHub release workflow.
 const current=(await desk('board')).rules;
 await assert.rejects(desk("settings",{...current,target:"another-site"}));
 await desk("settings",{...current,target:"netlify"});
 assert.equal((await desk("board")).checks.length,0);
 await admin("truncate net.request_urls");
 await response(second);
 assert.equal((await board()).rules.live,first);
 assert.equal((await board()).preflight,false);
 await admin("select 1"); // Only the isolated database operator can inspect the simulated HTTP queue.
 const targets=(await q("select url from net.request_urls")).map(x=>new URL(x.url));
 assert.equal(targets.length,9);
 assert(targets.every(x=>x.origin==='https://devikrupaorganicfarm.netlify.app'));
 await who(1);
 assert.equal((await desk("board")).checks.filter(c=>c.ok).length,9);
 console.log("PASS nine fixed Netlify paths, target reset, isolation from GitHub approval and rollback history");

 console.log("PASS incident privacy, deduplication, limits, staff alerts, recovery, local snapshot verification, preflight, upgrade schedule, cancellation and rollback");
}
