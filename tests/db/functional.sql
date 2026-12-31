-- 功能測試：每一項不符合預期就會中斷並顯示錯誤
\set ON_ERROR_STOP on
create or replace function pg_temp.as_user(n int) returns void language sql as $$ select public.test_set_user(n) $$;
create or replace function pg_temp.check(ok boolean, label text) returns text language plpgsql as $$
begin if ok is not true then raise exception '❌ %', label; end if; return '✅ ' || label; end $$;

-- 獨立回復測試資料，避免占用後續報名測試的名額。
begin;
update sessions set capacity=1 where id='cls1';
insert into registrations(class_id,session_id,kind,status,name,sid) values ('cls','cls1','reserved','confirmed','測試','B999999999');
do $$
begin
  begin
    insert into registrations(class_id,session_id,kind,status,name) values ('cls','cls1','reserved','confirmed','測試二');
    raise exception 'manual overbooking';
  exception when check_violation then null; end;
  begin
    update sessions set capacity=0 where id='cls1';
    raise exception 'capacity below occupancy';
  exception when check_violation then null; end;
  begin
    insert into registrations(class_id,session_id,kind,status,name,sid) values ('cls','cls2','reserved','confirmed','重複','b999999999');
    raise exception 'duplicate across sessions';
  exception when unique_violation then null; end;
  begin
    insert into application_rounds(semester,open_at,close_at) values ('測試',now(),now()-interval '1 day');
    raise exception 'reversed round';
  exception when check_violation then null; end;
  begin
    update profiles set dept='　 ' where email='u1@t';
    raise exception 'blank dept';
  exception when check_violation then null; end;
end $$;
select pg_temp.check((select count(*)=1 from registrations where class_id='cls'),'手動加人、縮減名額與跨場次重複檢查');
rollback;

begin;
update auth.users set email='verified@t',email_confirmed_at=now() where email='u101@t';
select pg_temp.check(exists(select from profiles where email='verified@t'),'驗證後自動同步登入信箱');
insert into public.news(type,title) values('event','活動分類測試');
select pg_temp.check(exists(select from public.news where type='event'),'可儲存活動公告');
rollback;
update club_private.staff_access set appointing_account=true where user_id=(select id from public.profiles where email='u1@t');
select pg_temp.as_user(1);
set role authenticated;
select pg_temp.check(public.club_staff_directory() is not null,'社團帳號可讀取幹部職務');
select pg_temp.check(public.club_set_staff(auth.uid(),'staff','both','general','')->>'code'='forbidden','社團帳號不能自行卸任');
select pg_temp.check(public.club_set_staff(id,'general',null,'both','編輯')->>'ok'='true','社團帳號可任命') from profiles where email='u100@t';
select pg_temp.check(public.club_set_staff(id,'general',null,'both','')->>'code'='stale','舊名單不能覆寫異動') from profiles where email='u100@t';
select pg_temp.check(public.club_set_staff(id,'staff','both','both','社團')->>'ok'='true','社團帳號可調整職務') from profiles where email='u100@t';
select pg_temp.as_user(100);
do $$ begin
  begin
    update public.profiles set staff_title='blocked' where id=auth.uid();
    raise exception '其他幹部不可自行修改職稱';
  exception when insufficient_privilege then null; end;
  begin
    update public.profiles set staff_title='blocked' where email='u1@t';
    raise exception '其他幹部不可修改社團職稱';
  exception when insufficient_privilege then null; end;
  begin
    update public.profiles set email='blocked@t' where email='u101@t';
    raise exception '幹部不可修改社員的 Google 信箱';
  exception when insufficient_privilege then null; end;
end $$;
select pg_temp.check((select staff_title='社團' from profiles where id=auth.uid()),'僅社團帳號可透過任免功能變更職稱');
select pg_temp.check(public.is_staff() and public.club_staff_directory() is null,'兼任者職稱為社團也沒有任免權');
select pg_temp.check(public.club_set_staff(id,'general',null,'both','')->>'code'='forbidden','其他幹部不得任命') from profiles where email='u101@t';
select pg_temp.as_user(1);
select pg_temp.check(public.club_set_staff(id,'staff','both','general','')->>'ok'='true','社團帳號可卸任') from profiles where email='u100@t';
reset role;
select pg_temp.check(exists(select from public.profiles where email='u100@t' and role='general' and staff_title is null)
  and (select count(*) from club_private.staff_access)=1,'卸任同步清除幹部權限及職稱');
