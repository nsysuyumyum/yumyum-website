begin;
update public.classes set members_only=false where members_only;
create or replace function public.check_eligible(c public.classes, p public.profiles) returns jsonb
language plpgsql stable as $$
declare t timestamptz;
begin
  if p.role = 'staff' then return jsonb_build_object('ok', false, 'code', 'staff_no_signup'); end if;  -- 幹部不報名、不佔名額
  if p.sid is null or p.sid = '' then return jsonb_build_object('ok', false, 'code', 'profile_incomplete'); end if;
  t := public.open_at(c, p.role);
  if t is null or now() < t then return jsonb_build_object('ok', false, 'code', 'not_open', 'open_at', t); end if;
  return null;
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
  -- 同一帳號跨場次同時送出報名和候補時，依活動序列化檢查。
  perform pg_advisory_xact_lock(hashtextextended(c.id || ':' || uid::text, 0));

  err := public.check_eligible(c, p);
  if err is not null then return err; end if;
  if public.session_end_tw(s.date,s.time)<=now() then return jsonb_build_object('ok', false, 'code', 'session_over'); end if;
  if public.registration_cutoff_tw(s.date,s.time,public.fee_for(c,p.role))<=now() then
    return jsonb_build_object('ok',false,'code','payment_closed');
  end if;
  perform public.expire_holds(c.id);   -- 先取消這堂課逾期的保留名額（釋出名額，也讓本人能重新報名）

  if exists (select from public.waitlist w where w.class_id=c.id and w.user_id=uid and w.status='waiting') then
    return jsonb_build_object('ok',false,'code','already_waiting');
  end if;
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

  return jsonb_build_object('ok', true, 'code', 'registered', 'status', r.status, 'fee', fee, 'id', r.id,
                            'left', s.capacity - cnt - 1);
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
  -- 同一帳號跨場次同時送出報名和候補時，依活動序列化檢查。
  perform pg_advisory_xact_lock(hashtextextended(c.id || ':' || uid::text, 0));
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
commit;
