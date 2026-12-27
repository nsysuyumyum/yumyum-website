-- 在 tests/db/seed.sql 建立的本機測試資料庫單獨執行。兩輪依序報名，不測並行。
begin;
set local role authenticated;
do $$
begin
  for pass in 1..2 loop
    for i in 1..500 loop
      perform public.test_set_user(i);
      perform public.register_session('race1', gen_random_uuid());
    end loop;
  end loop;
end $$;
reset role;
do $$
declare seats int; people int;
begin
  select count(*), count(distinct user_id) into seats, people
  from public.registrations where session_id='race1' and status <> 'cancelled';
  if seats <> 24 or people <> 24 then
    raise exception '有效報名 % 筆，不同使用者 % 人，預期各 24', seats, people;
  end if;
end $$;
select count(*) as seats, count(distinct user_id) as people
from public.registrations where session_id='race1' and status <> 'cancelled';
rollback;