select pg_temp.as_user(100);
set role authenticated;
select pg_temp.check(public.staff_scope()='none' and not public.is_staff() and not public.can_edit_content(), '卸任後不可管理');
select pg_temp.check((select count(*) from profiles)=1, '一般帳號只讀自己的會員資料');
do $$ begin
  begin
    insert into public.news(title) values ('權限測試');
    raise exception '卸任帳號不應發布公告';
  exception when insufficient_privilege then null; end;
  begin
    perform 1 from club_private.audit_log;
    raise exception '網站不應讀取稽核資料';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
select pg_temp.as_user(1);
set role authenticated;
select pg_temp.check(public.can_edit_content() and public.is_staff() and (select count(*) from profiles)>1, '幹部可管理內容與會員');
insert into public.news(id,title) values ('test-content','幹部');
reset role;
select pg_temp.check(exists(select from club_private.audit_log where target='test-content' and entity='news' and actor=auth.uid()), '公告編輯有操作者紀錄');
delete from public.news where id='test-content';
update club_private.staff_access set scope='both';
select pg_temp.check(exists(select from club_private.audit_log where entity='staff_access' and action='UPDATE'), '職務異動有紀錄');

insert into public.settings values ('about','{}'),('private-test','{}');
insert into public.albums(id, members_only) values ('public-test',false);
insert into public.albums(id,class_id,photos) values ('private-test','race','[{"src":"private:00000000-0000-0000-0000-000000000000.jpg"}]');
insert into storage.objects(bucket_id,name) values ('club-albums','00000000-0000-0000-0000-000000000000.jpg'),('club-albums','unused.jpg');
select pg_temp.check(exists(select from storage.buckets where id='club-albums' and not public),'社員圖片使用私有儲存空間');
select pg_temp.as_user(100);
set role anon;
select pg_temp.check((select count(*) from settings)=1 and exists(select from settings where key='about'),'訪客只讀公開介紹');
select pg_temp.check((select count(*) from albums)=1 and exists(select from albums where id='public-test'),'訪客只讀公開相簿');
reset role;
set role authenticated;
select pg_temp.check(not exists(select from albums where members_only) and not exists(select from storage.objects),'非社員無法讀取社員相簿及物件');
reset role;
insert into registrations(class_id,session_id,user_id,kind,status)
select 'race','race1',id,'member','confirmed' from profiles where email='u2@t';
select pg_temp.as_user(2);
set role authenticated;
select pg_temp.check(exists(select from albums where id='private-test') and (select count(*) from storage.objects)=1,'學期社員只讀相簿內的私有物件');
reset role;
select pg_temp.as_user(32);
set role authenticated;
select pg_temp.check(not exists(select from storage.objects),'未參與的單堂社員不能讀取相簿圖片');
reset role;
update registrations set status='cancelled' where class_id='race' and user_id=(select id from profiles where email='u2@t');
delete from registrations where class_id='race' and user_id=(select id from profiles where email='u2@t');
delete from albums where id in ('public-test','private-test');
set role authenticated;
select pg_temp.check(not exists(select from storage.objects),'移除相簿後不能再取得圖片');
reset role;
delete from storage.objects;
delete from settings where key in ('about','private-test');

-- 1. 防重送：同一個請求編號送兩次只寫一筆
select pg_temp.as_user(2);
set role authenticated;
select public.register_session('cls1', '11111111-1111-1111-1111-111111111111') ->> 'code' as first_try;
select public.register_session('cls1', '11111111-1111-1111-1111-111111111111') ->> 'code' as retry;
reset role;
select pg_temp.check((select count(*) from registrations where request_id = '11111111-1111-1111-1111-111111111111') = 1, '同一請求重送只寫一筆');

-- 1b. 幹部不報名、不佔名額：報名、候補都會被擋下
select pg_temp.as_user(1); set role authenticated;
do $$
begin
  begin
    update public.profiles set role = 'general' where id = auth.uid();
    raise exception '幹部不應自行卸任';
  exception when raise_exception then
    if sqlerrm <> '請由社團帳號使用幹部任免功能' then raise; end if;
  end;
  begin
    update public.profiles set role = 'staff' where email = 'u2@t';
    raise exception '幹部不應指派新幹部';
  exception when raise_exception then
    if sqlerrm <> '請由社團帳號使用幹部任免功能' then raise; end if;
  end;
end $$;
select pg_temp.check(public.register_session('cls1', gen_random_uuid()) ->> 'code' = 'staff_no_signup', '幹部不能報名社課');
select pg_temp.check(public.register_session('race1', gen_random_uuid()) ->> 'code' = 'staff_no_signup', '幹部不能報名活動');
select pg_temp.check(public.join_waitlist('vip1') ->> 'code' = 'staff_no_signup', '幹部不能候補');
reset role;
select pg_temp.check((select count(*) from registrations r join profiles p on p.id = r.user_id where p.role = 'staff') = 0, '幹部不會算進名額');

