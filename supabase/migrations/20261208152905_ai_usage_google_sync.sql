-- Gemini usage synced from Google (08/12/2026). Google AI Studio bills every call made with the
-- project's keys, also calls that never went through PicKet production (OCR tests on a dev
-- machine, model checks). ai_usage_external keeps what Google counted on top of what PicKet
-- recorded, so the admin cost tab and the Telegram budget alert start from Google's numbers
-- and PicKet's own calls add up from there. Rows are inserted by the owner (service role) from
-- the AI Studio usage page; no client can read or write them.
--
-- Also stores the monthly spend cap set on Google's side (AI Studio > Spend > Monthly spend
-- cap, VND; Google has no API for it, so admins enter it) and the real month-to-date cost that
-- Cloud Billing reports through a budget's Pub/Sub notifications, which admin-worker relays.

create table public.ai_usage_external(
  id bigint generated always as identity primary key,
  usage_day date not null,
  -- '' = project-level requests Google does not attribute to a model (rejected calls).
  model text not null default '',
  requests integer not null default 0 check (requests >= 0),
  failed integer not null default 0 check (failed >= 0),
  input_tokens bigint not null default 0 check (input_tokens >= 0),
  output_tokens bigint not null default 0 check (output_tokens >= 0),
  source text not null default 'google_ai_studio' check (source in ('google_ai_studio')),
  note text not null check (length(trim(note)) between 5 and 500),
  created_at timestamptz not null default now(),
  unique (usage_day, model, source)
);
alter table public.ai_usage_external enable row level security;
revoke all on table public.ai_usage_external from public, anon, authenticated;

alter table public.ai_provider_settings
  add column google_spend_cap_vnd numeric(14,0)
  check (google_spend_cap_vnd is null or (google_spend_cap_vnd > 0 and google_spend_cap_vnd <= 1000000000));

-- Month-to-date Gemini API cost from Cloud Billing (budget notifications), in the billing
-- account's currency. One row per budget period; the largest cost seen wins because
-- notifications can arrive out of order and the cost of a period only grows.
create table public.ai_google_billing(
  interval_start date primary key,
  cost_amount numeric(16,2) not null check (cost_amount >= 0),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  budget_amount numeric(16,2) check (budget_amount is null or budget_amount >= 0),
  reported_at timestamptz not null default now()
);
alter table public.ai_google_billing enable row level security;
revoke all on table public.ai_google_billing from public, anon, authenticated;

create function public.ai_google_billing_record(p_interval_start date, p_cost numeric, p_currency text, p_budget numeric)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_interval_start is null or p_cost is null or p_cost < 0 or p_currency !~ '^[A-Z]{3}$' then
    raise exception 'Invalid billing report' using errcode = '22023';
  end if;
  insert into public.ai_google_billing(interval_start, cost_amount, currency, budget_amount)
    values (p_interval_start, round(p_cost, 2), p_currency, p_budget)
  on conflict (interval_start) do update
    set cost_amount = greatest(public.ai_google_billing.cost_amount, excluded.cost_amount),
        currency = excluded.currency, budget_amount = excluded.budget_amount, reported_at = now();
end$$;
revoke all on function public.ai_google_billing_record(date, numeric, text, numeric) from public, anon, authenticated;
grant execute on function public.ai_google_billing_record(date, numeric, text, numeric) to service_role;

