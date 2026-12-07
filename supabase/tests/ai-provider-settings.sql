begin;
-- PGlite has no supabase_vault: stub the three objects the functions use.
do $$begin
 if not exists(select 1 from pg_namespace where nspname='vault') then
  create schema vault;
  create table vault.secrets(id uuid primary key default gen_random_uuid(), name text unique, secret text not null);
  create view vault.decrypted_secrets as select id, name, secret as decrypted_secret from vault.secrets;
  create function vault.create_secret(new_secret text, new_name text default null, new_description text default '', new_key_id uuid default null)
   returns uuid language sql as $f$ insert into vault.secrets(name, secret) values (new_name, new_secret) returning id $f$;
  create function vault.update_secret(secret_id uuid, new_secret text default null, new_name text default null, new_description text default null, new_key_id uuid default null)
   returns void language sql as $f$ update vault.secrets set secret = coalesce(new_secret, secret) where id = secret_id $f$;
 end if;
end$$;

insert into auth.users(id,email,email_confirmed_at) values
 ('eb000000-0000-4000-8000-000000000001','ai-owner@example.test',now()),
 ('eb000000-0000-4000-8000-000000000002','ai-member@example.test',now());
insert into public.staff_members(user_id,role) values('eb000000-0000-4000-8000-000000000001','owner');

-- Nobody but staff with ai.keys.manage reads the settings; clients never call the runtime.
set local role anon;
do $$begin
 begin perform public.ai_provider_settings_get(); raise exception 'anon read'; exception when insufficient_privilege then null; end;
 begin perform public.ai_provider_runtime('gemini'); raise exception 'anon runtime'; exception when insufficient_privilege then null; end;
end$$;
reset role;
select set_config('request.jwt.claim.sub','eb000000-0000-4000-8000-000000000002',true);
select set_config('request.jwt.claims','{"aal":"aal2"}',true);
set local role authenticated;
do $$begin
 begin perform public.ai_provider_settings_get(); raise exception 'member read'; exception when insufficient_privilege then null; end;
 begin perform public.ai_provider_settings_save('gemini-3.1-flash-lite',null,1,'Cheaper model'); raise exception 'member write'; exception when insufficient_privilege then null; end;
 begin perform public.ai_provider_runtime('gemini'); raise exception 'member runtime'; exception when insufficient_privilege then null; end;
end$$;
reset role;

-- Defaults: no stored key, workers keep their environment.
set local role service_role;
do $$declare r jsonb;begin
 r:=public.ai_provider_runtime('gemini');
 if r->>'model'<>'gemini-3.5-flash-lite' or r->'key'<>'null'::jsonb then raise exception 'defaults %',r;end if;
end$$;
reset role;

-- The owner needs MFA, a reason, a supported model, a plausible key and the current revision.
select set_config('request.jwt.claim.sub','eb000000-0000-4000-8000-000000000001',true);
select set_config('request.jwt.claims','{"aal":"aal1"}',true);
set local role authenticated;
do $$declare v jsonb;begin
 v:=public.ai_provider_settings_get();
 if (v->'settings'->>'hasKey')::boolean or v ? 'models' then raise exception 'get %',v;end if;
 begin perform public.ai_provider_settings_save('gemini-3.5-flash-lite','AIzaTestKeyValue0123456789abcdefWXYZ',1,'First key'); raise exception 'saved without MFA'; exception when insufficient_privilege then null; end;
