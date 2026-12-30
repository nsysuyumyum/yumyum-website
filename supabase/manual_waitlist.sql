begin;
-- 活動及社課由幹部指定候補者，沿用現有的遞補寄信觸發器。
-- 保留單參數版本供尚未更新的正式站使用。新版部署後再移除舊函式。
-- 舊場次無可辨識的結束時間時以台灣當日午夜截止。
create or replace function public.session_end_tw(d date, slot text) returns timestamptz
language sql immutable as $$
  select coalesce(d + substring(btrim(slot) from '(?:^|[-–—~～至][[:space:]]*)((?:[01]?[0-9]|2[0-3]):[0-5][0-9])$')::time,
                  (d+1)::timestamp) at time zone 'Asia/Taipei'
$$;

create or replace function public.registration_cutoff_tw(d date, slot text, amount int) returns timestamptz
language sql immutable as $$
  select coalesce(
    case when amount > 0 then
      ((d + substring(btrim(slot) from '^((?:[01]?[0-9]|2[0-3]):[0-5][0-9])(?:$|[[:space:]]*[-–—~～至])')::time)
        at time zone 'Asia/Taipei') - interval '3 hours'
    end, public.session_end_tw(d,slot))
$$;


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
  if public.session_end_tw(s.date,s.time)<=now() then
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
  if public.registration_cutoff_tw(s.date,s.time,public.fee_for(c,p.role))<=now() then
    return jsonb_build_object('ok',false,'code','payment_closed');
  end if;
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
