-- Supabase 預設會把 public 的資料表權限給 anon/authenticated，再用 RLS 限制；本機測試照做
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to anon, authenticated;
