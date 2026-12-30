-- 測試資料：1 幹部、30 學期社員、60 單堂社員、409 非社員
insert into auth.users (email) select 'u' || g || '@t' from generate_series(1, 500) g;
insert into public.profiles (id, email, name, sid, dept, role)
select id, email, '測試' || substr(email, 2, strpos(email, '@') - 2), 'B' || lpad(substr(email, 2, strpos(email, '@') - 2), 9, '0'), '資管116',
  case when email = 'u1@t' then 'staff'
       when substr(email, 2, strpos(email, '@') - 2)::int between 2 and 31 then 'member'
       when substr(email, 2, strpos(email, '@') - 2)::int between 32 and 91 then 'single'
       else 'general' end
from auth.users;

-- 搶名額測試：活動（沒有保證名額）一個場次 24 位，所有身分都已開放
insert into public.classes (id, type, title, signup, member_open, single_open, public_open, fee)
values ('race', 'event', '搶名額測試', true, now() - interval '3 hour', now() - interval '2 hour', now() - interval '1 hour', 300);
insert into public.sessions (id, class_id, date, capacity) values ('race1', 'race', current_date + 7, 24);

-- 社課：學期社員保證名額，單堂社員明天才開放、非社員後天
insert into public.classes (id, type, title, member_open, single_open, public_open, fee)
values ('cls', 'class', '社課測試', now() - interval '1 hour', now() + interval '1 day', now() + interval '2 day', 300);
insert into public.sessions (id, class_id, date, capacity) values ('cls1', 'cls', current_date + 7, 24), ('cls2', 'cls', current_date + 8, 24);

-- 社員限定活動
insert into public.classes (id, type, title, signup, members_only, member_open, single_open, fee)
values ('vip', 'event', '社員限定', true, true, now() - interval '2 hour', now() - interval '1 hour', 150);
insert into public.sessions (id, class_id, date, capacity) values ('vip1', 'vip', current_date + 9, 2);

-- 場次截止測試
insert into public.classes (id, type, title, mode, member_open, single_open, public_open, fee)
values ('lot', 'event', '時段測試', 'first', now() - interval '3 hour', now() - interval '2 hour', now() - interval '1 hour', 300);
update public.classes set signup = true where id = 'lot';
insert into public.sessions (id, class_id, date, capacity) values ('lot1', 'lot', current_date + 10, 10);

-- 測試用：切換登入的使用者（只存在本機測試資料庫）
create function public.test_set_user(n int) returns void language sql security definer set search_path = public, auth as $$
  select set_config('request.jwt.claim.sub', (select id::text from auth.users where email = 'u' || n || '@t'), false) $$;
grant execute on function public.test_set_user(int) to authenticated;

-- 保留名額 24 小時：名額 1 位的活動、可讓同一人重新報名的活動、已經上過的場次
insert into public.classes (id, type, title, signup, member_open, single_open, public_open, fee)
values ('hold', 'event', '保留逾期測試', true, now() - interval '3 hour', now() - interval '2 hour', now() - interval '1 hour', 300),
       ('hold2', 'event', '逾期後重新報名', true, now() - interval '3 hour', now() - interval '2 hour', now() - interval '1 hour', 300),
       ('past', 'event', '場次已過', true, now() - interval '3 hour', now() - interval '2 hour', now() - interval '1 hour', 300);
insert into public.sessions (id, class_id, date, capacity) values ('hold1', 'hold', current_date + 5, 1), ('hold2s', 'hold2', current_date + 5, 5),
  ('past1', 'past', current_date - 1, 5), ('past2', 'past', current_date + 3, 5);

-- 費用：只有一個 fee；學期社員預設免費，member_pays 勾選才收同樣金額
insert into public.classes (id, type, title, member_open, single_open, public_open, fee, member_pays)
values ('paid', 'class', '學期社員也收費', now() - interval '3 hour', now() - interval '2 hour', now() - interval '1 hour', 200, true);
insert into public.sessions (id, class_id, date, capacity) values ('paid1', 'paid', current_date + 6, 10);

insert into club_private.staff_access(user_id, scope) select id,'both' from public.profiles where role='staff';
