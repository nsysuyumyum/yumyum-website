begin;
create or replace function public.registration_cutoff_tw(d date, slot text, amount int) returns timestamptz
language sql immutable as $$
  select coalesce(
    case when amount > 0 then
      ((d + substring(btrim(slot) from '^((?:[01]?[0-9]|2[0-3]):[0-5][0-9])(?:$|[[:space:]]*[-–—~～至])')::time)
        at time zone 'Asia/Taipei')
    end, public.session_end_tw(d,slot))
$$;

create or replace function public.reg_live(r public.registrations) returns boolean language sql stable as $$
  select r.status <> 'cancelled' and not (r.status = 'held' and (r.created_at <= now() - public.hold_window()
    or exists(select from public.sessions s where s.id=r.session_id and public.registration_cutoff_tw(s.date,s.time,r.fee)<=now())))
$$;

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

create or replace function club_private.protect_history() returns trigger
language plpgsql security definer set search_path='' as $$
declare row_data jsonb := to_jsonb(old); key_id text := row_data->>'id';
begin
  if pg_trigger_depth()>1 then return old; end if;
  if tg_table_name in ('classes','sessions') then
    if exists(select from public.registrations where case when tg_table_name='classes' then class_id else session_id end=key_id)
      or exists(select from public.waitlist where case when tg_table_name='classes' then class_id else session_id end=key_id)
      or exists(select from public.lottery_entries where case when tg_table_name='classes' then class_id else session_id end=key_id)
      then raise exception 'history_in_use'; end if;
  elsif tg_table_name='profiles' then
    if row_data->>'role'<>'general' then raise exception 'history_in_use'; end if;
    if row_data->>'fee_status'='reviewing' or exists (
      select from public.registrations where user_id=key_id::uuid and status='reviewing'
    ) then raise exception 'profile_pending_payment'; end if;
    if exists (
      select from public.registrations r join public.sessions s on s.id=r.session_id
      where r.user_id=key_id::uuid and public.reg_live(r) and public.session_end_tw(s.date,s.time)>now()
    ) then raise exception 'profile_active_registration'; end if;
    if exists (
      select from public.waitlist w join public.sessions s on s.id=w.session_id
      where w.user_id=key_id::uuid and w.status='waiting' and public.session_end_tw(s.date,s.time)>now()
    ) or exists (
      select from public.lottery_entries e join public.sessions s on s.id=e.session_id
      where e.user_id=key_id::uuid and e.result='pending' and public.session_end_tw(s.date,s.time)>now()
    ) then raise exception 'profile_active_waitlist'; end if;
    if exists (
      select from public.applications a join (
        select id,finalized from public.application_rounds order by created_at desc limit 1
      ) current_round on current_round.id=a.round_id
      where a.user_id=key_id::uuid and not current_round.finalized
    ) then raise exception 'profile_pending_application'; end if;
  elsif tg_table_name='registrations' then
    if row_data->>'status' is distinct from 'cancelled' then raise exception 'registration_not_cancelled'; end if;
  elsif tg_table_name='applications' then
    if exists(select from public.application_rounds where id=(row_data->>'round_id')::uuid and published) then raise exception 'history_in_use'; end if;
  end if;
  return old;
end $$;

