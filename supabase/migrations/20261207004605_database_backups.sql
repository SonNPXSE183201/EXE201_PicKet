-- Database backups run by the admin worker on the VPS (pg_dump, encrypted with age, kept on the
-- VPS and optionally copied to a private R2 bucket). Admins choose the schedule and how many
-- copies to keep, and can queue a backup now; the worker claims runs with the secret key.
-- Hours are Vietnam time (UTC+7, no daylight saving).
insert into public.permission_catalog values ('backup.manage', 'Sao lưu cơ sở dữ liệu') on conflict do nothing;

create table public.backup_settings(
  id boolean primary key default true check (id),
  enabled boolean not null default false,
  hour integer not null default 3 check (hour between 0 and 23),
  keep_local integer not null default 7 check (keep_local between 1 and 30),
  offsite_enabled boolean not null default false,
  keep_offsite integer not null default 30 check (keep_offsite between 1 and 365),
  revision integer not null default 1,
  updated_by uuid references auth.users on delete set null,
  updated_at timestamptz not null default now()
);
insert into public.backup_settings default values;

create table public.backup_settings_audit(
  id bigint generated always as identity primary key,
  actor uuid references auth.users on delete set null,
  before_value jsonb not null,
  after_value jsonb not null,
  reason text not null,
  created_at timestamptz not null default now()
);

create table public.backup_runs(
  id uuid primary key default gen_random_uuid(),
  trigger text not null check (trigger in ('schedule', 'manual')),
  status text not null default 'queued' check (status in ('queued', 'running', 'ok', 'failed')),
  requested_by uuid references auth.users on delete set null,
  requested_at timestamptz not null default now(),
  claimed_at timestamptz,
  finished_at timestamptz,
  filename text check (filename ~ '^picket-db-[0-9]{8}T[0-9]{6}Z\.dump\.age$'),
  bytes bigint check (bytes > 0),
  sha256 text check (sha256 ~ '^[0-9a-f]{64}$'),
  tables integer check (tables >= 0),
  offsite text not null default 'skipped' check (offsite in ('skipped', 'ok', 'failed', 'pruned')),
  message text check (length(message) <= 300)
);
-- At most one run waits or runs at a time.
create unique index backup_runs_one_active on public.backup_runs ((true)) where status in ('queued', 'running');
create index backup_runs_requested on public.backup_runs (requested_at desc);

alter table public.backup_settings enable row level security;
alter table public.backup_settings_audit enable row level security;
alter table public.backup_runs enable row level security;
revoke all on public.backup_settings, public.backup_settings_audit, public.backup_runs from anon, authenticated;

create function picket_private.backup_settings_json(s public.backup_settings) returns jsonb
language sql immutable set search_path = '' as $$
  select jsonb_build_object('enabled', s.enabled, 'hour', s.hour, 'keepLocal', s.keep_local,
    'offsiteEnabled', s.offsite_enabled, 'keepOffsite', s.keep_offsite)
$$;

create function picket_private.backup_run_json(r public.backup_runs) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('id', r.id, 'trigger', r.trigger, 'status', r.status,
    'requestedBy', (select u.email from auth.users u where u.id = r.requested_by),
    'requestedAt', r.requested_at, 'finishedAt', r.finished_at, 'filename', r.filename, 'bytes', r.bytes,
    'sha256', r.sha256, 'tables', r.tables, 'offsite', r.offsite, 'message', r.message)
$$;
revoke all on function picket_private.backup_settings_json(public.backup_settings),
  picket_private.backup_run_json(public.backup_runs) from public, anon, authenticated;

