-- Telegram budget alert in VND (08/12/2026): the owner bot now compares the real month-to-date cost
-- Google Cloud Billing reported (ai_google_billing, fed by the budget's Pub/Sub topic) with the VND
-- spend cap entered in the admin portal, instead of the USD token estimate. Billing months follow the
-- billing account's Pacific time, so "this month" is the Pacific month.
create or replace function public.telegram_ai_budget_status() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_month date := date_trunc('month', now() at time zone 'America/Los_Angeles')::date;
begin
  return jsonb_build_object(
    'monthStart', v_month,
    'capVnd', (select google_spend_cap_vnd from public.ai_provider_settings where provider = 'gemini'),
    'billing', (select jsonb_build_object('intervalStart', b.interval_start, 'costAmount', b.cost_amount,
        'currency', b.currency, 'reportedAt', b.reported_at)
      from public.ai_google_billing b where b.interval_start = v_month));
end$$;
revoke all on function public.telegram_ai_budget_status() from public, anon, authenticated;
grant execute on function public.telegram_ai_budget_status() to service_role;
