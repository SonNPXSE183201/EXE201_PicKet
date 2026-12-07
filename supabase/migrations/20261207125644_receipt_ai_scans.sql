-- Automatic Gemini receipt reading (07/12/2026). On-device ML Kit stays unlimited; when it
-- cannot read a receipt, the API sends the image to Gemini and counts one scan against a
-- monthly allowance per plan (Vietnam calendar month). plan_limits keeps its column name
-- ocr_fallback_daily_limit, but from this migration the value is a monthly allowance:
-- Free 0, Plus 30, Pro 100. Only a scan that returned a purchase document is counted; a
-- failure, timeout or non-receipt gives the scan back. Images are not stored for this step.

create table public.receipt_ai_scans(
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  idempotency_key uuid not null,
  status text not null default 'reserved' check (status in ('reserved','succeeded','failed')),
  counts_quota boolean not null default true,
  model text check (model is null or length(model) <= 80),
  input_tokens integer check (input_tokens is null or input_tokens >= 0),
  output_tokens integer check (output_tokens is null or output_tokens >= 0),
  error_code text check (error_code is null or error_code ~ '^[A-Z0-9_]{1,64}$'),
  created_at timestamptz not null default now(),
  finished_at timestamptz,
  unique (user_id, idempotency_key)
);
create index receipt_ai_scans_user_month on public.receipt_ai_scans(user_id, created_at desc);
alter table public.receipt_ai_scans enable row level security;
revoke all on public.receipt_ai_scans from anon, authenticated;

-- Start of the current Vietnam calendar month.
create function picket_private.ocr_month_start() returns timestamptz
language sql stable set search_path = '' as $$
  select date_trunc('month', now() at time zone 'Asia/Ho_Chi_Minh') at time zone 'Asia/Ho_Chi_Minh';
$$;
revoke all on function picket_private.ocr_month_start() from public, anon, authenticated;

-- Scans that count this month: succeeded, or reserved in the last 2 minutes (an API call in
-- flight). A reservation the API never finished stops counting after 2 minutes.
create function picket_private.receipt_ai_used(p_user uuid) returns integer
language sql stable security definer set search_path = '' as $$
  select count(*)::integer from public.receipt_ai_scans
  where user_id = p_user and counts_quota and created_at >= picket_private.ocr_month_start()
    and (status = 'succeeded' or (status = 'reserved' and created_at > now() - interval '2 minutes'));
$$;
revoke all on function picket_private.receipt_ai_used(uuid) from public, anon, authenticated;

create or replace function picket_private.plan_ocr_limit(p_plan text) returns integer
language sql stable security definer set search_path = '' as $$
  select least(case p_plan when 'pro' then 100 when 'plus' then 30 else 0 end, coalesce(
    (select ocr_fallback_daily_limit from public.plan_limits where plan = p_plan),
    case p_plan when 'pro' then 100 when 'plus' then 30 else 0 end));
$$;
revoke all on function picket_private.plan_ocr_limit(text) from public, anon, authenticated;

-- Free had 3 per day for the retired PaddleOCR queue; Gemini is a Plus/Pro feature.
insert into public.plan_limits_audit(plan, before_limit, after_limit, reason)
select plan, ocr_fallback_daily_limit, 0, 'OCR Gemini tự động: hạn mức chuyển sang theo tháng, gói Free chỉ đọc trên máy'
from public.plan_limits where plan = 'free' and ocr_fallback_daily_limit <> 0;
update public.plan_limits set ocr_fallback_daily_limit = 0, revision = revision + 1, updated_at = now()
where plan = 'free' and ocr_fallback_daily_limit <> 0;

-- Called by the API with the user's token before it calls Gemini. Retrying with the same key
-- cannot start another provider call for the same capture.
create function public.reserve_receipt_ai_scan(p_idempotency_key uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  owner_id uuid := auth.uid();
  plan_name text;
  scan_limit integer;
  used_count integer;
  scan public.receipt_ai_scans;
begin
  if owner_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if p_idempotency_key is null then
    raise exception 'Invalid scan request' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('receipt_ai_scan:' || owner_id::text, 0));
  plan_name := public.current_plan();
  scan_limit := picket_private.plan_ocr_limit(plan_name);
  select * into scan from public.receipt_ai_scans
  where user_id = owner_id and idempotency_key = p_idempotency_key;
  if found then
    raise exception 'OCR_SCAN_FINISHED' using errcode = 'P0001';
  else
    if scan_limit <= 0 then
      raise exception 'OCR_PLAN_REQUIRED' using errcode = 'P0001';
    end if;
    used_count := picket_private.receipt_ai_used(owner_id);
    if used_count >= scan_limit then
      raise exception 'OCR_QUOTA_EXCEEDED' using errcode = 'P0001';
    end if;
    insert into public.receipt_ai_scans(user_id, idempotency_key)
    values (owner_id, p_idempotency_key) returning * into scan;
  end if;
  used_count := picket_private.receipt_ai_used(owner_id);
  return jsonb_build_object('id', scan.id, 'status', scan.status, 'tier', plan_name,
    'limit', scan_limit, 'used', used_count, 'remaining', greatest(scan_limit - used_count, 0));
