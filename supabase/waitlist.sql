-- Existing YUMYUM projects: run this whole file once in Supabase SQL Editor.

-- Registration, queue, seat counts and both promotion notifications. Keeps the current MAIL_KEY.

begin;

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
  if (select count(*) from public.registrations x where x.session_id = s.id and public.reg_live(x)) >= s.capacity then
    return jsonb_build_object('ok', false, 'code', 'full');
  end if;

  -- 鎖住這個場次：同一時間只有一個人能幫這個場次「數人數＋寫入」（真正的判斷在這裡）
  select * into s from public.sessions where id = p_session for update;
  select * into c from public.classes where id = s.class_id;

  err := public.check_eligible(c, p);
  if err is not null then return err; end if;
  if s.date < public.today_tw() then return jsonb_build_object('ok', false, 'code', 'session_over'); end if;
  if c.mode = 'lottery' then return jsonb_build_object('ok', false, 'code', 'use_lottery'); end if;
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
      from public.sessions x where x.class_id = c.id and x.id <> s.id and x.date >= public.today_tw()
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
  if s.date < public.today_tw() then return jsonb_build_object('ok',false,'code','session_over'); end if;
  if c.mode='lottery' then return jsonb_build_object('ok',false,'code','use_lottery'); end if;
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

create or replace function public.staff_set_decision(p_round uuid, p_sid text, p_decision text)
returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_staff() then return jsonb_build_object('ok', false, 'code', 'forbidden'); end if;
  if p_decision not in ('member', 'single') then return jsonb_build_object('ok', false, 'code', 'bad_request'); end if;
  perform 1 from public.application_rounds where id = p_round and published and not finalized for update;
  if not found then return jsonb_build_object('ok', false, 'code', 'not_reconciling'); end if;
  if p_decision='member' then
    if exists (select from public.application_rounds where id=p_round and fee_due < public.today_tw()) then
      return jsonb_build_object('ok',false,'code','overdue');
    end if;
    if not exists(select from public.application_decisions where round_id=p_round and upper(sid)=upper(p_sid) and decision='single') then
      return jsonb_build_object('ok',false,'code','not_waiting');
    end if;
  end if;
  if p_decision = 'single' and exists (select 1 from public.profiles where upper(sid) = upper(p_sid) and fee_status = 'paid') then
    return jsonb_build_object('ok', false, 'code', 'already_paid');
  end if;
  update public.application_decisions set decision = p_decision, demoted = (p_decision = 'single')
    where round_id = p_round and upper(sid) = upper(p_sid);
  if not found then return jsonb_build_object('ok', false, 'code', 'not_found'); end if;
  if p_decision = 'member' then
    update public.profiles set fee_paid = false, fee_status = 'unpaid', fee_last5 = null, fee_transfer_at = null where upper(sid) = upper(p_sid);
  end if;
  return jsonb_build_object('ok', true);
end $$;

create index if not exists waitlist_session_waiting_idx on public.waitlist(session_id) where status='waiting';
drop function if exists public.seat_counts(text);
drop function if exists public.seat_counts_upcoming();


create or replace function public.seat_counts(p_class text)
returns table (session_id text, capacity int, taken int, has_waitlist boolean)
language sql stable security definer set search_path = public as $$
  select s.id, s.capacity,
         (select count(*)::int from public.registrations r where r.session_id = s.id and public.reg_live(r)),
         exists(select from public.waitlist w where w.session_id=s.id and w.status='waiting')
  from public.sessions s where s.class_id = p_class order by s.date, s.id
$$;

create or replace function public.seat_counts_upcoming()
returns table (session_id text, capacity int, taken int, has_waitlist boolean)
language sql stable security definer set search_path = public as $$
  select s.id, s.capacity,
         (select count(*)::int from public.registrations r where r.session_id = s.id and public.reg_live(r)),
         exists(select from public.waitlist w where w.session_id=s.id and w.status='waiting')
  from public.sessions s
  where s.class_id in (select class_id from public.sessions where date >= public.today_tw())
  order by s.date, s.id
$$;

grant execute on function public.seat_counts, public.seat_counts_upcoming to anon, authenticated;


