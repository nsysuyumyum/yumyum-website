-- 網站直寫不得改動身分來源。幹部任免由 club_set_staff 驗證社團帳號後執行。
create or replace function club_private.guard_member_fields() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  if current_user in ('anon','authenticated') then
    if new.email is distinct from old.email then
      raise exception 'Email 由登入帳號自動帶入' using errcode='42501';
    end if;
    if new.staff_title is distinct from old.staff_title then
      raise exception '請由社團帳號使用幹部任免功能修改職稱' using errcode='42501';
    end if;
  end if;
  return new;
end $$;
revoke all on function club_private.guard_member_fields() from public,anon,authenticated;
drop trigger if exists guard_member_fields on public.profiles;
create trigger guard_member_fields before update of email,staff_title on public.profiles
for each row execute function club_private.guard_member_fields();

-- 只從身分驗證服務讀取信箱，不採用表單傳入的值。
create or replace function club_private.profile_login_email() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  select u.email into new.email from auth.users u where u.id=new.id;
  return new;
end $$;
revoke all on function club_private.profile_login_email() from public,anon,authenticated;
drop trigger if exists profile_login_email on public.profiles;
create trigger profile_login_email before insert on public.profiles
for each row execute function club_private.profile_login_email();

create or replace function club_private.sync_login_email() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  update public.profiles set email=new.email where id=new.id and email is distinct from new.email;
  return new;
end $$;
revoke all on function club_private.sync_login_email() from public,anon,authenticated;
drop trigger if exists sync_club_login_email on auth.users;
create trigger sync_club_login_email after update of email,email_confirmed_at on auth.users
for each row when (new.email is not null and new.email_confirmed_at is not null and
  (old.email is distinct from new.email or old.email_confirmed_at is null))
execute function club_private.sync_login_email();

alter table public.news drop constraint if exists news_category;
alter table public.news add constraint news_category check (type in ('notice','class','event'));
