-- Sign-up codes live 5 minutes and an account only exists once its password is set.
--
-- 1. SMS: every start/resend (auth_phone_signup_reserve) records when the code was
--    issued. A Firebase proof signed in later than issued + 330 s (5-minute product
--    window + 30 s grace for SMS delivery and network) is refused with 'code_expired' and the
--    reservation stays usable for a resend. The 15-minute reservation for the
--    password step is unchanged.
-- 2. Email: Supabase creates the auth user when the code is sent (signInWithOtp). Until
--    the password is set that user is a pending sign-up:
--    - auth_email_signup_cancel: the API deletes the caller's own pending sign-up when
--      the user leaves the create-password step ("Hủy đăng ký").
--    - auth_pending_signup_cleanup: hourly job deleting pending sign-ups older than 24 h.
--    A finished account (password set, phone, Google or another identity, invited,
--    staff) is never deleted.

-- 1. SMS code lifetime --------------------------------------------------------------
alter table picket_private.phone_signup_reservations add column issued_at timestamptz;

create or replace function public.auth_phone_signup_reserve(p_destination_hash text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if p_destination_hash !~ '^[a-f0-9]{64}$' then raise exception 'Invalid destination' using errcode = '22023'; end if;
  insert into picket_private.phone_signup_reservations as r(destination_hash, expires_at, issued_at)
    values (p_destination_hash, now() + interval '15 minutes', now())
    on conflict (destination_hash) do update
      set expires_at = excluded.expires_at, issued_at = excluded.issued_at, consumed_at = null;
  delete from picket_private.phone_signup_reservations where expires_at < now() - interval '1 day';
  return true;
end$$;

-- Same as 20261124150000 plus the code lifetime check (before anything is consumed).
-- Reservations made before this migration have no issued time and are accepted.
create or replace function picket_private.phone_reservation_with_proof(
  p_phone text, p_reservation text, p_uid text, p_auth_time bigint, p_purpose text
) returns text
language plpgsql security definer set search_path = '' as $$
declare v_issued timestamptz;
begin
  select r.issued_at into v_issued from picket_private.phone_signup_reservations r
    where r.destination_hash = p_reservation and r.consumed_at is null and r.expires_at > now();
  -- 5-minute code window + 30 s grace.
  if v_issued is not null and p_auth_time > floor(extract(epoch from v_issued))::bigint + 330 then
    return 'code_expired';
  end if;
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

-- 2. Pending email sign-ups ---------------------------------------------------------
-- An email-only account that never got a password: still flagged by the email OTP
-- sign-up, no password, no confirmed phone, no other identity, not invited, not staff.
-- app_metadata (provider/providers) is written by Supabase Auth only.
create function picket_private.pending_email_signup(p_user auth.users) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_user.deleted_at is null
    and p_user.email is not null
    and coalesce(p_user.raw_user_meta_data->>'password_setup_required', 'false') = 'true'
    and coalesce(p_user.encrypted_password, '') = ''
    and p_user.phone_confirmed_at is null and coalesce(p_user.phone, '') = ''
    and coalesce(p_user.raw_app_meta_data->>'provider', 'email') = 'email'
    and coalesce(p_user.raw_app_meta_data->'providers', '["email"]'::jsonb) <@ '["email"]'::jsonb
    and p_user.invited_at is null
    and not coalesce(p_user.is_sso_user, false) and not coalesce(p_user.is_anonymous, false)
    and not exists (select 1 from public.staff_members s where s.user_id = p_user.id)
$$;

-- Service (API, after verifying the caller's token): deletes the caller's own pending
-- sign-up from the last 24 h. True when an account was deleted.
create function public.auth_email_signup_cancel(p_user uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  delete from auth.users u
    where u.id = p_user
      and u.created_at > now() - interval '24 hours'
      and picket_private.pending_email_signup(u);
  return found;
end$$;

-- Hourly: pending sign-ups (flagged, no password) and email sign-ups whose code was
-- never entered, untouched for 24 h. Returns how many accounts were deleted.
create function public.auth_pending_signup_cleanup() returns integer
language plpgsql security definer set search_path = '' as $$
declare v_deleted integer;
begin
  delete from auth.users u
    where u.created_at < now() - interval '24 hours'
      and coalesce(u.updated_at, u.created_at) < now() - interval '24 hours'
      and (
        picket_private.pending_email_signup(u)
        or (
          u.deleted_at is null and u.email is not null
          and u.email_confirmed_at is null and u.last_sign_in_at is null
          and u.phone_confirmed_at is null and coalesce(u.phone, '') = ''
          and coalesce(u.raw_app_meta_data->>'provider', 'email') = 'email'
          and coalesce(u.raw_app_meta_data->'providers', '["email"]'::jsonb) <@ '["email"]'::jsonb
          and u.invited_at is null
          and not coalesce(u.is_sso_user, false) and not coalesce(u.is_anonymous, false)
          and not exists (select 1 from public.staff_members s where s.user_id = u.id)
        )
      );
  get diagnostics v_deleted = row_count;
  return v_deleted;
end$$;

revoke all on function picket_private.pending_email_signup(auth.users) from public, anon, authenticated;
revoke all on function public.auth_email_signup_cancel(uuid), public.auth_pending_signup_cleanup()
  from public, anon, authenticated;
grant execute on function public.auth_email_signup_cancel(uuid), public.auth_pending_signup_cleanup()
  to service_role;

-- Same scheduling as 20261024013825_learning_ai_scheduled_cleanup (pg_cron in
-- pg_catalog). Skipped where pg_cron is not installed (local PGlite checks).
do $schedule$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('picket-pending-signup-cleanup', '23 * * * *',
      'select public.auth_pending_signup_cleanup();');
  end if;
end$schedule$;

notify pgrst, 'reload schema';
