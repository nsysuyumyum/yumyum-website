begin;
create or replace function public.parse_transfer_at(p text) returns timestamp
language plpgsql stable as $$
declare t timestamp;
begin
  if coalesce(p, '') !~ '^\d{4}-\d{2}-\d{2} ([01]\d|2[0-3]):[0-5]\d$' then return null; end if;
  begin t := p::timestamp; exception when others then return null; end;
  if t > (now() at time zone 'Asia/Taipei') then return null; end if;
  return t;
end $$;
create or replace function public.complete_registration(p_reg uuid, p_friends text default '', p_last5 text default '', p_transfer_at text default '')
returns jsonb
language plpgsql security definer set search_path = public as $$
declare r public.registrations; c public.classes; t timestamp;
begin
  if auth.uid() is null then return jsonb_build_object('ok', false, 'code', 'login_required'); end if;
  select * into r from public.registrations where id = p_reg and user_id = auth.uid() for update;
  if not found then return jsonb_build_object('ok', false, 'code', 'not_found'); end if;
  if r.status = 'cancelled' then
    return jsonb_build_object('ok', false, 'code', case when r.cancel_reason = 'expired' then 'expired' else 'cancelled' end);
  end if;
  if r.status <> 'held' then return jsonb_build_object('ok', true, 'code', 'already_done', 'status', r.status); end if;
  if r.created_at <= now() - public.hold_window() then   -- 超過 24 小時：取消，需要重新報名
    update public.registrations set status = 'cancelled', cancel_reason = 'expired' where id = r.id;
    return jsonb_build_object('ok', false, 'code', 'expired');
  end if;
  select * into c from public.classes where id = r.class_id;
  if r.fee > 0 then
    if coalesce(p_last5, '') !~ '^[0-9]{5}$' then return jsonb_build_object('ok', false, 'code', 'last5_required'); end if;
    t := public.parse_transfer_at(p_transfer_at);
    if t is null then return jsonb_build_object('ok', false, 'code', 'transfer_at_required'); end if;
    if t < date_trunc('minute', r.created_at at time zone 'Asia/Taipei') then
      return jsonb_build_object('ok', false, 'code', 'before_hold');
    end if;
    update public.registrations set friends = left(coalesce(p_friends, ''), 200), last5 = p_last5, transfer_at = t, status = 'reviewing', paid_at = now()
      where id = r.id returning * into r;
  else
    update public.registrations set friends = left(coalesce(p_friends, ''), 200), status = 'confirmed' where id = r.id returning * into r;
  end if;
  return jsonb_build_object('ok', true, 'code', 'completed', 'status', r.status);
end $$;

-- 防止幹部同時加人、換場次或縮減名額時超收。與報名流程鎖定同一場次。
create or replace function public.guard_seat() returns trigger
language plpgsql security definer set search_path = '' as $$
declare cap integer;
begin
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
drop trigger if exists guard_seat on public.registrations;
create trigger guard_seat before insert or update of class_id, session_id, status, sid, created_at on public.registrations
for each row execute function public.guard_seat();

create or replace function public.guard_capacity() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.capacity < old.capacity and new.capacity < (select count(*) from public.registrations x
      where x.session_id = new.id and public.reg_live(x)) then
    raise exception 'session_capacity_exceeded' using errcode = '23514';
  end if;
  return new;
end $$;
drop trigger if exists guard_capacity on public.sessions;
create trigger guard_capacity before update of capacity on public.sessions for each row execute function public.guard_capacity();

-- 不修改舊資料。新增及編輯時檢查日期與必填文字。
alter table public.application_rounds drop constraint if exists round_schedule_valid;
alter table public.application_rounds add constraint round_schedule_valid check (
  close_at > open_at and (publish_at is null or publish_at >= close_at)
  and (fee_due is null or fee_due >= (coalesce(publish_at,close_at) at time zone 'Asia/Taipei')::date)
  and btrim(semester, E' \t\n\r　') <> ''
) not valid;
alter table public.classes drop constraint if exists class_signup_valid;
alter table public.classes add constraint class_signup_valid check (
  btrim(title, E' \t\n\r　') <> '' and single_open >= member_open
  and (public_open is null or public_open >= single_open)
) not valid;
alter table public.profiles drop constraint if exists profile_text_valid;
alter table public.profiles add constraint profile_text_valid check (
  btrim(name, E' \t\n\r　') <> '' and (dept is null or btrim(dept, E' \t\n\r　') <> '')
) not valid;

-- 在同一筆交易檢查原草稿、儲存新名單並視需要公布。
create or replace function public.save_club_decisions(p_round uuid, p_members text[], p_previous text[], p_publish boolean)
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
  if exists(select from unnest(p_members) m where not exists(
    select from public.applications a join public.profiles p on p.id=a.user_id
    where a.round_id=p_round and upper(a.sid)=m and upper(p.sid)=m and p.role <> 'staff'
  )) then return jsonb_build_object('ok',false,'code','not_applied'); end if;
  delete from public.application_decisions where round_id=p_round;
  insert into public.application_decisions(round_id,sid,decision)
    select distinct p_round,upper(a.sid),case when upper(a.sid)=any(p_members) then 'member' else 'single' end
    from public.applications a join public.profiles p on p.id=a.user_id
    where a.round_id=p_round and upper(a.sid)=upper(p.sid) and p.role <> 'staff';
  if p_publish then
    result := public.staff_publish_results(p_round);
    if (result->>'ok')::boolean is not true then raise sqlstate 'P4001'; end if;
    return result;
  end if;
  return jsonb_build_object('ok',true);
exception when sqlstate 'P4001' then return result;
end $$;
revoke all on function public.save_club_decisions(uuid,text[],text[],boolean) from public;
grant execute on function public.save_club_decisions(uuid,text[],text[],boolean) to authenticated;
revoke execute on function public.save_club_decisions(uuid,text[],text[],boolean) from anon;
revoke execute on function public.guard_seat(), public.guard_capacity() from public, anon, authenticated;
commit;