create table if not exists club_private.mail_key (
  singleton boolean primary key default true check (singleton),
  secret text not null default (gen_random_uuid()::text || gen_random_uuid()::text)
);
insert into club_private.mail_key default values on conflict do nothing;
create table if not exists club_private.mail_jobs (
  id uuid primary key default gen_random_uuid(),
  source_id uuid not null,
  kind text not null check (kind in ('held','promoted','confirmed','published','finalized')),
  state text not null default 'queued' check (state in ('queued','sending','sent','skipped','uncertain','failed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(source_id,kind)
);
revoke all on club_private.mail_jobs, club_private.mail_key from public,anon,authenticated;
create index if not exists mail_ready on club_private.mail_jobs(created_at) where state='queued';

-- Existing installations may rerun this file. Previously sent messages stay sent.
alter table public.application_decisions add column if not exists promoted boolean not null default false;
alter table public.application_decisions add column if not exists offer_requested boolean not null default false;
alter table club_private.mail_jobs drop constraint if exists mail_jobs_kind_check;
alter table club_private.mail_jobs add constraint mail_jobs_kind_check
  check (kind in ('held','promoted','confirmed','published','offer','finalized'));

create or replace function club_private.track_promotion() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if new.decision is distinct from old.decision then
    new.promoted := new.decision='member' and exists (
      select from public.application_rounds where id=new.round_id and published and not finalized);
    new.offer_requested := false;
    update club_private.mail_jobs j set state='skipped',updated_at=now()
      from public.applications a where a.id=j.source_id and a.round_id=new.round_id
      and upper(a.sid)=upper(new.sid) and j.kind in ('offer','published') and j.state='queued';
    if new.promoted then
      insert into club_private.mail_jobs(source_id,kind)
        select a.id,'offer' from public.applications a
        join public.profiles p on p.id=a.user_id and upper(p.sid)=upper(a.sid)
        join auth.users u on u.id=p.id and u.email_confirmed_at is not null and u.email is not null
        where a.round_id=new.round_id and upper(a.sid)=upper(new.sid) and p.role<>'staff'
        on conflict(source_id,kind) do update set state='queued',created_at=now(),updated_at=now()
          where club_private.mail_jobs.state in ('skipped','failed','sent');
      new.offer_requested := found;
    end if;
  end if;
  return new;
end $$;
revoke all on function club_private.track_promotion() from public,anon,authenticated;
drop trigger if exists track_promotion on public.application_decisions;
create trigger track_promotion before update of decision on public.application_decisions
  for each row execute function club_private.track_promotion();

drop function if exists public.staff_queue_offer(uuid,text);

create or replace function club_private.enqueue_mail() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if tg_table_name='registrations' then
    if new.user_id is not null and new.kind <> 'reserved' and new.status in ('held','confirmed') then
      insert into club_private.mail_jobs(source_id,kind) values(new.id,new.status) on conflict do nothing;
    end if;
  elsif tg_table_name='waitlist' then
    -- staff_promote_waitlist inserts the hold before updating the waitlist in one transaction.
    insert into club_private.mail_jobs(source_id,kind)
    select r.id,'promoted'
    from public.registrations r where r.user_id is not null
      and r.session_id=new.session_id and r.user_id=new.user_id and r.status='held'
      and r.created_at=now() on conflict do nothing;
  elsif new.published then
    if (not old.published) or (new.finalized and not old.finalized) then
      insert into club_private.mail_jobs(source_id,kind)
      select a.id,case when new.finalized then 'finalized' else 'published' end
      from public.applications a where a.round_id=new.id and a.user_id is not null
        and ((new.finalized and a.result='single') or (not new.finalized and exists (
          select from public.application_decisions d where d.round_id=new.id and upper(d.sid)=upper(a.sid)
            and d.decision='member'))) on conflict do nothing;
    end if;
  end if;
  return new;
end $$;
revoke all on function club_private.enqueue_mail() from public,anon,authenticated;
drop trigger if exists mail_registration on public.registrations;
create trigger mail_registration after insert or update of status on public.registrations
  for each row execute function club_private.enqueue_mail();
drop trigger if exists mail_waitlist on public.waitlist;
create trigger mail_waitlist after update of status on public.waitlist
  for each row when (old.status='waiting' and new.status='promoted') execute function club_private.enqueue_mail();
drop trigger if exists mail_results on public.application_rounds;
create trigger mail_results after update of published,finalized on public.application_rounds
  for each row execute function club_private.enqueue_mail();

-- The worker may only claim one pending message or acknowledge an in-flight message.
create or replace function public.club_mail_worker(p_key text,p_action text,p_id uuid default null,p_results boolean default false)
returns jsonb language plpgsql security definer set search_path='' as $$
declare j club_private.mail_jobs; payload jsonb;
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
  update club_private.mail_jobs set state='uncertain',updated_at=now()
    where state='sending' and updated_at<now()-interval '15 minutes';
  for j in select q.* from club_private.mail_jobs q where state='queued'
    and (kind<>'held' or not exists (
      select from public.registrations h where h.id=q.source_id and h.status='held' and h.fee>0
        and h.created_at+public.hold_window()>now()+interval '6 hours'))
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
        to_char((r.created_at+public.hold_window()) at time zone 'Asia/Taipei','YYYY/MM/DD HH24:MI'))
      into payload from public.registrations r join public.classes c on c.id=r.class_id
      join public.sessions s on s.id=r.session_id and s.class_id=c.id
      join auth.users u on u.id=r.user_id and u.email_confirmed_at is not null
      where r.id=j.source_id and s.date >= (now() at time zone 'Asia/Taipei')::date
        and ((j.kind='confirmed' and r.status='confirmed') or
          ( (j.kind='promoted' or (j.kind='held' and r.fee>0 and r.created_at+public.hold_window()<=now()+interval '6 hours')) and r.status='held' and r.created_at+public.hold_window()>now()));
    end if;
    if payload->>'to' is not null then
      update club_private.mail_jobs set state='sending',updated_at=now() where id=j.id;
      return payload || jsonb_build_object('id',j.id,'kind',case when j.kind='offer' then 'published' else j.kind end,'offer',j.kind='offer');
    end if;
    update club_private.mail_jobs set state='skipped',updated_at=now() where id=j.id;
  end loop;
  return null;
end $$;
revoke all on function public.club_mail_worker(text,text,uuid,boolean) from public,authenticated;
grant execute on function public.club_mail_worker(text,text,uuid,boolean) to anon;
commit;
notify pgrst, 'reload schema';
