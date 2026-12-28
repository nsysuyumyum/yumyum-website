-- Local fixtures only. Every change rolls back. No external mail delivery.
begin;
select public.test_set_user(1);
do $$
declare result jsonb; staff_id uuid; other_id uuid; job jsonb; secret_key text; recycle_id uuid;
begin
  select id into staff_id from auth.users where email='u1@t';
  select id into other_id from auth.users where email='u32@t';
  select secret into secret_key from club_private.mail_key;
  if public.club_operations('test',other_id)->>'code' is distinct from 'recipient' then raise exception 'invalid recipient'; end if;
  insert into public.classes(id,title) values('ops','test');
  insert into public.sessions(id,class_id,date) values('ops1','ops',current_date+3);
  update public.classes set archived=true where id='ops';
  begin
    insert into public.registrations(class_id,session_id,kind,status) values('ops','ops1','reserved','confirmed');
    raise exception 'archived class accepted registration';
  exception when raise_exception then if sqlerrm<>'class_archived' then raise; end if; end;
  begin
    insert into public.waitlist(class_id,session_id,user_id,status) values('ops','ops1',other_id,'waiting');
    raise exception 'archived class accepted waitlist';
  exception when raise_exception then if sqlerrm<>'class_archived' then raise; end if; end;
  begin
    insert into public.lottery_entries(class_id,session_id,user_id) values('ops','ops1',other_id);
    raise exception 'archived class accepted lottery';
  exception when raise_exception then if sqlerrm<>'class_archived' then raise; end if; end;
  delete from public.classes where id='ops';
  select id into recycle_id from club_private.recycle where source='classes' and item->>'id'='ops';
  result:=public.club_operations('restore',recycle_id);
  if result->>'ok' is distinct from 'true' or not exists(select from public.sessions where id='ops1') then raise exception 'failed restore'; end if;
  if public.club_operations('restore',recycle_id)->>'ok' is distinct from 'false' then raise exception 'duplicate restore'; end if;
  update public.classes set archived=false where id='ops';
  insert into public.registrations(class_id,session_id,kind,status,user_id) values('ops','ops1','single','held',other_id);
  begin
    update public.classes set archived=true where id='ops';
    raise exception 'archived with active hold';
  exception when raise_exception then if sqlerrm<>'archive_pending' then raise; end if; end;
  begin
    delete from public.profiles where id=other_id;
    raise exception 'removed connected account';
  exception when raise_exception then if sqlerrm<>'history_in_use' then raise; end if; end;
  result:=public.club_operations('test',staff_id);
  if result->>'recipient' is distinct from staff_id::text then raise exception 'mode failed'; end if;
  update public.registrations set status='confirmed' where class_id='ops';
  perform public.club_operations('live');
  job:=public.club_mail_worker(secret_key,'claim');
  if job->>'to' is distinct from 'u1@t' or job->>'title' not like '【測試】%' then raise exception 'wrong test route'; end if;
  if public.club_operations('test',staff_id)->>'code' is distinct from 'sending' then raise exception 'switch while sending'; end if;
  perform public.club_mail_worker(secret_key,'sent',(job->>'id')::uuid);
  insert into public.registrations(class_id,session_id,kind,status,user_id) values('ops','ops1','single','confirmed',(select id from auth.users where email='u33@t'));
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