-- 1c. 沒有報名截止、保留名額 24 小時：逾期自動取消並釋出名額，要重新報名
select pg_temp.as_user(300); set role authenticated;
select pg_temp.check(public.register_session('hold1', gen_random_uuid()) ->> 'code' = 'registered', '保留名額（名額 1 位）');
select pg_temp.as_user(301);
select pg_temp.check(public.register_session('hold1', gen_random_uuid()) ->> 'code' = 'full', '名額被保留時額滿');
reset role;
update registrations set created_at = now() - interval '25 hour' where session_id = 'hold1' and sid = 'B000000300';
select pg_temp.check((select taken from public.seat_counts('hold') where session_id = 'hold1') = 0, '保留超過 24 小時不再佔名額');
select pg_temp.as_user(301); set role authenticated;
select pg_temp.check(public.register_session('hold1', gen_random_uuid()) ->> 'code' = 'registered', '逾期的名額釋出給下一個人');
select pg_temp.as_user(300);
select pg_temp.check(public.complete_registration((select id from registrations where session_id = 'hold1' and sid = 'B000000300'), '', '12345') ->> 'code' = 'expired', '逾期後不能再完成報名');
reset role;
select pg_temp.check((select status || '/' || cancel_reason from registrations where session_id = 'hold1' and sid = 'B000000300') = 'cancelled/expired', '逾期的報名標成自動取消');
select pg_temp.as_user(302); set role authenticated;
select pg_temp.check(public.register_session('hold2s', gen_random_uuid()) ->> 'code' = 'registered', '保留名額');
reset role;
update registrations set created_at = now() - interval '25 hour' where session_id = 'hold2s' and sid = 'B000000302';
select pg_temp.as_user(302); set role authenticated;
select pg_temp.check(public.register_session('hold2s', gen_random_uuid()) ->> 'code' = 'registered', '逾期後同一人可以重新報名');
select pg_temp.check(public.register_session('past1', gen_random_uuid()) ->> 'code' = 'session_over', '已經上過的場次不能報');
select pg_temp.check(public.register_session('past2', gen_random_uuid()) ->> 'code' = 'registered', '沒有報名截止：還沒上的場次都能報');
reset role;

-- 1d. 費用只有一個；學期社員預設免費，勾 member_pays 才收同樣金額
select pg_temp.check(public.fee_for((select c from classes c where id = 'cls'), 'single') = 300 and public.fee_for((select c from classes c where id = 'cls'), 'general') = 300, '單堂社員、非社員同一個費用');
select pg_temp.check(public.fee_for((select c from classes c where id = 'cls'), 'member') = 0, '學期社員預設免費');
select pg_temp.as_user(5); set role authenticated;
select pg_temp.check((public.register_session('paid1', gen_random_uuid()) ->> 'fee')::int = 200, '勾學期社員收費：學期社員付同樣金額');
reset role;
select pg_temp.as_user(5); set role authenticated;
select pg_temp.check(public.complete_registration((select id from registrations where session_id = 'paid1' and sid = 'B000000005'), '', '') ->> 'code' = 'last5_required', '收費的學期社員要填末五碼');
select pg_temp.check(public.complete_registration((select id from registrations where session_id = 'paid1' and sid = 'B000000005'), '', '24680') ->> 'code' = 'transfer_at_required', '收費的學期社員要填匯款時間');
select pg_temp.check(public.complete_registration((select id from registrations where session_id = 'paid1' and sid = 'B000000005'), '', '24680', to_char(now() at time zone 'Asia/Taipei', 'YYYY-MM-DD HH24:MI')) ->> 'status' = 'reviewing', '收費的學期社員送出後待對帳');
reset role;

-- 2. 同一人同一堂課不能報兩次（換場次也不行）
select pg_temp.as_user(2); set role authenticated;
select pg_temp.check(public.register_session('cls2', gen_random_uuid()) ->> 'code' = 'already_registered', '同一堂課不能重複報名');
reset role;

-- 3. 兩步報名：選場次先保留名額；學期社員填共同參與人送出就成功
select pg_temp.check((select status from registrations where request_id = '11111111-1111-1111-1111-111111111111') = 'held', '選場次送出先保留名額');
select pg_temp.as_user(2); set role authenticated;
select pg_temp.check(public.complete_registration((select id from registrations where request_id = '11111111-1111-1111-1111-111111111111'), '測試3', '') ->> 'status' = 'confirmed', '學期社員填共同參與人送出就報名成功');
select pg_temp.as_user(3);
select pg_temp.check(public.complete_registration((select id from registrations where request_id = '11111111-1111-1111-1111-111111111111'), '', '') ->> 'code' = 'not_found', '不能完成別人的報名');
reset role;
select pg_temp.check((select friends from registrations where request_id = '11111111-1111-1111-1111-111111111111') = '測試3', '共同參與人有存下來');

