// PostgreSQL in memory. No production data, tokens, auth API or external connections.
import {PGlite} from '@electric-sql/pglite';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const sql=fs.readFileSync(new URL('../supabase/migrations/20261231141802_owner_authenticator_assurance.sql',import.meta.url),'utf8');
const db=new PGlite();
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
try{
 await db.exec(`
 create role authenticated;create role anon;
 create schema auth;create schema app_private;
 create table auth.mfa_factors(user_id uuid,status text);
 create table auth.sessions(id uuid,user_id uuid,aal text,not_after timestamptz);
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('fixture.actor',true),'')::uuid$$;
 create function auth.jwt() returns jsonb language sql stable as $$select current_setting('fixture.claims',true)::jsonb$$;
 create table public.user_roles(user_id uuid primary key,role text);
 create table public.owner_records(id integer);
 insert into public.owner_records values(1);
 insert into public.user_roles values('${id(1)}','owner'),('${id(3)}','delivery');
 insert into auth.sessions values('${id(10)}','${id(1)}','aal1',null),('${id(11)}','${id(1)}','aal2',null),
 ('${id(12)}','${id(1)}','aal2',now()-interval '1 hour'),('${id(13)}','${id(2)}','aal2',null);
 create function app_private.has_role(p_role text) returns boolean language sql stable security definer set search_path='' as $$ select exists(select from public.user_roles where user_id=auth.uid() and role=p_role) $$;
 revoke all on function app_private.has_role(text) from public;
 grant usage on schema app_private to authenticated;
 grant execute on function app_private.has_role(text) to authenticated;
 alter table public.owner_records enable row level security;
 grant select,update on public.owner_records to authenticated;
 create policy privileged on public.owner_records for all to authenticated using(app_private.has_role('owner')) with check(app_private.has_role('owner'));
 ${sql}
 ${sql}
 `);
 const check=async (who,level,sid,allowed,driver=false)=>{
   await db.exec(`reset role;set role authenticated;set fixture.actor='${id(who)}';set fixture.claims='${JSON.stringify({aal:level,session_id:id(sid)})}'`);
   const result=await db.query("select app_private.has_role('owner') as owner,app_private.has_role('delivery') as driver,(select count(*)::int from owner_records) as count");
   assert.deepEqual(result.rows[0],{owner:allowed,driver,count:Number(allowed)});
   assert.equal((await db.query('update owner_records set id=id returning id')).rows.length,Number(allowed));
   await db.exec('reset role');
 };
 await check(1,'aal1',10,true);
 await db.exec(`insert into auth.mfa_factors values('${id(1)}','unverified')`);
 await check(1,'aal1',10,true);
 await db.exec("update auth.mfa_factors set status='verified'");
 await check(1,'aal1',10,false);
 await check(1,'aal1',11,false);
 await check(1,'aal2',11,true);
 await check(1,'aal2',12,false);
 await check(1,'aal2',13,false);
 await check(1,'aal2',14,false);
 await check(2,'aal2',13,false);
 await check(3,'aal1',10,false,true);
 await db.exec("delete from auth.sessions");
 await check(1,'aal2',11,false);
 assert.equal((await db.query("select has_function_privilege('anon','app_private.has_role(text)','EXECUTE') as access")).rows[0].access,false);
 console.log('PASS unenrolled owner, pending setup, protected owner reads/writes, verified, expired, unrelated and revoked sessions, delivery unchanged, grants preserved');
}finally{await db.close()}
