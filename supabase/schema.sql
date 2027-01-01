-- =========================================================
-- YUMYUM 甜點研究社：Supabase 資料庫結構
-- 在 Supabase 後台 SQL Editor 整份貼上執行即可。
--
-- 搶名額的核心原則：
--   1. 名額只在資料庫判斷：register_session() 先鎖住場次，再數人數、寫入，同一瞬間只有一個人能操作同一場次
--   2. 唯一限制：同一個人同一堂課只能有一筆有效報名；同一個請求編號只會寫入一次（防連點、斷線重送）
--   3. 開放時間用伺服器時間 now() 判斷，依身分組順序：學期社員 → 單堂社員 → 非社員（幹部不報名）
--   4. RLS：一般使用者不能直接寫報名資料，只能透過函式
--   5. 場次結束時停止報名；保留名額 24 小時內沒完成自動取消（cancel_reason = expired），需要重新報名
--
-- 報名分兩步：
--   ① register_session()：只選場次 → 立刻保留名額（status = held）
--   ② complete_registration()：
--        免費（學期社員社課）：填共同參與人送出 → confirmed（報名成功，寄確認信）
--        付費（單堂社員、非社員、收費活動）：看繳費資訊、匯款後填共同參與人＋末五碼送出 → reviewing（待對帳）
--        → 幹部對帳後改成 confirmed（報名成功，寄確認信）
-- =========================================================

create extension if not exists pgcrypto;

-- ---------- 會員資料（對應 Supabase Auth 的使用者） ----------
create table if not exists public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  email       text,
  name        text,
  sid         text unique,                 -- 學號
  dept        text,                        -- 系級
  role        text not null default 'general' check (role in ('staff', 'member', 'single', 'general')),
  staff_title text,
  fee_paid    boolean not null default false,  -- 學期社費已對帳
  fee_status  text not null default 'unpaid' check (fee_status in ('unpaid', 'reviewing', 'paid')),
  fee_last5   text,                            -- 學期社費匯款末五碼
  last5       text,
  created_at  timestamptz not null default now()
);

-- ---------- 社課與活動 ----------
create table if not exists public.classes (
  id           text primary key,
  type         text not null default 'class' check (type in ('class', 'event')),
  title        text not null,
  description  text,
  members_only boolean not null default false,    -- 舊欄位，活動開放依各階段時間判定
  mode         text not null default 'first',  -- 一律依開放時間先報先贏
  member_open  timestamptz,
  single_open  timestamptz,
  public_open  timestamptz,
  fee          int not null default 0,            -- 非社員
  member_pays  boolean not null default false,    -- 學期社員也收同樣費用（預設免費）
  media        jsonb not null default '[]',
  art          text, tone text,
  created_at   timestamptz not null default now()
);

create table if not exists public.sessions (
  id        text primary key,
  class_id  text not null references public.classes (id) on delete cascade,
  date      date not null,
  time      text,
  place     text,
  capacity  int not null default 24 check (capacity >= 0)
);
create index if not exists sessions_class_idx on public.sessions (class_id);

-- ---------- 報名 ----------
create table if not exists public.registrations (
  id          uuid primary key default gen_random_uuid(),
  class_id    text not null references public.classes (id) on delete cascade,
  session_id  text not null references public.sessions (id) on delete cascade,
  user_id     uuid references public.profiles (id) on delete set null,  -- 內定人選可以沒有帳號
  name        text, sid text, dept text, email text,
  kind        text not null check (kind in ('member', 'single', 'guest', 'reserved')),  -- 幹部不報名、不佔名額
  friends     text,
  last5       text,
  status      text not null check (status in ('held', 'reviewing', 'confirmed', 'cancelled')),
  fee         int not null default 0,             -- 報名時應繳金額
  paid_at     timestamptz,                        -- 送出匯款資料的時間
  grp         text,                               -- 組別
  cancel_reason text,                             -- expired：保留名額超過 24 小時自動取消
  request_id  uuid unique,                        -- 防重送
  created_at  timestamptz not null default now()
);
-- 場次結束時停止報名；保留名額 24 小時內沒完成自動取消
alter table public.classes drop column if exists pay_deadline;
-- 各身分獨立決定是否收取相同的 fee
alter table public.classes drop column if exists single_fee;
alter table public.classes drop column if exists member_fee;
alter table public.classes add column if not exists member_pays boolean not null default false;
alter table public.registrations add column if not exists cancel_reason text;
-- 使用者自己填的匯款時間（台灣時間，到分鐘）；paid_at 是按送出的時間
alter table public.registrations add column if not exists transfer_at timestamp;
alter table public.profiles add column if not exists fee_transfer_at timestamp;   -- 學期社費的匯款時間
-- 學號格式：1 個大寫英文字母＋9 位數字（例：B124020000）；寫入前會先轉大寫、去空白，所以大小寫不同也算同一個學號（sid 本身是 unique）
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'profiles_sid_format') then
    alter table public.profiles add constraint profiles_sid_format check (sid is null or sid ~ '^[A-Z][0-9]{9}$');
  end if;
end $$;
create index if not exists reg_session_active_idx on public.registrations (session_id) where status <> 'cancelled';
-- 同一個人同一堂課只能有一筆有效報名
create unique index if not exists reg_one_per_user on public.registrations (class_id, user_id)
  where status <> 'cancelled' and user_id is not null;

-- ---------- 候補（額滿後排隊，由幹部手動遞補） ----------
create table if not exists public.waitlist (
  id          uuid primary key default gen_random_uuid(),
  class_id    text not null references public.classes (id) on delete cascade,
  session_id  text not null references public.sessions (id) on delete cascade,
  user_id     uuid references public.profiles (id) on delete set null,
  friends     text, last5 text,
  status      text not null default 'waiting' check (status in ('waiting', 'promoted', 'left')),
  created_at  timestamptz not null default now()
);
create unique index if not exists waitlist_one on public.waitlist (class_id, user_id) where status = 'waiting';

-- ---------- 抽籤登記 ----------
create table if not exists public.lottery_entries (
  id          uuid primary key default gen_random_uuid(),
  class_id    text not null references public.classes (id) on delete cascade,
  session_id  text not null references public.sessions (id) on delete cascade,
  user_id     uuid references public.profiles (id) on delete set null,
  friends     text, last5 text,
  result      text not null default 'pending' check (result in ('pending', 'won', 'lost')),
  request_id  uuid unique,
  created_at  timestamptz not null default now(),
  unique (class_id, user_id)
);