-- 4. 依身分順序：單堂社員、非社員還沒到時間
select pg_temp.as_user(40); set role authenticated;
select pg_temp.check(public.register_session('cls1', gen_random_uuid()) ->> 'code' = 'not_open', '單堂社員還沒開放');
select pg_temp.as_user(200);
select pg_temp.check(public.register_session('cls1', gen_random_uuid()) ->> 'code' = 'not_open', '非社員還沒開放');
reset role;

-- 5. 舊活動開放非社員，仍受容量限制
select pg_temp.as_user(200); set role authenticated;
begin;
select pg_temp.check(public.register_session('vip1', gen_random_uuid()) ->> 'ok' = 'true', '非社員可於公開時段報名舊活動');
rollback;
select pg_temp.as_user(3);
select pg_temp.check(public.register_session('vip1', gen_random_uuid()) ->> 'ok' = 'true', '學期社員報名活動');
select pg_temp.as_user(4);
select public.register_session('vip1', gen_random_uuid());
select pg_temp.as_user(40);
select pg_temp.check(public.register_session('vip1', gen_random_uuid()) ->> 'code' = 'full', '活動額滿');

-- 6. 候補：額滿可以候補；幹部釋出名額後手動遞補
select pg_temp.check(public.join_waitlist('vip1') ->> 'code' = 'waiting', '額滿後加入候補');
select pg_temp.check(public.join_waitlist('vip1') ->> 'code' = 'already_waiting', '不能重複候補');
select pg_temp.check(public.register_session('vip2',gen_random_uuid())->>'code'='already_waiting','已候補不能跨場報名');
select pg_temp.check(public.staff_promote_waitlist('vip1',(select id from public.waitlist where session_id='vip1' and status='waiting' limit 1)) ->> 'code' = 'forbidden', '非幹部不能遞補');
reset role;
update registrations set status = 'cancelled' where session_id = 'vip1' and sid = 'B000000004';  -- 幹部手動釋出
begin;
update sessions set date=current_date-2 where id='vip1';
select pg_temp.as_user(1);
set local role authenticated;
select pg_temp.check(public.staff_promote_waitlist('vip1',(select id from public.waitlist where session_id='vip1' and status='waiting' limit 1))->>'code'='session_over','過期場次禁止遞補');
select pg_temp.check(exists(select from waitlist where session_id='vip1' and status='waiting'),'過期遞補不異動候補名單');
rollback;
select pg_temp.as_user(1); set role authenticated;
select pg_temp.check(public.staff_promote_waitlist('vip1',(select id from public.waitlist where session_id='vip1' and status='waiting' limit 1)) ->> 'code' = 'promoted', '幹部指定候補者遞補');
reset role;
select pg_temp.check((select status from registrations where session_id = 'vip1' and sid = 'B000000040') = 'held', '遞補的人先保留名額');
-- 付費的人：沒填末五碼不能送出；填了變成待對帳；幹部對帳後才成功
select pg_temp.as_user(40); set role authenticated;
select pg_temp.check(public.complete_registration((select id from registrations where session_id = 'vip1' and sid = 'B000000040'), '', '') ->> 'code' = 'last5_required', '付費報名沒填末五碼不能送出');
select pg_temp.check(public.complete_registration((select id from registrations where session_id = 'vip1' and sid = 'B000000040'), '測試3', '12345', to_char(now() at time zone 'Asia/Taipei' + interval '1 day', 'YYYY-MM-DD HH24:MI')) ->> 'code' = 'transfer_at_required', '匯款時間不能是未來');
select pg_temp.check(public.complete_registration((select id from registrations where session_id = 'vip1' and sid = 'B000000040'), '測試3', '12345', '2026-02-30 10:00') ->> 'code' = 'transfer_at_required', '匯款時間日期不合法');
select pg_temp.check(public.complete_registration((select id from registrations where session_id = 'vip1' and sid = 'B000000040'), '測試3', '12345', '2026-11-30 9:05') ->> 'code' = 'transfer_at_required', '匯款時間要 24 小時制兩位數');
select pg_temp.check(public.complete_registration((select id from registrations where session_id = 'vip1' and sid = 'B000000040'), '', '12345', to_char((now() at time zone 'Asia/Taipei') - interval '1 minute', 'YYYY-MM-DD HH24:MI')) ->> 'code' = 'before_hold', '匯款不可早於保留分鐘');
select pg_temp.check(public.complete_registration((select id from registrations where session_id = 'vip1' and sid = 'B000000040'), '測試3', '12345', to_char(now() at time zone 'Asia/Taipei', 'YYYY-MM-DD HH24:MI')) ->> 'status' = 'reviewing', '匯款後送出變成待對帳');
select pg_temp.check((select transfer_at from registrations where session_id = 'vip1' and sid = 'B000000040') = to_char(now() at time zone 'Asia/Taipei', 'YYYY-MM-DD HH24:MI')::timestamp, '記下使用者填的匯款時間');
update registrations set status = 'confirmed' where session_id = 'vip1' and sid = 'B000000040';
select pg_temp.check((select status from registrations where session_id = 'vip1' and sid = 'B000000040') = 'reviewing', '報名者不得自行確認收款');
select pg_temp.as_user(1);
update registrations set status = 'confirmed' where session_id = 'vip1' and sid = 'B000000040';  -- 幹部對帳完成
reset role;
select pg_temp.check((select status from registrations where session_id = 'vip1' and sid = 'B000000040') = 'confirmed', '幹部對帳後報名成功');
select pg_temp.check((select count(*) from registrations where session_id = 'vip1' and status <> 'cancelled') = 2, '遞補後沒有超過名額');

