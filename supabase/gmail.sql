-- Run after schema.sql. No historical notifications are imported.
begin;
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
select secret as mail_key from club_private.mail_key;
