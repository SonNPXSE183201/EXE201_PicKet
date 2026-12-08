begin;
insert into auth.users(id,email,email_confirmed_at) values
 ('ec000000-0000-4000-8000-000000000001','cost-owner@example.test',now()),
 ('ec000000-0000-4000-8000-000000000002','cost-member@example.test',now());
insert into public.staff_members(user_id,role) values('ec000000-0000-4000-8000-000000000001','owner');

-- Two days in Vietnam time: 2026-12-06 17:30 UTC is already 07/12 00:30 in Vietnam.
insert into public.receipt_ai_scans(user_id,idempotency_key,status,counts_quota,model,input_tokens,output_tokens,created_at) values
 ('ec000000-0000-4000-8000-000000000002',gen_random_uuid(),'succeeded',true,'gemini-3.5-flash-lite',1000,200,'2026-12-06 03:00+00'),
 ('ec000000-0000-4000-8000-000000000002',gen_random_uuid(),'succeeded',true,'gemini-3.5-flash-lite',1500,300,'2026-12-06 17:30+00'),
 ('ec000000-0000-4000-8000-000000000002',gen_random_uuid(),'failed',false,'gemini-3.5-flash-lite',null,null,'2026-12-07 02:00+00'),
 ('ec000000-0000-4000-8000-000000000002',gen_random_uuid(),'reserved',true,null,null,null,'2026-12-07 03:00+00');
insert into public.learning_ai_daily_usage(usage_day,requests) values('2026-12-07',4) on conflict(usage_day) do update set requests=4;

-- Only staff with ai.keys.manage read costs or change the budget.
set local role anon;
do $$begin
 begin perform public.ai_usage_report('2026-12-01','2026-12-07'); raise exception 'anon report'; exception when insufficient_privilege then null; end;
 begin perform public.ai_budget_save(10,1,'Set a budget'); raise exception 'anon budget'; exception when insufficient_privilege then null; end;
end$$;
reset role;
select set_config('request.jwt.claim.sub','ec000000-0000-4000-8000-000000000002',true);
select set_config('request.jwt.claims','{"aal":"aal2"}',true);
set local role authenticated;
do $$begin
 begin perform public.ai_usage_report('2026-12-01','2026-12-07'); raise exception 'member report'; exception when insufficient_privilege then null; end;
 begin perform public.ai_budget_save(10,1,'Set a budget'); raise exception 'member budget'; exception when insufficient_privilege then null; end;
end$$;
reset role;

select set_config('request.jwt.claim.sub','ec000000-0000-4000-8000-000000000001',true);
select set_config('request.jwt.claims','{"aal":"aal1"}',true);
set local role authenticated;
do $$declare r jsonb; d jsonb;begin
 r:=public.ai_usage_report('2026-12-06','2026-12-07');
 if r->'budgetUsd'<>'null'::jsonb then raise exception 'no budget by default %',r;end if;
 -- 06/12: one scan; 07/12: one scan and one failure. Reserved scans are still in flight.
 if jsonb_array_length(r->'ocr')<>2 then raise exception 'ocr rows %',r->'ocr';end if;
 d:=r->'ocr'->0;
 if d->>'day'<>'2026-12-06' or (d->>'succeeded')::int<>1 or (d->>'inputTokens')::int<>1000 or (d->>'outputTokens')::int<>200 then raise exception 'day one %',d;end if;
 d:=r->'ocr'->1;
 if d->>'day'<>'2026-12-07' or (d->>'succeeded')::int<>1 or (d->>'failed')::int<>1 or (d->>'inputTokens')::int<>1500 then raise exception 'day two %',d;end if;
 if r->'learning'->0->>'day'<>'2026-12-07' or (r->'learning'->0->>'requests')::int<>4 then raise exception 'learning %',r->'learning';end if;
 if r ? 'month' is not true or r ? 'monthLearning' is not true then raise exception 'month keys %',r;end if;
 -- Windows are bounded.
 begin perform public.ai_usage_report('2026-12-07','2026-12-06'); raise exception 'reversed window'; exception when invalid_parameter_value then null; end;
 begin perform public.ai_usage_report('2026-01-01','2026-12-07'); raise exception 'long window'; exception when invalid_parameter_value then null; end;
 -- Saving needs MFA.
 begin perform public.ai_budget_save(10,1,'Set a budget'); raise exception 'budget without MFA'; exception when insufficient_privilege then null; end;