-- ---------- 學期社員申請 ----------
-- 一學期一輪：open_at 開放 → close_at 截止 → 幹部匯入結果 → 公布（published）
-- 申請期間（open_at 之後、公布之前）幹部以外的人一律視為「非社員」，公布後才換成新身分組
create table if not exists public.application_rounds (
  id           uuid primary key default gen_random_uuid(),
  semester     text not null,
  open_at      timestamptz not null,
  close_at     timestamptz not null,
  publish_at   timestamptz,                 -- 預計公布時間（顯示用）
  published    boolean not null default false,
  published_at timestamptz,
  semester_fee int not null default 0,
  member_limit int check (member_limit > 0),
  intro        text,
  questions    jsonb not null default '[]', -- 幹部自訂的問題
  next_open    text,                        -- 非申請期間顯示的「下次開放時間」說明
  created_at   timestamptz not null default now()
);
alter table public.application_rounds add column if not exists fee_due date;                                -- 社費繳費期限
alter table public.application_rounds add column if not exists finalized boolean not null default false;     -- 最終名單已定案
alter table public.application_rounds add column if not exists finalized_at timestamptz;
create table if not exists public.applications (
  id uuid primary key default gen_random_uuid(),
  round_id uuid references public.application_rounds (id) on delete cascade,
  user_id uuid references public.profiles (id) on delete set null,
  name text, sid text, dept text, email text, phone text,
  answers jsonb not null default '{}',
  result text check (result in ('member', 'single', 'none')),   -- 公布後才寫入
  created_at timestamptz not null default now(),
  unique (round_id, user_id)
);
-- 幹部匯入的結果（公布前只有幹部看得到）
create table if not exists public.application_decisions (
  round_id uuid references public.application_rounds (id) on delete cascade,
  sid      text not null,
  decision text not null check (decision in ('member', 'single')),
  primary key (round_id, sid)
);
alter table public.application_decisions add column if not exists demoted boolean not null default false;   -- 逾期未繳，幹部手動移到候補

create table if not exists public.news    (id text primary key default gen_random_uuid()::text, date date, type text, title text, body text, media jsonb default '[]', created_at timestamptz default now());
create table if not exists public.blog    (id text primary key default gen_random_uuid()::text, date date, author text, title text, body text, media jsonb default '[]', art text, tone text, created_at timestamptz default now());
create table if not exists public.recipes (id text primary key default gen_random_uuid()::text, title text, media jsonb default '[]', art text, tone text, created_at timestamptz default now());  -- 食譜只有名稱和 PDF（media）
alter table public.recipes drop constraint if exists recipes_require_pdf;
alter table public.recipes add constraint recipes_require_pdf check (
  media is not null and jsonb_typeof(media) = 'array' and media <> '[]'::jsonb
  and jsonb_path_query_array(media, '$[*] ? (@.src.type() == "string" && @.src != "" && @.pdf.name.type() == "string" && @.pdf.name != "")') = media
);
create table if not exists public.albums  (id text primary key default gen_random_uuid()::text, title text, date date, photos jsonb default '[]', art text, tone text, link text, created_at timestamptz default now());  -- 相簿：名稱、日期、雲端資料夾連結＋照片
alter table public.albums add column if not exists link text;
create table if not exists public.settings (key text primary key, value jsonb not null);

-- =========================================================
-- 共用函式
-- =========================================================
create or replace function public.my_role() returns text
language sql stable security definer set search_path = public as $$
  select role from public.profiles where id = auth.uid()
$$;


create schema if not exists club_private;
revoke all on schema club_private from public, anon, authenticated;
create table if not exists club_private.staff_access (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  scope text not null default 'both' constraint staff_full_access check (scope='both')
);
create table if not exists club_private.audit_log (
  logged_at timestamptz not null default clock_timestamp(),
  actor uuid, entity text not null, action text not null, target text
);
revoke all on all tables in schema club_private from public, anon, authenticated;
alter table club_private.staff_access enable row level security;
alter table club_private.audit_log enable row level security;

-- 任免權獨立於職稱和一般幹部職務，僅能由資料庫管理員指定一個社團帳號。
alter table club_private.staff_access add column if not exists appointing_account boolean not null default false;
create unique index if not exists one_appointing_account on club_private.staff_access(appointing_account)
  where appointing_account;

create or replace function public.club_staff_directory() returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when exists (
    select from club_private.staff_access a join public.profiles p on p.id=a.user_id
    where a.user_id=auth.uid() and a.appointing_account and a.scope='both' and p.role='staff'
  ) then (select jsonb_object_agg(user_id::text, scope) from club_private.staff_access) end
$$;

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
revoke all on function public.club_staff_directory(), public.club_set_staff(uuid,text,text,text,text) from public, anon;
grant execute on function public.club_staff_directory(), public.club_set_staff(uuid,text,text,text,text) to authenticated;

create or replace function public.staff_scope() returns text
language sql stable security definer set search_path = '' as $$
  select coalesce((select case
    when a.scope is null then 'unassigned'
    else a.scope end
    from public.profiles p left join club_private.staff_access a on a.user_id = p.id
    where p.id = auth.uid() and p.role = 'staff'), 'none')
$$;
-- 原本使用 is_staff 的社員、活動及申請作業均要求社務權限。
create or replace function public.is_staff() returns boolean
language sql stable set search_path = '' as $$
  select public.staff_scope() in ('operations','both')
$$;
create or replace function public.can_edit_content() returns boolean
language sql stable set search_path = '' as $$
  select public.staff_scope() in ('content','both')
$$;
create or replace function public.can_upload_media() returns boolean
language sql stable set search_path = '' as $$
  select public.staff_scope() in ('content','operations','both')
$$;

-- 既有相簿保持公開。新相簿預設限定活動，避免將已公開的物件誤標為私密。
alter table public.albums add column if not exists members_only boolean not null default false;
alter table public.albums alter column members_only set default true;
alter table public.classes add column if not exists single_pays boolean not null default true;
alter table public.classes add column if not exists general_pays boolean not null default true;
alter table public.albums add column if not exists class_id text references public.classes(id) on delete restrict;
update public.news set type='notice' where type is null or type not in ('notice','class','event');
alter table public.news alter column type set default 'notice', alter column type set not null;
alter table public.news drop constraint if exists news_category;
alter table public.news add constraint news_category check (type in ('notice','class','event'));
alter table public.classes drop constraint if exists classes_nonnegative;
alter table public.classes add constraint classes_nonnegative check (fee >= 0) not valid;
alter table public.registrations drop constraint if exists registrations_nonnegative;
alter table public.registrations add constraint registrations_nonnegative check (fee >= 0) not valid;
alter table public.application_rounds drop constraint if exists application_rounds_nonnegative;
alter table public.application_rounds add constraint application_rounds_nonnegative check (semester_fee >= 0) not valid;