create or replace function public.club_mail_worker(p_key text,p_action text,p_id uuid default null,p_results boolean default false)
returns jsonb language plpgsql security definer set search_path='' as $$
declare j club_private.mail_jobs; payload jsonb; test_id uuid; destination text;
begin
  if not exists(select from club_private.mail_key where secret=p_key) then
    raise exception 'unauthorized' using errcode='42501';
  end if;
  if p_action='check' then return jsonb_build_object('ok',true); end if;
  if p_action in ('sent','failed','uncertain') then
    update club_private.mail_jobs set state=p_action,updated_at=now()
      where id=p_id and state='sending';
    return jsonb_build_object('ok',found);
  end if;
  if p_action<>'claim' or p_action is null then raise exception 'invalid action'; end if;
  if to_regclass('club_private.delivery_mode') is not null then
    perform from club_private.delivery_mode for share;
  end if;
  update club_private.mail_jobs set state='uncertain',updated_at=now()
    where state='sending' and updated_at<now()-interval '15 minutes';
  for j in select q.* from club_private.mail_jobs q where state='queued'
    and (kind<>'held' or not exists (
      select from public.registrations h join public.sessions hs on hs.id=h.session_id where h.id=q.source_id and h.status='held' and h.fee>0
        and least(h.created_at+public.hold_window(),public.registration_cutoff_tw(hs.date,hs.time,h.fee))>now()+interval '6 hours'))
    and (p_results or kind not in ('published','offer','finalized'))
    order by case when kind='finalized' then 2 when kind in ('published','offer') then 1 else 0 end,created_at limit 30 for update skip locked
  loop
    if j.kind in ('published','offer','finalized') then
      select jsonb_build_object('to',u.email,'semester',r.semester,'fee',r.semester_fee,'due',r.fee_due,
        'feeStatus',p.fee_status,'result',case when r.finalized then coalesce(a.result,'none') else coalesce(d.decision,'none') end)
      into payload from public.applications a join public.application_rounds r on r.id=a.round_id
      join auth.users u on u.id=a.user_id and u.email_confirmed_at is not null
      join public.profiles p on p.id=a.user_id and upper(p.sid)=upper(a.sid)
      left join public.application_decisions d on d.round_id=r.id and upper(d.sid)=upper(a.sid)
      where a.id=j.source_id and r.published and r.finalized=(j.kind='finalized')
        and ((j.kind='finalized' and a.result='single')
          or (j.kind='published' and d.decision='member' and not d.promoted)
          or (j.kind='offer' and d.decision='member' and d.promoted and d.offer_requested
              and p.fee_status='unpaid' and (r.fee_due is null or r.fee_due >= (now() at time zone 'Asia/Taipei')::date)))
        and r.id=(select id from public.application_rounds order by created_at desc limit 1);
    else
      select jsonb_build_object('to',u.email,'title',c.title,'classId',c.id,'date',s.date,
        'time',s.time,'place',s.place,'fee',r.fee,'deadline',
        to_char((least(r.created_at+public.hold_window(),public.registration_cutoff_tw(s.date,s.time,r.fee))) at time zone 'Asia/Taipei','YYYY/MM/DD HH24:MI'))
      into payload from public.registrations r join public.classes c on c.id=r.class_id
      join public.sessions s on s.id=r.session_id and s.class_id=c.id
      join auth.users u on u.id=r.user_id and u.email_confirmed_at is not null
      where r.id=j.source_id and s.date >= (now() at time zone 'Asia/Taipei')::date
        and ((j.kind='confirmed' and r.status='confirmed') or
          ( (j.kind='promoted' or (j.kind='held' and r.fee>0 and least(r.created_at+public.hold_window(),public.registration_cutoff_tw(s.date,s.time,r.fee))<=now()+interval '6 hours')) and r.status='held' and least(r.created_at+public.hold_window(),public.registration_cutoff_tw(s.date,s.time,r.fee))>now()));
    end if;
    test_id := (to_jsonb(j)->>'test_recipient')::uuid;
    if test_id is not null and payload is not null then
      select u.email into destination from auth.users u join public.profiles p on p.id=u.id
        join club_private.staff_access a on a.user_id=p.id
        where u.id=test_id and u.email_confirmed_at is not null and p.role='staff';
      if destination is null then payload := null;
      else
        payload := payload || jsonb_build_object('to',destination);
        if payload ? 'title' then payload := payload || jsonb_build_object('title','【測試】'||(payload->>'title')); end if;
        if payload ? 'semester' then payload := payload || jsonb_build_object('semester','【測試】'||(payload->>'semester')); end if;
      end if;
    end if;
    if payload->>'to' is not null then
      update club_private.mail_jobs set state='sending',updated_at=now() where id=j.id;
      return payload || jsonb_build_object('copy',(select value->'body' from public.settings where key='cms_mail'),'id',j.id,'kind',case when j.kind='offer' then 'published' else j.kind end,'offer',j.kind='offer');
    end if;
    update club_private.mail_jobs set state='skipped',updated_at=now() where id=j.id;
  end loop;
  return null;
end $$;
commit;