end$$;
reset role;

select set_config('request.jwt.claims','{"aal":"aal2"}',true);
set local role authenticated;
do $$declare v jsonb; rev int;begin
 rev:=(public.ai_provider_settings_get()->'settings'->>'revision')::int;
 begin perform public.ai_budget_save(10,rev,'no'); raise exception 'short reason'; exception when invalid_parameter_value then null; end;
 begin perform public.ai_budget_save(-1,rev,'Negative budget'); raise exception 'negative'; exception when invalid_parameter_value then null; end;
 begin perform public.ai_budget_save(0,rev,'Zero budget'); raise exception 'zero'; exception when invalid_parameter_value then null; end;
 begin perform public.ai_budget_save(0.004,rev,'Rounds to zero'); raise exception 'rounds to zero'; exception when invalid_parameter_value then null; end;
 begin perform public.ai_budget_save(10,rev+5,'Stale revision'); raise exception 'stale'; exception when sqlstate 'PT409' then null; end;
 v:=public.ai_budget_save(12.345,rev,'Set a monthly budget');
 if (v->>'budgetUsd')::numeric<>12.35 or (v->>'revision')::int<>rev+1 then raise exception 'saved %',v;end if;
 if (public.ai_usage_report('2026-12-06','2026-12-07')->>'budgetUsd')::numeric<>12.35 then raise exception 'report budget';end if;
 begin perform public.ai_budget_save(12.35,rev+1,'Same budget again'); raise exception 'no-op'; exception when invalid_parameter_value then null; end;
 v:=public.ai_budget_save(null,rev+1,'Turn the warning off');
 if v->'budgetUsd'<>'null'::jsonb then raise exception 'cleared %',v;end if;
end$$;
reset role;
do $$begin
 if (select count(*) from public.ai_provider_settings_audit where after_value ? 'budgetUsd')<>2 then raise exception 'audit rows';end if;
end$$;

-- Telegram budget status: service role only; VND cap and Google's cost for this Pacific month.
set local role authenticated;
do $$begin
 begin perform public.telegram_ai_budget_status(); raise exception 'staff status'; exception when insufficient_privilege then null; end;
end$$;
reset role;
set local role service_role;
do $$declare r jsonb;begin
 r:=public.telegram_ai_budget_status();
 if r->>'monthStart'<>date_trunc('month', now() at time zone 'America/Los_Angeles')::date::text
   or r ? 'capVnd' is not true or r->'billing'<>'null'::jsonb then raise exception 'status %',r;end if;
end$$;
reset role;
do $$begin
 begin update public.ai_provider_settings set monthly_budget_usd=0 where provider='gemini'; raise exception 'zero allowed'; exception when check_violation then null; end;
end$$;
-- Google sync rows: service role only; the report and the Telegram status add them up.
insert into public.ai_usage_external(usage_day,model,requests,failed,input_tokens,output_tokens,note) values
 ('2026-12-07','gemini-3.5-flash-lite',70,0,84343,23448,'Synced from AI Studio usage'),
 ('2026-12-07','',22,53,0,0,'Synced from AI Studio usage');
insert into public.ai_usage_external(usage_day,model,requests,input_tokens,output_tokens,note)
 values((now() at time zone 'Asia/Ho_Chi_Minh')::date,'gemini-status-check',1,10,5,'Synced row for this month');
set local role authenticated;
do $$begin
 begin perform count(*) from public.ai_usage_external; raise exception 'staff read external'; exception when insufficient_privilege then null; end;
 begin insert into public.ai_usage_external(usage_day,note) values('2026-12-07','Forged row'); raise exception 'staff insert external'; exception when insufficient_privilege then null; end;
