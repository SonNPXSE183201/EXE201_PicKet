begin;
-- Only the service role may cancel or clean up sign-ups.
set local role authenticated;
do $$begin
 begin perform public.auth_email_signup_cancel('fa000000-0000-4000-8000-000000000001'); raise exception 'authenticated cancel'; exception when insufficient_privilege then null; end;
 begin perform public.auth_pending_signup_cleanup(); raise exception 'authenticated cleanup'; exception when insufficient_privilege then null; end;
end$$;
reset role;
do $$begin
 if not has_function_privilege('service_role','public.auth_email_signup_cancel(uuid)','execute')
   or not has_function_privilege('service_role','public.auth_pending_signup_cleanup()','execute') then
   raise exception 'service_role grant missing';
 end if;
 if has_function_privilege('anon','public.auth_email_signup_cancel(uuid)','execute') then raise exception 'anon cancel'; end if;
end$$;

-- SMS: a proof signed in more than 330 s (5 min + 30 s grace) after the code was issued is refused without
-- consuming the reservation; a resend issues a new code window.
do $$declare v_issued bigint; r text;
begin
 perform public.auth_phone_signup_reserve(repeat('a',64));
 select floor(extract(epoch from issued_at))::bigint into v_issued from picket_private.phone_signup_reservations where destination_hash=repeat('a',64);
 if v_issued is null then raise exception 'issued_at not set'; end if;
 r:=picket_private.phone_reservation_with_proof('+84922100001',repeat('a',64),'late-uid',v_issued+331,'signup');
 if r is distinct from 'code_expired' then raise exception 'late proof %',r; end if;
 if not exists(select 1 from picket_private.phone_signup_reservations where destination_hash=repeat('a',64) and consumed_at is null) then raise exception 'expired proof consumed the reservation'; end if;
 if exists(select 1 from picket_private.firebase_phone_proofs where firebase_uid='late-uid') then raise exception 'expired proof burned'; end if;
 r:=picket_private.phone_reservation_with_proof('+84922100001',repeat('a',64),'ok-uid',v_issued+330,'signup');
 if r is not null then raise exception 'proof inside window %',r; end if;
 -- Resend: the window restarts from the new issue time.
 update picket_private.phone_signup_reservations set issued_at=now()-interval '10 minutes' where destination_hash=repeat('a',64);
 perform public.auth_phone_signup_reserve(repeat('a',64));
 if (select issued_at from picket_private.phone_signup_reservations where destination_hash=repeat('a',64)) < now()-interval '1 minute' then raise exception 'resend kept old issue time'; end if;
 -- A reservation from before this migration (no issue time) is still accepted.
 perform public.auth_phone_signup_reserve(repeat('b',64));
 update picket_private.phone_signup_reservations set issued_at=null where destination_hash=repeat('b',64);
 if picket_private.phone_reservation_with_proof('+84922100002',repeat('b',64),'legacy-uid',v_issued+10000,'signup') is not null then raise exception 'legacy reservation'; end if;
end$$;

