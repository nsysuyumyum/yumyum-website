-- 現有站台更新。舊課程統一為先報先贏，保留既有名單。

begin;

-- 只保留歷史表，停用舊版登記及抽籤 RPC。
drop function if exists public.lottery_enter(text,uuid);
drop function if exists public.staff_run_lottery(text);
drop policy if exists lottery_entries_staff on public.lottery_entries;
update public.classes set mode='first' where mode <> 'first';
alter table public.classes drop constraint if exists classes_mode_check;
alter table public.classes add constraint classes_mode_check check (mode='first');

-- 舊場次無可辨識的結束時間時以台灣當日午夜截止。
create or replace function public.session_end_tw(d date, slot text) returns timestamptz
language sql immutable as $$
  select coalesce(d + substring(btrim(slot) from '(?:^|[-–—~～至][[:space:]]*)((?:[01]?[0-9]|2[0-3]):[0-5][0-9])$')::time,
                  (d+1)::timestamp) at time zone 'Asia/Taipei'
$$;

create or replace function public.registration_cutoff_tw(d date, slot text, amount int) returns timestamptz
language sql immutable as $$
  select coalesce(
    case when amount > 0 then
      ((d + substring(btrim(slot) from '^((?:[01]?[0-9]|2[0-3]):[0-5][0-9])(?:$|[[:space:]]*[-–—~～至])')::time)
        at time zone 'Asia/Taipei') - interval '3 hours'
    end, public.session_end_tw(d,slot))
$$;


create or replace function public.reg_live(r public.registrations) returns boolean language sql stable as $$
  select r.status <> 'cancelled' and not (r.status = 'held' and (r.created_at <= now() - public.hold_window()
    or exists(select from public.sessions s where s.id=r.session_id and public.registration_cutoff_tw(s.date,s.time,r.fee)<=now())))
$$;

create or replace function public.expire_holds(p_class text default null) returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  update public.registrations set status = 'cancelled', cancel_reason = 'expired'
   where status = 'held' and (p_class is null or class_id = p_class) and not public.reg_live(registrations);
  get diagnostics n = row_count;
  return n;
end $$;

create or replace function public.register_session(p_session text, p_request uuid default null)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  p public.profiles;
  s public.sessions;
  c public.classes;
  err jsonb;
  cnt int;
  fee int;
  r public.registrations;