create or replace function club_private.check_album() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and new.members_only is distinct from old.members_only
    and (jsonb_array_length(old.photos)>0 or jsonb_array_length(new.photos)>0) then
    raise exception '已有照片，請另建相簿';
  end if;
  if new.members_only <> (new.class_id is not null) then
    raise exception '限定相簿須選擇活動，公開相簿不應指定活動';
  end if;
  if new.members_only and (coalesce(new.link,'') <> '' or exists (
    select from jsonb_array_elements(new.photos) p
    where coalesce(p->>'src','') !~ '^private:[0-9a-f-]{36}[.](webp|jpg|png|gif)$'
  )) then
    raise exception '活動限定相簿僅接受私有儲存空間的圖片';
  end if;
  return new;
end $$;
drop trigger if exists check_album on public.albums;
create trigger check_album before insert or update on public.albums
for each row execute function club_private.check_album();

-- 實際生效的身分組：申請開放到最終名單定案之前，幹部以外一律是非社員
create or replace function public.effective_role(p public.profiles) returns text
language sql stable security definer set search_path = public as $$
  select case when p.role <> 'staff' and exists (
      select 1 from public.application_rounds r where r.open_at <= now() and not r.finalized)
    then 'general' else p.role end
$$;

create or replace function public.tier_rank(p_role text) returns int
language sql immutable as $$
  select case p_role when 'staff' then 0 when 'member' then 1 when 'single' then 2 when 'general' then 3 else 99 end
$$;

-- 某身分組的開放時間（沒填就沿用前一級）；幹部不報名，沒有開放時間
create or replace function public.open_at(c public.classes, p_role text) returns timestamptz
language sql immutable as $$
  select case p_role
    when 'member'  then c.member_open
    when 'single'  then coalesce(c.single_open, c.member_open)
    when 'general' then coalesce(c.public_open, c.single_open, c.member_open)
  end
$$;

create or replace function public.fee_for(c public.classes, p_role text) returns int
language sql immutable as $$
  select case p_role
    when 'single'  then case when c.single_pays then c.fee else 0 end
    when 'general' then case when c.general_pays then c.fee else 0 end
    when 'member'  then case when c.member_pays then c.fee else 0 end
    else 0 end
$$;

-- 伺服器時間（前端倒數用）
create or replace function public.server_now() returns timestamptz
language sql stable as $$ select now() $$;

-- 保留名額的期限：送出後 24 小時內要完成（付費的匯款並送出末五碼），超過自動取消、需要重新報名
create or replace function public.hold_window() returns interval language sql immutable as $$ select interval '24 hours' $$;
create or replace function public.today_tw() returns date language sql stable as $$ select (now() at time zone 'Asia/Taipei')::date $$;
-- 只保留歷史表，停用舊版登記及抽籤 RPC。
drop function if exists public.lottery_enter(text,uuid);
drop function if exists public.staff_run_lottery(text);
drop policy if exists lottery_entries_staff on public.lottery_entries;
update public.classes set mode='first' where mode <> 'first';
alter table public.classes drop constraint if exists classes_mode_check;
alter table public.classes add constraint classes_mode_check check (mode='first');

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
        at time zone 'Asia/Taipei')
    end, public.session_end_tw(d,slot))
$$;


-- 還佔著名額的報名（已取消、或保留超過 24 小時的不算）
create or replace function public.reg_live(r public.registrations) returns boolean language sql stable as $$
  select r.status <> 'cancelled' and not (r.status = 'held' and (r.created_at <= now() - public.hold_window()
    or exists(select from public.sessions s where s.id=r.session_id and public.registration_cutoff_tw(s.date,s.time,r.fee)<=now())))
$$;
-- 把逾期的保留名額改成已取消（報名、遞補前都會先做；幹部看名單前也可以呼叫）
create or replace function public.expire_holds(p_class text default null) returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  update public.registrations set status = 'cancelled', cancel_reason = 'expired'
   where status = 'held' and (p_class is null or class_id = p_class) and not public.reg_live(registrations);
  get diagnostics n = row_count;
  return n;
end $$;

-- 檢查能不能報名（不寫入）；回傳 null 表示可以，否則回傳原因
create or replace function public.check_eligible(c public.classes, p public.profiles) returns jsonb
language plpgsql stable as $$
declare t timestamptz;
begin
  if p.role = 'staff' then return jsonb_build_object('ok', false, 'code', 'staff_no_signup'); end if;  -- 幹部不報名、不佔名額
  if p.sid is null or p.sid = '' then return jsonb_build_object('ok', false, 'code', 'profile_incomplete'); end if;
  t := public.open_at(c, p.role);
  if t is null or now() < t then return jsonb_build_object('ok', false, 'code', 'not_open', 'open_at', t); end if;
  return null;
end $$;

-- =========================================================
-- 報名（先搶先贏）：整個網站最重要的函式
-- =========================================================
create or replace function public.register_session(p_session text, p_request uuid default null)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  p public.profiles;
  s public.sessions;
  c public.classes;
  err jsonb;
  cnt int;
  fee int;
  r public.registrations;