begin;
select pg_temp.check(to_regprocedure('public.lottery_enter(text,uuid)') is null and to_regprocedure('public.staff_run_lottery(text)') is null,'不提供抽籤操作');
select pg_temp.check(public.registration_cutoff_tw('2027-01-02','9:00 – 10:05',300)='2027-01-02 09:00+08'::timestamptz,'付費場次開始時截止');
select pg_temp.check(public.registration_cutoff_tw('2027-01-02','9:00 – 10:05',0)='2027-01-02 10:05+08'::timestamptz,'免費場次結束時截止');
select pg_temp.check(public.session_end_tw('2027-01-02','9:00 – 10:05')='2027-01-02 10:05+08'::timestamptz,'台灣場次結束時間');
select pg_temp.check(public.session_end_tw('2027-01-02',null)='2027-01-03 00:00+08'::timestamptz,'無時間場次跨日截止');
insert into registrations(session_id,class_id,user_id,kind,status)
  select 'lot1','lot',id,'single','held' from profiles where sid='B000000041';
insert into registrations(session_id,class_id,user_id,kind,status)
  select 'lot1','lot',id,'single','reviewing' from profiles where sid='B000000042';
update sessions set date=public.today_tw(),time='00:00' where id='lot1';
select pg_temp.as_user(41);
select pg_temp.check(public.complete_registration((select id from registrations where class_id='lot' and user_id=auth.uid()))->>'code'='expired','下課後不可完成保留');
select pg_temp.check((select count(*)=1 from registrations where class_id='lot' and status='reviewing' and public.reg_live(registrations)),'下課不取消待對帳');
do $$ begin
  insert into registrations(session_id,class_id,kind,status) values('lot1','lot','reserved','confirmed');
  raise exception 'accepted expired seat';
exception when check_violation then if sqlerrm <> 'session_over' then raise; end if; end $$;
select pg_temp.as_user(40);
set local role authenticated;
select pg_temp.check(public.register_session('lot1',gen_random_uuid())->>'code'='session_over','當天已結束禁止報名');
select pg_temp.check(public.join_waitlist('lot1')->>'code'='session_over','當天已結束禁止候補');
rollback;

