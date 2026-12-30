begin;
create or replace function public.check_eligible(c public.classes, p public.profiles) returns jsonb
language plpgsql stable as $$
declare t timestamptz;
begin
  if p.role = 'staff' then return jsonb_build_object('ok', false, 'code', 'staff_no_signup'); end if;  -- 幹部不報名、不佔名額
  if p.sid is null or p.sid = '' then return jsonb_build_object('ok', false, 'code', 'profile_incomplete'); end if;
  if c.members_only and p.role = 'general' then return jsonb_build_object('ok', false, 'code', 'members_only'); end if;
  t := public.open_at(c, p.role);
  if t is null or now() < t then return jsonb_build_object('ok', false, 'code', 'not_open', 'open_at', t); end if;
  return null;
end $$;
alter table public.classes drop column if exists signup;
commit;