begin
  if uid is null then return jsonb_build_object('ok', false, 'code', 'login_required'); end if;

  -- 同一個請求重送：直接回傳上次的結果
  if p_request is not null then
    select * into r from public.registrations where request_id = p_request;
    if found then return jsonb_build_object('ok', true, 'code', 'duplicate_request', 'status', r.status, 'id', r.id); end if;
  end if;

  select * into p from public.profiles where id = uid;
  if not found then return jsonb_build_object('ok', false, 'code', 'profile_incomplete'); end if;
  p.role := public.effective_role(p);

  -- 快速檢查（不上鎖）：已經額滿的就直接回覆，不用排隊等鎖，搶名額尖峰時大幅減少等待
  select * into s from public.sessions where id = p_session;
  if not found then return jsonb_build_object('ok', false, 'code', 'not_found'); end if;
  if public.session_end_tw(s.date,s.time)<=now() then return jsonb_build_object('ok',false,'code','session_over'); end if;
  if (select count(*) from public.registrations x where x.session_id = s.id and public.reg_live(x)) >= s.capacity then
    return jsonb_build_object('ok', false, 'code', 'full');
  end if;

  -- 鎖住這個場次：同一時間只有一個人能幫這個場次「數人數＋寫入」（真正的判斷在這裡）
  select * into s from public.sessions where id = p_session for update;
  select * into c from public.classes where id = s.class_id;
  -- 同一帳號跨場次同時送出報名和候補時，依活動序列化檢查。
  perform pg_advisory_xact_lock(hashtextextended(c.id || ':' || uid::text, 0));

  err := public.check_eligible(c, p);
  if err is not null then return err; end if;
  if public.session_end_tw(s.date,s.time)<=now() then return jsonb_build_object('ok', false, 'code', 'session_over'); end if;
  if public.registration_cutoff_tw(s.date,s.time,public.fee_for(c,p.role))<=now() then
    return jsonb_build_object('ok',false,'code','payment_closed');
  end if;
  perform public.expire_holds(c.id);   -- 先取消這堂課逾期的保留名額（釋出名額，也讓本人能重新報名）

  if exists (select from public.waitlist w where w.class_id=c.id and w.user_id=uid and w.status='waiting') then
    return jsonb_build_object('ok',false,'code','already_waiting');
  end if;
  if exists (select 1 from public.registrations where class_id = c.id and user_id = uid and status <> 'cancelled') then
    return jsonb_build_object('ok', false, 'code', 'already_registered');
  end if;

  -- 有人候補時，所有身分都要等幹部指定遞補人選。
  if exists (select from public.waitlist w where w.session_id=s.id and w.status='waiting') then
    return jsonb_build_object('ok',false,'code','waitlist_only');
  end if;
  select count(*) into cnt from public.registrations where session_id = s.id and status <> 'cancelled';
  if cnt >= s.capacity then
    return jsonb_build_object('ok', false, 'code', 'full', 'others', (
      select coalesce(jsonb_agg(jsonb_build_object('session_id', x.id, 'left', x.capacity - (
        select count(*) from public.registrations y where y.session_id = x.id and y.status <> 'cancelled'))), '[]')
      from public.sessions x where x.class_id = c.id and x.id <> s.id and public.registration_cutoff_tw(x.date,x.time,public.fee_for(c,p.role))>now()
        and not exists (select from public.waitlist w where w.session_id=x.id and w.status='waiting')));
  end if;

  fee := public.fee_for(c, p.role);
  begin
    insert into public.registrations (class_id, session_id, user_id, name, sid, dept, email, kind, status, fee, request_id)
    values (c.id, s.id, uid, p.name, p.sid, p.dept, p.email,
            case when p.role = 'general' then 'guest' else p.role end, 'held', fee, p_request)
    returning * into r;
  exception when unique_violation then
    return jsonb_build_object('ok', false, 'code', 'already_registered');
  end;
  -- 已經取得名額的人就不用再候補

  return jsonb_build_object('ok', true, 'code', 'registered', 'status', r.status, 'fee', fee, 'id', r.id,
                            'left', s.capacity - cnt - 1);
end $$;

-- 第二步：完成報名（只能完成自己的、還在保留中的報名）
-- 匯款時間：'YYYY-MM-DD HH:MM'（24 小時制、台灣時間），必填、不能是未來
create or replace function public.parse_transfer_at(p text) returns timestamp
language plpgsql stable as $$
declare t timestamp;
begin
  if coalesce(p, '') !~ '^\d{4}-\d{2}-\d{2} ([01]\d|2[0-3]):[0-5]\d$' then return null; end if;
  begin t := p::timestamp; exception when others then return null; end;
  if t > (now() at time zone 'Asia/Taipei') then return null; end if;
  return t;
end $$;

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
  reason := case when not public.reg_live(r) then 'expired' else 'user_cancelled' end;
  update public.registrations set status = 'cancelled', cancel_reason = reason where id = r.id;
  return jsonb_build_object('ok',true,'code',reason);
end;
$$;
revoke all on function public.cancel_registration_hold(uuid) from public, anon;
grant execute on function public.cancel_registration_hold(uuid) to authenticated;

drop function if exists public.complete_registration(uuid, text, text);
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
  if not public.reg_live(r) then   -- 超過 24 小時：取消，需要重新報名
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

-- 剩餘名額（所有人都可以查，前端每 15～30 秒查一次）
create index if not exists waitlist_session_waiting_idx on public.waitlist(session_id) where status='waiting';
drop function if exists public.seat_counts(text);
drop function if exists public.seat_counts_upcoming();
create or replace function public.seat_counts(p_class text)
returns table (session_id text, capacity int, taken int, has_waitlist boolean)
language sql stable security definer set search_path = public as $$
  select s.id, s.capacity,
         (select count(*)::int from public.registrations r where r.session_id = s.id and public.reg_live(r)),
         exists(select from public.waitlist w where w.session_id=s.id and w.status='waiting')
  from public.sessions s where s.class_id = p_class order by s.date, s.id
$$;
-- 所有還沒結束的社課（有任何一個場次在今天以後）的剩餘名額：網頁開頁時一次查完，不用先知道有哪些社課
create or replace function public.seat_counts_upcoming()
returns table (session_id text, capacity int, taken int, has_waitlist boolean)
language sql stable security definer set search_path = public as $$
  select s.id, s.capacity,
         (select count(*)::int from public.registrations r where r.session_id = s.id and public.reg_live(r)),
         exists(select from public.waitlist w where w.session_id=s.id and w.status='waiting')
  from public.sessions s
  where s.class_id in (select class_id from public.sessions where date >= public.today_tw())
  order by s.date, s.id
$$;

-- =========================================================
-- 候補
-- =========================================================
create or replace function public.join_waitlist(p_session text)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); p public.profiles; s public.sessions; c public.classes; err jsonb; pos int;
begin
  if uid is null then return jsonb_build_object('ok', false, 'code', 'login_required'); end if;
  select * into p from public.profiles where id = uid;
  p.role := public.effective_role(p);
  select * into s from public.sessions where id = p_session for update;
  if not found then return jsonb_build_object('ok', false, 'code', 'not_found'); end if;
  select * into c from public.classes where id = s.class_id;
  -- 同一帳號跨場次同時送出報名和候補時，依活動序列化檢查。
  perform pg_advisory_xact_lock(hashtextextended(c.id || ':' || uid::text, 0));
  err := public.check_eligible(c, p);
  if err is not null then return err; end if;
  if exists (select 1 from public.registrations r where r.class_id = c.id and r.user_id = uid and public.reg_live(r)) then
    return jsonb_build_object('ok', false, 'code', 'already_registered');
  end if;
  if public.session_end_tw(s.date,s.time)<=now() then return jsonb_build_object('ok',false,'code','session_over'); end if;
  if public.registration_cutoff_tw(s.date,s.time,public.fee_for(c,p.role))<=now() then
    return jsonb_build_object('ok',false,'code','payment_closed');
  end if;
  if not exists(select from public.waitlist w where w.session_id=s.id and w.status='waiting')
    and (select count(*) from public.registrations r where r.session_id=s.id and public.reg_live(r)) < s.capacity then
    return jsonb_build_object('ok',false,'code','seat_available');
  end if;
  begin
    insert into public.waitlist (class_id, session_id, user_id) values (c.id, s.id, uid);
  exception when unique_violation then
    return jsonb_build_object('ok', false, 'code', 'already_waiting');
  end;
  select count(*) into pos from public.waitlist where session_id = s.id and status = 'waiting';
  return jsonb_build_object('ok', true, 'code', 'waiting', 'position', pos);