-- Google-side monthly spend cap in VND (null = not entered). MFA, revision and reason like the budget.
create function public.ai_spend_cap_save(p_cap_vnd numeric, p_revision integer, p_reason text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare prev public.ai_provider_settings; v public.ai_provider_settings;
begin
  perform picket_private.permission_require('ai.keys.manage', true);
  if p_reason is null or length(trim(p_reason)) not between 5 and 500 then
    raise exception 'Reason required' using errcode = '22023';
  end if;
  if p_cap_vnd is not null and (p_cap_vnd <> trunc(p_cap_vnd) or p_cap_vnd <= 0 or p_cap_vnd > 1000000000) then
    raise exception 'Invalid spend cap' using errcode = '22023';
  end if;
  select * into prev from public.ai_provider_settings where provider = 'gemini' for update;
  if prev.revision <> p_revision then raise exception 'Settings changed by someone else' using errcode = 'PT409'; end if;
  if prev.google_spend_cap_vnd is not distinct from p_cap_vnd then
    raise exception 'Nothing to change' using errcode = '22023';
  end if;
  update public.ai_provider_settings
    set google_spend_cap_vnd = p_cap_vnd, revision = revision + 1, updated_by = auth.uid(), updated_at = now()
    where provider = 'gemini' returning * into v;
  insert into public.ai_provider_settings_audit(provider, actor, before_value, after_value, reason)
    values ('gemini', auth.uid(),
      jsonb_build_object('spendCapVnd', prev.google_spend_cap_vnd),
      jsonb_build_object('spendCapVnd', v.google_spend_cap_vnd),
      trim(p_reason));
  return jsonb_build_object('spendCapVnd', v.google_spend_cap_vnd, 'revision', v.revision, 'updatedAt', v.updated_at);
end$$;
revoke all on function public.ai_spend_cap_save(numeric, integer, text) from public, anon;
grant execute on function public.ai_spend_cap_save(numeric, integer, text) to authenticated;

-- Same report as before plus the synced Google rows ('external', 'monthExternal') and the cap.
create or replace function public.ai_usage_report(p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_from timestamptz;
  v_to timestamptz;
  v_month timestamptz := picket_private.ocr_month_start();
  v_month_day date := (picket_private.ocr_month_start() at time zone 'Asia/Ho_Chi_Minh')::date;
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
    'monthStart', v_month_day,
    'budgetUsd', (select monthly_budget_usd from public.ai_provider_settings where provider = 'gemini'),
    'spendCapVnd', (select google_spend_cap_vnd from public.ai_provider_settings where provider = 'gemini'),
    'googleBilling', (select jsonb_build_object('intervalStart', b.interval_start, 'costAmount', b.cost_amount,
        'currency', b.currency, 'reportedAt', b.reported_at)
      from public.ai_google_billing b order by b.interval_start desc limit 1),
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
    'external', coalesce((select jsonb_agg(r order by r.day, r.model) from (
      select e.usage_day as day, e.model, sum(e.requests) as requests, sum(e.failed) as failed,
        sum(e.input_tokens) as "inputTokens", sum(e.output_tokens) as "outputTokens"
      from public.ai_usage_external e
      where e.usage_day between p_from and p_to
      group by 1, 2) r), '[]'::jsonb),
    'learning', coalesce((select jsonb_agg(jsonb_build_object('day', u.usage_day, 'requests', u.requests) order by u.usage_day)
      from public.learning_ai_daily_usage u where u.usage_day between p_from and p_to), '[]'::jsonb),
    'month', coalesce((select jsonb_agg(r order by r.model) from (
      select coalesce(s.model, '') as model,
        count(*) filter (where s.status = 'succeeded') as succeeded,
        count(*) filter (where s.status = 'failed') as failed,
        coalesce(sum(s.input_tokens), 0) as "inputTokens",
        coalesce(sum(s.output_tokens), 0) as "outputTokens"
      from public.receipt_ai_scans s
      where s.created_at >= v_month and s.status <> 'reserved'
      group by 1) r), '[]'::jsonb),
    'monthExternal', coalesce((select jsonb_agg(r order by r.model) from (
      select e.model, sum(e.requests) as requests, sum(e.failed) as failed,
        sum(e.input_tokens) as "inputTokens", sum(e.output_tokens) as "outputTokens"
      from public.ai_usage_external e
      where e.usage_day >= v_month_day
      group by 1) r), '[]'::jsonb),
    'monthLearning', coalesce((select sum(u.requests) from public.learning_ai_daily_usage u
      where u.usage_day >= v_month_day), 0));
end$$;

-- Telegram budget status counts the synced Google tokens too.
create or replace function public.telegram_ai_budget_status() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_month timestamptz := picket_private.ocr_month_start();
  v_month_day date := (picket_private.ocr_month_start() at time zone 'Asia/Ho_Chi_Minh')::date;
begin
  return jsonb_build_object(
    'monthStart', v_month_day,
    'budgetUsd', (select monthly_budget_usd from public.ai_provider_settings where provider = 'gemini'),
    'models', coalesce((select jsonb_agg(r order by r.model) from (
      select u.model, sum(u.succeeded) as succeeded, sum(u.input_tokens) as "inputTokens", sum(u.output_tokens) as "outputTokens"
      from (
        select coalesce(s.model, '') as model, (s.status = 'succeeded')::int as succeeded,
          coalesce(s.input_tokens, 0) as input_tokens, coalesce(s.output_tokens, 0) as output_tokens
        from public.receipt_ai_scans s
        where s.created_at >= v_month and s.status <> 'reserved'
        union all
        select e.model, 0, e.input_tokens, e.output_tokens
        from public.ai_usage_external e
        where e.usage_day >= v_month_day) u
      group by 1) r), '[]'::jsonb));
end$$;
