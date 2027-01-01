-- Apply last, after schema, Gmail, operations and the registration deadline updates.
begin;
alter table public.application_rounds add column if not exists fee_due_at timestamptz;
alter table public.application_rounds add column if not exists member_limit int check (member_limit > 0);
-- Old date-only deadlines include the entire final day in Taiwan.
update public.application_rounds set fee_due_at=(fee_due+1)::timestamp at time zone 'Asia/Taipei'
  where fee_due_at is null and fee_due is not null;
alter table public.application_rounds drop constraint if exists fee_time_valid;
alter table public.application_rounds add constraint fee_time_valid
  check (fee_due_at is null or fee_due_at > coalesce(publish_at,close_at)) not valid;
alter table public.application_decisions
  add column if not exists wait_rank int,
  add column if not exists pay_by timestamptz,
  add column if not exists expired_at timestamptz;
alter table public.application_decisions drop constraint if exists application_decisions_wait_rank_check;
alter table public.application_decisions add constraint application_decisions_wait_rank_check check (wait_rank > 0);
create unique index if not exists unique_round_rank on public.application_decisions(round_id,wait_rank);
alter table club_private.mail_jobs drop constraint if exists mail_jobs_kind_check;
alter table club_private.mail_jobs add constraint mail_jobs_kind_check check
  (kind in ('held','promoted','confirmed','published','offer','finalized','eventExpired','memberExpired'));

-- The saved list is editable only through the ranked, optimistic-concurrency RPC.
revoke insert,update,delete on public.application_decisions from anon,authenticated;
revoke execute on function public.staff_set_decision(uuid,text,text),
  public.staff_promote_waitlist(text,uuid),public.save_club_decisions(uuid,text[],text[],boolean),
  public.staff_publish_results(uuid) from public,anon,authenticated;

create or replace function club_private.notify_expired() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if new.fee>0 and new.user_id is not null then
    insert into club_private.mail_jobs(source_id,kind) values(new.id,'eventExpired') on conflict do nothing;
  end if;
  return new;
end $$;
drop trigger if exists expired_notice on public.registrations;
create trigger expired_notice after update of status on public.registrations for each row
  when (old.status='held' and new.status='cancelled' and new.cancel_reason='expired')
  execute function club_private.notify_expired();

-- Lock each session before checking capacity. The existing promotion mail trigger
-- looks up the new registration when the waiting row changes to promoted.
create or replace function club_private.fill_sessions() returns void
language plpgsql security definer set search_path='' as $$
declare s public.sessions; c public.classes; w record;
begin
  for s in select x.* from public.sessions x
    where public.session_end_tw(x.date,x.time)>now()
      and exists(select from public.waitlist q where q.session_id=x.id and q.status='waiting')
    order by x.id for update skip locked
  loop
    select * into c from public.classes where id=s.class_id;
    for w in select q.id as ticket,p.*,public.effective_role(p) as tier
      from public.waitlist q join public.profiles p on p.id=q.user_id
      where q.class_id=c.id and q.session_id=s.id and q.status='waiting' and p.role<>'staff'
      and p.sid is not null and not exists(select from public.registrations r
        where r.class_id=c.id and (r.user_id=q.user_id or upper(r.sid)=upper(p.sid)) and r.status<>'cancelled')
      order by case public.effective_role(p) when 'member' then 1 when 'single' then 2 else 3 end,
        q.created_at,q.id for update of q
    loop
      exit when (select count(*) from public.registrations where session_id=s.id and status<>'cancelled')>=s.capacity;
      continue when public.registration_cutoff_tw(s.date,s.time,public.fee_for(c,w.tier))<=now();
      insert into public.registrations(class_id,session_id,user_id,name,sid,dept,email,kind,status,fee)
        values(c.id,s.id,w.id,w.name,w.sid,w.dept,w.email,case when w.tier='general' then 'guest' else w.tier end,
          'held',public.fee_for(c,w.tier))
        on conflict (class_id,user_id) where status<>'cancelled' and user_id is not null do nothing;
      if found then update public.waitlist set status='promoted' where id=w.ticket; end if;
    end loop;
  end loop;
end $$;