end $$;

-- 活動及社課由幹部指定候補者，沿用現有的遞補寄信觸發器。
drop function if exists public.staff_promote_waitlist(text);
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

-- =========================================================
-- 學期社員申請、公布結果、學期社費
-- =========================================================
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

-- 自己的申請與結果（公布前看不到結果）
-- 沒指定輪次就查最新一輪（網頁開「成為社員」頁時不用先等輪次資料，跟其他請求一起發）
create or replace function public.my_application(p_round uuid default null)
returns jsonb
language sql stable security definer set search_path = public as $$
  select case when a.id is null then null else jsonb_build_object('id', a.id, 'created_at', a.created_at,
    'result', case when r.finalized then coalesce(a.result, 'none') when r.published then coalesce(d.decision, 'none') end,
    'demoted', coalesce(d.demoted, false)) end
  from public.application_rounds r
  left join public.applications a on a.round_id = r.id and a.user_id = auth.uid()
  left join public.application_decisions d on d.round_id = r.id and upper(d.sid) = upper(a.sid)
  where r.id = coalesce(p_round, (select id from public.application_rounds order by created_at desc limit 1))
$$;

-- 幹部：公布結果 → 進入社費對帳（身分組先不動）
create or replace function public.staff_publish_results(p_round uuid)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare m int; sg int; deadline timestamptz;
begin
  if not public.is_staff() then return jsonb_build_object('ok', false, 'code', 'forbidden'); end if;
  select close_at into deadline from public.application_rounds where id = p_round and not published for update;
  if not found then return jsonb_build_object('ok', false, 'code', 'already_published'); end if;
  if now() <= deadline then return jsonb_build_object('ok',false,'code','still_open'); end if;
  select count(*) filter (where decision = 'member'), count(*) filter (where decision = 'single') into m, sg
    from public.application_decisions where round_id = p_round;
  if m = 0 then return jsonb_build_object('ok', false, 'code', 'empty'); end if;
  if exists (select 1 from public.application_decisions d where d.round_id = p_round
      and not exists (select 1 from public.profiles p where upper(p.sid) = upper(d.sid) and p.role <> 'staff')) then
    return jsonb_build_object('ok', false, 'code', 'unknown_sid');
  end if;
  if exists (
    select from public.application_decisions d
    where d.round_id = p_round and not exists (
      select from public.applications a join public.profiles p on p.id = a.user_id
      where a.round_id=d.round_id and upper(a.sid)=upper(d.sid)
        and upper(p.sid)=upper(d.sid) and p.role <> 'staff'
    )
  ) then return jsonb_build_object('ok',false,'code','not_applied'); end if;
  -- 在本輪鎖內補齊有效申請者，不依賴幹部頁面載入時的名單。
  insert into public.application_decisions(round_id,sid,decision)
  select distinct p_round,upper(a.sid),'single'
  from public.applications a join public.profiles p on p.id=a.user_id
  where a.round_id=p_round and p.role <> 'staff' and upper(p.sid)=upper(a.sid)
    and not exists (select from public.application_decisions d
      where d.round_id=p_round and upper(d.sid)=upper(a.sid))
  on conflict (round_id,sid) do nothing;
  select count(*) into sg from public.application_decisions where round_id=p_round and decision='single';
  update public.profiles p set fee_paid = false, fee_status = 'unpaid', fee_last5 = null, fee_transfer_at = null
    where p.role <> 'staff' and exists (select 1 from public.application_decisions d where d.round_id = p_round and upper(d.sid) = upper(p.sid));
  update public.application_rounds set published = true, published_at = now() where id = p_round;
  return jsonb_build_object('ok', true, 'member', m, 'single', sg);
end $$;

-- 幹部：對帳期間手動移出中選名單（single）或從候補遞補（member）
create or replace function public.staff_set_decision(p_round uuid, p_sid text, p_decision text)
returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_staff() then return jsonb_build_object('ok', false, 'code', 'forbidden'); end if;
  if p_decision not in ('member', 'single') then return jsonb_build_object('ok', false, 'code', 'bad_request'); end if;
  perform 1 from public.application_rounds where id = p_round and published and not finalized for update;
  if not found then return jsonb_build_object('ok', false, 'code', 'not_reconciling'); end if;
  if p_decision='member' then
    if exists (select from public.application_rounds where id=p_round and fee_due < public.today_tw()) then
      return jsonb_build_object('ok',false,'code','overdue');
    end if;
    if not exists(select from public.application_decisions where round_id=p_round and upper(sid)=upper(p_sid) and decision='single') then
      return jsonb_build_object('ok',false,'code','not_waiting');
    end if;
  end if;
  if p_decision = 'single' and exists (select 1 from public.profiles where upper(sid) = upper(p_sid) and fee_status = 'paid') then
    return jsonb_build_object('ok', false, 'code', 'already_paid');
  end if;
  update public.application_decisions set decision = p_decision, demoted = (p_decision = 'single')
    where round_id = p_round and upper(sid) = upper(p_sid);
  if not found then return jsonb_build_object('ok', false, 'code', 'not_found'); end if;
  if p_decision = 'member' then
    update public.profiles set fee_paid = false, fee_status = 'unpaid', fee_last5 = null, fee_transfer_at = null where upper(sid) = upper(p_sid);
  end if;
  return jsonb_build_object('ok', true);
end $$;