begin
  if uid is null then return jsonb_build_object('ok', false, 'code', 'login_required'); end if;

  -- 同一個請求重送：直接回傳上次的結果
  if p_request is not null then
    select * into r from public.registrations where request_id = p_request;
    if found then return jsonb_build_object('ok', true, 'code', 'duplicate_request', 'status', r.status, 'id', r.id); end if;
  end if;

  select * into p from public.profiles where id = uid;
  if not found then return jsonb_build_object('ok', false, 'code', 'profile_incomplete'); end if;
  p.role := public.effective_role(p);

  -- 快速檢查（不上鎖）：已經額滿的就直接回覆，不用排隊等鎖，搶名額尖峰時大幅減少等待
  select * into s from public.sessions where id = p_session;
  if not found then return jsonb_build_object('ok', false, 'code', 'not_found'); end if;
  if public.session_end_tw(s.date,s.time)<=now() then return jsonb_build_object('ok',false,'code','session_over'); end if;
  if (select count(*) from public.registrations x where x.session_id = s.id and public.reg_live(x)) >= s.capacity then
    return jsonb_build_object('ok', false, 'code', 'full');
  end if;

  -- 鎖住這個場次：同一時間只有一個人能幫這個場次「數人數＋寫入」（真正的判斷在這裡）
  select * into s from public.sessions where id = p_session for update;
  select * into c from public.classes where id = s.class_id;

  err := public.check_eligible(c, p);
  if err is not null then return err; end if;
  if public.session_end_tw(s.date,s.time)<=now() then return jsonb_build_object('ok', false, 'code', 'session_over'); end if;
  if public.registration_cutoff_tw(s.date,s.time,public.fee_for(c,p.role))<=now() then
    return jsonb_build_object('ok',false,'code','payment_closed');
  end if;
  perform public.expire_holds(c.id);   -- 先取消這堂課逾期的保留名額（釋出名額，也讓本人能重新報名）

  if exists (select 1 from public.registrations where class_id = c.id and user_id = uid and status <> 'cancelled') then
    return jsonb_build_object('ok', false, 'code', 'already_registered');
  end if;

  -- 有人候補時，所有身分都要等幹部指定遞補人選。
  if exists (select from public.waitlist w where w.session_id=s.id and w.status='waiting') then
    return jsonb_build_object('ok',false,'code','waitlist_only');
  end if;
  select count(*) into cnt from public.registrations where session_id = s.id and status <> 'cancelled';
  if cnt >= s.capacity then
    return jsonb_build_object('ok', false, 'code', 'full', 'others', (
      select coalesce(jsonb_agg(jsonb_build_object('session_id', x.id, 'left', x.capacity - (
        select count(*) from public.registrations y where y.session_id = x.id and y.status <> 'cancelled'))), '[]')
      from public.sessions x where x.class_id = c.id and x.id <> s.id and public.registration_cutoff_tw(x.date,x.time,public.fee_for(c,p.role))>now()
        and not exists (select from public.waitlist w where w.session_id=x.id and w.status='waiting')));
  end if;

  fee := public.fee_for(c, p.role);
  begin
    insert into public.registrations (class_id, session_id, user_id, name, sid, dept, email, kind, status, fee, request_id)
    values (c.id, s.id, uid, p.name, p.sid, p.dept, p.email,
            case when p.role = 'general' then 'guest' else p.role end, 'held', fee, p_request)
    returning * into r;
  exception when unique_violation then
    return jsonb_build_object('ok', false, 'code', 'already_registered');
  end;
  -- 已經取得名額的人就不用再候補
  update public.waitlist set status = 'left' where class_id = c.id and user_id = uid and status = 'waiting';

  return jsonb_build_object('ok', true, 'code', 'registered', 'status', r.status, 'fee', fee, 'id', r.id,
                            'left', s.capacity - cnt - 1);
end $$;

create or replace function public.cancel_registration_hold(p_reg uuid)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  r public.registrations%rowtype;
  reason text;
begin
  select * into r from public.registrations
    where id = p_reg and user_id = auth.uid() for update;
  if not found then return jsonb_build_object('ok',false,'code','not_found'); end if;
  if r.status = 'cancelled' and r.cancel_reason = 'user_cancelled' then
    return jsonb_build_object('ok',true,'code','user_cancelled');
  end if;
  if r.status <> 'held' then return jsonb_build_object('ok',false,'code','changed'); end if;
  reason := case when not public.reg_live(r) then 'expired' else 'user_cancelled' end;
  update public.registrations set status = 'cancelled', cancel_reason = reason where id = r.id;
  return jsonb_build_object('ok',true,'code',reason);
end;
$$;

create or replace function public.complete_registration(p_reg uuid, p_friends text default '', p_last5 text default '', p_transfer_at text default '')
returns jsonb
language plpgsql security definer set search_path = public as $$
declare r public.registrations; c public.classes; t timestamp;
begin
  if auth.uid() is null then return jsonb_build_object('ok', false, 'code', 'login_required'); end if;
  select * into r from public.registrations where id = p_reg and user_id = auth.uid() for update;
  if not found then return jsonb_build_object('ok', false, 'code', 'not_found'); end if;
  if r.status = 'cancelled' then
    return jsonb_build_object('ok', false, 'code', case when r.cancel_reason = 'expired' then 'expired' else 'cancelled' end);
  end if;
  if r.status <> 'held' then return jsonb_build_object('ok', true, 'code', 'already_done', 'status', r.status); end if;
  if not public.reg_live(r) then   -- 超過 24 小時：取消，需要重新報名
    update public.registrations set status = 'cancelled', cancel_reason = 'expired' where id = r.id;
    return jsonb_build_object('ok', false, 'code', 'expired');
  end if;
  select * into c from public.classes where id = r.class_id;
  if r.fee > 0 then
    if coalesce(p_last5, '') !~ '^[0-9]{5}$' then return jsonb_build_object('ok', false, 'code', 'last5_required'); end if;
    t := public.parse_transfer_at(p_transfer_at);
    if t is null then return jsonb_build_object('ok', false, 'code', 'transfer_at_required'); end if;
    if t < date_trunc('minute', r.created_at at time zone 'Asia/Taipei') then
      return jsonb_build_object('ok', false, 'code', 'before_hold');
    end if;
    update public.registrations set friends = left(coalesce(p_friends, ''), 200), last5 = p_last5, transfer_at = t, status = 'reviewing', paid_at = now()
      where id = r.id returning * into r;
  else
    update public.registrations set friends = left(coalesce(p_friends, ''), 200), status = 'confirmed' where id = r.id returning * into r;
  end if;
  return jsonb_build_object('ok', true, 'code', 'completed', 'status', r.status);
