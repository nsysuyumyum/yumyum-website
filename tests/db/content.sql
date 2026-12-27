-- Run after seed.sql in the local test database.
begin;
create function pg_temp.expect_denied(section text) returns void language plpgsql as $$
begin
  perform public.club_content(section,0,'{}');
  raise exception 'unexpected write to %',section;
exception when insufficient_privilege then return;
end $$;
select public.test_set_user(100);
set local role authenticated;
select pg_temp.expect_denied('brand');
select public.test_set_user(1);
do $$
declare r jsonb;
begin
  r:=public.club_content('brand',0,'{"email":"A"}');
  if not (r->>'ok')::boolean then raise exception 'publish'; end if;
  if public.club_content('brand',0,'{"email":"stale"}')->>'code' is distinct from 'conflict' then raise exception 'stale update'; end if;
  perform public.club_content('brand',1,'{"email":"B"}');
  r:=public.club_content('brand');
  if r#>>'{versions,1,body,email}' is distinct from 'A' then raise exception 'history';end if;
  perform public.club_content('brand',2,r#>'{versions,1,body}');
  if (select value#>>'{body,email}' from public.settings where key='cms_brand') is distinct from 'A' then raise exception 'restore';end if;
  perform public.club_content('bank',0,'{"bank":"000","account":"00000000","name":"測試用"}');
  perform public.club_content('mail',0,'{"sender":"社團"}');
  perform pg_temp.expect_denied('privacy');
  update public.settings set value='{}' where key='cms_bank';
  if found then raise exception 'raw update not allowed';end if;
end $$;
select pg_temp.expect_denied('member'),pg_temp.expect_denied('signup'),pg_temp.expect_denied('unknown'),pg_temp.expect_denied('home'),pg_temp.expect_denied('nav'),pg_temp.expect_denied('login');
reset role;
update club_private.staff_access set scope='content' where user_id=auth.uid();
set local role authenticated;
select public.club_content('faq',0,'{"items":[{"q":"Q","a":"A"}]}');
select pg_temp.expect_denied('bank'),pg_temp.expect_denied('signup'),pg_temp.expect_denied('mail');
reset role;
update club_private.staff_access set scope='operations' where user_id=auth.uid();
set local role authenticated;
select pg_temp.expect_denied('signup'),pg_temp.expect_denied('member');
select pg_temp.expect_denied('brand'),pg_temp.expect_denied('privacy');
select public.test_set_user(2);
select pg_temp.expect_denied('member');
do $$
begin
  perform public.club_content('bank');
  raise exception 'ordinary user read versions';
exception when insufficient_privilege then return;
end $$;
reset role;
set local role anon;
do $$ begin
  if exists(select from public.settings where key='cms_mail') then raise exception 'mail template exposure';end if;
  if (select value->>'revision' from public.settings where key='cms_brand') is distinct from '3' then raise exception 'public read';end if;
end $$;
rollback;
