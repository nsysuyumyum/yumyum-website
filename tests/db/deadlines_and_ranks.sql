-- Isolated DB after seed.sql, gmail.sql, operations.sql and automatic_signup.sql.
begin;
do $$
declare
  rid uuid; k text; ans jsonb; sid1 text:='B000000100'; sid2 text:='B000000101';
  ordered text[]; next_sid text; who uuid; mail jsonb;
begin
  select secret into k from club_private.mail_key;
  select id into who from profiles where email='u1@t';
  perform set_config('request.jwt.claim.sub',who::text,true);
  insert into waitlist(class_id,session_id,user_id,created_at)
    select 'hold','hold1',id,now()-case email when 'u2@t' then interval '2 min' when 'u3@t' then interval '1 min' else interval '3 min' end
    from profiles where email in ('u2@t','u3@t','u32@t','u110@t');
  insert into registrations(class_id,session_id,user_id,name,sid,kind,status,fee,created_at)
    select 'hold','hold1',id,name,sid,'guest','held',250,now()-interval '25 hours' from profiles where email='u111@t';
  perform club_mail_worker(k,'tick');
  if has_function_privilege('authenticated','public.staff_promote_waitlist(text,uuid)','execute') or
     has_function_privilege('authenticated','public.staff_set_decision(uuid,text,text)','execute') or
     has_table_privilege('authenticated','public.application_decisions','update') then
    raise exception 'manual override still granted'; end if;
  if not exists(select from registrations where session_id='hold1' and sid='B000000002' and status='held') then raise exception 'event priority'; end if;
  if (select count(*) from club_private.mail_jobs where kind='eventExpired')<>1 then raise exception 'event expiry mail'; end if;
  if (select count(*) from club_private.mail_jobs where kind='promoted')<>1 then raise exception 'promotion mail'; end if;
  insert into application_rounds(semester,open_at,close_at,semester_fee,fee_due_at)
    values('auto',now()-interval '3 days',now()-interval '2 days',500,now()+interval '1 hour') returning id into rid;
  insert into applications(round_id,user_id,sid,created_at) select rid,id,sid,now()-interval '60 hours' from profiles where sid between sid1 and 'B000000112';
  select array_agg(sid order by sid desc) into ordered from profiles where sid between 'B000000102' and 'B000000112';
  ans:=save_ranked_decisions(rid,array[sid1,sid2],'{}',true,array[sid1],'{}');
  if ans->>'code'<>'bad_rank' then raise exception 'invalid rank %',ans; end if;
  update application_rounds set member_limit=1 where id=rid;
  ans:=save_ranked_decisions(rid,array[sid1,sid2],'{}',true,ordered,'{}');
  if ans->>'code' is distinct from 'over_limit' then raise exception 'limit %',ans; end if;
  update application_rounds set member_limit=3 where id=rid;
  ans:=save_ranked_decisions(rid,array[sid1,sid2],'{}',true,ordered,'{}');
  if ans->>'ok'<>'true' then raise exception 'publish %',ans; end if;
  update profiles set fee_status='reviewing' where sid=sid2;
  update application_rounds set fee_due_at=now() where id=rid;
  perform set_config('request.jwt.claim.sub',(select id::text from profiles where sid=sid1),true);
  if submit_semester_fee('12345','')->>'code'<>'overdue' then raise exception 'late payment accepted'; end if;
  perform club_mail_worker(k,'tick');
  perform club_mail_worker(k,'tick');
  if not exists(select from application_decisions where sid=ordered[1] and decision='member' and pay_by=now()+interval '48 hours') then raise exception 'offer or due'; end if;
  if (select count(*) from club_private.mail_jobs where kind='memberExpired')<>1 then raise exception 'expired reviewing or duplicate'; end if;
  if (select count(*) from club_private.mail_jobs where kind='offer')<>1 then raise exception 'offer mail'; end if;
  update application_decisions set pay_by=now() where sid=ordered[1];
  perform club_mail_worker(k,'tick');
  if not exists(select from application_decisions where sid=ordered[2] and decision='member') then raise exception 'second offer'; end if;
  perform set_config('request.jwt.claim.sub',who::text,true);
  for i in 1..20 loop
    mail:=club_mail_worker(k,'claim',null,true);
    exit when mail is null;
    perform club_mail_worker(k,'sent',(mail->>'id')::uuid);
  end loop;
  if (select count(*) from club_private.mail_jobs where kind in ('memberExpired','eventExpired') and state='sent')<>3 then raise exception 'worker payload'; end if;
  update profiles set fee_status='paid',fee_paid=true where sid in (sid2,ordered[2]);
  ans:=staff_finalize_round(rid);
  if ans->>'ok'<>'true' or (select role from profiles where sid=sid1)<>'general'
    or (select role from profiles where sid='B000000102')<>'single'
    or (select role from profiles where sid=ordered[2])<>'member' then raise exception 'finalization %',ans; end if;
end $$;
rollback;