create or replace function club_private.process_deadlines() returns void
language plpgsql security definer set search_path='' as $$
declare r public.application_rounds; lost record; replacement text;
begin
  if not pg_try_advisory_xact_lock(41602,981) then return; end if;
  perform public.expire_holds();
  perform club_private.fill_sessions();
  -- The profile payment fields belong to the current round only.
  select * into r from public.application_rounds order by created_at desc limit 1 for update;
  if not found or not r.published or r.finalized or r.semester_fee<=0 then return; end if;
  for lost in select d.sid,a.id from public.application_decisions d
    join public.applications a on a.round_id=d.round_id and upper(a.sid)=upper(d.sid)
    join public.profiles p on p.id=a.user_id and upper(p.sid)=upper(d.sid)
    where d.round_id=r.id and d.decision='member' and d.expired_at is null
      and coalesce(d.pay_by,r.fee_due_at)<=now() and p.role<>'staff' and p.fee_status='unpaid' and not p.fee_paid
    order by d.sid for update of p,d
  loop
    update public.application_decisions set decision='single',expired_at=now(),demoted=true
      where round_id=r.id and sid=lost.sid;
    insert into club_private.mail_jobs(source_id,kind) values(lost.id,'memberExpired') on conflict do nothing;
    select d.sid into replacement from public.application_decisions d
      join public.applications a on a.round_id=d.round_id and upper(a.sid)=upper(d.sid)
      join public.profiles p on p.id=a.user_id and upper(p.sid)=upper(d.sid)
      where d.round_id=r.id and d.decision='single' and d.wait_rank is not null
        and d.expired_at is null and not d.demoted and p.role<>'staff' and p.fee_status='unpaid'
      order by d.wait_rank limit 1 for update of d,p;
    if found then
      update public.application_decisions set decision='member',pay_by=now()+interval '48 hours'
        where round_id=r.id and sid=replacement;
    end if;
  end loop;
end $$;
revoke all on function club_private.notify_expired(),club_private.fill_sessions(),club_private.process_deadlines()
  from public,anon,authenticated;

create or replace function public.save_ranked_decisions(p_round uuid, p_members text[], p_previous text[], p_publish boolean, p_wait text[], p_old_wait text[])
returns jsonb language plpgsql security definer set search_path = '' as $$
declare result jsonb; previous text[];
begin
  if public.is_staff() is not true then return jsonb_build_object('ok',false,'code','forbidden'); end if;
  perform from public.application_rounds where id=p_round and not published for update;
  if not found then return jsonb_build_object('ok',false,'code','already_published'); end if;
  select array(select upper(sid) from public.application_decisions where round_id=p_round and decision='member' order by 1) into previous;
  if previous is distinct from array(select unnest(p_previous) order by 1) then
    return jsonb_build_object('ok',false,'code','changed');
  end if;
  if p_members is null or (p_publish and cardinality(p_members)=0) then return jsonb_build_object('ok',false,'code','empty'); end if;
  if p_publish and exists(select from public.application_rounds where id=p_round
      and member_limit < (select count(distinct sid) from unnest(p_members) sid))
    then return jsonb_build_object('ok',false,'code','over_limit'); end if;
  if exists(select from unnest(p_members) m where not exists(
    select from public.applications a join public.profiles p on p.id=a.user_id
    where a.round_id=p_round and upper(a.sid)=m and upper(p.sid)=m and p.role <> 'staff'
  )) then return jsonb_build_object('ok',false,'code','not_applied'); end if;
  if array(select upper(sid) from public.application_decisions where round_id=p_round and wait_rank is not null order by wait_rank)
     is distinct from p_old_wait then return jsonb_build_object('ok',false,'code','changed'); end if;
  if p_wait is null or cardinality(p_wait)<>(select count(distinct x) from unnest(p_wait) x)
    or p_wait && p_members or exists(select from unnest(p_wait) x where not exists(
      select from public.applications a join public.profiles p on a.user_id=p.id
      where a.round_id=p_round and upper(a.sid)=x and upper(p.sid)=x and p.role<>'staff'))
    then return jsonb_build_object('ok',false,'code','bad_rank'); end if;
  if p_publish and exists(select from public.application_rounds where id=p_round and semester_fee>0
    and (fee_due_at is null or fee_due_at<=now())) then return jsonb_build_object('ok',false,'code','overdue'); end if;
  delete from public.application_decisions where round_id=p_round;
  insert into public.application_decisions(round_id,sid,decision)
    select distinct p_round,upper(a.sid),case when upper(a.sid)=any(p_members) then 'member' else 'single' end
    from public.applications a join public.profiles p on p.id=a.user_id
    where a.round_id=p_round and upper(a.sid)=upper(p.sid) and p.role <> 'staff';
  update public.application_decisions set wait_rank=array_position(p_wait,upper(sid))
    where round_id=p_round and upper(sid)=any(p_wait);
  if p_publish then
    result := public.staff_publish_results(p_round);
    if (result->>'ok')::boolean is not true then raise sqlstate 'P4001'; end if;
    if exists(select from public.application_rounds where id=p_round and semester_fee=0) then
      update public.profiles set fee_paid=true,fee_status='paid' where role<>'staff' and upper(sid) in
        (select upper(sid) from public.application_decisions where round_id=p_round and decision='member');
    end if;
    return result;
  end if;
  return jsonb_build_object('ok',true);