-- 9. 學期社員申請：申請期間大家都是非社員 → 匯入結果 → 公布 → 身分組更新 → 學期社費
reset role;
insert into application_rounds (id, semester, open_at, close_at, semester_fee) values ('22222222-2222-2222-2222-222222222222', '115-2', now() - interval '1 hour', now() + interval '1 day', 2000);
select pg_temp.as_user(3); set role authenticated;
select pg_temp.check(public.register_session('cls2', gen_random_uuid()) ->> 'code' = 'not_open', '申請期間學期社員暫時變非社員（還不能報名）');
select pg_temp.check(public.submit_application('22222222-2222-2222-2222-222222222222', 'abc', '{}') ->> 'code' = 'invalid_phone', '拒絕錯誤手機號碼');
select pg_temp.check(public.submit_application('22222222-2222-2222-2222-222222222222', '0912-345-678', '{}') ->> 'code' = 'applied', '送出申請');
select pg_temp.check(public.submit_application('22222222-2222-2222-2222-222222222222', '0912-345-678', '{}') ->> 'code' = 'already_applied', '不能重複申請');
select pg_temp.check(public.my_application('22222222-2222-2222-2222-222222222222') ->> 'result' is null, '公布前看不到結果');
select pg_temp.as_user(40);
select public.submit_application('22222222-2222-2222-2222-222222222222', '', '{}');
select pg_temp.as_user(200);
select public.submit_application('22222222-2222-2222-2222-222222222222', '', '{}');
select pg_temp.check((select count(*) from public.applications) = 0, '一般人看不到申請名單');
select pg_temp.check(public.staff_publish_results('22222222-2222-2222-2222-222222222222') ->> 'code' = 'forbidden', '非幹部不能公布');
select pg_temp.as_user(1);
select pg_temp.check((select count(*) from public.applications) = 3, '幹部看得到申請名單');
reset role;
insert into application_decisions (round_id, sid, decision) values ('22222222-2222-2222-2222-222222222222', 'B000000200', 'member'), ('22222222-2222-2222-2222-222222222222', 'B000000003', 'single');
-- Regression checks in isolated transactions, with only test fixture data.
begin;
select pg_temp.as_user(1);
set local role authenticated;
select pg_temp.check(public.submit_application('22222222-2222-2222-2222-222222222222','','{}')->>'code'='staff_no_signup','幹部不能提交社員申請');
select pg_temp.check(public.staff_publish_results('22222222-2222-2222-2222-222222222222')->>'code'='still_open','申請未截止不能公布');
select pg_temp.check(public.save_club_decisions('22222222-2222-2222-2222-222222222222',array['B000000003'],array['B000000200'],true)->>'code'='still_open','尚未截止公布時回復草稿');
select pg_temp.check(public.save_club_decisions('22222222-2222-2222-2222-222222222222',array['B000000003'],array['B000000200'],false)->>'ok'='true','可儲存原草稿變更');
select pg_temp.check(public.save_club_decisions('22222222-2222-2222-2222-222222222222',array['B000000003'],array['B000000200'],false)->>'code'='changed','舊畫面不能覆寫新草稿');
rollback;
update application_rounds set close_at=now()-interval '1 second' where id='22222222-2222-2222-2222-222222222222';
begin;
insert into application_decisions(round_id,sid,decision) values ('22222222-2222-2222-2222-222222222222','B000000042','single');
select pg_temp.as_user(1);
set local role authenticated;
select pg_temp.check(public.staff_publish_results('22222222-2222-2222-2222-222222222222')->>'code'='not_applied','未申請者不能公布為單堂社員');
update application_decisions set decision='member' where sid='B000000042';
select pg_temp.check(public.staff_publish_results('22222222-2222-2222-2222-222222222222')->>'code'='not_applied','未申請者不能公布為學期社員');
select pg_temp.check(not (select published from application_rounds where id='22222222-2222-2222-2222-222222222222'),'拒絕後仍未公布');
rollback;
create temp table before_roles as select sid, role from profiles;
select pg_temp.as_user(1); set role authenticated;
select pg_temp.check(public.staff_publish_results('22222222-2222-2222-2222-222222222222') ->> 'ok' = 'true', '公布結果');
reset role;
select pg_temp.check(not exists (select 1 from profiles p join before_roles b using (sid) where p.role <> b.role), '公布後身分組先不動');
select pg_temp.as_user(40); set role authenticated;
select pg_temp.check(public.my_application('22222222-2222-2222-2222-222222222222') ->> 'result' = 'single', '未列入中選者自動列為候補');
select pg_temp.check(public.submit_semester_fee('54321') ->> 'code' = 'not_member', '沒中選不能繳學期社費');
select pg_temp.check(public.staff_finalize_round('22222222-2222-2222-2222-222222222222') ->> 'code' = 'forbidden', '非幹部不能定案');
select pg_temp.as_user(200);
select pg_temp.check(public.my_application('22222222-2222-2222-2222-222222222222') ->> 'result' = 'member', '公布後看到自己的結果（中選）');
select pg_temp.check(public.submit_semester_fee('123') ->> 'code' = 'last5_required', '學期社費沒填末五碼不能送出');
select pg_temp.check(public.submit_semester_fee('54321') ->> 'code' = 'transfer_at_required', '學期社費沒填匯款時間不能送出');
select pg_temp.check(public.submit_semester_fee('54321', '2026-12-01 08:30') ->> 'code' = 'submitted', '中選者送出學期社費末五碼和匯款時間');
reset role;
select pg_temp.check((select fee_status from profiles where sid = 'B000000200') = 'reviewing', '學期社費變成待對帳');
select pg_temp.check((select fee_transfer_at from profiles where sid = 'B000000200') = '2026-12-01 08:30'::timestamp, '記下學期社費匯款時間');
select pg_temp.as_user(1); set role authenticated;
select pg_temp.check(public.staff_finalize_round('22222222-2222-2222-2222-222222222222') ->> 'code' = 'unpaid', '有人未繳清不能定案');
select pg_temp.check(public.staff_set_decision('22222222-2222-2222-2222-222222222222', 'B000000200', 'single') ->> 'ok' = 'true', '手動改為單堂社員');
select pg_temp.check(public.staff_finalize_round('22222222-2222-2222-2222-222222222222') ->> 'code' = 'empty', '0 人不能定案');
select pg_temp.check(public.staff_set_decision('22222222-2222-2222-2222-222222222222', 'B000000003', 'member') ->> 'ok' = 'true', '手動遞補候補');
reset role;
update profiles set fee_paid = true, fee_status = 'paid' where sid = 'B000000003';
select pg_temp.as_user(1); set role authenticated;
select pg_temp.check(public.staff_finalize_round('22222222-2222-2222-2222-222222222222') ->> 'ok' = 'true', '全部繳清後定案');
reset role;
select pg_temp.check((select role from profiles where sid = 'B000000003') = 'member', '定案後遞補者是學期社員');
select pg_temp.check((select role from profiles where sid = 'B000000200') = 'single', '定案後未繳費者是單堂社員');
select pg_temp.check((select role from profiles where sid = 'B000000010') = 'general', '沒在名單的舊社員變非社員');
select pg_temp.check((select role from profiles where sid = 'B000000001') = 'staff', '幹部身分不受影響');

