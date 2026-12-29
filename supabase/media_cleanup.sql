-- Safe candidates only. File removal must go through the Storage API.
create or replace function public.club_unused_media()
returns table(path text, bytes bigint, uploaded timestamptz)
language sql stable security definer set search_path='' as $$
  select o.name, coalesce((o.metadata->>'size')::bigint,0), o.created_at
  from storage.objects o
  where public.staff_scope()='both' and o.bucket_id='media'
    and greatest(o.created_at,o.updated_at)<now()-interval '7 days'
    and o.name ~ '^(classes|news|albums|recipes|blog)/[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}\.(jpg|png|webp|gif)$'
    and not exists (
      select from (
        select to_jsonb(x)::text as data from public.classes x
        union all select to_jsonb(x)::text from public.news x
        union all select to_jsonb(x)::text from public.albums x
        union all select to_jsonb(x)::text from public.recipes x
        union all select to_jsonb(x)::text from public.blog x
        union all select to_jsonb(x)::text from public.application_rounds x
        union all select x.value::text from public.settings x
        union all select to_jsonb(x)::text from club_private.content_versions x
      ) refs where strpos(refs.data,split_part(o.name,'/',2))>0
    )
  order by o.created_at,o.name
$$;
revoke all on function public.club_unused_media() from public,anon;
grant execute on function public.club_unused_media() to authenticated;
drop policy if exists media_cleanup_read on storage.objects;
create policy media_cleanup_read on storage.objects for select to authenticated
  using(bucket_id='media' and public.staff_scope()='both');
drop policy if exists media_cleanup_guard on storage.objects;
create policy media_cleanup_guard on storage.objects as restrictive for delete to authenticated
  using(bucket_id<>'media' or name in (select path from public.club_unused_media()));