end$$;
reset role;
select set_config('request.jwt.claims','{"aal":"aal2"}',true);
set local role authenticated;
do $$declare v jsonb;begin
 begin perform public.ai_provider_settings_save('gpt-4o',null,1,'Other provider'); raise exception 'unsupported model'; exception when invalid_parameter_value then null; end;
 begin perform public.ai_provider_settings_save('gemini-3.5-flash-lite','short',1,'Bad key value'); raise exception 'short key'; exception when invalid_parameter_value then null; end;
 begin perform public.ai_provider_settings_save('gemini-3.5-flash-lite','AIza key with spaces 0123456789abcdef',1,'Bad key value'); raise exception 'spaces key'; exception when invalid_parameter_value then null; end;
 begin perform public.ai_provider_settings_save('gemini-3.5-flash-lite',null,1,'No change at all'); raise exception 'no-op save'; exception when invalid_parameter_value then null; end;
 begin perform public.ai_provider_settings_save('gemini-3.5-flash-lite','AIzaTestKeyValue0123456789abcdefWXYZ',1,'no'); raise exception 'short reason'; exception when invalid_parameter_value then null; end;
 v:=public.ai_provider_settings_save('gemini-3.5-flash-lite','AIzaTestKeyValue0123456789abcdefWXYZ',1,'First key');
 if v->>'keyHint'<>'WXYZ' or (v->>'revision')::int<>2 or v ? 'key' then raise exception 'first save %',v;end if;
 begin perform public.ai_provider_settings_save('gemini-3.1-flash-lite',null,1,'Stale revision'); raise exception 'stale'; exception when sqlstate 'PT409' then null; end;
 v:=public.ai_provider_settings_save('gemini-3.1-flash-lite',null,2,'Cheaper model for OCR');
 if v->>'model'<>'gemini-3.1-flash-lite' or v->>'keyHint'<>'WXYZ' then raise exception 'model-only save %',v;end if;
 v:=public.ai_provider_settings_save('gemini-3.1-flash-lite','AIzaRotatedKey9876543210zyxwvutsABCD',3,'Rotate leaked key');
 if v->>'keyHint'<>'ABCD' then raise exception 'rotate %',v;end if;
 v:=public.ai_provider_settings_get();
 if jsonb_array_length(v->'history')<>3 or v::text like '%AIza%' then raise exception 'history leaks or missing %',v;end if;
end$$;
reset role;

-- History is paged on the server (newest first).
select set_config('request.jwt.claims','{"aal":"aal2"}',true);
set local role authenticated;
do $$declare v jsonb;begin
 v:=public.ai_provider_settings_get(1, 2);
 if (v->>'historyTotal')::int<>3 or (v->>'historyPage')::int<>1 or (v->>'historyPageSize')::int<>2
    or jsonb_array_length(v->'history')<>1 or v->'history'->0->>'reason'<>'First key' then raise exception 'history page %',v;end if;
 v:=public.ai_provider_settings_get(0, 500);
 if (v->>'historyPageSize')::int<>50 then raise exception 'page size clamp %',v;end if;
end$$;
reset role;

-- One Vault secret, updated in place; workers read the latest key and model.
do $$begin
 if (select count(*) from vault.secrets where name='picket_ai_gemini_key')<>1 then raise exception 'secret not reused';end if;
 if exists(select 1 from public.ai_provider_settings_audit where before_value::text like '%AIza%' or after_value::text like '%AIza%') then raise exception 'audit stores key';end if;
end$$;
set local role service_role;
do $$declare r jsonb;begin
 r:=public.ai_provider_runtime('gemini');
 if r->>'key'<>'AIzaRotatedKey9876543210zyxwvutsABCD' or r->>'model'<>'gemini-3.1-flash-lite' or (r->>'revision')::int<>4 then raise exception 'runtime %',r;end if;
end$$;
reset role;

-- Newer Google keys contain dots (AQ.…).
select set_config('request.jwt.claims','{"aal":"aal2"}',true);
set local role authenticated;
do $$declare v jsonb;begin
 v:=public.ai_provider_settings_save('gemini-3.1-flash-lite','AQ.TestDottedKey0123456789abcdef_x-Y.Z9',4,'Dotted key format');
 if v->>'keyHint'<>'Y.Z9' then raise exception 'dotted key %',v;end if;
end$$;
reset role;
rollback;
