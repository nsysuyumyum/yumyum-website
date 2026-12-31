-- 只用在本機測試：模擬 Supabase 的 auth 與角色（正式的 Supabase 已經內建，不要執行這個檔案）
-- 同一個 PostgreSQL 叢集中的測試資料庫共用角色，各自建立下方的 schema。
do $$
begin
  if not exists (select from pg_roles where rolname='anon') then
    create role anon nologin;
  end if;
  if not exists (select from pg_roles where rolname='authenticated') then
    create role authenticated nologin;
  end if;
end $$;
create schema auth;
-- 僅用於驗證 Storage 的 SQL 政策，不模擬實際檔案服務。
create schema storage;
create table storage.buckets(id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects(bucket_id text, name text, metadata jsonb, created_at timestamptz default now(), updated_at timestamptz default now(), primary key(bucket_id, name));
alter table storage.objects enable row level security;
grant usage on schema storage to anon, authenticated;
grant select, insert, update, delete on storage.objects to anon, authenticated;
create table auth.users (id uuid primary key default gen_random_uuid(), email text unique, email_confirmed_at timestamptz default now());
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant usage on schema auth to anon, authenticated;
grant execute on function auth.uid() to anon, authenticated;

create function auth.jwt() returns jsonb language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb, '{}'::jsonb)
$$;
