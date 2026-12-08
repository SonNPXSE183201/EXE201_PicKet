-- Gemini cost tab in the admin portal (08/12/2026). Admins with ai.keys.manage see the tokens
-- PicKet recorded for each Gemini call and an optional monthly budget (USD) to warn against.
-- Prices are not stored: the Dart API multiplies these tokens by Google's current price list.
-- Receipt scans record input/output tokens (receipt_ai_scans); the learning worker only counts
-- requests per day (learning_ai_daily_usage), each a few hundred tokens.

alter table public.ai_provider_settings
  add column monthly_budget_usd numeric(10,2)
  check (monthly_budget_usd is null or monthly_budget_usd between 0 and 100000);

create index receipt_ai_scans_created on public.receipt_ai_scans(created_at);

-- Daily totals per model between two Vietnam dates (inclusive, at most 120 days), plus the
-- current Vietnam month per model for the budget.
create function public.ai_usage_report(p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_from timestamptz;
  v_to timestamptz;
  v_month timestamptz := picket_private.ocr_month_start();
begin
  perform picket_private.permission_require('ai.keys.manage');
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 120 then
    raise exception 'Invalid usage window' using errcode = '22023';
  end if;
  v_from := p_from::timestamp at time zone 'Asia/Ho_Chi_Minh';
  v_to := (p_to + 1)::timestamp at time zone 'Asia/Ho_Chi_Minh';
  return jsonb_build_object(
    'from', p_from,
    'to', p_to,
    'monthStart', (v_month at time zone 'Asia/Ho_Chi_Minh')::date,
    'budgetUsd', (select monthly_budget_usd from public.ai_provider_settings where provider = 'gemini'),
    'ocr', coalesce((select jsonb_agg(r order by r.day, r.model) from (
      select (s.created_at at time zone 'Asia/Ho_Chi_Minh')::date as day,
        coalesce(s.model, '') as model,
        count(*) filter (where s.status = 'succeeded') as succeeded,
        count(*) filter (where s.status = 'failed') as failed,
        coalesce(sum(s.input_tokens), 0) as "inputTokens",
        coalesce(sum(s.output_tokens), 0) as "outputTokens"
      from public.receipt_ai_scans s
      where s.created_at >= v_from and s.created_at < v_to and s.status <> 'reserved'
      group by 1, 2) r), '[]'::jsonb),
    'learning', coalesce((select jsonb_agg(jsonb_build_object('day', u.usage_day, 'requests', u.requests) order by u.usage_day)
      from public.learning_ai_daily_usage u where u.usage_day between p_from and p_to), '[]'::jsonb),
    'month', coalesce((select jsonb_agg(r order by r.model) from (
      select coalesce(s.model, '') as model,
        count(*) filter (where s.status = 'succeeded') as succeeded,
        coalesce(sum(s.input_tokens), 0) as "inputTokens",
        coalesce(sum(s.output_tokens), 0) as "outputTokens"
      from public.receipt_ai_scans s
      where s.created_at >= v_month and s.status <> 'reserved'
      group by 1) r), '[]'::jsonb),
    'monthLearning', coalesce((select sum(u.requests) from public.learning_ai_daily_usage u
      where u.usage_day >= (v_month at time zone 'Asia/Ho_Chi_Minh')::date), 0));
end$$;
revoke all on function public.ai_usage_report(date, date) from public, anon;
grant execute on function public.ai_usage_report(date, date) to authenticated;

-- Monthly budget in USD (null turns the warning off). MFA, the current revision and a reason are
-- required; the change is audited next to key and model changes.
create function public.ai_budget_save(p_budget_usd numeric, p_revision integer, p_reason text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare prev public.ai_provider_settings; v public.ai_provider_settings;
begin
  perform picket_private.permission_require('ai.keys.manage', true);
  if p_reason is null or length(trim(p_reason)) not between 5 and 500 then
    raise exception 'Reason required' using errcode = '22023';
  end if;
  if p_budget_usd is not null and (p_budget_usd < 0 or p_budget_usd > 100000) then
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
revoke all on function public.ai_budget_save(numeric, integer, text) from public, anon;
grant execute on function public.ai_budget_save(numeric, integer, text) to authenticated;
