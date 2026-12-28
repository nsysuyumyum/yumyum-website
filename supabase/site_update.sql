begin;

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


create or replace function public.club_staff_directory() returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when exists (
    select from club_private.staff_access a join public.profiles p on p.id=a.user_id
    where a.user_id=auth.uid() and a.appointing_account and a.scope='both' and p.role='staff'
  ) then (select jsonb_object_agg(user_id::text, scope) from club_private.staff_access) end
$$;

create or replace function public.staff_scope() returns text
language sql stable security definer set search_path = '' as $$
  select coalesce((select case
    when a.scope is null then 'unassigned'
    else a.scope end
    from public.profiles p left join club_private.staff_access a on a.user_id = p.id
    where p.id = auth.uid() and p.role = 'staff'), 'none')
$$;

create or replace function public.fee_for(c public.classes, p_role text) returns int
language sql immutable as $$
  select case p_role
    when 'single'  then case when c.single_pays then c.fee else 0 end
    when 'general' then case when c.general_pays then c.fee else 0 end
    when 'member'  then case when c.member_pays then c.fee else 0 end
    else 0 end
$$;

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

create or replace function public.album_participant(p_class text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select from public.registrations r where r.class_id=p_class
    and r.user_id=auth.uid() and r.status='confirmed')
$$;
grant execute on function public.album_participant(text) to authenticated, anon;


drop policy if exists albums_read on public.albums;

create policy albums_read on public.albums for select using (
  not members_only or public.can_upload_media() or public.album_participant(class_id)
);

notify pgrst, 'reload schema';

commit;
