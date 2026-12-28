-- Run after schema.sql and gmail.sql. Existing activities remain unassigned.
begin;
alter table public.classes add column if not exists round_id uuid references public.application_rounds(id) on delete restrict;
alter table public.classes add column if not exists archived boolean not null default false;
create index if not exists classes_round on public.classes(round_id);

create or replace function club_private.archive_check() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if tg_table_name='classes' then
    if new.archived and not old.archived and exists(select from public.registrations r
      where r.class_id=new.id and r.status in ('held','reviewing') and public.reg_live(r)) then
      raise exception 'archive_pending';
    end if;
  else
    if tg_table_name='registrations' then
      if new.status='cancelled' then return new; end if;
    end if;
    perform from public.classes where id=new.class_id and not archived for share;
    if not found then raise exception 'class_archived'; end if;
  end if;
  return new;
end $$;
drop trigger if exists check_archive on public.classes;
create trigger check_archive before update of archived on public.classes for each row execute function club_private.archive_check();
do $$ declare t text; begin
  foreach t in array array['registrations','waitlist','lottery_entries'] loop
    execute format('drop trigger if exists check_archive on public.%I',t);
    execute format('create trigger check_archive before insert or update on public.%I for each row execute function club_private.archive_check()',t);
  end loop;
end $$;

-- The row and its sessions are restored together. Never cascade away dependent history.
create table if not exists club_private.recycle (
  id uuid primary key default gen_random_uuid(), source text not null, item jsonb not null,
  slots jsonb, removed_at timestamptz not null default now(), removed_by uuid
);
revoke all on club_private.recycle from public,anon,authenticated;
create or replace function club_private.keep_deleted() returns trigger
language plpgsql security definer set search_path='' as $$
declare row_data jsonb := to_jsonb(old); key_id text := row_data->>'id'; slots jsonb;
begin
  if pg_trigger_depth()>1 then return old; end if;
  if tg_table_name in ('classes','sessions') then
    if exists(select from public.registrations where case when tg_table_name='classes' then class_id else session_id end=key_id)
      or exists(select from public.waitlist where case when tg_table_name='classes' then class_id else session_id end=key_id)
      or exists(select from public.lottery_entries where case when tg_table_name='classes' then class_id else session_id end=key_id)
      then raise exception 'history_in_use'; end if;
    if tg_table_name='classes' then
      select jsonb_agg(to_jsonb(s)) into slots from public.sessions s where class_id=key_id;
    end if;
  elsif tg_table_name='profiles' then
    if row_data->>'role'<>'general' or exists(select from public.registrations where user_id=key_id::uuid)
      or exists(select from public.applications where user_id=key_id::uuid)
      or exists(select from public.waitlist where user_id=key_id::uuid)
      or exists(select from public.lottery_entries where user_id=key_id::uuid)
      then raise exception 'history_in_use'; end if;
  elsif tg_table_name='registrations' then
    if (row_data->>'fee')::int>0 and row_data->>'status' in ('reviewing','confirmed') then raise exception 'history_in_use'; end if;
  elsif tg_table_name='applications' then
    if exists(select from public.application_rounds where id=(row_data->>'round_id')::uuid and published) then raise exception 'history_in_use'; end if;
  end if;
  insert into club_private.recycle(source,item,slots,removed_by) values(tg_table_name,row_data,slots,auth.uid());
  return old;
end $$;
do $$ declare t text; begin
  foreach t in array array['classes','sessions','registrations','profiles','applications','news','blog','albums','recipes'] loop
    execute format('drop trigger if exists keep_deleted on public.%I',t);
    execute format('create trigger keep_deleted before delete on public.%I for each row execute function club_private.keep_deleted()',t);
  end loop;
end $$;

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
  if current_setting('club.restoring',true)='yes' then return null; end if;
  select recipient into new.test_recipient from club_private.delivery_mode for share;
  return new;
end $$;
drop trigger if exists tag_delivery on club_private.mail_jobs;
create trigger tag_delivery before insert on club_private.mail_jobs for each row execute function club_private.tag_delivery();

create or replace function public.club_operations(p_action text default 'list', p_id uuid default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare rec club_private.recycle; target uuid; choices jsonb; bin jsonb; ops boolean:=coalesce(public.is_staff(),false);
  content boolean:=coalesce(public.can_edit_content(),false);
begin
  if not ops and not content then return jsonb_build_object('ok',false,'code','forbidden'); end if;
  if p_action='restore' then
    select * into rec from club_private.recycle where id=p_id for update;
    if not found or not (case when rec.source in ('news','blog','recipes','albums') then content else ops end)
      then return jsonb_build_object('ok',false,'code','unavailable'); end if;
    perform set_config('club.restoring','yes',true);
    execute format('insert into public.%I select * from jsonb_populate_record(null::public.%I,$1)',rec.source,rec.source) using rec.item;
    if rec.slots is not null then
      insert into public.sessions select * from jsonb_populate_recordset(null::public.sessions,rec.slots);
    end if;
    perform set_config('club.restoring','no',true);
    delete from club_private.recycle where id=p_id;
    return jsonb_build_object('ok',true);
  end if;
  if ops then
    select coalesce(jsonb_agg(jsonb_build_object('id',u.id,'email',u.email,'name',p.name) order by u.email),'[]') into choices
      from auth.users u join public.profiles p on p.id=u.id join club_private.staff_access a on a.user_id=p.id
      where p.role='staff' and u.email_confirmed_at is not null and u.email is not null;
    if p_action in ('test','live') then
      perform from club_private.delivery_mode for update;
      if exists(select from club_private.mail_jobs where state='sending') then return jsonb_build_object('ok',false,'code','sending'); end if;
      if p_action='test' and not exists(select from jsonb_array_elements(choices) e where e->>'id'=p_id::text)
        then return jsonb_build_object('ok',false,'code','recipient'); end if;
      update club_private.delivery_mode set recipient=case when p_action='test' then p_id end;
      if p_action='test' then
        update club_private.mail_jobs set test_recipient=p_id where state='queued' and test_recipient is null;
      end if;
    end if;
    select recipient into target from club_private.delivery_mode;
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('id',id,'source',source,'label',coalesce(item->>'title',item->>'name',item->>'date',item->>'id'),'at',removed_at)
    order by removed_at desc),'[]') into bin from club_private.recycle
    where case when source in ('news','blog','recipes','albums') then content else ops end;
  return jsonb_build_object('ok',true,'recipient',target,'choices',choices,'bin',bin);
end $$;
revoke all on function public.club_operations(text,uuid) from public,anon;
grant execute on function public.club_operations(text,uuid) to authenticated;
revoke all on function club_private.keep_deleted(),club_private.archive_check(),club_private.tag_delivery() from public,anon,authenticated;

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