-- 8. 權限：一般人不能直接寫報名、不能改自己的身分組
select pg_temp.as_user(300); set role authenticated;
do $$ begin
  begin
    insert into public.registrations (class_id, session_id, user_id, kind, status) values ('race', 'race1', auth.uid(), 'guest', 'confirmed');
    raise exception '❌ 竟然可以直接寫入報名';
  exception when insufficient_privilege then raise notice '✅ 一般人不能直接寫入報名資料';
  end;
  begin
    update public.profiles set role = 'staff' where id = auth.uid();
    raise exception '❌ 竟然可以改自己的身分組';
  exception when raise_exception then
    if sqlerrm like '❌%' then raise; end if;
    raise notice '✅ 一般人不能改自己的身分組';
  end;
end $$;
select pg_temp.check((select count(*) from public.registrations) = (select count(*) from public.registrations where user_id = auth.uid()), '只看得到自己的報名');
reset role;

-- 9. 刪除帳號防呆：幹部只能刪非社員；學期社員、單堂社員、幹部（含自己）都刪不掉；一般人不能刪別人
select pg_temp.as_user(1); set role authenticated;
delete from public.profiles where sid = 'B000000003';   -- 學期社員
delete from public.profiles where sid = 'B000000200';   -- 單堂社員
delete from public.profiles where sid = 'B000000001';   -- 幹部自己
delete from public.profiles where sid = 'B000000410';   -- 非社員
reset role;
select pg_temp.check((select count(*) from profiles where sid in ('B000000003', 'B000000200', 'B000000001')) = 3, '幹部不能刪學期社員、單堂社員、幹部');
select pg_temp.check(not exists (select 1 from profiles where sid = 'B000000410'), '幹部可以刪無關聯的非社員');
select pg_temp.as_user(300); set role authenticated;
delete from public.profiles where sid = 'B000000400';
reset role;
select pg_temp.check(exists (select 1 from profiles where sid = 'B000000400'), '一般人不能刪別人的帳號');
-- 10. 建立會員資料：夾帶的欄位會被蓋掉；學號格式（1 個大寫英文字母＋9 位數字）、不分大小寫唯一；填過之後只有幹部能改
insert into auth.users (email) values ('u901@t'), ('u902@t');
select pg_temp.as_user(901); set role authenticated;
insert into public.profiles (id, email, name, sid, dept, role, staff_title, fee_paid, fee_status, fee_last5, fee_transfer_at)
values (auth.uid(), 'forged@t', '夾帶測試', ' b900000901 ', '資管116', 'general', '社長', true, 'paid', '99999', '2026-12-01 10:00');
select pg_temp.check((select email='u901@t' from public.profiles where id=auth.uid()),'建立會員忽略手動傳入的信箱');
do $$ begin
  begin
    update public.profiles set email='forged@t' where id=auth.uid();
    raise exception '社員不可手動變更登入信箱';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