-- 幹部：結束對帳 → 中選者全部繳清才能定案，這時才更新身分組（候補變單堂社員，其他非幹部變非社員）
-- 最終學期社員名單 = 定案輪次中 decision = 'member' 的人
create or replace function public.staff_finalize_round(p_round uuid)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare m int; unpaid int;
begin
  if not public.is_staff() then return jsonb_build_object('ok', false, 'code', 'forbidden'); end if;
  perform 1 from public.application_rounds where id = p_round and published and not finalized for update;
  if not found then return jsonb_build_object('ok', false, 'code', 'not_reconciling'); end if;
  select count(*), count(*) filter (where p.fee_status <> 'paid') into m, unpaid
    from public.profiles p join public.application_decisions d on upper(d.sid) = upper(p.sid)
    where d.round_id = p_round and d.decision = 'member' and p.role <> 'staff';
  if m = 0 then return jsonb_build_object('ok', false, 'code', 'empty'); end if;
  if unpaid > 0 then return jsonb_build_object('ok', false, 'code', 'unpaid', 'count', unpaid); end if;
  update public.applications a set result = coalesce((select d.decision from public.application_decisions d where d.round_id = p_round and upper(d.sid) = upper(a.sid)), 'none')
    where a.round_id = p_round;
  update public.profiles p set
    role = coalesce((select d.decision from public.application_decisions d where d.round_id = p_round and upper(d.sid) = upper(p.sid)), 'general')
    where p.role <> 'staff';
  update public.profiles set fee_paid = false, fee_status = 'unpaid', fee_last5 = null, fee_transfer_at = null where role not in ('staff', 'member');
  update public.application_rounds set finalized = true, finalized_at = now() where id = p_round;
  return jsonb_build_object('ok', true, 'member', m);
end $$;

-- 學期社員：匯款後送出末五碼 → 待對帳；幹部對帳後把 fee_paid 設為 true、fee_status 設為 paid
drop function if exists public.submit_semester_fee(text);
create or replace function public.submit_semester_fee(p_last5 text, p_transfer_at text default '')
returns jsonb
language plpgsql security definer set search_path = public as $$
declare p public.profiles; t timestamp;
begin
  select * into p from public.profiles where id = auth.uid() for update;
  if not found then return jsonb_build_object('ok', false, 'code', 'login_required'); end if;
  -- 對帳期間中選者可以繳費（這時生效身分還是非社員）
  if public.effective_role(p) <> 'member' and not exists (
      select 1 from public.application_decisions d join public.application_rounds r on r.id = d.round_id
      where r.published and not r.finalized and d.decision = 'member' and upper(d.sid) = upper(p.sid)) then
    return jsonb_build_object('ok', false, 'code', 'not_member');
  end if;
  if coalesce(p_last5, '') !~ '^[0-9]{5}$' then return jsonb_build_object('ok', false, 'code', 'last5_required'); end if;
  t := public.parse_transfer_at(p_transfer_at);
  if t is null then return jsonb_build_object('ok', false, 'code', 'transfer_at_required'); end if;
  if p.fee_status = 'paid' then return jsonb_build_object('ok', true, 'code', 'already_paid'); end if;
  perform set_config('app.fee_submit', 'on', true);
  update public.profiles set fee_last5 = p_last5, fee_transfer_at = t, fee_status = 'reviewing' where id = p.id;
  perform set_config('app.fee_submit', 'off', true);
  return jsonb_build_object('ok', true, 'code', 'submitted');
end $$;

-- =========================================================
-- 權限（RLS）
-- =========================================================
alter table public.profiles        enable row level security;
alter table public.classes         enable row level security;
alter table public.sessions        enable row level security;
alter table public.registrations   enable row level security;
alter table public.waitlist        enable row level security;
alter table public.lottery_entries enable row level security;
alter table public.applications    enable row level security;
alter table public.application_rounds enable row level security;
alter table public.application_decisions enable row level security;
alter table public.news            enable row level security;
alter table public.blog            enable row level security;
alter table public.recipes         enable row level security;
alter table public.albums          enable row level security;
alter table public.settings        enable row level security;

-- 會員資料：自己看／改自己的；幹部全部
drop policy if exists profiles_self on public.profiles;
create policy profiles_self on public.profiles for select using (id = auth.uid() or public.is_staff());
drop policy if exists profiles_insert on public.profiles;
create policy profiles_insert on public.profiles for insert with check (id = auth.uid() and role = 'general');
drop policy if exists profiles_update on public.profiles;
create policy profiles_update on public.profiles for update using (id = auth.uid() or public.is_staff());
-- 刪除帳號：只有幹部能刪，而且只能刪「非社員」（以名單上的身分組為準）；其他身分要先改成非社員
drop policy if exists profiles_delete on public.profiles;
create policy profiles_delete on public.profiles for delete using (public.is_staff() and role = 'general');

-- 一般人不能改自己的身分組和社費狀態
-- 只擋從網站來的一般請求（anon／authenticated）；Supabase 後台 SQL Editor 和資料庫函式（security definer）不受限
-- （不用 security definer：要用 current_user 判斷請求來源）
create or replace function public.protect_profile() returns trigger
language plpgsql set search_path = public as $$
begin
  if current_user not in ('anon', 'authenticated') then
    return new;
  end if;
  if new.id is distinct from old.id or new.created_at is distinct from old.created_at then
    raise exception '會員識別碼與建立時間不可修改';
  end if;
  if new.role is distinct from old.role and (old.role = 'staff' or new.role = 'staff') then
    raise exception '請由社團帳號使用幹部任免功能';
  end if;
  -- submit_semester_fee() 會暫時開放修改學期社費欄位（只在那個函式裡、只限這次交易）
  if current_setting('app.fee_submit', true) = 'on' and new.role is not distinct from old.role and new.fee_paid is not distinct from old.fee_paid then
    return new;
  end if;
  if not public.is_staff() and (new.role is distinct from old.role or new.fee_paid is distinct from old.fee_paid or new.staff_title is distinct from old.staff_title
      or new.fee_status is distinct from old.fee_status or new.fee_last5 is distinct from old.fee_last5
      or new.fee_transfer_at is distinct from old.fee_transfer_at) then
    raise exception '只有幹部可以修改身分組與社費';
  end if;
  -- 學號填過之後只有幹部能改（第一次從空白填入可以）
  if not public.is_staff() and old.sid is not null and new.sid is distinct from old.sid then
    raise exception '學號填過之後只有幹部可以修改，請聯絡幹部';
  end if;
  return new;
end $$;
drop trigger if exists protect_profile on public.profiles;
create trigger protect_profile before update on public.profiles for each row execute function public.protect_profile();

-- 學號一律轉大寫、去空白（新增和修改都適用），再交給上面的格式檢查
create or replace function public.normalize_sid() returns trigger
language plpgsql as $$
begin
  if new.sid is not null then new.sid := nullif(upper(btrim(new.sid)), ''); end if;
  return new;
end $$;
drop trigger if exists a_normalize_sid on public.profiles;
create trigger a_normalize_sid before insert or update of sid on public.profiles for each row execute function public.normalize_sid();