end $$;

create or replace function public.join_waitlist(p_session text)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); p public.profiles; s public.sessions; c public.classes; err jsonb; pos int;
begin
  if uid is null then return jsonb_build_object('ok', false, 'code', 'login_required'); end if;
  select * into p from public.profiles where id = uid;
  p.role := public.effective_role(p);
  select * into s from public.sessions where id = p_session for update;
  if not found then return jsonb_build_object('ok', false, 'code', 'not_found'); end if;
  select * into c from public.classes where id = s.class_id;
  err := public.check_eligible(c, p);
  if err is not null then return err; end if;
  if exists (select 1 from public.registrations r where r.class_id = c.id and r.user_id = uid and public.reg_live(r)) then
    return jsonb_build_object('ok', false, 'code', 'already_registered');
  end if;
  if public.session_end_tw(s.date,s.time)<=now() then return jsonb_build_object('ok',false,'code','session_over'); end if;
  if public.registration_cutoff_tw(s.date,s.time,public.fee_for(c,p.role))<=now() then
    return jsonb_build_object('ok',false,'code','payment_closed');
  end if;
  if not exists(select from public.waitlist w where w.session_id=s.id and w.status='waiting')
    and (select count(*) from public.registrations r where r.session_id=s.id and public.reg_live(r)) < s.capacity then
    return jsonb_build_object('ok',false,'code','seat_available');
  end if;
  begin
    insert into public.waitlist (class_id, session_id, user_id) values (c.id, s.id, uid);
  exception when unique_violation then
    return jsonb_build_object('ok', false, 'code', 'already_waiting');
  end;
  select count(*) into pos from public.waitlist where session_id = s.id and status = 'waiting';
  return jsonb_build_object('ok', true, 'code', 'waiting', 'position', pos);
end $$;

create or replace function public.guard_seat() returns trigger
language plpgsql security definer set search_path = '' as $$
declare cap integer;
begin
  -- 允許原場次事後對帳，但不可新增、換入、恢復或重新保留已結束的名額。
  if new.status <> 'cancelled'
     and (tg_op='INSERT' or old.session_id is distinct from new.session_id or old.status='cancelled'
          or (new.status='held' and old.status<>'held'))
     and exists(select from public.sessions s where s.id=new.session_id and public.session_end_tw(s.date,s.time)<=now()) then
    raise exception 'session_over' using errcode='23514';
  end if;
  if new.status='held' and new.fee>0 and (tg_op='INSERT' or old.status<>'held' or old.session_id is distinct from new.session_id)
     and exists(select from public.sessions s where s.id=new.session_id and public.registration_cutoff_tw(s.date,s.time,new.fee)<=now()) then
    raise exception 'payment_closed';
  end if;
  if tg_op = 'UPDATE' and new.status = 'held' and old.status <> 'held' then
    new.created_at := now();
  end if;
  if not public.reg_live(new) then return new; end if;
  if tg_op = 'UPDATE' and old.session_id = new.session_id and old.class_id = new.class_id
     and old.sid is not distinct from new.sid and public.reg_live(old) then return new; end if;
  if nullif(btrim(new.sid),'') is not null then
    perform pg_advisory_xact_lock(hashtextextended(new.class_id || ':' || upper(btrim(new.sid)), 0));
    if exists (select from public.registrations x where x.class_id = new.class_id
        and x.id <> new.id and upper(btrim(x.sid)) = upper(btrim(new.sid)) and public.reg_live(x)) then
      raise exception 'duplicate_registration_sid' using errcode = '23505';
    end if;
  end if;
  select capacity into cap from public.sessions where id = new.session_id and class_id = new.class_id for update;
  if cap is null or (select count(*) from public.registrations x where x.session_id = new.session_id
     and x.id <> new.id and public.reg_live(x)) >= cap then
    raise exception 'session_capacity_exceeded' using errcode = '23514';
  end if;
  return new;
