import {db,run,q,one,who,admin,id,today} from './fixtures/home-db.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const dir=new URL('../supabase/migrations/',import.meta.url);
await admin(`
create role service_role;
create schema net;create schema cron;create schema vault;
alter table auth.users add column banned_until timestamptz;
create table auth.sessions(user_id uuid,id uuid,not_after timestamptz);
insert into auth.sessions select id,id,null from auth.users;
create function auth.jwt() returns jsonb language sql as $$select jsonb_build_object('session_id',auth.uid())$$;
create table vault.decrypted_secrets(name text,decrypted_secret text);
create function vault.create_secret(text,text) returns void language sql as $$insert into vault.decrypted_secrets values($2,$1)$$;
create function cron.schedule(text,text,text) returns int language sql as $$select 1$$;
create function net.http_post(url text,headers jsonb,body jsonb,timeout_milliseconds int) returns int language sql as $$select 1$$;
create table profiles(id uuid,first_name text,last_name text);
create table delivery_duties(driver_id uuid,duty_date date);
create table delivery_skips(order_id uuid);
create table payments(id uuid,status text);
create table registrations(id uuid);
create table app_private.support_tickets(id uuid,kind text);
create table expiry_overview(notify boolean);
create function app_private.route_skipped(uuid) returns boolean language sql as $$select exists(select from public.delivery_skips where order_id=$1)$$;
alter table orders add column driver_id uuid,add column area text default 'Mancherial',add column delivery_slot text default '6:00 AM - 9:00 AM',
 add column delivery_updated_at timestamptz default now(),add column extra_milk_units int,add column payment_method text;
alter table subscriptions add column status text,add column start_date date,add column end_date date,add column payment_status text;
insert into user_roles values('${id(4)}','delivery');
`);
for(const n of ['private_delivery_alerts','consented_delivery_routes','private_staff_push','device_push_test']){
 const sql=fs.readFileSync(new URL(fs.readdirSync(dir).find(f=>f.endsWith('_'+n+'.sql')),dir),'utf8');
 await run(sql.replace(/^create extension.*$/gm,''));
}
const rpc=fn=>async(a,data={})=>(await one('select public.'+fn+'($1,$2) as r',[a,JSON.stringify(data)])).r;
const panel=rpc('team_panel'),geo=rpc('route_share'),device=rpc('team_device'),worker=rpc('team_worker'),feed=()=>panel('feed');
await who(null);await assert.rejects(feed);await who(2);await assert.rejects(feed);
await assert.rejects(geo('positions'));await assert.rejects(q('select * from app_private.team_devices'));
await who(1);const defaults=(await feed()).rules;
assert.deepEqual(defaults.topics,[]);for(const key of ['push','reminders','gps','eta','routes'])assert.equal(defaults[key],false);
await assert.rejects(worker('claim'));
const r={...defaults,topics:['order','milk','payment','cancellation','complaint','delay','subscription','stock','expiry','registration'],
 reminders:true,push:true,gps:true,routes:true,eta:true,low_units:10};
