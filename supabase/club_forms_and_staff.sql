begin;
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
create or replace function public.submit_application(p_round uuid, p_phone text default '', p_answers jsonb default '{}')
returns jsonb
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); p public.profiles; r public.application_rounds; q jsonb; answer jsonb;
begin
  if uid is null then return jsonb_build_object('ok', false, 'code', 'login_required'); end if;
  select * into p from public.profiles where id = uid;
  if p.role = 'staff' then return jsonb_build_object('ok',false,'code','staff_no_signup'); end if;
  if p.sid is null then return jsonb_build_object('ok', false, 'code', 'profile_incomplete'); end if;
  select * into r from public.application_rounds where id = p_round for share;
  if not found then return jsonb_build_object('ok', false, 'code', 'not_found'); end if;
  if now() < r.open_at then return jsonb_build_object('ok', false, 'code', 'not_open'); end if;
  if now() > r.close_at or r.published then return jsonb_build_object('ok', false, 'code', 'closed'); end if;
  if jsonb_typeof(coalesce(p_answers,'{}')) <> 'object' then
    return jsonb_build_object('ok', false, 'code', 'invalid_answer');
  end if;
  for q in select value from jsonb_array_elements(r.questions) where jsonb_typeof(value)='object' loop
    answer := p_answers -> (q->>'id');
    if answer is null or answer in ('null'::jsonb,'[]'::jsonb) or btrim(answer #>> '{}')='' then
      if q->>'required'='true' then
        return jsonb_build_object('ok', false, 'code', 'invalid_answer');
      end if;
    elsif q->>'type'='multi' then
      if jsonb_typeof(answer)<>'array' then
        return jsonb_build_object('ok', false, 'code', 'invalid_answer');
      end if;
      if exists(select from jsonb_array_elements(answer) opt where jsonb_typeof(opt)<>'string'
          or not coalesce((q->'options') ? (opt #>> '{}'),false)) then
        return jsonb_build_object('ok', false, 'code', 'invalid_answer');
      end if;
    elsif jsonb_typeof(answer)<>'string' or (q->>'type'='single' and not coalesce((q->'options') ? (answer #>> '{}'),false)) then
      return jsonb_build_object('ok', false, 'code', 'invalid_answer');
    end if;
  end loop;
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
update club_private.staff_access set scope='both' where scope <> 'both';
alter table club_private.staff_access alter column scope set default 'both';
alter table club_private.staff_access drop constraint if exists staff_full_access;
alter table club_private.staff_access add constraint staff_full_access check (scope='both');
create or replace function public.club_set_staff(p_user uuid, p_expected_role text, p_expected_scope text,
  p_action text, p_title text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  old_role text;
  old_scope text;
  staff_job boolean := p_action='both';
begin
  if public.club_staff_directory() is null or p_user is null or p_user=auth.uid() then
    return jsonb_build_object('ok',false,'code','forbidden');
  end if;
  if p_action is null or (not staff_job and p_action <> 'general')
     or char_length(coalesce(p_title,'')) > 40 then
    return jsonb_build_object('ok',false,'code','invalid');
  end if;
  select role into old_role from public.profiles where id=p_user for update;
  select scope into old_scope from club_private.staff_access where user_id=p_user for update;
  if old_role is null or old_role is distinct from p_expected_role or old_scope is distinct from p_expected_scope
     or (not staff_job and old_role <> 'staff') then
    return jsonb_build_object('ok',false,'code','stale');
  end if;
  update public.profiles set role=case when staff_job then 'staff' else p_action end,
    staff_title=case when staff_job then nullif(btrim(p_title),'') end where id=p_user;
  if staff_job then
    insert into club_private.staff_access(user_id,scope) values(p_user,p_action)
    on conflict(user_id) do update set scope=excluded.scope;
  else
    delete from club_private.staff_access where user_id=p_user;
  end if;
  return jsonb_build_object('ok',true);
end $$;
commit;