-- Admin: settings, change history, recent runs and when the next scheduled run is due.
create function public.backup_settings_get() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare s public.backup_settings; v_local timestamp := (now() at time zone 'UTC') + interval '7 hours'; v_next timestamp;
begin
  if not picket_private.has_permission('backup.manage') then
    raise exception 'Administrative permission required' using errcode = '42501';
  end if;
  select * into s from public.backup_settings where id;
  v_next := date_trunc('day', v_local) + make_interval(hours => s.hour);
  -- Today's run is done (or out of retries): tomorrow. Today's hour has passed without one: now.
  if exists (select 1 from public.backup_runs where trigger = 'schedule' and status in ('ok', 'running')
      and requested_at >= (date_trunc('day', v_local) - interval '7 hours') at time zone 'UTC')
    or (select count(*) from public.backup_runs where trigger = 'schedule'
      and requested_at >= (date_trunc('day', v_local) - interval '7 hours') at time zone 'UTC') >= 3 then
    v_next := v_next + interval '1 day';
  elsif v_next < v_local then
    v_next := v_local;
  end if;
  return jsonb_build_object(
    'settings', picket_private.backup_settings_json(s) || jsonb_build_object('revision', s.revision, 'updatedAt', s.updated_at),
    'nextRunAt', case when s.enabled then (v_next - interval '7 hours') at time zone 'UTC' end,
    'lastSuccessAt', (select max(finished_at) from public.backup_runs where status = 'ok'),
    'history', coalesce((select jsonb_agg(h) from (
      select before_value as "before", after_value as "after", reason, created_at as "createdAt"
      from public.backup_settings_audit order by id desc limit 10) h), '[]'::jsonb),
    'runs', coalesce((select jsonb_agg(picket_private.backup_run_json(r) order by r.requested_at desc, r.id desc) from (
      select * from public.backup_runs order by requested_at desc, id desc limit 10) r), '[]'::jsonb));
end$$;