end $$;

-- 活動及社課由幹部指定候補者，沿用現有的遞補寄信觸發器。
drop function if exists public.staff_promote_waitlist(text);
create or replace function public.staff_promote_waitlist(p_session text, p_waitlist uuid)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  s public.sessions;
  c public.classes;
  w public.waitlist;
  p public.profiles;
begin
  if not public.is_staff() then
    return jsonb_build_object('ok',false,'code','forbidden');
  end if;
  select * into s from public.sessions where id = p_session for update;
  if not found then return jsonb_build_object('ok',false,'code','not_found'); end if;
  if public.session_end_tw(s.date,s.time)<=now() then
    return jsonb_build_object('ok',false,'code','session_over');
  end if;
  select * into c from public.classes where id = s.class_id;
  perform public.expire_holds(c.id);
  select * into w from public.waitlist
    where id = p_waitlist and session_id = s.id
      and class_id = c.id and status = 'waiting' for update;
  if not found then return jsonb_build_object('ok',false,'code','not_waiting'); end if;
  if (select count(*) from public.registrations
      where session_id = s.id and status <> 'cancelled') >= s.capacity then
    return jsonb_build_object('ok',false,'code','full');
  end if;
  select * into p from public.profiles where id = w.user_id;
  p.role := public.effective_role(p);
  if public.registration_cutoff_tw(s.date,s.time,public.fee_for(c,p.role))<=now() then
    return jsonb_build_object('ok',false,'code','payment_closed');
  end if;
  insert into public.registrations
    (class_id,session_id,user_id,name,sid,dept,email,kind,status,fee)
  values (c.id,s.id,p.id,p.name,p.sid,p.dept,p.email,
    case when p.role = 'general' then 'guest' else p.role end,
    'held',public.fee_for(c,p.role))
  on conflict (class_id,user_id) where status <> 'cancelled' and user_id is not null
  do nothing;
  if not found then return jsonb_build_object('ok',false,'code','already_registered'); end if;
  update public.waitlist set status = 'promoted' where id = w.id;
  return jsonb_build_object('ok',true,'code','promoted','name',p.name);
end;
$$;
revoke all on function public.staff_promote_waitlist(text,uuid) from public, anon;
grant execute on function public.staff_promote_waitlist(text,uuid) to authenticated;

