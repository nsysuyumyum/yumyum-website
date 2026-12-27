begin;
insert into application_rounds(semester,open_at,close_at) values('demo',now()-interval '2 days',now()-interval '1 day');
insert into applications(round_id,user_id,sid,created_at) select r.id,p.id,p.sid,now()-interval '36 hours' from application_rounds r cross join profiles p where r.semester='demo' and p.email in ('u100@t','u101@t');
insert into application_decisions(round_id,sid,decision) select a.round_id,a.sid,'member' from applications a join application_rounds r on r.id=a.round_id where r.semester='demo' and a.sid='B000000100';
select test_set_user(1);
set role authenticated;
do $$
declare rid uuid := (select id from application_rounds where semester='demo');
        result jsonb;
begin
  result:=public.staff_publish_results(rid);
  if result is distinct from '{"ok":true,"member":1,"single":1}'::jsonb then raise exception 'publish %',result; end if;
  if not exists(select from application_decisions where round_id=rid and decision='single' and sid='B000000101') then raise exception 'missing candidate'; end if;
  if public.staff_finalize_round(rid)->>'code' is distinct from 'unpaid' then raise exception 'premature finalization'; end if;
  update profiles set fee_status='paid',fee_paid=true where email='u100@t';
  if public.staff_finalize_round(rid)->>'ok' is distinct from 'true' then raise exception 'finalization failed'; end if;
  if (select role from profiles where email='u101@t') is distinct from 'single'
    or (select role from profiles where email='u100@t') is distinct from 'member'
    or (select role from profiles where email='u102@t') is distinct from 'general'
    then raise exception 'incorrect final roles'; end if;
end $$;
select sid,role from profiles where email in ('u100@t','u101@t','u102@t') order by sid;
rollback;
