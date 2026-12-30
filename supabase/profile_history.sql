begin;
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
    if (row_data->>'fee')::int>0 and row_data->>'status' in ('reviewing','confirmed') then raise exception 'history_in_use'; end if;
  elsif tg_table_name='applications' then
    if exists(select from public.application_rounds where id=(row_data->>'round_id')::uuid and published) then raise exception 'history_in_use'; end if;
  end if;
  return old;
end $$;
commit;
