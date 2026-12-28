// PGlite integration: real PostgreSQL RLS and RPCs with representative Storage metadata.
// Storage API itself is not connected. The operation helper fixture mirrors the live helper.
import {PGlite} from '@electric-sql/pglite';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const db=new PGlite();
const id=i=>'00000000-0000-4000-8000-'+String(i).padStart(12,'0');
const run=sql=>db.exec(sql),q=async(sql,args=[])=>(await db.query(sql,args)).rows;
await run(`
 create role anon;create role authenticated;create schema auth;create schema app_private;create schema storage;
 create table auth.users(id uuid primary key);
 create table public.user_roles(user_id uuid primary key,role text);
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 create function app_private.has_role(wanted text) returns boolean language sql stable security definer set search_path='' as
 $$select exists(select 1 from public.user_roles where user_id=auth.uid() and role=wanted)$$;
 grant usage on schema auth,app_private,storage to anon,authenticated;
 create table storage.buckets(id text primary key,name text not null,public boolean,file_size_limit bigint,allowed_mime_types text[]);
 create table storage.objects(bucket_id text references storage.buckets(id),name text,metadata jsonb,primary key(bucket_id,name));
 alter table storage.objects enable row level security;
 grant select,insert,update,delete on storage.objects to authenticated;
 grant select on storage.objects to anon;
 create function storage.operation() returns text language sql stable as $$select current_setting('storage.operation',true)$$;
 create function storage.allow_any_operation(expected_operations text[]) returns boolean language sql stable as $$select replace(storage.operation(),'storage.','')=any(expected_operations)$$;
 insert into auth.users values('${id(1)}'),('${id(2)}'),('${id(3)}');
 insert into user_roles values('${id(1)}','owner'),('${id(3)}','delivery');
`);
const migrationDir=new URL('../supabase/migrations/',import.meta.url);
await run(fs.readFileSync(new URL(fs.readdirSync(migrationDir).find(n=>n.endsWith('business_documents_and_fssai.sql')),migrationDir),'utf8'));
const who=async(i,op='object.get_authenticated')=>run("reset role;set role "+(i?"authenticated":"anon")+";set request.jwt.claim.sub='"+(i?id(i):"")+"';set storage.operation='"+op+"'");
const today=(await q("select (now() at time zone 'Asia/Kolkata')::date::text d"))[0].d;
const shift=(day,n)=>new Date(Date.parse(day+"T00:00:00Z")+n*86400000).toISOString().slice(0,10);
const from=shift(today,-15),until=shift(today,60),oldDate=shift(today,-1),future=shift(today,1);
const original=i=>"private/"+id(i)+".pdf";
const copy=(i,j,ext="png")=>"certificate-copy/"+id(i)+"/"+id(j)+"."+ext;
const upload=(path,mime="application/pdf",size=200)=>q("insert into storage.objects values('business-documents',$1,$2)",[path,JSON.stringify({size,mimetype:mime})]);
const register=(i,kind="fssai",supersedes=null,issued=from,expires=until,reference="12345678901234",title="Test certificate",extension="pdf")=>
 q("select register_business_document($1,$2,$3,$4,$5,$6,'Private test note',$7,$8) as id",[id(i),kind,title,reference,issued,expires,extension,supersedes]);
