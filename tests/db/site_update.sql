-- 功能測試：每一項不符合預期就會中斷並顯示錯誤
\set ON_ERROR_STOP on
create or replace function pg_temp.as_user(n int) returns void language sql as $$ select public.test_set_user(n) $$;
create or replace function pg_temp.check(ok boolean, label text) returns text language plpgsql as $$
begin if ok is not true then raise exception '❌ %', label; end if; return '✅ ' || label; end $$;

begin;
update classes set member_pays=true, single_pays=false, general_pays=false where id='race';
select pg_temp.check(fee_for(c,'member')=300 and fee_for(c,'single')=0 and fee_for(c,'general')=0,'payer flags') from classes c where id='race';
do $$ begin
  update classes set fee=-1 where id='race';
  raise exception 'negative fee allowed';
exception when check_violation then null;
end $$;
insert into albums(id,title,members_only,class_id) values ('private','Example',true,'race'),('open','Public',false,null);
insert into registrations(class_id,session_id,user_id,kind,status)
select 'race','race1',id,'guest','confirmed' from profiles where email='u100@t';
select pg_temp.as_user(1);
set role authenticated;
select pg_temp.check(staff_scope()='both' and exists(select from albums where id='private'),'staff');
select pg_temp.as_user(2);
select pg_temp.check(not exists(select from albums where id='private'),'unregistered member');
select pg_temp.as_user(100);
select pg_temp.check(exists(select from albums where id='private'),'confirmed nonmember');
reset role;
set request.jwt.claim.sub='';
set role anon;
select pg_temp.check(exists(select from albums where id='open') and not exists(select from albums where id='private'),'visitor');
rollback;
