-- SMS OTP usage for admins.
-- How sending is counted: the app asks the server first (auth_phone_signup_start); when
-- that returns 'ok' the request is counted against the daily limit and only THEN does the
-- app ask Firebase to send the SMS. So the daily counter counts requests the server let
-- through, not SMS Firebase delivered (a request can still fail at Firebase, e.g. a device
-- check). Firebase bills/caps on its side by SMS actually sent (Usage and billing).
-- This migration keeps that behaviour and records every start decision plus each
-- completed verification in an event log, so admins can see today's numbers, and pages the
-- settings history instead of returning a fixed list.
create table picket_private.auth_sms_events(
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  purpose text not null check (purpose in ('signup', 'reset')),
  status text not null check (status ~ '^[a-z_]{1,40}$')
);
create index auth_sms_events_created_at_idx on picket_private.auth_sms_events(created_at);
revoke all on picket_private.auth_sms_events from public, anon, authenticated;

create function picket_private.auth_sms_event(p_purpose text, p_status text) returns text
language plpgsql security definer set search_path = '' as $$
begin
  insert into picket_private.auth_sms_events(purpose, status) values (p_purpose, p_status);
  delete from picket_private.auth_sms_events where created_at < now() - interval '90 days';
  return p_status;
end$$;
revoke all on function picket_private.auth_sms_event(text, text) from public, anon, authenticated;

-- start: same gates as 20261118150000, every outcome is logged.
create or replace function public.auth_phone_signup_start(
  p_phone text, p_phone_key text, p_client_key text, p_reservation text, p_purpose text
) returns text
language plpgsql security definer set search_path = '' as $$
declare v_owner uuid;
begin
  if p_purpose not in ('signup', 'reset') then raise exception 'Invalid purpose' using errcode = '22023'; end if;
  if p_purpose = 'signup' and (public.auth_verification_public()->>'sms')::boolean is not true then
    return picket_private.auth_sms_event(p_purpose, 'sms_disabled');
  end if;
  if not public.auth_rate_hit('phone-signup:start-phone:' || p_phone_key, 3, 3600) then
    return picket_private.auth_sms_event(p_purpose, 'rate_limited');
  end if;
  if not public.auth_rate_hit('phone-signup:start-client:' || p_client_key, 10, 3600) then
    return picket_private.auth_sms_event(p_purpose, 'rate_limited');
  end if;
  if p_purpose = 'signup' then
    v_owner := public.auth_phone_owner(p_phone);
    if v_owner is not null and v_owner is distinct from public.auth_pending_phone_signup(p_phone) then
      return picket_private.auth_sms_event(p_purpose, 'phone_taken');
    end if;
  end if;
  if not public.auth_sms_quota_hit() then return picket_private.auth_sms_event(p_purpose, 'quota_reached'); end if;
  perform public.auth_phone_signup_reserve(p_reservation);
  return picket_private.auth_sms_event(p_purpose, 'ok');
end$$;

-- A reservation consumed with a fresh Firebase proof = the code was verified.
create or replace function picket_private.phone_reservation_with_proof(
  p_phone text, p_reservation text, p_uid text, p_auth_time bigint, p_purpose text
) returns text
language plpgsql security definer set search_path = '' as $$
begin
  begin
    if not public.auth_phone_signup_consume(p_reservation) then return 'no_reservation'; end if;
    insert into picket_private.firebase_phone_proofs(firebase_uid, auth_time, phone, purpose)
      values (p_uid, p_auth_time, p_phone, p_purpose);
  exception when unique_violation then
    return 'proof_used';
  end;
  delete from picket_private.firebase_phone_proofs where used_at < now() - interval '2 days';
  perform picket_private.auth_sms_event(case when p_purpose = 'signup' then 'signup' else 'reset' end, 'verified');
  return null;
end$$;
revoke all on function picket_private.phone_reservation_with_proof(text, text, text, bigint, text)
  from public, anon, authenticated;

drop function public.auth_verification_settings_get();
create function public.auth_verification_settings_get(p_history_page integer default 0, p_page_size integer default 5)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_size integer := least(greatest(coalesce(p_page_size, 5), 1), 50);
  v_page integer := greatest(coalesce(p_history_page, 0), 0);
  v_day date := (now() at time zone 'Asia/Ho_Chi_Minh')::date;
  v_from timestamptz := (v_day::timestamp at time zone 'Asia/Ho_Chi_Minh');
begin
  if not picket_private.has_permission('auth.verification.manage') then
    raise exception 'Administrative permission required' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'settings', (select jsonb_build_object('emailEnabled', email_enabled, 'smsEnabled', sms_enabled, 'smsProvider', sms_provider,
        'smsDailyLimit', sms_daily_limit, 'revision', revision, 'updatedAt', updated_at)
      from public.auth_verification_settings where id),
    'usage', (select jsonb_build_object(
        'day', v_day,
        'limit', (select sms_daily_limit from public.auth_verification_settings where id),
        -- What the daily limit actually compares against (includes requests made before this log existed).
        'counted', coalesce((select hits from picket_private.auth_rate_limits
          where key = 'sms-daily:' || to_char(v_day, 'YYYY-MM-DD')), 0),
        'requested', count(*) filter (where status = 'ok'),
        'verified', count(*) filter (where status = 'verified'),
        'quotaReached', count(*) filter (where status = 'quota_reached'),
        'rateLimited', count(*) filter (where status = 'rate_limited'),
        'phoneTaken', count(*) filter (where status = 'phone_taken'),
        'smsDisabled', count(*) filter (where status = 'sms_disabled'))
      from picket_private.auth_sms_events where created_at >= v_from),
    'historyTotal', (select count(*) from public.auth_verification_settings_audit),
    'historyPage', v_page,
    'historyPageSize', v_size,
    'history', coalesce((select jsonb_agg(h) from (
      select before_value as "before", after_value as "after", reason, created_at as "createdAt"
      from public.auth_verification_settings_audit order by id desc limit v_size offset v_page * v_size) h), '[]'::jsonb));
end$$;
revoke all on function public.auth_verification_settings_get(integer, integer) from public, anon;
grant execute on function public.auth_verification_settings_get(integer, integer) to authenticated;

notify pgrst, 'reload schema';
