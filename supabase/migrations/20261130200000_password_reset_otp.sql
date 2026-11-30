-- Password recovery with a 6-digit code instead of a link.
--
-- The apps call these (through the API) before a code is sent:
-- - email: auth_email_reset_start, then Supabase sends the sign-in code
--   (signInWithOtp, shouldCreateUser=false) and the app sets the new password.
-- - SMS: auth_phone_signup_start with purpose 'reset', then Firebase sends the code.
--
-- Both now say when no account uses the address or number ('no_account'), so the app
-- can show it instead of a neutral "if it exists" message, and both follow the
-- channels admins switched on (same as sign-up). Limits are applied before the
-- account lookup, so probing addresses is slowed by the same per-address and
-- per-client limits.

create function public.auth_email_reset_start(p_email text, p_email_key text, p_client_key text)
returns text
language plpgsql security definer set search_path = '' as $$
begin
  if p_email is null or p_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or length(p_email) > 254 then
    raise exception 'Invalid email' using errcode = '22023';
  end if;
  if (public.auth_verification_public()->>'email')::boolean is not true then
    return 'email_disabled';
  end if;
  if not public.auth_rate_hit('email-reset:start-email:' || p_email_key, 5, 3600) then return 'rate_limited'; end if;
  if not public.auth_rate_hit('email-reset:start-client:' || p_client_key, 20, 3600) then return 'rate_limited'; end if;
  if public.auth_email_owner(p_email) is null then return 'no_account'; end if;
  return 'ok';
end$$;

revoke all on function public.auth_email_reset_start(text, text, text) from public, anon, authenticated;
grant execute on function public.auth_email_reset_start(text, text, text) to service_role;

-- Same as 20261124150000, plus for 'reset': SMS must be switched on and the number must
-- belong to an account (checked after the limits, before the daily SMS quota is used).
create or replace function public.auth_phone_signup_start(
  p_phone text, p_phone_key text, p_client_key text, p_reservation text, p_purpose text
) returns text
language plpgsql security definer set search_path = '' as $$
declare v_owner uuid;
begin
  if p_purpose not in ('signup', 'reset') then raise exception 'Invalid purpose' using errcode = '22023'; end if;
  if (public.auth_verification_public()->>'sms')::boolean is not true then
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
  elsif public.auth_phone_recovery_target(p_phone) is null then
    return picket_private.auth_sms_event(p_purpose, 'no_account');
  end if;
  if not public.auth_sms_quota_hit() then return picket_private.auth_sms_event(p_purpose, 'quota_reached'); end if;
  perform public.auth_phone_signup_reserve(p_reservation);
  return picket_private.auth_sms_event(p_purpose, 'ok');
end$$;

notify pgrst, 'reload schema';
