-- Run after schema.sql and gmail.sql. Existing activities remain unassigned.
begin;
alter table public.classes add column if not exists round_id uuid references public.application_rounds(id) on delete restrict;
create index if not exists classes_round on public.classes(round_id);

-- Retire the former features only when neither contains user data.
lock table public.classes in access exclusive mode;
do $$ begin
  if exists (select from information_schema.columns where table_schema='public' and table_name='classes' and column_name='archived') then
    if exists(select from public.classes where archived) then raise exception 'archived_events_exist'; end if;
  end if;
  if to_regclass('club_private.recycle') is not null then
    lock table club_private.recycle in access exclusive mode;
    if exists(select from club_private.recycle) then raise exception 'recycle_not_empty'; end if;
  end if;
end $$;
drop trigger if exists check_archive on public.classes;
drop trigger if exists check_archive on public.registrations;
drop trigger if exists check_archive on public.waitlist;
drop trigger if exists check_archive on public.lottery_entries;
drop function if exists club_private.archive_check();
alter table public.classes drop column if exists archived;

-- 刪除會員資料時保留候補與舊抽籤紀錄，與報名、申請的處理方式一致。
alter table public.waitlist alter column user_id drop not null,
  drop constraint if exists waitlist_user_id_fkey,
  add constraint waitlist_user_id_fkey foreign key (user_id) references public.profiles(id) on delete set null;
alter table public.lottery_entries alter column user_id drop not null,
  drop constraint if exists lottery_entries_user_id_fkey,
  add constraint lottery_entries_user_id_fkey foreign key (user_id) references public.profiles(id) on delete set null;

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
do $$ declare t text; begin
  foreach t in array array['classes','sessions','registrations','profiles','applications','news','blog','albums','recipes'] loop
    execute format('drop trigger if exists keep_deleted on public.%I',t);
    execute format('drop trigger if exists protect_history on public.%I',t);
    if t in ('classes','sessions','registrations','profiles','applications') then
      execute format('create trigger protect_history before delete on public.%I for each row execute function club_private.protect_history()',t);
    end if;
  end loop;
end $$;
drop function if exists club_private.keep_deleted();

-- Pin test jobs to a staff account. Turning testing off never releases them to members.
create table if not exists club_private.delivery_mode (
  singleton boolean primary key default true check(singleton), recipient uuid
);
insert into club_private.delivery_mode default values on conflict do nothing;
revoke all on club_private.delivery_mode from public,anon,authenticated;
alter table club_private.mail_jobs add column if not exists test_recipient uuid;
create or replace function club_private.tag_delivery() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  select recipient into new.test_recipient from club_private.delivery_mode for share;
  return new;
end $$;
drop trigger if exists tag_delivery on club_private.mail_jobs;
create trigger tag_delivery before insert on club_private.mail_jobs for each row execute function club_private.tag_delivery();

create or replace function public.club_operations(p_action text default 'list', p_id uuid default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare target uuid; choices jsonb;
begin
  if public.staff_scope() is distinct from 'both' or p_action is null or p_action not in ('list','test','live') then
    return jsonb_build_object('ok',false,'code','forbidden');
  end if;
    select coalesce(jsonb_agg(jsonb_build_object('id',u.id,'email',u.email,'name',p.name) order by u.email),'[]') into choices
      from auth.users u join public.profiles p on p.id=u.id join club_private.staff_access a on a.user_id=p.id
      where p.role='staff' and u.email_confirmed_at is not null and u.email is not null;
    if p_action in ('test','live') then
      perform from club_private.delivery_mode for update;
      if exists(select from club_private.mail_jobs where state='sending') then return jsonb_build_object('ok',false,'code','sending'); end if;
      if p_action='test' and not exists(select from jsonb_array_elements(choices) e where e->>'id'=p_id::text)
        then return jsonb_build_object('ok',false,'code','recipient'); end if;
      update club_private.delivery_mode set recipient=case when p_action='test' then p_id end where singleton=true;
      -- 收件人於入列時決定，切換模式不得改寫既有工作。
    end if;
    select recipient into target from club_private.delivery_mode;
  return jsonb_build_object('ok',true,'recipient',target,'choices',choices);
end $$;
revoke all on function public.club_operations(text,uuid) from public,anon;
grant execute on function public.club_operations(text,uuid) to authenticated;
revoke all on function club_private.protect_history(),club_private.tag_delivery() from public,anon,authenticated;

drop table if exists club_private.recycle;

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
revoke all on function public.club_mail_worker(text,text,uuid,boolean) from public,authenticated;
grant execute on function public.club_mail_worker(text,text,uuid,boolean) to anon;
commit;
notify pgrst, 'reload schema';
