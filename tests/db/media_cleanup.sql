-- Local PostgreSQL stub only. Do not use on Supabase Storage.
begin;
insert into storage.objects(bucket_id,name,created_at,updated_at,metadata)
select 'media','classes/'||'10000000-0000-4000-8000-00000000000'||i||'.webp',
 now()-interval '9 days',now()-interval '9 days','{"size":123}' from generate_series(1,3) i;
insert into storage.objects(bucket_id,name) values('media','classes/10000000-0000-4000-8000-000000000004.webp');
insert into storage.objects(bucket_id,name,created_at,updated_at)
values('club-albums','albums/10000000-0000-4000-8000-000000000005.webp',now()-interval '10 days',now()-interval '10 days');
update classes set media='[{"src":"https://example.org/classes/10000000-0000-4000-8000-000000000001.webp","thumb":"https://example.org/classes/10000000-0000-4000-8000-000000000002.webp"}]' where id='race';
select public.test_set_user(32);
set local role authenticated;
do $$ begin if exists(select from public.club_unused_media()) then raise exception 'not staff'; end if; end $$;
reset role;
select public.test_set_user(1);
set local role authenticated;
do $$ begin
 if (select count(*) from public.club_unused_media())<>1 or not exists(select from public.club_unused_media() where path like '%3.webp' and bytes=123) then raise exception 'unexpected cleanup candidates'; end if;
end $$;
delete from storage.objects where bucket_id='media' and name like '%1.webp';
do $$ begin if not exists(select from storage.objects where name like '%1.webp') then raise exception 'protected image deleted'; end if; end $$;
reset role;
insert into settings(key,value) values('media-check','"classes/10000000-0000-4000-8000-000000000003.webp"');
set local role authenticated;
do $$ begin if exists(select from public.club_unused_media()) then raise exception 'new reference missed'; end if; end $$;
rollback;
