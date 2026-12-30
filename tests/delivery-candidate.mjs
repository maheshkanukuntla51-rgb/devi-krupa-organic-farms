// Disposable database with the same conflicting address column as the live profile.
import {PGlite} from '@electric-sql/pglite';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const db=new PGlite();
const dir=new URL('../supabase/migrations/',import.meta.url);
const sql=name=>fs.readFileSync(new URL(fs.readdirSync(dir).find(n=>n.endsWith('_'+name+'.sql')),dir),'utf8');
const id=i=>'00000000-0000-4000-8000-'+String(i).padStart(12,'0');
const as=i=>db.exec("reset role;set role "+(i?"authenticated":"anon")+";set request.jwt.claim.sub='"+(i?id(i):"")+"'");
const scalar=async (query,params=[])=>(await db.query('select '+query+' as value',params)).rows[0].value;
const check=email=>scalar('public.verified_delivery_candidate($1)',[email]);
const grant=(email,i)=>scalar('public.grant_verified_delivery($1,$2)',[email,id(i)]);
const employee='agent2@example.test';
try{
 await db.exec(`
 create role anon;create role authenticated;create schema auth;create schema app_private;
 create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,deleted_at timestamptz,is_anonymous boolean,banned_until timestamptz);
 create table public.profiles(id uuid primary key,first_name text,last_name text,email text,address text);
 create table public.user_roles(user_id uuid primary key,role text);
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 create function app_private.has_role(kind text) returns boolean language sql stable security definer set search_path='' as
 $$select exists(select from public.user_roles where user_id=auth.uid() and role=kind)$$;
 grant usage on schema auth,app_private to authenticated;
 grant select on public.profiles,public.user_roles to authenticated;
 grant insert on public.user_roles to authenticated;
 alter table public.profiles enable row level security;
 alter table public.user_roles enable row level security;
 create policy view_profiles on public.profiles for select to authenticated using(id=auth.uid() or app_private.has_role('owner'));
 create policy view_roles on public.user_roles for select to authenticated using(user_id=auth.uid() or app_private.has_role('owner'));
 create policy owner_only on public.user_roles for insert to authenticated with check(app_private.has_role('owner'));
 insert into public.user_roles values('${id(1)}','owner'),('${id(3)}','delivery');
 ${sql('verified_delivery_staff')}`);
 for(let i=1;i<=10;i++){
  await db.query("insert into auth.users values($1,$2,case when $3 then now() end,case when $4 then now() end,$5,case when $6 then now()+interval '1 day' end)",
   [id(i),'agent'+(i===10?9:i)+'@example.test',i!==4,i===5,i===6,i===7]);
  if(i!==8)await db.query("insert into profiles values($1,'Test','Driver','other@example.test','agent5@example.test')",[id(i)]);
 }
 await as(1);
 await assert.rejects(check(employee),e=>e.code==='42702'&&e.message.includes('address'));
 await db.exec("reset role;"+sql('fix_delivery_candidate_lookup'));
 await as(0);await assert.rejects(check(employee),/permission denied/);
 for(const i of [2,3]){
  await as(i);await assert.rejects(check(employee),/Owner access/);await assert.rejects(grant(employee,2),/Owner access/);
 }
 await as(1);
 for(const v of [null,'','unknown@example.test','other@example.test',...[1,3,4,5,6,7,8,9].map(i=>'agent'+i+'@example.test')])
  assert.equal(await check(v),null);
 assert.deepEqual(await check('  AGENT2@Example.Test '),{id:id(2),first_name:'Test',last_name:'Driver'});
 assert.equal(await scalar('(select count(*)::int from user_roles)'),2);
 await assert.rejects(grant(employee,4),/no longer eligible/);
 await db.exec("reset role;update auth.users set email_confirmed_at=null where id='"+id(2)+"'");
 await as(1);await assert.rejects(grant(employee,2),/no longer eligible/);
 await db.exec("reset role;update auth.users set email_confirmed_at=now() where id='"+id(2)+"'");
 await as(1);assert.equal(await grant(employee,2),true);
 assert.equal(await check(employee),null);await assert.rejects(grant(employee,2),/no longer eligible/);
 await as(2);assert.equal(await scalar("app_private.has_role('delivery')"),true);
 assert.equal(await scalar("app_private.has_role('owner')"),false);
 assert.equal(await scalar('(select count(*)::int from profiles)'),1);
 console.log('PASS reproduced ambiguous address, exact confirmed identity, non-owner denial, ineligible and stale accounts, explicit grant and delivery-only access');
}finally{await db.close()}
