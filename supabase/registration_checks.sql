-- YUMYUM registration checks. Existing projects only. No data changes.

begin;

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
  if s.date < public.today_tw() then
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

create or replace function public.lottery_enter(p_session text, p_request uuid default null)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); p public.profiles; s public.sessions; c public.classes; err jsonb;
begin
  if uid is null then return jsonb_build_object('ok', false, 'code', 'login_required'); end if;
  select * into p from public.profiles where id = uid;
  p.role := public.effective_role(p);
  select * into s from public.sessions where id = p_session for share;
  if not found then return jsonb_build_object('ok', false, 'code', 'not_found'); end if;
  if s.date < public.today_tw() then return jsonb_build_object('ok', false, 'code', 'session_over'); end if;
  select * into c from public.classes where id = s.class_id;
  if c.mode <> 'lottery' then return jsonb_build_object('ok', false, 'code', 'not_lottery'); end if;
  err := public.check_eligible(c, p);
  if err is not null then return err; end if;
  begin
    insert into public.lottery_entries (class_id, session_id, user_id, request_id) values (c.id, s.id, uid, p_request);
  exception when unique_violation then
    return jsonb_build_object('ok', false, 'code', 'already_entered');
  end;
  return jsonb_build_object('ok', true, 'code', 'entered');
end $$;

create or replace function public.staff_run_lottery(p_class text)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare c public.classes; s public.sessions; e record; cnt int; fee int; won int := 0; lost int := 0;
begin
  if not public.is_staff() then return jsonb_build_object('ok', false, 'code', 'forbidden'); end if;
  select * into c from public.classes where id = p_class;
  perform public.expire_holds(p_class);
  for s in select * from public.sessions where class_id = p_class and date >= public.today_tw() for update loop
    select count(*) into cnt from public.registrations where session_id = s.id and status <> 'cancelled';
    for e in select le.*, p.role, p.name, p.sid, p.dept, p.email from public.lottery_entries le join public.profiles p on p.id = le.user_id
             where le.session_id = s.id and le.result = 'pending'
             order by public.tier_rank(p.role), random() loop
      if cnt < s.capacity then
        fee := public.fee_for(c, e.role);
        insert into public.registrations (class_id, session_id, user_id, name, sid, dept, email, kind, status, fee)
        values (c.id, s.id, e.user_id, e.name, e.sid, e.dept, e.email, case when e.role = 'general' then 'guest' else e.role end, 'held', fee)
        on conflict do nothing;
        update public.lottery_entries set result = 'won' where id = e.id;
        cnt := cnt + 1; won := won + 1;
      else
        update public.lottery_entries set result = 'lost' where id = e.id;
        lost := lost + 1;
      end if;
    end loop;
  end loop;
  return jsonb_build_object('ok', true, 'won', won, 'lost', lost);
end $$;

create or replace function public.submit_application(p_round uuid, p_phone text default '', p_answers jsonb default '{}')
returns jsonb
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); p public.profiles; r public.application_rounds;
begin
  if uid is null then return jsonb_build_object('ok', false, 'code', 'login_required'); end if;
  select * into p from public.profiles where id = uid;
  if p.role = 'staff' then return jsonb_build_object('ok',false,'code','staff_no_signup'); end if;
  if p.sid is null then return jsonb_build_object('ok', false, 'code', 'profile_incomplete'); end if;
  select * into r from public.application_rounds where id = p_round for share;
  if not found then return jsonb_build_object('ok', false, 'code', 'not_found'); end if;
  if now() < r.open_at then return jsonb_build_object('ok', false, 'code', 'not_open'); end if;
  if now() > r.close_at or r.published then return jsonb_build_object('ok', false, 'code', 'closed'); end if;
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