-- Email: pending sign-ups and accounts that must never be deleted.
insert into auth.users(id,email,created_at,updated_at,email_confirmed_at,encrypted_password,phone,phone_confirmed_at,raw_app_meta_data,raw_user_meta_data,invited_at,last_sign_in_at) values
 -- fresh pending (code entered, no password)
 ('fa000000-0000-4000-8000-000000000001','p1@picket.test',now(),now(),now(),'',null,null,'{"provider":"email","providers":["email"]}','{"password_setup_required":true}',null,now()),
 -- password already set
 ('fa000000-0000-4000-8000-000000000002','done@picket.test',now(),now(),now(),'$2a$hash',null,null,'{"provider":"email","providers":["email"]}','{"password_setup_required":true}',null,now()),
 -- linked to Google
 ('fa000000-0000-4000-8000-000000000003','g@picket.test',now(),now(),now(),null,null,null,'{"provider":"email","providers":["email","google"]}','{"password_setup_required":true}',null,now()),
 -- confirmed phone
 ('fa000000-0000-4000-8000-000000000004','ph@picket.test',now(),now(),now(),null,'84922100004',now(),'{"provider":"email","providers":["email","phone"]}','{"password_setup_required":true}',null,now()),
 -- not flagged
 ('fa000000-0000-4000-8000-000000000005','plain@picket.test',now(),now(),now(),null,null,null,'{"provider":"email","providers":["email"]}','{}',null,now()),
 -- staff
 ('fa000000-0000-4000-8000-000000000006','staff@picket.test',now(),now(),now(),null,null,null,'{"provider":"email","providers":["email"]}','{"password_setup_required":true}',null,now()),
 -- pending but older than 24 h
 ('fa000000-0000-4000-8000-000000000007','old@picket.test',now()-interval '2 days',now()-interval '2 days',now()-interval '2 days',null,null,null,'{"provider":"email","providers":["email"]}','{"password_setup_required":true}',null,now()-interval '2 days'),
 -- code never entered, old
 ('fa000000-0000-4000-8000-000000000008','never@picket.test',now()-interval '2 days',now()-interval '2 days',null,null,null,null,'{"provider":"email","providers":["email"]}','{"password_setup_required":true}',null,null),
 -- unconfirmed but invited, old
 ('fa000000-0000-4000-8000-000000000009','invited@picket.test',now()-interval '2 days',now()-interval '2 days',null,null,null,null,'{"provider":"email","providers":["email"]}','{}',now()-interval '2 days',null),
 -- old finished account
 ('fa000000-0000-4000-8000-00000000000a','olddone@picket.test',now()-interval '2 days',now()-interval '2 days',now()-interval '2 days','$2a$hash',null,null,'{"provider":"email","providers":["email"]}','{"password_setup_required":false}',null,now()-interval '2 days'),
 -- old pending, but a code was requested again in the last 24 h
 ('fa000000-0000-4000-8000-00000000000b','retry@picket.test',now()-interval '2 days',now()-interval '1 hour',null,null,null,null,'{"provider":"email","providers":["email"]}','{"password_setup_required":true}',null,null);
insert into public.staff_members(user_id) values('fa000000-0000-4000-8000-000000000006');

do $$declare n integer;
begin
 if not public.auth_email_signup_cancel('fa000000-0000-4000-8000-000000000001') then raise exception 'pending not cancelled'; end if;
 if exists(select 1 from auth.users where id='fa000000-0000-4000-8000-000000000001') then raise exception 'pending still exists'; end if;
 if public.auth_email_signup_cancel('fa000000-0000-4000-8000-000000000001') then raise exception 'cancel twice'; end if;
 if public.auth_email_signup_cancel('fa000000-0000-4000-8000-000000000002') then raise exception 'deleted account with password'; end if;
 if public.auth_email_signup_cancel('fa000000-0000-4000-8000-000000000003') then raise exception 'deleted Google account'; end if;
 if public.auth_email_signup_cancel('fa000000-0000-4000-8000-000000000004') then raise exception 'deleted phone account'; end if;
 if public.auth_email_signup_cancel('fa000000-0000-4000-8000-000000000005') then raise exception 'deleted unflagged account'; end if;
 if public.auth_email_signup_cancel('fa000000-0000-4000-8000-000000000006') then raise exception 'deleted staff'; end if;
 if public.auth_email_signup_cancel('fa000000-0000-4000-8000-000000000007') then raise exception 'cancel beyond 24 h'; end if;

 n:=public.auth_pending_signup_cleanup();
 if n<>2 then raise exception 'cleanup deleted %',n; end if;
 if exists(select 1 from auth.users where id in('fa000000-0000-4000-8000-000000000007','fa000000-0000-4000-8000-000000000008')) then raise exception 'old pending kept'; end if;
 if (select count(*) from auth.users where id in(
   'fa000000-0000-4000-8000-000000000002','fa000000-0000-4000-8000-000000000003','fa000000-0000-4000-8000-000000000004',
   'fa000000-0000-4000-8000-000000000005','fa000000-0000-4000-8000-000000000006','fa000000-0000-4000-8000-000000000009',
   'fa000000-0000-4000-8000-00000000000a','fa000000-0000-4000-8000-00000000000b'))<>8 then raise exception 'cleanup deleted a kept account'; end if;
end$$;
rollback;