exception when sqlstate 'P4001' then return result;
end $$;
revoke all on function public.save_ranked_decisions from public,anon;
grant execute on function public.save_ranked_decisions to authenticated;
create or replace function public.staff_finalize_round(p_round uuid)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare m int; unpaid int;
begin
  if not public.is_staff() then return jsonb_build_object('ok', false, 'code', 'forbidden'); end if;
  perform 1 from public.application_rounds where id = p_round and published and not finalized for update;
  if not found then return jsonb_build_object('ok', false, 'code', 'not_reconciling'); end if;
  select count(*), count(*) filter (where p.fee_status <> 'paid') into m, unpaid
    from public.profiles p join public.application_decisions d on upper(d.sid) = upper(p.sid)
    where d.round_id = p_round and d.decision = 'member' and p.role <> 'staff';
  if m = 0 and not exists(select from public.application_decisions where round_id=p_round and expired_at is not null) then return jsonb_build_object('ok', false, 'code', 'empty'); end if;
  if unpaid > 0 then return jsonb_build_object('ok', false, 'code', 'unpaid', 'count', unpaid); end if;
  update public.applications a set result = coalesce((select case when d.expired_at is not null then 'none' else d.decision end from public.application_decisions d where d.round_id = p_round and upper(d.sid) = upper(a.sid)), 'none')
    where a.round_id = p_round;
  update public.profiles p set
    role = coalesce((select case when d.expired_at is not null then 'general' else d.decision end from public.application_decisions d where d.round_id = p_round and upper(d.sid) = upper(p.sid)), 'general')
    where p.role <> 'staff';
  update public.profiles set fee_paid = false, fee_status = 'unpaid', fee_last5 = null, fee_transfer_at = null where role not in ('staff', 'member');
  update public.application_rounds set finalized = true, finalized_at = now() where id = p_round;
  return jsonb_build_object('ok', true, 'member', m);
end $$;
create or replace function public.submit_semester_fee(p_last5 text, p_transfer_at text default '')
returns jsonb
language plpgsql security definer set search_path = public as $$
declare p public.profiles; t timestamp;
begin
  select * into p from public.profiles where id = auth.uid() for update;
  if not found then return jsonb_build_object('ok', false, 'code', 'login_required'); end if;
  if exists(select from public.application_decisions d join public.application_rounds r on r.id=d.round_id
    where upper(d.sid)=upper(p.sid) and r.published and not r.finalized and r.semester_fee>0
      and (d.expired_at is not null or (d.decision='member' and coalesce(d.pay_by,r.fee_due_at)<=now()))) then
    return jsonb_build_object('ok',false,'code','overdue');
  end if;
  -- 對帳期間中選者可以繳費（這時生效身分還是非社員）
  if public.effective_role(p) <> 'member' and not exists (
      select 1 from public.application_decisions d join public.application_rounds r on r.id = d.round_id
      where r.published and not r.finalized and d.decision = 'member' and upper(d.sid) = upper(p.sid)) then
    return jsonb_build_object('ok', false, 'code', 'not_member');
  end if;
  if coalesce(p_last5, '') !~ '^[0-9]{5}$' then return jsonb_build_object('ok', false, 'code', 'last5_required'); end if;
  t := public.parse_transfer_at(p_transfer_at);
  if t is null then return jsonb_build_object('ok', false, 'code', 'transfer_at_required'); end if;
  if p.fee_status = 'paid' then return jsonb_build_object('ok', true, 'code', 'already_paid'); end if;
  perform set_config('app.fee_submit', 'on', true);
  update public.profiles set fee_last5 = p_last5, fee_transfer_at = t, fee_status = 'reviewing' where id = p.id;
  perform set_config('app.fee_submit', 'off', true);
  return jsonb_build_object('ok', true, 'code', 'submitted');
