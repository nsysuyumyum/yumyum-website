-- Local fixtures only. Every change rolls back. No external mail delivery.
begin;
select public.test_set_user(1);
do $$
declare result jsonb; staff_id uuid; other_id uuid; job jsonb; secret_key text;
begin
  select id into staff_id from auth.users where email='u1@t';
  select id into other_id from auth.users where email='u32@t';
  select secret into secret_key from club_private.mail_key;
  if public.club_operations('test',other_id)->>'code' is distinct from 'recipient' then raise exception 'invalid recipient'; end if;
  insert into public.classes(id,title) values('ops','test');
  insert into public.sessions(id,class_id,date) values('ops1','ops',current_date+3);
  if to_regclass('club_private.recycle') is not null or exists(select from information_schema.columns where table_schema='public' and table_name='classes' and column_name='archived') then raise exception 'legacy objects'; end if;
  if public.club_operations('restore')->>'code' is distinct from 'forbidden' then raise exception 'restore still enabled'; end if;
  insert into public.registrations(class_id,session_id,kind,status,user_id) values('ops','ops1','single','held',other_id);
  -- 單堂社員不能刪除；改為非社員後，仍要擋下未結束的報名。
  begin
    delete from public.profiles where id=other_id;
    raise exception 'removed single member';
  exception when raise_exception then if sqlerrm<>'history_in_use' then raise; end if; end;
  update public.profiles set role='general' where id=other_id;
  begin
    delete from public.profiles where id=other_id;
    raise exception 'removed connected account';
  exception when raise_exception then if sqlerrm<>'profile_active_registration' then raise; end if; end;
  update public.profiles set role='single' where id=other_id;
  begin
    delete from public.registrations where class_id='ops' and status='held';
    raise exception 'deleted active registration';
  exception when raise_exception then if sqlerrm<>'registration_not_cancelled' then raise; end if; end;
  insert into public.registrations(class_id,session_id,kind,status) values('ops','ops1','reserved','cancelled');
  delete from public.registrations where class_id='ops' and status='cancelled';
  if not found then raise exception 'cancelled registration not deleted'; end if;
  result:=public.club_operations('test',staff_id);
  if result->>'recipient' is distinct from staff_id::text then raise exception 'mode failed'; end if;
  update public.registrations set status='confirmed' where class_id='ops';
  perform public.club_operations('live');
  job:=public.club_mail_worker(secret_key,'claim');
  if job->>'to' is distinct from 'u1@t' or job->>'title' not like '【測試】%' then raise exception 'wrong test route'; end if;
  if public.club_operations('test',staff_id)->>'code' is distinct from 'sending' then raise exception 'switch while sending'; end if;
  perform public.club_mail_worker(secret_key,'sent',(job->>'id')::uuid);
  insert into public.registrations(class_id,session_id,kind,status,user_id) values('ops','ops1','single','confirmed',(select id from auth.users where email='u33@t'));
  perform public.club_operations('test',staff_id);
  job:=public.club_mail_worker(secret_key,'claim');
  if job->>'to' is distinct from 'u33@t' then raise exception 'live route'; end if;
  perform public.club_mail_worker(secret_key,'sent',(job->>'id')::uuid);
  perform public.club_operations('test',staff_id);
  insert into public.registrations(class_id,session_id,kind,status,user_id) values('ops','ops1','single','confirmed',(select id from auth.users where email='u34@t'));
  update auth.users set email_confirmed_at=null where id=staff_id;
  if public.club_mail_worker(secret_key,'claim') is not null then raise exception 'invalid test mailbox leaked'; end if;
end $$;
select public.test_set_user(32);
do $$ begin
  if public.club_operations('list')->>'code' is distinct from 'forbidden' then raise exception 'member access'; end if;
end $$;
rollback;
