begin;
-- 付費報名須先提交匯款資料，僅能由已通過社務權限檢查的幹部確認。
create or replace function club_private.require_payment_review() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    if old.fee > 0 and old.fee is distinct from new.fee then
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
create trigger require_payment_review before insert or update of status,fee on public.registrations
  for each row execute function club_private.require_payment_review();
commit;