end $$;
create or replace function public.my_application(p_round uuid default null)
returns jsonb
language sql stable security definer set search_path = public as $$
  select case when a.id is null then null else jsonb_build_object('id', a.id, 'created_at', a.created_at,
    'result', case when r.finalized then coalesce(a.result, 'none') when r.published then coalesce(d.decision, 'none') end,
    'demoted', coalesce(d.demoted, false),
    'expired', d.expired_at is not null,
    'rank', case when r.published then d.wait_rank end,
    'payBy', case when r.published then to_char(d.pay_by at time zone 'Asia/Taipei','YYYY-MM-DD"T"HH24:MI:SS') end) end
  from public.application_rounds r
  left join public.applications a on a.round_id = r.id and a.user_id = auth.uid()
  left join public.application_decisions d on d.round_id = r.id and upper(d.sid) = upper(a.sid)
  where r.id = coalesce(p_round, (select id from public.application_rounds order by created_at desc limit 1))
$$;

create or replace function public.club_mail_worker(p_key text,p_action text,p_id uuid default null,p_results boolean default false)
returns jsonb language plpgsql security definer set search_path='' as $$
declare j club_private.mail_jobs; payload jsonb; test_id uuid; destination text;
begin
  if not exists(select from club_private.mail_key where secret=p_key) then
    raise exception 'unauthorized' using errcode='42501';
  end if;
  if p_action='tick' then
    perform club_private.process_deadlines();
    return jsonb_build_object('ok',true);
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
    if j.kind='memberExpired' then
      select jsonb_build_object('to',u.email,'semester',r.semester) into payload
        from public.applications a join public.application_rounds r on r.id=a.round_id
        join public.application_decisions d on d.round_id=a.round_id and upper(d.sid)=upper(a.sid)
        join auth.users u on u.id=a.user_id and u.email_confirmed_at is not null
        where a.id=j.source_id and d.expired_at is not null;
    elsif j.kind in ('published','offer','finalized') then
      select jsonb_build_object('to',u.email,'semester',r.semester,'fee',r.semester_fee,'due',to_char(coalesce(d.pay_by,r.fee_due_at) at time zone 'Asia/Taipei','YYYY/MM/DD HH24:MI'),
        'feeStatus',p.fee_status,'result',case when r.finalized then coalesce(a.result,'none') else coalesce(d.decision,'none') end)
      into payload from public.applications a join public.application_rounds r on r.id=a.round_id
      join auth.users u on u.id=a.user_id and u.email_confirmed_at is not null
      join public.profiles p on p.id=a.user_id and upper(p.sid)=upper(a.sid)
      left join public.application_decisions d on d.round_id=r.id and upper(d.sid)=upper(a.sid)
      where a.id=j.source_id and r.published and r.finalized=(j.kind='finalized')
        and (j.kind='finalized' or p.fee_status<>'unpaid' or coalesce(d.pay_by,r.fee_due_at)>now() or r.semester_fee=0)
        and ((j.kind='finalized' and a.result='single')
          or (j.kind='published' and d.decision='member' and not d.promoted)
          or (j.kind='offer' and d.decision='member' and d.promoted and d.offer_requested
              and p.fee_status='unpaid' and (coalesce(d.pay_by,r.fee_due_at) is null or coalesce(d.pay_by,r.fee_due_at)>now())))
        and r.id=(select id from public.application_rounds order by created_at desc limit 1);
    else
      select jsonb_build_object('to',u.email,'title',c.title,'classId',c.id,'date',s.date,
        'time',s.time,'place',s.place,'fee',r.fee,'deadline',
        to_char((least(r.created_at+public.hold_window(),public.registration_cutoff_tw(s.date,s.time,r.fee))) at time zone 'Asia/Taipei','YYYY/MM/DD HH24:MI'))
      into payload from public.registrations r join public.classes c on c.id=r.class_id
      join public.sessions s on s.id=r.session_id and s.class_id=c.id
      join auth.users u on u.id=r.user_id and u.email_confirmed_at is not null
      where r.id=j.source_id and ((j.kind='eventExpired' and r.status='cancelled' and r.cancel_reason='expired' and r.fee>0)
        or (s.date >= (now() at time zone 'Asia/Taipei')::date
        and ((j.kind='confirmed' and r.status='confirmed') or
          ( (j.kind='promoted' or (j.kind='held' and r.fee>0 and least(r.created_at+public.hold_window(),public.registration_cutoff_tw(s.date,s.time,r.fee))<=now()+interval '6 hours')) and r.status='held' and least(r.created_at+public.hold_window(),public.registration_cutoff_tw(s.date,s.time,r.fee))>now()))));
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