const archive=i=>q("select archive_business_document($1)",[id(i)]);
const publish=(i,show,path,revision)=>q("select set_fssai_publication($1,$2,$3,$4) rev",[i?id(i):null,show,path,revision]);
const revision=async()=>(await q("select revision from fssai_publication where id=1"))[0].revision;
const objects=()=>q("select name from storage.objects order by name");
const view=()=>q("select * from fssai_publication");
const docs=()=>q("select * from business_documents order by id");
const bucket=(await q("select * from storage.buckets"))[0];
assert.equal(bucket.public,false);assert.equal(Number(bucket.file_size_limit),10485760);
await who(0);assert.equal((await view()).length,0);
await assert.rejects(docs(),/permission denied/);
await assert.rejects(register(10),/permission denied/);
assert.equal((await objects()).length,0);
for(const user of [2,3]){
 await who(user);assert.equal((await docs()).length,0);assert.equal((await view()).length,0);
 await assert.rejects(upload(original(10)),/row-level security/);
 await assert.rejects(register(10),/Owner access/);
 await assert.rejects(publish(10,true,null,id(999)),/Owner access/);
 await assert.rejects(archive(10),/Owner access/);
 assert.equal((await q("select * from business_document_events")).length,0);
}
await who(1);const rev0=await revision();
await assert.rejects(register(10),/Uploaded file/);
await assert.rejects(upload("unscoped.pdf"),/row-level security/);
await upload(original(10),"image/png");
await assert.rejects(register(10),/Uploaded file/);
await run("reset role;update storage.objects set metadata='{\"size\":200,\"mimetype\":\"application/pdf\"}' where name='"+original(10)+"'");
await who(1);
await assert.rejects(register(10,"fssai",null,from,until,"123"),/Check the document/);
await register(10);await register(10);
await assert.rejects(register(10,"fssai",null,from,until,"12345678901234","Modified"),/already used/);
assert.equal((await docs()).length,1);assert.equal((await q("select * from business_document_events")).length,1);
await assert.rejects(run("update business_documents set title='mutated'"),/permission denied/);
assert.equal((await q("update storage.objects set metadata='{}' returning name")).length,0);
assert.equal((await q("delete from storage.objects returning name")).length,0);
await upload(original(11));await register(11,"tax",null,null,null,"PRIVATE","Private tax file");
assert.equal((await docs()).length,2);
await assert.rejects(publish(11,true,null,rev0),/active FSSAI/);
await assert.rejects(publish(10,true,original(10),rev0),/separate reviewed public copy/);
await assert.rejects(publish(10,true,copy(11,20),rev0),/separate reviewed public copy/);
await assert.rejects(publish(10,true,copy(10,20),rev0),/copy not found/);
const rev1=(await publish(10,true,null,rev0))[0].rev;
await assert.rejects(publish(10,true,null,rev0),/changed elsewhere/);
for(const user of [0,2,3]){
 await who(user);const publicRows=await view();assert.equal(publicRows.length,1);
 assert.equal(publicRows[0].license_number,"12345678901234");assert.equal(publicRows[0].copy_path,null);
 assert.equal("notes" in publicRows[0],false);assert.equal("object_path" in publicRows[0],false);assert.equal((await objects()).length,0);
 if(user)assert.equal((await docs()).length,0);
}
await who(1);const image=copy(10,20);
await upload(image,"image/png");await upload(copy(10,21),"image/png");await upload(copy(10,22),"application/pdf");
await assert.rejects(publish(10,true,copy(10,22),rev1),/copy not found or invalid/);
const rev2=(await publish(10,true,image,rev1))[0].rev;
for(const user of [0,2,3]){
 await who(user,'object.get_authenticated');assert.deepEqual((await objects()).map(x=>x.name),[image]);
 await who(user,'object.get_authenticated_info');assert.deepEqual((await objects()).map(x=>x.name),[image]);
 await who(user,'object.list');assert.equal((await objects()).length,0);
 await who(user,'object.sign');assert.equal((await objects()).length,0);
}
await who(1);await publish(null,false,null,rev2);
await who(0);assert.equal((await view()).length,0);assert.equal((await objects()).length,0);
await who(1);await publish(10,true,image,await revision());
await upload(original(12));await register(12,"fssai",id(10),from,until,"12345678901234","Renewed certificate");
assert.equal((await docs()).find(d=>d.id===id(10)).archived_at!==null,true);
assert.equal((await docs()).find(d=>d.id===id(12)).supersedes_id,id(10));
assert.equal((await view())[0].visible,false);assert.ok((await objects()).some(o=>o.name===original(10)));
await upload(original(13));await assert.rejects(register(13,"fssai",id(10)),/no longer active/);
await who(2);assert.equal((await view()).length,0);assert.equal((await objects()).length,0);
await who(1);await assert.rejects(publish(10,true,null,await revision()),/active FSSAI/);
await upload(original(14));await register(14,"fssai",null,from,oldDate);
await assert.rejects(publish(14,true,null,await revision()),/active FSSAI/);
await upload(original(15));await register(15,"fssai",null,future,until);
await assert.rejects(publish(15,true,null,await revision()),/active FSSAI/);
await upload(original(16));await register(16,"fssai",null,null,null);
await assert.rejects(publish(16,true,null,await revision()),/active FSSAI/);
await upload(copy(12,30),"image/png");await publish(12,true,copy(12,30),await revision());
await who(0);assert.equal((await view()).length,1);assert.equal((await objects()).length,1);
// Simulate a certificate whose recorded expiry is now past; verify the RLS filters independently of the UI.
await run("reset role;update fssai_publication set expires_on='"+oldDate+"' where id=1");
await who(0);assert.equal((await view()).length,0);assert.equal((await objects()).length,0);
await who(2);assert.equal((await view()).length,0);assert.equal((await objects()).length,0);
await who(1);await archive(12);await archive(12);assert.equal((await view())[0].visible,false);
assert.ok((await objects()).some(o=>o.name===copy(12,30)));
assert.equal((await q("select * from business_document_events where document_id=$1 and action='archived'",[id(12)])).length,1);
console.log("PASS private storage and metadata RLS, owner-only RPCs, immutable originals, MIME checks, explicit publication/hide, current-date gates, download-only public copy, no signing/listing, stale revision, idempotent registration, archive and renewal history");
await db.close();
