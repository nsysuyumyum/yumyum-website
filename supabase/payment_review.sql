begin;
-- 內定名單只依學號連結既有帳號，保留同一筆報名及原本的名額。
create or replace function club_private.link_reserved_profile() returns trigger
language plpgsql security definer set search_path = '' as $$
declare matched public.profiles;
begin
  if new.kind <> 'reserved' or new.request_id is not null then return new; end if;
  if tg_op='UPDATE' and old.user_id is not null then return new; end if;
  new.sid := upper(btrim(new.sid));
  select * into matched from public.profiles where sid=nullif(new.sid,'');
  if new.user_id is not null and new.user_id is distinct from matched.id then
    raise exception 'reserved account mismatch';
  end if;
  if matched.id is not null then
    new.user_id := matched.id;
    new.name := matched.name;
    new.dept := matched.dept;
    new.email := matched.email;
  end if;
  return new;
end $$;
revoke all on function club_private.link_reserved_profile() from public,anon,authenticated;
drop trigger if exists bind_reserved_profile on public.registrations;
create trigger bind_reserved_profile before insert or update of sid on public.registrations
  for each row execute function club_private.link_reserved_profile();

-- 付費報名須先提交匯款資料，僅能由已通過社務權限檢查的幹部確認。
create or replace function club_private.require_payment_review() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    if old.kind <> 'reserved' or old.request_id is not null or old.user_id is not null then
      if (old.name, old.sid, old.dept, old.email, old.kind) is distinct from
         (new.name, new.sid, new.dept, new.email, new.kind) then
        raise exception 'registration identity is fixed';
      end if;
    end if;
    if (old.kind <> 'reserved' or old.request_id is not null) and old.fee is distinct from new.fee then
      raise exception 'registration fee is fixed';
    end if;
    if new.status = old.status then return new; end if;
  end if;
  if new.fee > 0 then
    if new.status = 'reviewing' and (tg_op <> 'UPDATE' or old.status <> 'held'
        or new.paid_at is null or new.transfer_at is null or coalesce(new.last5,'') !~ '^[0-9]{5}$') then
      raise exception 'payment details required';
    end if;
    if new.status = 'confirmed' and (tg_op <> 'UPDATE' or old.status <> 'reviewing'
        or not public.is_staff() or old.paid_at is null or old.transfer_at is null
        or coalesce(old.last5,'') !~ '^[0-9]{5}$' or new.last5 is distinct from old.last5
        or new.transfer_at is distinct from old.transfer_at or new.user_id is distinct from old.user_id) then
      raise exception 'staff reconciliation required';
    end if;
  end if;
  return new;
end $$;
revoke all on function club_private.require_payment_review() from public,anon,authenticated;
drop trigger if exists require_payment_review on public.registrations;
create trigger require_payment_review before insert or update of status,fee,name,sid,dept,email,kind on public.registrations
  for each row execute function club_private.require_payment_review();

-- 舊內定名單僅補上可唯一對應的帳號，不覆蓋其他人的報名或重複佔位。
update public.registrations r set sid = p.sid
from public.profiles p
where r.kind='reserved' and r.request_id is null and r.user_id is null
  and r.status <> 'cancelled' and upper(btrim(r.sid)) = p.sid
  and not exists (
    select from public.registrations other
    where other.class_id=r.class_id and other.id<>r.id and other.status <> 'cancelled'
      and (other.user_id=p.id or upper(btrim(other.sid))=p.sid)
  );
commit;
