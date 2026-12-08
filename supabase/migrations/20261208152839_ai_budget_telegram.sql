-- Gemini budget alerts on Telegram (08/12/2026). admin-worker reads the current Vietnam month's
-- recorded tokens per model and the monthly budget, prices them with Google's price list and
-- messages the owner at 50%, 80% and 100% of the budget. Service role only; no user data leaves.
-- A budget must now be positive: 0 used to be accepted and meant nothing useful.

update public.ai_provider_settings set monthly_budget_usd = null where monthly_budget_usd <= 0;
alter table public.ai_provider_settings drop constraint ai_provider_settings_monthly_budget_usd_check;
alter table public.ai_provider_settings add constraint ai_provider_settings_monthly_budget_usd_check
  check (monthly_budget_usd is null or (monthly_budget_usd > 0 and monthly_budget_usd <= 100000));

create or replace function public.ai_budget_save(p_budget_usd numeric, p_revision integer, p_reason text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare prev public.ai_provider_settings; v public.ai_provider_settings;
begin
  perform picket_private.permission_require('ai.keys.manage', true);
  if p_reason is null or length(trim(p_reason)) not between 5 and 500 then
    raise exception 'Reason required' using errcode = '22023';
  end if;
  if p_budget_usd is not null and (round(p_budget_usd, 2) <= 0 or p_budget_usd > 100000) then
    raise exception 'Invalid budget' using errcode = '22023';
  end if;
  select * into prev from public.ai_provider_settings where provider = 'gemini' for update;
  if prev.revision <> p_revision then raise exception 'Settings changed by someone else' using errcode = 'PT409'; end if;
  if prev.monthly_budget_usd is not distinct from round(p_budget_usd, 2) then
    raise exception 'Nothing to change' using errcode = '22023';
  end if;
  update public.ai_provider_settings
    set monthly_budget_usd = round(p_budget_usd, 2), revision = revision + 1, updated_by = auth.uid(), updated_at = now()
    where provider = 'gemini' returning * into v;
  insert into public.ai_provider_settings_audit(provider, actor, before_value, after_value, reason)
    values ('gemini', auth.uid(),
      jsonb_build_object('budgetUsd', prev.monthly_budget_usd),
      jsonb_build_object('budgetUsd', v.monthly_budget_usd),
      trim(p_reason));
  return jsonb_build_object('budgetUsd', v.monthly_budget_usd, 'revision', v.revision, 'updatedAt', v.updated_at);
end$$;

-- Budget and this Vietnam month's tokens per model (same rows as ai_usage_report's month).
create function public.telegram_ai_budget_status() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_month timestamptz := picket_private.ocr_month_start();
begin
  return jsonb_build_object(
    'monthStart', (v_month at time zone 'Asia/Ho_Chi_Minh')::date,
    'budgetUsd', (select monthly_budget_usd from public.ai_provider_settings where provider = 'gemini'),
    'models', coalesce((select jsonb_agg(r order by r.model) from (
      select coalesce(s.model, '') as model,
        count(*) filter (where s.status = 'succeeded') as succeeded,
        coalesce(sum(s.input_tokens), 0) as "inputTokens",
        coalesce(sum(s.output_tokens), 0) as "outputTokens"
      from public.receipt_ai_scans s
      where s.created_at >= v_month and s.status <> 'reserved'
      group by 1) r), '[]'::jsonb));
end$$;

revoke all on function public.telegram_ai_budget_status() from public, anon, authenticated;
grant execute on function public.telegram_ai_budget_status() to service_role;