-- 建立會員資料（第一次登入）：一般人只能填姓名、學號、系級、信箱，其他欄位一律強制用預設值（夾帶的值會被蓋掉）
-- （不用 security definer：要用 current_user 判斷是不是從網站來的一般請求）
create or replace function public.protect_profile_insert() returns trigger
language plpgsql set search_path = public as $$
begin
  if current_user in ('anon', 'authenticated') and not public.is_staff() then
    new.role := 'general'; new.staff_title := null;
    new.fee_paid := false; new.fee_status := 'unpaid'; new.fee_last5 := null; new.fee_transfer_at := null; new.last5 := null;
    new.created_at := now();
  end if;
  return new;
end $$;
drop trigger if exists protect_profile_insert on public.profiles;
create trigger protect_profile_insert before insert on public.profiles for each row execute function public.protect_profile_insert();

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

-- 公開內容：大家都能看，幹部可以改
do $$ declare t text; begin
  foreach t in array array['classes', 'sessions', 'news', 'blog', 'recipes', 'application_rounds'] loop
    execute format('drop policy if exists %1$s_read on public.%1$s', t);
    execute format('create policy %1$s_read on public.%1$s for select using (true)', t);
    execute format('drop policy if exists %1$s_staff on public.%1$s', t);
    if t in ('news','blog','recipes') then
      execute format('create policy %1$s_staff on public.%1$s for all using (public.can_edit_content()) with check (public.can_edit_content())', t);
    else
      execute format('create policy %1$s_staff on public.%1$s for all using (public.is_staff()) with check (public.is_staff())', t);
    end if;
  end loop;
end $$;

-- 報名、候補：自己看自己的，幹部可以看和改全部；一般人不能直接新增（只能透過函式）
do $$ declare t text; begin
  foreach t in array array['registrations', 'waitlist'] loop
    execute format('drop policy if exists %1$s_read on public.%1$s', t);
    execute format('create policy %1$s_read on public.%1$s for select using (user_id = auth.uid() or public.is_staff())', t);
    execute format('drop policy if exists %1$s_staff on public.%1$s', t);
    execute format('create policy %1$s_staff on public.%1$s for all using (public.is_staff()) with check (public.is_staff())', t);
  end loop;
end $$;

-- 學期社員申請：只能透過 submit_application 送出；只有幹部能直接看名單（自己的結果用 my_application 查）
drop policy if exists settings_read on public.settings;
drop policy if exists settings_staff on public.settings;
create policy settings_read on public.settings for select using (key = 'about');
create policy settings_staff on public.settings for all to authenticated
  using (key = 'about' and public.can_edit_content())
  with check (key = 'about' and public.can_edit_content());

drop policy if exists albums_read on public.albums;
drop policy if exists albums_staff on public.albums;
create or replace function public.album_participant(p_class text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select from public.registrations r where r.class_id=p_class
    and r.user_id=auth.uid() and r.status='confirmed')
$$;
grant execute on function public.album_participant(text) to authenticated, anon;
create policy albums_read on public.albums for select using (
  not members_only or public.can_upload_media() or public.album_participant(class_id)
);
create policy albums_staff on public.albums for all to authenticated
  using (public.can_edit_content()) with check (public.can_edit_content());

drop policy if exists applications_read on public.applications;
create policy applications_read on public.applications for select using (public.is_staff());
drop policy if exists decisions_staff on public.application_decisions;
create policy decisions_staff on public.application_decisions for all using (public.is_staff()) with check (public.is_staff());
drop policy if exists applications_staff on public.applications;
create policy applications_staff on public.applications for all using (public.is_staff()) with check (public.is_staff());

-- 函式權限
revoke all on function public.register_session, public.complete_registration, public.join_waitlist, public.staff_promote_waitlist from public;
grant execute on function public.register_session, public.complete_registration, public.join_waitlist, public.staff_promote_waitlist to authenticated;
revoke all on function public.submit_application, public.my_application, public.staff_publish_results, public.staff_set_decision, public.staff_finalize_round, public.submit_semester_fee from public;
grant execute on function public.submit_application, public.my_application, public.staff_publish_results, public.staff_set_decision, public.staff_finalize_round, public.submit_semester_fee to authenticated;
grant execute on function public.seat_counts, public.seat_counts_upcoming, public.server_now to anon, authenticated;
grant execute on function public.expire_holds to authenticated;

-- 相簿張數：列表頁只拿封面時用（網頁用 select=photo_count 讀）
create or replace function public.photo_count(a public.albums) returns int
language sql stable as $$ select coalesce(jsonb_array_length(a.photos), 0) $$;
grant execute on function public.photo_count(public.albums) to anon, authenticated;

-- 照片和 PDF 頁面：存在 Supabase Storage 的 media 空間，資料庫只記網址
-- 大家都能看（公開網址）；只有幹部能上傳、修改、刪除；只收圖片，一張最多 10 MB
-- （本機測試用的 PostgreSQL 沒有 Storage，會跳過這段）
do $$ begin
  if to_regclass('storage.buckets') is null then return; end if;
  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('media', 'media', true, 10485760, array['image/webp', 'image/jpeg', 'image/png', 'image/gif'])
    on conflict (id) do update set public = true, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('club-albums', 'club-albums', false, 10485760, array['image/webp','image/jpeg','image/png','image/gif'])
    on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
  execute 'drop policy if exists club_albums_read on storage.objects';
  execute $p$create policy club_albums_read on storage.objects for select to authenticated using (
    bucket_id = 'club-albums' and exists (
      select from public.albums a where a.members_only
        and a.photos @> jsonb_build_array(jsonb_build_object('src','private:' || storage.objects.name))
    )
  )$p$;
  execute 'drop policy if exists club_albums_insert on storage.objects';
  execute $p$create policy club_albums_insert on storage.objects for insert to authenticated with check (
    bucket_id = 'club-albums' and public.can_edit_content()
  )$p$;
  execute 'drop policy if exists media_staff_insert on storage.objects';
  execute $p$create policy media_staff_insert on storage.objects for insert to authenticated with check (bucket_id = 'media' and public.can_upload_media())$p$;
  execute 'drop policy if exists media_staff_update on storage.objects';
  execute $p$create policy media_staff_update on storage.objects for update to authenticated using (bucket_id = 'media' and public.can_upload_media()) with check (bucket_id = 'media' and public.can_upload_media())$p$;
  execute 'drop policy if exists media_staff_delete on storage.objects';
  execute $p$create policy media_staff_delete on storage.objects for delete to authenticated using (bucket_id = 'media' and public.can_upload_media())$p$;
