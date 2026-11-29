-- Phiên bản page updates live while a landing APK is checked and published: landing upload rows
-- now tick the existing admin realtime feed (private topic `admin:feed`, payload = section name
-- only). They use their own section `landing_releases` with no throttle gap, so a claim, the
-- worker report and the registry readback seconds later each reach the page instead of being
-- coalesced with `releases` ticks (1 s gap). The web maps `landing_releases` to the Phiên bản screen.
--
-- The topic was readable only by `staff_members`; admins who hold database permissions without a
-- staff role (e.g. only release.landing.publish) are admins too (account_access().staff), so they
-- may join it as well. Payloads carry no row data.

do $$
begin
  if to_regclass('public.landing_apk_releases') is not null then
    execute 'drop trigger if exists admin_realtime_feed on public.landing_apk_releases';
    execute 'create trigger admin_realtime_feed after insert or update or delete on public.landing_apk_releases '
            'for each statement execute function picket_private.admin_realtime_notify(''landing_releases'', ''0'')';
  end if;
end;
$$;

create or replace function public.admin_feed_member() returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_staff() or (public.is_account_active() and exists(
    select 1 from public.permission_catalog c where picket_private.has_permission(c.code)))
$$;
revoke all on function public.admin_feed_member() from public, anon;
grant execute on function public.admin_feed_member() to authenticated;

do $$
begin
  if to_regclass('realtime.messages') is null then
    return; -- Local PGlite has no Realtime schema.
  end if;
  execute 'drop policy if exists "staff receive admin feed" on realtime.messages';
  execute $p$
    create policy "staff receive admin feed" on realtime.messages
    for select to authenticated
    using (realtime.topic() = 'admin:feed' and (select public.admin_feed_member()))
  $p$;
end;
$$;
