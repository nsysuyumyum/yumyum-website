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

create or replace function club_private.enqueue_mail() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if tg_table_name='registrations' then
    if new.user_id is not null and new.kind <> 'reserved' and new.status in ('held','confirmed') then
      insert into club_private.mail_jobs(source_id,kind) values(new.id,new.status) on conflict do nothing;
    end if;
  elsif tg_table_name='waitlist' then
    -- staff_promote_waitlist inserts the hold before updating the waitlist in one transaction.
    update club_private.mail_jobs j set kind='promoted'
    from public.registrations r where j.source_id=r.id and j.kind='held' and j.state='queued'
      and r.session_id=new.session_id and r.user_id=new.user_id and r.status='held'
      and r.created_at=now();
  elsif new.published then
    if (not old.published) or (new.finalized and not old.finalized) then
      insert into club_private.mail_jobs(source_id,kind)
      select id,case when new.finalized then 'finalized' else 'published' end
      from public.applications where round_id=new.id and user_id is not null on conflict do nothing;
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
  for j in select * from club_private.mail_jobs where state='queued'
    and (p_results or kind not in ('published','finalized'))
    order by (kind in ('published','finalized')),created_at limit 30 for update skip locked
  loop
    if j.kind in ('published','finalized') then
      select jsonb_build_object('to',u.email,'semester',r.semester,'fee',r.semester_fee,'due',r.fee_due,
        'demoted',d.demoted,'result',case when r.finalized then coalesce(a.result,'none') else coalesce(d.decision,'none') end)
      into payload from public.applications a join public.application_rounds r on r.id=a.round_id
      join auth.users u on u.id=a.user_id and u.email_confirmed_at is not null
      left join public.application_decisions d on d.round_id=r.id and upper(d.sid)=upper(a.sid)
      where a.id=j.source_id and r.published and r.finalized=(j.kind='finalized')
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
          (j.kind in ('held','promoted') and r.status='held' and r.created_at+public.hold_window()>now()));
    end if;
    if payload->>'to' is not null then
      update club_private.mail_jobs set state='sending',updated_at=now() where id=j.id;
      return payload || jsonb_build_object('id',j.id,'kind',j.kind);
    end if;
    update club_private.mail_jobs set state='skipped',updated_at=now() where id=j.id;
  end loop;
  return null;
end $$;
revoke all on function public.club_mail_worker(text,text,uuid,boolean) from public,authenticated;
grant execute on function public.club_mail_worker(text,text,uuid,boolean) to anon;
commit;
select secret as mail_key from club_private.mail_key;
