// Run from the repository root with @electric-sql/pglite installed. Uses an isolated in-memory database.
const fs=require('fs'),assert=require("node:assert/strict"),{PGlite}=require('@electric-sql/pglite');
(async()=>{
const db=new PGlite();
await db.exec("create role anon;create role authenticated;create schema auth; create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz); create function auth.uid() returns uuid language sql as $$ select null::uuid $$; create function auth.jwt() returns jsonb language sql as $$ select '{}'::jsonb $$;");
await db.exec(fs.readFileSync('supabase/schema.sql','utf8').replace('create extension if not exists pgcrypto;',''));
await db.exec(fs.readFileSync('supabase/gmail.sql','utf8'));
console.log('schema OK');
await db.exec(fs.readFileSync('supabase/gmail.sql','utf8'));
const claim=async(results=true)=>(await db.query("select public.club_mail_worker((select secret from club_private.mail_key),'claim',null,$1) as j",[results])).rows[0].j;
const staff=crypto.randomUUID(),round=crypto.randomUUID();
await db.exec(`insert into auth.users values ('${staff}','staff@example.org',now());
insert into profiles(id,role) values ('${staff}','staff');
insert into club_private.staff_access(user_id,scope) values ('${staff}','operations');
create or replace function auth.uid() returns uuid language sql as $$ select '${staff}'::uuid $$;
create or replace function auth.jwt() returns jsonb language sql as $$ select '{"aal":"aal2"}'::jsonb $$;
insert into application_rounds(id,semester,open_at,close_at,semester_fee,fee_due) values ('${round}','spring',now(),now(),2000,current_date+5);
insert into classes(id,title) values ('c','cake');
insert into sessions(id,class_id,date,capacity) values ('s','c',current_date+5,20);`);
for(let i=1;i<=4;i++){
  const uid=crypto.randomUUID(),sid="B12345678"+i;
  await db.exec(`insert into auth.users values ('${uid}','user${i}@example.org',now());
    insert into profiles(id,sid) values ('${uid}','${sid}');
    insert into applications(round_id,user_id,sid) values ('${round}','${uid}','${sid}');
    insert into application_decisions(round_id,sid,decision) values ('${round}','${sid}','${i===1?"member":"single"}');
    insert into registrations(class_id,session_id,user_id,kind,status,fee,created_at)
    values ('c','s','${uid}','guest','held',${i===4?0:300},now()-interval '${[0,17,19,25,19][i]} hours');`);
}
assert.equal((await claim()).to,"user2@example.org");
assert.equal(await claim(),null);
await db.exec("update registrations set created_at=now()-interval '18 hours' where user_id=(select id from profiles where sid='B123456781')");
assert.equal((await claim()).to,"user1@example.org");
assert.equal(await claim(),null);
await db.exec(`select staff_publish_results('${round}')`);
assert.equal(await claim(false),null);
assert.equal((await claim()).to,"user1@example.org");
assert.equal(await claim(),null);
const send=async i=>(await db.query("select staff_queue_offer($1,$2) as j",[round,"B12345678"+i])).rows[0].j.ok;
assert.equal(await send(1),false);
assert.equal(await send(2),false);
await db.exec(`select staff_set_decision('${round}','B123456782','member');`);
assert.equal(await claim(),null);
assert.equal(await send(2),true);
assert.equal(await send(2),false);
const offer=await claim();
assert.equal(offer.offer,true);
assert.equal(offer.to,"user2@example.org");
await db.exec(`select staff_set_decision('${round}','B123456783','member');`);
assert.equal(await send(3),true);
await db.exec(`update profiles set fee_status='reviewing' where sid='B123456783';`);
assert.equal(await claim(),null);
await db.exec(`update profiles set fee_status='paid' where sid in ('B123456781','B123456782','B123456783');
select staff_finalize_round('${round}');`);
const single=await claim();
assert.equal(single.to,"user4@example.org");
assert.equal(single.result,"single");
assert.equal(await claim(),null);
console.log("Batch and reminders OK");
await db.close();
})().catch(e=>{console.log(e.message,e.where,e.detail,e.query?.slice(e.position-60,+e.position+50));process.exitCode=1})