create function public.backup_settings_save(
  p_enabled boolean, p_hour integer, p_keep_local integer, p_offsite_enabled boolean, p_keep_offsite integer,
  p_revision integer, p_reason text
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare prev public.backup_settings; v public.backup_settings;
begin
  perform picket_private.permission_require('backup.manage', true);
  if p_reason is null or length(trim(p_reason)) not between 5 and 500 then
    raise exception 'Reason required' using errcode = '22023';
  end if;
  if p_enabled is null or p_hour is null or p_hour not between 0 and 23
    or p_keep_local is null or p_keep_local not between 1 and 30
    or p_offsite_enabled is null or p_keep_offsite is null or p_keep_offsite not between 1 and 365 then
    raise exception 'Invalid backup settings' using errcode = '22023';
  end if;
  select * into prev from public.backup_settings where id for update;
  if prev.revision <> p_revision then raise exception 'Settings changed by someone else' using errcode = 'PT409'; end if;
  update public.backup_settings
    set enabled = p_enabled, hour = p_hour, keep_local = p_keep_local, offsite_enabled = p_offsite_enabled,
        keep_offsite = p_keep_offsite, revision = revision + 1, updated_by = auth.uid(), updated_at = now()
    where id returning * into v;
  insert into public.backup_settings_audit(actor, before_value, after_value, reason)
    values (auth.uid(), picket_private.backup_settings_json(prev), picket_private.backup_settings_json(v), trim(p_reason));
  return picket_private.backup_settings_json(v) || jsonb_build_object('revision', v.revision, 'updatedAt', v.updated_at);
end$$;

-- Admin: queue a backup now. One run at a time, at most 6 manual runs a day.
create function public.backup_run_request(p_reason text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v public.backup_runs;
begin
  perform picket_private.permission_require('backup.manage', true);
  if p_reason is null or length(trim(p_reason)) not between 5 and 500 then
    raise exception 'Reason required' using errcode = '22023';
  end if;
  lock table public.backup_runs in share row exclusive mode;
  if exists (select 1 from public.backup_runs where status in ('queued', 'running')) then
    raise exception 'A backup is already queued or running' using errcode = 'PT409';
  end if;
  if (select count(*) from public.backup_runs where trigger = 'manual' and requested_at > now() - interval '1 day') >= 6 then
    raise exception 'Too many manual backups today' using errcode = 'PT429';
  end if;
  insert into public.backup_runs(trigger, requested_by) values ('manual', auth.uid()) returning * into v;
  insert into public.admin_audit(actor, action, target, reason, details)
    values (auth.uid(), 'backup_run_request', v.id::text, trim(p_reason), '{}'::jsonb);
  return picket_private.backup_run_json(v);
end$$;

-- Worker (secret key only): fail runs stuck for an hour, then claim a queued manual run or, when
-- the schedule is on and today's hour has passed, start today's scheduled run. A failed scheduled
-- run is retried after 30 minutes, at most 3 times a day.
create function public.backup_claim() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  s public.backup_settings; v public.backup_runs;
  v_local timestamp := (now() at time zone 'UTC') + interval '7 hours';
  v_day_start timestamptz := (date_trunc('day', v_local) - interval '7 hours') at time zone 'UTC';
begin
  lock table public.backup_runs in share row exclusive mode;
  update public.backup_runs set status = 'failed', finished_at = now(), message = 'Quá 60 phút không có kết quả'
    where status = 'running' and claimed_at < now() - interval '60 minutes';
  select * into s from public.backup_settings where id;
  select * into v from public.backup_runs where status = 'queued' order by requested_at, id limit 1;
  if found then
    update public.backup_runs set status = 'running', claimed_at = now() where id = v.id returning * into v;
  elsif exists (select 1 from public.backup_runs where status = 'running') then
    return null;
  elsif s.enabled and extract(hour from v_local) >= s.hour
    and not exists (select 1 from public.backup_runs where trigger = 'schedule' and requested_at >= v_day_start
      and status in ('ok', 'running', 'queued'))
    and (select count(*) from public.backup_runs where trigger = 'schedule' and requested_at >= v_day_start) < 3
    and not exists (select 1 from public.backup_runs where trigger = 'schedule' and status = 'failed'
      and finished_at > now() - interval '30 minutes') then
    insert into public.backup_runs(trigger, status, claimed_at) values ('schedule', 'running', now()) returning * into v;
  else
    return null;
  end if;
  return jsonb_build_object('id', v.id, 'trigger', v.trigger, 'keepLocal', s.keep_local,
    'offsite', s.offsite_enabled, 'keepOffsite', s.keep_offsite,
    -- Offsite copies that fall outside keep_offsite once this run's copy is added. The worker
    -- deletes them only after this run's upload succeeded, so a failed run never loses a copy.
    'pruneOffsite', coalesce((select jsonb_agg(x.filename) from (
      select filename from public.backup_runs where status = 'ok' and offsite = 'ok'
      order by finished_at desc offset s.keep_offsite - 1) x), '[]'::jsonb));
end$$;

-- Worker (secret key only): report a run. Messages are short and non-sensitive.
create function public.backup_report(p_id uuid, p_ok boolean, p_result jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v public.backup_runs;
begin
  select * into v from public.backup_runs where id = p_id for update;
  if not found then raise exception 'Backup run not found' using errcode = 'P0002'; end if;
  if v.status <> 'running' then raise exception 'Backup run is not running' using errcode = 'PT409'; end if;
  update public.backup_runs set
    status = case when p_ok then 'ok' else 'failed' end,
    finished_at = now(),
    filename = case when p_ok then p_result->>'filename' end,
    bytes = case when p_ok then (p_result->>'bytes')::bigint end,
    sha256 = case when p_ok then p_result->>'sha256' end,
    tables = case when p_ok then (p_result->>'tables')::integer end,
    offsite = case when p_ok and p_result->>'offsite' in ('ok', 'failed') then p_result->>'offsite' else 'skipped' end,
    message = left(nullif(p_result->>'message', ''), 300)
    where id = p_id returning * into v;
  if jsonb_typeof(p_result->'pruned') = 'array' then
    update public.backup_runs set offsite = 'pruned'
      where offsite = 'ok' and filename in (select jsonb_array_elements_text(p_result->'pruned'));
  end if;
  insert into public.admin_audit(actor, action, target, reason, details)
    values (null, 'backup_run_' || v.status, p_id::text, 'Admin worker',
      jsonb_build_object('trigger', v.trigger, 'bytes', v.bytes, 'offsite', v.offsite, 'message', v.message));
  return picket_private.backup_run_json(v);
end$$;

-- The health probe reads backup state from the run history instead of a mounted directory.
create or replace function public.admin_worker_config() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('diskWarningPercent', a.disk_warning_percent, 'probeTimeoutSeconds', a.probe_timeout_seconds,
    'backupEnabled', b.enabled,
    'lastBackupAt', (select max(finished_at) from public.backup_runs where status = 'ok'))
  from public.app_settings a, public.backup_settings b where a.id and b.id
$$;

revoke all on function public.backup_settings_get(), public.backup_settings_save(boolean, integer, integer, boolean, integer, integer, text),
  public.backup_run_request(text), public.backup_claim(), public.backup_report(uuid, boolean, jsonb),
  public.admin_worker_config() from public, anon, authenticated;
grant execute on function public.backup_settings_get(), public.backup_settings_save(boolean, integer, integer, boolean, integer, integer, text),
  public.backup_run_request(text) to authenticated;
grant execute on function public.backup_claim(), public.backup_report(uuid, boolean, jsonb), public.admin_worker_config() to service_role;

notify pgrst, 'reload schema';