end $$;

-- 僅記錄操作者及資料識別碼，避免將姓名、聯絡方式及繳費資訊複製進日誌。
create or replace function club_private.log_change() returns trigger
language plpgsql security definer set search_path = '' as $$
declare row_data jsonb;
begin
  if tg_op = 'DELETE' then row_data := to_jsonb(old); else row_data := to_jsonb(new); end if;
  if tg_table_name = 'profiles' and tg_op = 'UPDATE' then
    if old.role = 'staff' and new.role <> 'staff' then
      delete from club_private.staff_access where user_id = old.id;
    end if;
  end if;
  if tg_table_name = 'staff_access' or auth.uid() is null or public.my_role() = 'staff' then
    insert into club_private.audit_log(actor, entity, action, target)
    values(auth.uid(), tg_table_name, tg_op, coalesce(row_data->>'id',row_data->>'user_id',row_data->>'key'));
  end if;
  return null;
end $$;
revoke all on function club_private.log_change() from public, anon, authenticated;
do $$ declare t text; begin
  foreach t in array array['public.profiles','public.classes','public.sessions','public.news','public.blog',
    'public.recipes','public.albums','public.settings','public.registrations','public.lottery_entries',
    'public.waitlist','public.applications','public.application_decisions','public.application_rounds','club_private.staff_access'] loop
    execute format('drop trigger if exists club_log_change on %s',t);
    execute format('create trigger club_log_change after insert or update or delete on %s for each row execute function club_private.log_change()',t);
  end loop;
end $$;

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

-- Existing installations: run after schema.sql and the staff access migration.
begin;
create table if not exists club_private.content_versions (
  section text not null, revision integer not null, body jsonb not null,
  editor uuid not null, edited_at timestamptz not null default now(),
  primary key(section, revision)
);
revoke all on club_private.content_versions from public, anon, authenticated;

-- Only published copy is readable. Author IDs and prior versions remain private.
drop policy if exists cms_read on public.settings;
create policy cms_read on public.settings for select using
 (key in ('cms_brand','cms_faq','cms_bank'));
drop policy if exists cms_mail_read on public.settings;
create policy cms_mail_read on public.settings for select to authenticated
  using (key='cms_mail' and public.staff_scope()='both');

create or replace function public.club_content(p_section text, p_expected integer default null, p_body jsonb default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  scope text := public.staff_scope();
  k text := 'cms_' || p_section;
  rev integer;
  entry jsonb;
begin
  if auth.uid() is null or not coalesce(case
    when p_section in ('brand','faq') then scope in ('content','both')
    when p_section in ('bank','mail') then scope='both'
    else false end,false) then
    raise exception 'forbidden' using errcode='42501';
  end if;
  if p_body is null then
    return jsonb_build_object('ok',true,'versions',coalesce((
      select jsonb_agg(v order by v.revision desc) from (
        select h.revision,h.body,h.edited_at,coalesce(p.name,'已離任幹部') as author
        from club_private.content_versions h left join public.profiles p on p.id=h.editor
        where h.section=p_section order by h.revision desc limit 30
      ) v), '[]'::jsonb));
  end if;
  if jsonb_typeof(p_body)<>'object' or octet_length(p_body::text)>100000 then
    raise exception 'invalid content';
  end if;
  if p_section='faq' then
    if p_body <> '{}'::jsonb and (jsonb_typeof(p_body->'items') is distinct from 'array'
      or jsonb_array_length(p_body->'items')=0 or exists (
        select from jsonb_array_elements(p_body->'items') as f
        where jsonb_typeof(f->'q') is distinct from 'string' or jsonb_typeof(f->'a') is distinct from 'string'
           or btrim(f->>'q')='' or btrim(f->>'a')=''
      )) then raise exception 'invalid FAQ'; end if;
  elsif exists (select from jsonb_each(p_body) where jsonb_typeof(value)<>'string') then
    raise exception 'text fields required';
  end if;
  if (p_section='brand' and (p_body - array['instagram','email']) <> '{}'::jsonb)
     or (p_section='bank' and (p_body - array['bank','account']) <> '{}'::jsonb) then
    raise exception 'unsupported field';
  end if;
  if p_section='bank' and p_body <> '{}'::jsonb and
    (coalesce(p_body->>'bank','') !~ '^[0-9]{3}$' or coalesce(p_body->>'account','') !~ '^[0-9]{6,20}$') then
    raise exception 'invalid bank';
  end if;
  insert into public.settings(key,value) values(k,'{"revision":0,"body":{}}') on conflict (key) do nothing;
  select (value->>'revision')::integer into rev from public.settings where key=k for update;
  if p_expected is distinct from rev then return jsonb_build_object('ok',false,'code','conflict'); end if;
  rev := rev + 1;
  entry := jsonb_build_object('revision',rev,'body',p_body);
  insert into club_private.content_versions(section,revision,body,editor) values(p_section,rev,p_body,auth.uid());
  update public.settings set value=entry where key=k;
  return jsonb_build_object('ok',true,'entry',entry);
end $$;
-- 僅保留現行公開設定的銀行代碼與帳號，歷史版本不變。
update public.settings
set value=jsonb_set(value,'{body}',(value->'body') - array['name','memo','feeMemo'])
where key='cms_bank' and (value->'body') ?| array['name','memo','feeMemo'];
revoke all on function public.club_content(text,integer,jsonb) from public,anon;
grant execute on function public.club_content(text,integer,jsonb) to authenticated;
commit;

-- 防止幹部同時加人、換場次或縮減名額時超收。與報名流程鎖定同一場次。
create or replace function public.guard_seat() returns trigger
language plpgsql security definer set search_path = '' as $$
declare cap integer;
begin
  -- 允許原場次事後對帳，但不可新增、換入、恢復或重新保留已結束的名額。
  if new.status <> 'cancelled'
     and (tg_op='INSERT' or old.session_id is distinct from new.session_id or old.status='cancelled'
          or (new.status='held' and old.status<>'held'))
     and exists(select from public.sessions s where s.id=new.session_id and public.session_end_tw(s.date,s.time)<=now()) then
    raise exception 'session_over' using errcode='23514';
  end if;
  if new.status='held' and new.fee>0 and (tg_op='INSERT' or old.status<>'held' or old.session_id is distinct from new.session_id)
     and exists(select from public.sessions s where s.id=new.session_id and public.registration_cutoff_tw(s.date,s.time,new.fee)<=now()) then
    raise exception 'payment_closed';
  end if;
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