end$$;
revoke all on function public.reserve_receipt_ai_scan(uuid) from public, anon;
grant execute on function public.reserve_receipt_ai_scan(uuid) to authenticated;

-- Called by the API with the service key after Gemini answers. p_counts=false gives the scan
-- back (provider error, timeout, not a purchase document). Finishing twice is a no-op.
create function public.finish_receipt_ai_scan(
  p_id uuid, p_succeeded boolean, p_counts boolean, p_model text default null,
  p_input_tokens integer default null, p_output_tokens integer default null, p_error_code text default null
) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  scan public.receipt_ai_scans;
  scan_limit integer;
  used_count integer;
begin
  if p_id is null or p_succeeded is null or p_counts is null then
    raise exception 'Invalid scan result' using errcode = '22023';
  end if;
  update public.receipt_ai_scans
  set status = case when p_succeeded then 'succeeded' else 'failed' end,
      counts_quota = p_succeeded and p_counts,
      model = left(p_model, 80), input_tokens = p_input_tokens, output_tokens = p_output_tokens,
      error_code = p_error_code, finished_at = now()
  where id = p_id and status = 'reserved'
  returning * into scan;
  if not found then
    select * into scan from public.receipt_ai_scans where id = p_id;
    if not found then
      raise exception 'Scan not found' using errcode = 'P0002';
    end if;
  end if;
  scan_limit := picket_private.plan_ocr_limit(
    coalesce((select tier from (
      select tier from public.play_purchases where user_id = scan.user_id and active and expires_at > now()
      union all select tier from public.plan_grants where user_id = scan.user_id and expires_at > now()
      union all select tier from public.payment_entitlement_grants
        where user_id = scan.user_id and starts_at <= now() and expires_at > now() and revoked_at is null
    ) p order by case tier when 'pro' then 2 else 1 end desc limit 1), 'free'));
  used_count := picket_private.receipt_ai_used(scan.user_id);
  return jsonb_build_object('id', scan.id, 'status', scan.status, 'counted', scan.counts_quota,
    'limit', scan_limit, 'used', used_count, 'remaining', greatest(scan_limit - used_count, 0));
end$$;
revoke all on function public.finish_receipt_ai_scan(uuid, boolean, boolean, text, integer, integer, text) from public, anon, authenticated;
grant execute on function public.finish_receipt_ai_scan(uuid, boolean, boolean, text, integer, integer, text) to service_role;

-- Entitlements: the new monthly keys, plus the old keys (now meaning the same monthly
-- allowance) for app builds that still read them.
create or replace function public.current_entitlements()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  owner_id uuid := auth.uid();
  plan_name text;
  scan_limit integer;
  used_count integer;
begin
  if owner_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  plan_name := public.current_plan();
  scan_limit := picket_private.plan_ocr_limit(plan_name);
  used_count := picket_private.receipt_ai_used(owner_id);
  return jsonb_build_object(
    'tier', plan_name,
    'ocr_ai_monthly_limit', scan_limit,
    'ocr_ai_used', used_count,
    'ocr_ai_remaining', greatest(scan_limit - used_count, 0),
    'ocr_fallback_daily_limit', scan_limit,
    'ocr_fallback_used', used_count,
    'ocr_fallback_remaining', greatest(scan_limit - used_count, 0)
  );
end;
$$;
revoke all on function public.current_entitlements() from public, anon;
grant execute on function public.current_entitlements() to authenticated;

-- The PaddleOCR queue is retired: new jobs are refused, existing rows stay for history.
create or replace function public.create_ocr_fallback_job(
  p_storage_path text, p_local_confidence numeric, p_idempotency_key uuid
) returns public.ocr_fallback_jobs
language plpgsql volatile security definer set search_path = '' as $$
begin
  raise exception 'OCR_FALLBACK_RETIRED' using errcode = 'P0001';
end$$;

-- Receipts read by Gemini record that provider; pp-ocr stays valid for existing rows.
alter table public.receipts drop constraint if exists receipts_ocr_provider_check;
alter table public.receipts add constraint receipts_ocr_provider_check
  check (ocr_provider in ('ml-kit','pp-ocr','gemini','manual'));