create or replace function public.submit_application(p_round uuid, p_phone text default '', p_answers jsonb default '{}')
returns jsonb
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); p public.profiles; r public.application_rounds; q jsonb; answer jsonb;
begin
  if uid is null then return jsonb_build_object('ok', false, 'code', 'login_required'); end if;
  select * into p from public.profiles where id = uid;
  if p.role = 'staff' then return jsonb_build_object('ok',false,'code','staff_no_signup'); end if;
  if p.sid is null then return jsonb_build_object('ok', false, 'code', 'profile_incomplete'); end if;
  select * into r from public.application_rounds where id = p_round for share;
  if not found then return jsonb_build_object('ok', false, 'code', 'not_found'); end if;
  if now() < r.open_at then return jsonb_build_object('ok', false, 'code', 'not_open'); end if;
  if now() > r.close_at or r.published then return jsonb_build_object('ok', false, 'code', 'closed'); end if;
  if jsonb_typeof(coalesce(p_answers,'{}')) <> 'object' then
    return jsonb_build_object('ok', false, 'code', 'invalid_answer');
  end if;
  for q in select value from jsonb_array_elements(r.questions) where jsonb_typeof(value)='object' loop
    answer := p_answers -> (q->>'id');
    if answer is null or answer in ('null'::jsonb,'[]'::jsonb) or btrim(answer #>> '{}')='' then
      if q->>'required'='true' then
        return jsonb_build_object('ok', false, 'code', 'invalid_answer');
      end if;
    elsif q->>'type'='multi' then
      if jsonb_typeof(answer)<>'array' then
        return jsonb_build_object('ok', false, 'code', 'invalid_answer');
      end if;
      if exists(select from jsonb_array_elements(answer) opt where jsonb_typeof(opt)<>'string'
          or not coalesce((q->'options') ? (opt #>> '{}'),false)) then
        return jsonb_build_object('ok', false, 'code', 'invalid_answer');
      end if;
    elsif jsonb_typeof(answer)<>'string' or (q->>'type'='single' and not coalesce((q->'options') ? (answer #>> '{}'),false)) then
      return jsonb_build_object('ok', false, 'code', 'invalid_answer');
    end if;
  end loop;
  p_phone := btrim(coalesce(p_phone, ''));
  if p_phone <> '' and (length(p_phone) > 30 or
    regexp_replace(p_phone, '[ ()-]', '', 'g') !~ '^(09[0-9]{8}|[+]8869[0-9]{8}|[+](?!886)[1-9][0-9]{7,14})$') then
    return jsonb_build_object('ok', false, 'code', 'invalid_phone');
  end if;
  begin
    insert into public.applications (round_id, user_id, name, sid, dept, email, phone, answers)
    values (r.id, uid, p.name, p.sid, p.dept, p.email, left(coalesce(p_phone, ''), 30), coalesce(p_answers, '{}'));
  exception when unique_violation then
    return jsonb_build_object('ok', false, 'code', 'already_applied');
  end;
  return jsonb_build_object('ok', true, 'code', 'applied');
end $$;

create or replace function public.staff_publish_results(p_round uuid)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare m int; sg int; deadline timestamptz;
begin
  if not public.is_staff() then return jsonb_build_object('ok', false, 'code', 'forbidden'); end if;
  select close_at into deadline from public.application_rounds where id = p_round and not published for update;
  if not found then return jsonb_build_object('ok', false, 'code', 'already_published'); end if;
  if now() <= deadline then return jsonb_build_object('ok',false,'code','still_open'); end if;
  select count(*) filter (where decision = 'member'), count(*) filter (where decision = 'single') into m, sg
    from public.application_decisions where round_id = p_round;
  if m = 0 then return jsonb_build_object('ok', false, 'code', 'empty'); end if;
  if exists (select 1 from public.application_decisions d where d.round_id = p_round
      and not exists (select 1 from public.profiles p where upper(p.sid) = upper(d.sid) and p.role <> 'staff')) then
    return jsonb_build_object('ok', false, 'code', 'unknown_sid');
  end if;
  if exists (
    select from public.application_decisions d
    where d.round_id = p_round and not exists (
      select from public.applications a join public.profiles p on p.id = a.user_id
      where a.round_id=d.round_id and upper(a.sid)=upper(d.sid)
        and upper(p.sid)=upper(d.sid) and p.role <> 'staff'
    )
  ) then return jsonb_build_object('ok',false,'code','not_applied'); end if;
  -- 在本輪鎖內補齊有效申請者，不依賴幹部頁面載入時的名單。
  insert into public.application_decisions(round_id,sid,decision)
  select distinct p_round,upper(a.sid),'single'
  from public.applications a join public.profiles p on p.id=a.user_id
  where a.round_id=p_round and p.role <> 'staff' and upper(p.sid)=upper(a.sid)
    and not exists (select from public.application_decisions d
      where d.round_id=p_round and upper(d.sid)=upper(a.sid))
  on conflict (round_id,sid) do nothing;
  select count(*) into sg from public.application_decisions where round_id=p_round and decision='single';
  update public.profiles p set fee_paid = false, fee_status = 'unpaid', fee_last5 = null, fee_transfer_at = null
    where p.role <> 'staff' and exists (select 1 from public.application_decisions d where d.round_id = p_round and upper(d.sid) = upper(p.sid));
  update public.application_rounds set published = true, published_at = now() where id = p_round;
  return jsonb_build_object('ok', true, 'member', m, 'single', sg);
end $$;

notify pgrst, 'reload schema';

commit;