select pg_temp.check((select staff_title is null and not fee_paid and fee_status = 'unpaid' and fee_last5 is null and fee_transfer_at is null and role = 'general'
  from profiles where email = 'u901@t'), '建立會員資料時夾帶的職稱、社費欄位被蓋回預設值');
select pg_temp.check((select sid from profiles where email = 'u901@t') = 'B900000901', '學號自動轉大寫、去空白');
select pg_temp.as_user(902); set role authenticated;
do $$ begin
  begin
    insert into public.profiles (id, email, name, sid) values (auth.uid(), 'u902@t', '冒用', 'b000000003');
    raise exception '❌ 竟然可以用小寫冒用別人的學號';
  exception when unique_violation then raise notice '✅ 學號不分大小寫不能重複';
  end;
end $$;
do $$ declare x text; begin
  foreach x in array array['B12402000', 'B1240200000', '1124020000', 'BB24020000', 'B12402000A', 'Ｂ124020000'] loop
    begin
      insert into public.profiles (id, email, name, sid) values (auth.uid(), 'u902@t', '格式', x);
      raise exception '❌ 格式不對的學號 % 竟然可以存', x;
    exception when check_violation then null;
    end;
  end loop;
  raise notice '✅ 學號格式不對（位數、開頭不是英文、全形）都存不進去';
end $$;
insert into public.profiles (id, email, name) values (auth.uid(), 'u902@t', '先不填學號');
update public.profiles set sid = 'B900000902' where id = auth.uid();
reset role;
select pg_temp.check((select sid from profiles where email = 'u902@t') = 'B900000902', '學號空白時可以第一次填入');
select pg_temp.as_user(902); set role authenticated;
do $$ begin
  begin
    update public.profiles set sid = 'B900000999' where id = auth.uid();
    raise exception '❌ 竟然可以自己改學號';
  exception when raise_exception then
    if sqlerrm like '❌%' then raise; end if;
    raise notice '✅ 學號填過之後自己不能改';
  end;
end $$;
update public.profiles set name = '改名可以' where id = auth.uid();
reset role;
select pg_temp.check((select name from profiles where email = 'u902@t') = '改名可以', '學號鎖住後姓名等其他資料仍可自己改');
select pg_temp.as_user(1); set role authenticated;
update public.profiles set sid = 'B900000999' where email = 'u902@t';
reset role;
select pg_temp.check((select sid from profiles where email = 'u902@t') = 'B900000999', '幹部可以改別人的學號');
-- 38. 後台（Supabase SQL Editor，沒有登入的使用者）可以直接設定幹部；從網站來的一般人仍然不行
select set_config('request.jwt.claim.sub', '', false);
update public.profiles set role = 'staff', staff_title = '社長' where email = 'u902@t';
select pg_temp.check((select role = 'staff' and staff_title = '社長' from profiles where email = 'u902@t'), '後台 SQL Editor 可以設定第一個幹部');
insert into club_private.staff_access(user_id,scope) select id,'both' from profiles where email='u902@t';
update public.profiles set role = 'general', staff_title = null where email = 'u902@t';
select pg_temp.check(not exists(select from club_private.staff_access a join profiles p on p.id=a.user_id where p.email='u902@t'), '卸任後移除管理權');
select pg_temp.as_user(902); set role authenticated;
do $$ begin
  begin
    update public.profiles set role = 'staff' where id = auth.uid();
    raise exception '❌ 一般人竟然可以把自己改成幹部';
  exception when raise_exception then
    if sqlerrm like '❌%' then raise; end if;
    raise notice '✅ 修正後一般人仍不能把自己改成幹部';
  end;
end $$;
reset role;
select pg_temp.check((select role from profiles where email = 'u902@t') = 'general', '身分組維持非社員');
-- 39. 相簿張數（列表頁只拿封面時用）
insert into public.albums (id, members_only, title, photos) values ('t-count', false, '測試相簿', '[{"src": "a"}, {"src": "b"}]');
select pg_temp.check((select public.photo_count(a) from public.albums a where id = 't-count') = 2, '相簿張數 photo_count');
delete from public.albums where id = 't-count';
-- 40. 一次查所有還沒結束社課的剩餘名額，結果要跟逐堂查詢一樣
select pg_temp.check(not exists (
  select 1 from public.seat_counts_upcoming() u
  join public.sessions s on s.id = u.session_id
  join lateral public.seat_counts(s.class_id) c on c.session_id = u.session_id
  where c.taken <> u.taken or c.capacity <> u.capacity), 'seat_counts_upcoming 和 seat_counts 一致');
select '🎉 功能測試全部通過' as result;
