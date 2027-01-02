-- For databases already running the previous automatic_signup.sql.
begin;
alter table public.application_rounds add column if not exists member_limit int check (member_limit > 0);
alter table public.application_decisions drop constraint if exists application_decisions_wait_rank_check;
alter table public.application_decisions add constraint application_decisions_wait_rank_check check (wait_rank > 0);

create or replace function public.save_ranked_decisions(p_round uuid, p_members text[], p_previous text[], p_publish boolean, p_wait text[], p_old_wait text[])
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
  if p_publish and exists(select from public.application_rounds where id=p_round
      and member_limit < (select count(distinct sid) from unnest(p_members) sid))
    then return jsonb_build_object('ok',false,'code','over_limit'); end if;
  if exists(select from unnest(p_members) m where not exists(
    select from public.applications a join public.profiles p on p.id=a.user_id
    where a.round_id=p_round and upper(a.sid)=m and upper(p.sid)=m and p.role <> 'staff'
  )) then return jsonb_build_object('ok',false,'code','not_applied'); end if;
  if array(select upper(sid) from public.application_decisions where round_id=p_round and wait_rank is not null order by wait_rank)
     is distinct from p_old_wait then return jsonb_build_object('ok',false,'code','changed'); end if;
  if p_wait is null or cardinality(p_wait)<>(select count(distinct x) from unnest(p_wait) x)
    or p_wait && p_members or exists(select from unnest(p_wait) x where not exists(
      select from public.applications a join public.profiles p on a.user_id=p.id
      where a.round_id=p_round and upper(a.sid)=x and upper(p.sid)=x and p.role<>'staff'))
    then return jsonb_build_object('ok',false,'code','bad_rank'); end if;
  if p_publish and exists(select from public.application_rounds where id=p_round and semester_fee>0
    and (fee_due_at is null or fee_due_at<=now())) then return jsonb_build_object('ok',false,'code','overdue'); end if;
  delete from public.application_decisions where round_id=p_round;
  insert into public.application_decisions(round_id,sid,decision)
    select distinct p_round,upper(a.sid),case when upper(a.sid)=any(p_members) then 'member' else 'single' end
    from public.applications a join public.profiles p on p.id=a.user_id
    where a.round_id=p_round and upper(a.sid)=upper(p.sid) and p.role <> 'staff';
  update public.application_decisions set wait_rank=array_position(p_wait,upper(sid))
    where round_id=p_round and upper(sid)=any(p_wait);
  if p_publish then
    result := public.staff_publish_results(p_round);
    if (result->>'ok')::boolean is not true then raise sqlstate 'P4001'; end if;
    if exists(select from public.application_rounds where id=p_round and semester_fee=0) then
      update public.profiles set fee_paid=true,fee_status='paid' where role<>'staff' and upper(sid) in
        (select upper(sid) from public.application_decisions where round_id=p_round and decision='member');
    end if;
    return result;
  end if;
  return jsonb_build_object('ok',true);
exception when sqlstate 'P4001' then return result;
end $$;
revoke all on function public.save_ranked_decisions from public,anon;
grant execute on function public.save_ranked_decisions to authenticated;
commit;
