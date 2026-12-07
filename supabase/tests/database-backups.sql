begin;
insert into auth.users(id,email,email_confirmed_at) values
 ('eb000000-0000-4000-8000-000000000001','backup-owner@example.test',now()),
 ('eb000000-0000-4000-8000-000000000002','backup-member@example.test',now());
insert into public.staff_members(user_id,role) values('eb000000-0000-4000-8000-000000000001','owner');

-- Nobody but a holder of backup.manage reads or changes backups; the worker RPCs are secret-key only.
set local role anon;
do $$begin
 begin perform public.backup_settings_get(); raise exception 'anon read'; exception when insufficient_privilege then null; end;
end$$;
reset role;
select set_config('request.jwt.claim.sub','eb000000-0000-4000-8000-000000000002',true);
select set_config('request.jwt.claims','{"aal":"aal2"}',true);
set local role authenticated;
do $$begin
 begin perform public.backup_settings_get(); raise exception 'member read'; exception when insufficient_privilege then null; end;
 begin perform public.backup_run_request('Member backup please'); raise exception 'member request'; exception when insufficient_privilege then null; end;
 begin perform public.backup_claim(); raise exception 'member claim'; exception when insufficient_privilege then null; end;
end$$;
reset role;

-- Owner: defaults are off; saving needs MFA, a reason, valid ranges and the current revision.
select set_config('request.jwt.claim.sub','eb000000-0000-4000-8000-000000000001',true);
select set_config('request.jwt.claims','{"aal":"aal1"}',true);
set local role authenticated;
do $$declare s jsonb;begin
 s:=public.backup_settings_get();
 if s->'settings'->>'enabled'<>'false' or (s->'settings'->>'hour')::int<>3 or s->'nextRunAt'<>'null'::jsonb then raise exception 'unexpected defaults %',s;end if;
 begin perform public.backup_settings_save(true,0,7,false,30,1,'Enable nightly backup'); raise exception 'saved without MFA'; exception when insufficient_privilege then null; end;
end$$;
select set_config('request.jwt.claims','{"aal":"aal2"}',true);
do $$declare s jsonb;begin
 begin perform public.backup_settings_save(true,24,7,false,30,1,'Enable nightly backup'); raise exception 'hour 24 accepted'; exception when sqlstate '22023' then null; end;
 begin perform public.backup_settings_save(true,0,0,false,30,1,'Enable nightly backup'); raise exception 'keep 0 accepted'; exception when sqlstate '22023' then null; end;
 begin perform public.backup_settings_save(true,0,7,false,30,1,'x'); raise exception 'short reason accepted'; exception when sqlstate '22023' then null; end;
 s:=public.backup_settings_save(true,0,7,true,1,1,'Enable nightly backup');
 if (s->>'revision')::int<>2 or s->>'offsiteEnabled'<>'true' then raise exception 'save failed %',s;end if;
 begin perform public.backup_settings_save(false,0,7,false,30,1,'Stale revision save'); raise exception 'stale revision accepted'; exception when sqlstate 'PT409' then null; end;
 s:=public.backup_settings_get();
 if jsonb_array_length(s->'history')<>1 or s->'nextRunAt'='null'::jsonb then raise exception 'history or next run missing %',s;end if;
 -- Manual run: one at a time.
 s:=public.backup_run_request('Before the migration');
 if s->>'status'<>'queued' or s->>'trigger'<>'manual' then raise exception 'request failed %',s;end if;
 begin perform public.backup_run_request('Second backup now'); raise exception 'two active runs'; exception when sqlstate 'PT409' then null; end;
end$$;
reset role;

-- Worker flow (run as the test superuser so the test can also adjust rows directly).
do $$declare c jsonb; r jsonb; v_manual uuid; v_sched uuid;begin
 -- The queued manual run is claimed first; nothing else is claimed while it runs.
 c:=public.backup_claim();
 if c->>'trigger'<>'manual' or c->>'offsite'<>'true' or (c->>'keepLocal')::int<>7 or jsonb_array_length(c->'pruneOffsite')<>0 then raise exception 'manual claim %',c;end if;
 v_manual:=(c->>'id')::uuid;
 if public.backup_claim() is not null then raise exception 'claimed while running';end if;
 begin perform public.backup_report(v_manual,true,'{"filename":"../etc/passwd","bytes":10,"sha256":"x"}'); raise exception 'bad filename accepted'; exception when check_violation then null; end;
 r:=public.backup_report(v_manual,true,jsonb_build_object('filename','picket-db-20261207T020000Z.dump.age','bytes',1234,
   'sha256',repeat('a',64),'tables',42,'offsite','ok'));
 if r->>'status'<>'ok' or r->>'offsite'<>'ok' or (r->>'tables')::int<>42 then raise exception 'report %',r;end if;
 begin perform public.backup_report(v_manual,true,'{}'); raise exception 'double report'; exception when sqlstate 'PT409' then null; end;
 -- Schedule on at hour 0: today's run starts; with keepOffsite 1 the older offsite copy is pruned.
 c:=public.backup_claim();
 if c->>'trigger'<>'schedule' or c->'pruneOffsite'<>'["picket-db-20261207T020000Z.dump.age"]'::jsonb then raise exception 'schedule claim %',c;end if;
 v_sched:=(c->>'id')::uuid;
 r:=public.backup_report(v_sched,false,'{"message":"pg_dump failed"}');
 if r->>'status'<>'failed' or r->>'filename' is not null then raise exception 'failure report %',r;end if;
 -- A failed scheduled run waits 30 minutes before the retry.
 if public.backup_claim() is not null then raise exception 'retried immediately';end if;
 update public.backup_runs set finished_at=now()-interval '31 minutes' where id=v_sched;
 c:=public.backup_claim();
 if c->>'trigger'<>'schedule' then raise exception 'retry not claimed %',c;end if;
 r:=public.backup_report((c->>'id')::uuid,true,jsonb_build_object('filename','picket-db-20261207T030000Z.dump.age','bytes',99,
   'sha256',repeat('b',64),'tables',42,'offsite','ok','pruned',jsonb_build_array('picket-db-20261207T020000Z.dump.age')));
 if (select offsite from public.backup_runs where id=v_manual)<>'pruned' then raise exception 'pruned copy not recorded';end if;
 -- Today's scheduled run is done.
 if public.backup_claim() is not null then raise exception 'second scheduled run today';end if;
 if public.admin_worker_config()->>'backupEnabled'<>'true' or public.admin_worker_config()->'lastBackupAt'='null'::jsonb then
  raise exception 'worker config %',public.admin_worker_config();end if;
 -- A run stuck for an hour is failed so the next one can start.
 insert into public.backup_runs(trigger,status,claimed_at,requested_at) values('manual','running',now()-interval '61 minutes',now()-interval '61 minutes');
 c:=public.backup_claim();
 if c is not null or exists(select 1 from public.backup_runs where status='running') then raise exception 'stuck run not failed';end if;
end$$;
reset role;
-- The worker RPCs are callable with the secret key.
set local role service_role;
do $$begin
 if public.backup_claim() is not null then raise exception 'unexpected claim';end if;
 perform public.admin_worker_config();
end$$;
reset role;
rollback;
