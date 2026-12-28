begin;
-- 活動及社課由幹部指定候補者，沿用現有的遞補寄信觸發器。
-- 保留單參數版本供尚未更新的正式站使用。新版部署後再移除舊函式。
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
notify pgrst, 'reload schema';
commit;
