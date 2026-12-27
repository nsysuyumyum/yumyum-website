-- 只允許本人取消尚未完成的保留。與 complete_registration 鎖定同一筆報名。
create or replace function public.cancel_registration_hold(p_reg uuid)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  r public.registrations%rowtype;
  reason text;
begin
  select * into r from public.registrations
    where id = p_reg and user_id = auth.uid() for update;
  if not found then return jsonb_build_object('ok',false,'code','not_found'); end if;
  if r.status = 'cancelled' and r.cancel_reason = 'user_cancelled' then
    return jsonb_build_object('ok',true,'code','user_cancelled');
  end if;
  if r.status <> 'held' then return jsonb_build_object('ok',false,'code','changed'); end if;
  reason := case when r.created_at <= now() - public.hold_window() then 'expired' else 'user_cancelled' end;
  update public.registrations set status = 'cancelled', cancel_reason = reason where id = r.id;
  return jsonb_build_object('ok',true,'code',reason);
end;
$$;
revoke all on function public.cancel_registration_hold(uuid) from public, anon;
grant execute on function public.cancel_registration_hold(uuid) to authenticated;