end$$;
do $$declare r jsonb; e jsonb;begin
 r:=public.ai_usage_report('2026-12-06','2026-12-07');
 if jsonb_array_length(r->'external')<>2 then raise exception 'external %',r->'external';end if;
 e:=r->'external'->1;
 if e->>'model'<>'gemini-3.5-flash-lite' or (e->>'requests')::int<>70 or (e->>'inputTokens')::bigint<>84343 then raise exception 'external row %',e;end if;
 if (r->'external'->0->>'failed')::int<>53 then raise exception 'external failures %',r->'external'->0;end if;
 if r ? 'spendCapVnd' is not true or r ? 'monthExternal' is not true then raise exception 'new keys %',r;end if;
 if r->'googleBilling'<>'null'::jsonb then raise exception 'no billing yet %',r->'googleBilling';end if;
end$$;
do $$declare v jsonb; rev int;begin
 rev:=(public.ai_provider_settings_get()->'settings'->>'revision')::int;
 begin perform public.ai_spend_cap_save(0,rev,'Zero cap'); raise exception 'zero cap'; exception when invalid_parameter_value then null; end;
 begin perform public.ai_spend_cap_save(1500.5,rev,'Fraction cap'); raise exception 'fraction cap'; exception when invalid_parameter_value then null; end;
 begin perform public.ai_spend_cap_save(150000,rev+3,'Stale cap'); raise exception 'stale cap'; exception when sqlstate 'PT409' then null; end;
 v:=public.ai_spend_cap_save(150000,rev,'Match the AI Studio spend cap');
 if (v->>'spendCapVnd')::numeric<>150000 or (v->>'revision')::int<>rev+1 then raise exception 'cap saved %',v;end if;
 if (public.ai_usage_report('2026-12-06','2026-12-07')->>'spendCapVnd')::numeric<>150000 then raise exception 'report cap';end if;
end$$;
reset role;
-- Cloud Billing cost: service role only; the larger month-to-date cost wins.
set local role authenticated;
do $$begin
 begin perform public.ai_google_billing_record('2026-12-01',1,'VND',null); raise exception 'staff billing'; exception when insufficient_privilege then null; end;
end$$;
reset role;
set local role service_role;
do $$begin
 perform public.ai_google_billing_record('2026-12-01',3762,'VND',150000);
 perform public.ai_google_billing_record('2026-12-01',1200,'VND',150000);
 begin perform public.ai_google_billing_record('2026-12-01',-1,'VND',null); raise exception 'negative billing'; exception when invalid_parameter_value then null; end;
 begin perform public.ai_google_billing_record('2026-12-01',1,'vnd',null); raise exception 'bad currency'; exception when invalid_parameter_value then null; end;
end$$;
reset role;
set local role authenticated;
do $$declare b jsonb;begin
 b:=public.ai_usage_report('2026-12-06','2026-12-07')->'googleBilling';
 if (b->>'costAmount')::numeric<>3762 or b->>'currency'<>'VND' or b->>'intervalStart'<>'2026-12-01' then raise exception 'billing %',b;end if;
end$$;
reset role;
delete from public.ai_google_billing where interval_start = date_trunc('month', now() at time zone 'America/Los_Angeles')::date;
set local role service_role;
do $$declare r jsonb; m date := date_trunc('month', now() at time zone 'America/Los_Angeles')::date;begin
 perform public.ai_google_billing_record((m - interval '1 month')::date,9999,'VND',150000);
 r:=public.telegram_ai_budget_status();
 if r->'billing'<>'null'::jsonb then raise exception 'last month counted %',r;end if;
 perform public.ai_google_billing_record(m,76000,'VND',150000);
 r:=public.telegram_ai_budget_status();
 if (r->>'capVnd')::numeric<>150000 or (r->'billing'->>'costAmount')::numeric<>76000
   or r->'billing'->>'currency'<>'VND' then raise exception 'status with billing %',r;end if;
end$$;
reset role;
set local role anon;
do $$begin
 begin perform public.ai_spend_cap_save(150000,1,'Anon cap'); raise exception 'anon cap'; exception when insufficient_privilege then null; end;
end$$;
reset role;
rollback;