await assert.rejects(panel('save',{...r,topics:[]}));
await panel('save',r);await assert.rejects(panel('save',r));
await admin(`
insert into registrations values(gen_random_uuid());
insert into app_private.support_tickets values(gen_random_uuid(),'complaint');
insert into payments values(gen_random_uuid(),'unverified');
insert into subscriptions(id,status) values(gen_random_uuid(),'active');
insert into expiry_overview values(true),(false);
insert into orders(id,user_id,status,delivery_date,driver_id,payment_status,extra_milk_units)
 select ('00000000-0000-4000-8000-'||lpad(i::text,12,'0'))::uuid,'${id(2)}',case when i<=27 then 'delivered' when i=28 then 'not_delivered' else 'out_for_delivery' end,
 ${today}-1,'${id(3)}','verified',case when i=27 then 2 end from generate_series(1,30) i;
insert into orders(id,status,delivery_date,driver_id,payment_status) values
 ('${id(31)}','assigned',${today}-1,'${id(4)}','verified'),('${id(32)}','assigned',${today}+1,'${id(3)}','verified'),
 ('${id(33)}','assigned',${today}-1,'${id(3)}','unverified'),('${id(34)}','assigned',${today}-1,'${id(3)}','verified');
insert into delivery_skips values('${id(34)}');
`);
await who(1);
const snapshot=await feed();assert.equal(snapshot.due.length,4);assert.equal(snapshot.expiry,1);assert(snapshot.stock>0);
assert.deepEqual(new Set(snapshot.events.map(x=>x.kind)),new Set(['registration','complaint','subscription','payment','order','milk','cancellation']));
await panel('read',{ids:snapshot.events.map(x=>x.id)});assert.equal((await feed()).events.length,0);
await who(3);const miss=(await feed()).due;
assert.deepEqual(miss.map(x=>x.ref).sort(),[28,29,30].map(id));assert.deepEqual((await feed()).events,[]);
await assert.rejects(panel('save',r));await assert.rejects(panel('resolve',miss[0]));await assert.rejects(geo('positions'));
const session=id(87);
await assert.rejects(geo('begin',{session}));await geo('begin',{session,consent:true});
const point={session,lat:18.8997,lng:79.44,accuracy:12,estimates:{[id(29)]:14,[id(30)]:21,[id(31)]:20}};
await assert.rejects(geo('point',{...point,session:id(99)}));await geo('point',point);
await who(1);assert.equal((await geo('positions')).length,1);assert.deepEqual(await geo('eta'),[]);
await who(2);const times=await geo('eta');assert.equal(times.length,2);
assert.deepEqual(Object.keys(times[0]).sort(),['expires','minutes','order_id']);
await who(3);await geo('stop',{session});await assert.rejects(geo('point',point));
await geo('begin',{session,consent:true});await geo('point',point);
await admin("update app_private.live_routes set updated_at=now()-interval '121 seconds'");
await who(2);assert.deepEqual(await geo('eta'),[]);await who(3);await assert.rejects(geo('point',point));
await geo('begin',{session,consent:true});await geo('point',point);
const claim=async()=>{
 await admin('select app_private.team_tick()');
 const ticket=(await one("select ticket from app_private.push_tickets order by expires desc limit 1"))?.ticket;
 if(!ticket)return [];
 await run('set role service_role');
 const result=await worker('claim',{ticket,publicKey:'B'+'x'.repeat(86),privateKey:'a'.repeat(43)});
 await assert.rejects(worker('claim',{ticket}));
 return result.jobs||[];
};
await claim();
const sub={endpoint:'https://fcm.googleapis.com/fcm/send/test',keys:{auth:'a'.repeat(22),p256dh:'B'+'x'.repeat(86)}};
await who(2);await assert.rejects(device('on',sub));await who(3);
await assert.rejects(device('on',{...sub,endpoint:'https://untrusted.invalid'}));
assert(await device('on',sub));assert(await device('status',sub));
const jobs=await claim();assert.equal(jobs.length,1);assert.equal(jobs[0].role,'delivery');
await worker('result',[{lease:jobs[0].lease,status:201}]);assert.equal((await claim()).length,0);
// Only a signed-in staff member can test the current subscription.
await who(null);await assert.rejects(device('test',sub));
await who(2);await assert.rejects(device('test',sub));
await who(4);assert.equal(await device('test',sub),'unregistered');
await who(3);assert.equal(await device('test_status',sub),'ready');
assert.equal(await device('test',{endpoint:sub.endpoint+'2'}),'unregistered');
await admin('update app_private.team_rules set push=false');
await who(3);assert.equal(await device('test',sub),'paused');
await admin('update app_private.team_rules set push=true');
await who(3);assert.equal(await device('test',sub),'queued');
assert.equal(await device('test',sub),'queued');
const probe=await claim();assert.equal(probe.length,1);assert.equal(probe[0].test,true);
await worker('result',[{lease:probe[0].lease,status:201}]);assert.equal((await claim()).length,0);
await who(3);assert.equal(await device('test_status',sub),'accepted');
assert.equal(await device('test',sub),'accepted');
await admin("update app_private.team_devices set test_requested_at=now()-interval '6 minutes'");
await who(3);assert.equal(await device('test',sub),'queued');
const fail=await claim();await worker('result',[{lease:fail[0].lease,status:503}]);
await who(3);assert.equal(await device('test_status',sub),'failed');
assert.equal((await claim()).length,0);
await admin("update app_private.team_devices set test_requested_at=now()-interval '3 minutes',test_finished_at=null,test_status=null");
await who(3);assert.equal(await device('test_status',sub),'expired');
assert.equal((await claim()).length,0);
console.log('Scoped push tests passed for inactive, paused, duplicate, accepted, failed and expired requests.');
await admin("update orders set delivery_date=delivery_date-1 where id='"+id(29)+"'");
const again=await claim();assert.equal(again.length,1);assert.equal(again[0].test,false);
await worker('result',[{lease:again[0].lease,status:503}]);assert.equal((await claim()).length,0);
await admin(`update orders set status='delivered' where id='${id(29)}';
 update orders set driver_id='${id(4)}' where id='${id(30)}';`);
await who(3);assert.equal((await feed()).due.length,1);
await who(1);assert.equal((await geo('positions')).length,0);
const failed=miss.find(x=>x.ref===id(28));
await assert.rejects(panel('resolve',{...failed,attempt:'wrong',reason:'Rescheduled'}));
await panel('resolve',{...failed,reason:'Rescheduled with customer'});
await who(3);assert.deepEqual((await feed()).due,[]);await assert.rejects(geo('begin',{session,consent:true}));
await admin(`update orders set status='assigned',delivery_updated_at=now() where id='${id(28)}'`);
await who(3);assert.equal((await feed()).due.length,1);await geo('begin',{session,consent:true});
await admin(`insert into delivery_duties values('${id(3)}',${today});delete from auth.sessions where user_id='${id(3)}';
 select app_private.team_tick()`);
assert.equal((await q('select * from app_private.live_routes')).length,0);
assert.equal((await q('select * from app_private.team_devices')).length,0);
await who(3);await assert.rejects(geo('begin',{session,consent:true}));assert.equal((await feed()).due.length,1);
await who(4);assert.equal((await feed()).due.length,2);
await (await import("./fixtures/ops-checks.mjs")).opsChecks({admin,run,q,one,who,id,dir,rpc});
await db.close();
console.log("Passed 30-stop alerts, owner resolution, reassignment, roles, GPS, ETA, duty, retries, single-use tickets and logout.");
