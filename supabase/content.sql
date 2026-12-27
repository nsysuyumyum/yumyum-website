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
