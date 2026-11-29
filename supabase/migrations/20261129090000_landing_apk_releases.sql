-- Landing APK releases published from the admin portal (Cấu hình ứng dụng › Phát hành APK landing).
--
-- Flow: an admin with release.landing.publish (+ MFA) creates an upload record, the browser uploads
-- the APK straight to the private bucket through a signed upload URL (the API signs it with the
-- admin's own token; the storage policy below only accepts the exact path of that admin's pending
-- record), then submits it. The admin worker on the VPS claims the job with the secret key,
-- recomputes size/SHA-256, parses the manifest, checks the package, versionCode and the pinned
-- signing certificate, and reports back. Nothing the browser sends about the APK (hash, version,
-- size) is trusted: those columns are written only by the worker report.
-- A verified upload is published, or an earlier published release is restored (rollback), by a
-- second worker job that writes the file and release.json into the landing directory.

insert into public.permission_catalog values ('release.landing.publish', 'Phát hành APK trên landing') on conflict do nothing;

create table public.landing_apk_releases(
  id uuid primary key default gen_random_uuid(),
  -- Worker-verified metadata (null until verification succeeds).
  version text check (version ~ '^\d{1,4}\.\d{1,4}\.\d{1,4}$'),
  version_code integer check (version_code > 0),
  filename text unique check (filename ~ '^picket-[0-9.]+-[0-9]+-[0-9]{8}-[a-f0-9]{8}\.apk$'),
  sha256 text check (sha256 ~ '^[a-f0-9]{64}$'),
  bytes bigint check (bytes > 0),
  min_sdk integer check (min_sdk between 21 and 99),
  -- Browser-declared size, used only to refuse obviously oversized uploads early.
  declared_bytes bigint not null check (declared_bytes between 1 and 157286400),
  notes text not null default '' check (length(notes) <= 2000),
  storage_path text not null unique check (storage_path ~ '^uploads/[0-9a-f-]{36}\.apk$'),
  status text not null default 'uploaded'
    check (status in ('uploaded', 'verifying', 'verified', 'publishing', 'rejected', 'published', 'superseded')),
  pending_action text check (pending_action in ('verify', 'publish')),
  is_rollback boolean not null default false,
  reject_reason text check (length(reject_reason) <= 300),
  publish_error text check (length(publish_error) <= 300),
  created_by uuid references auth.users on delete set null,
  created_at timestamptz not null default now(),
  requested_at timestamptz,
  claimed_at timestamptz,
  verified_at timestamptz,
  published_at timestamptz,
  check ((pending_action is null) = (status not in ('verifying', 'publishing')))
);
create index landing_apk_releases_created_idx on public.landing_apk_releases(created_at desc, id desc);
create index landing_apk_releases_pending_idx on public.landing_apk_releases(requested_at) where pending_action is not null;
-- One live landing APK and at most one publish job at a time.
create unique index landing_apk_releases_one_published on public.landing_apk_releases((true)) where status = 'published';
create unique index landing_apk_releases_one_publishing on public.landing_apk_releases((true)) where status = 'publishing';
alter table public.landing_apk_releases enable row level security;
revoke all on public.landing_apk_releases from public, anon, authenticated;

-- Private bucket: never public; the worker reads with the secret key and deletes after use.
insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values ('landing-apk-uploads', 'landing-apk-uploads', false, 157286400, array['application/vnd.android.package-archive'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- Storage policy helper: the caller holds the permission and the path is their own pending upload.
create function public.landing_apk_upload_allowed(p_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select picket_private.has_permission('release.landing.publish') and exists(
    select 1 from public.landing_apk_releases r
    where r.storage_path = p_name and r.status = 'uploaded' and r.created_by = auth.uid()
      and r.created_at > now() - interval '1 day')
$$;
revoke all on function public.landing_apk_upload_allowed(text) from public, anon;
grant execute on function public.landing_apk_upload_allowed(text) to authenticated;

-- Insert only (no select/update/delete): an admin can neither read nor overwrite uploads.
create policy landing_apk_upload_insert on storage.objects for insert to authenticated
with check (bucket_id = 'landing-apk-uploads' and public.landing_apk_upload_allowed(name));

create function picket_private.landing_release_json(r public.landing_apk_releases) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('id', r.id, 'version', r.version, 'versionCode', r.version_code, 'filename', r.filename,
    'sha256', r.sha256, 'bytes', r.bytes, 'minSdk', r.min_sdk, 'declaredBytes', r.declared_bytes, 'notes', r.notes,
    'status', r.status, 'pendingAction', r.pending_action, 'isRollback', r.is_rollback,
    'rejectReason', r.reject_reason, 'publishError', r.publish_error,
    'createdBy', (select u.email from auth.users u where u.id = r.created_by),
    'createdAt', r.created_at, 'verifiedAt', r.verified_at, 'publishedAt', r.published_at)
$$;
revoke all on function picket_private.landing_release_json(public.landing_apk_releases) from public, anon, authenticated;

create function picket_private.landing_release_audit(p_action text, p_id uuid, p_details jsonb) returns void
language sql security definer set search_path = '' as $$
  insert into public.admin_audit(actor, action, target, reason, details)
  values (auth.uid(), p_action, p_id::text, 'Phát hành APK landing', p_details)
$$;
revoke all on function picket_private.landing_release_audit(text, uuid, jsonb) from public, anon, authenticated;

-- Admin: paged list, newest first.
create function public.landing_release_list(p_page integer default 0, p_page_size integer default 5) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_size integer := least(greatest(coalesce(p_page_size, 5), 1), 50);
  v_page integer := least(greatest(coalesce(p_page, 0), 0), 100000);
begin
  if not picket_private.has_permission('release.landing.publish') then
    raise exception 'Administrative permission required' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'total', (select count(*) from public.landing_apk_releases),
    'page', v_page,
    'pageSize', v_size,
    'current', (select picket_private.landing_release_json(r) from public.landing_apk_releases r where r.status = 'published'),
    'rows', coalesce((select jsonb_agg(picket_private.landing_release_json(x) order by x.created_at desc, x.id desc) from (
      select * from public.landing_apk_releases order by created_at desc, id desc limit v_size offset v_page * v_size) x), '[]'::jsonb));
end$$;

-- Admin: create the upload record; the API then signs an upload URL for storagePath.
create function public.landing_release_create(p_bytes bigint, p_notes text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_id uuid := gen_random_uuid(); v public.landing_apk_releases;
begin
  perform picket_private.permission_require('release.landing.publish', true);
  if p_bytes is null or p_bytes not between 1 and 157286400 then
    raise exception 'APK must be at most 150 MB' using errcode = '22023';
  end if;
  if p_notes is null or length(trim(p_notes)) > 2000 then
    raise exception 'Release notes too long' using errcode = '22023';
  end if;
  if (select count(*) from public.landing_apk_releases where created_at > now() - interval '1 day') >= 20 then
    raise exception 'Too many uploads today' using errcode = 'PT429';
  end if;
  insert into public.landing_apk_releases(id, declared_bytes, notes, storage_path, created_by)
  values (v_id, p_bytes, trim(p_notes), 'uploads/' || v_id || '.apk', auth.uid())
  returning * into v;
  perform picket_private.landing_release_audit('landing_apk_upload', v_id, jsonb_build_object('declaredBytes', p_bytes));
  return jsonb_build_object('id', v.id, 'storagePath', v.storage_path, 'bucket', 'landing-apk-uploads');
end$$;

-- Admin: the browser finished uploading; queue verification.
create function public.landing_release_submit(p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v public.landing_apk_releases;
begin
  perform picket_private.permission_require('release.landing.publish', true);
  select * into v from public.landing_apk_releases where id = p_id for update;
  if not found or v.created_by is distinct from auth.uid() then raise exception 'Release not found' using errcode = 'P0002'; end if;
  if v.status <> 'uploaded' then raise exception 'Release already submitted' using errcode = 'PT409'; end if;
  if not exists (select 1 from storage.objects o where o.bucket_id = 'landing-apk-uploads' and o.name = v.storage_path) then
    raise exception 'Upload not found' using errcode = 'PT409';
  end if;
  update public.landing_apk_releases
    set status = 'verifying', pending_action = 'verify', requested_at = now(), claimed_at = null
    where id = p_id returning * into v;
  return picket_private.landing_release_json(v);
end$$;

-- Admin: publish a verified upload.
create function public.landing_release_publish(p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v public.landing_apk_releases;
begin
  perform picket_private.permission_require('release.landing.publish', true);
  select * into v from public.landing_apk_releases where id = p_id for update;
  if not found then raise exception 'Release not found' using errcode = 'P0002'; end if;
  if v.status <> 'verified' then raise exception 'Release is not verified' using errcode = 'PT409'; end if;
  if exists (select 1 from public.landing_apk_releases where status = 'publishing') then
    raise exception 'Another publish is in progress' using errcode = 'PT409';
  end if;
  if exists (select 1 from public.landing_apk_releases where status = 'published' and version_code >= v.version_code) then
    raise exception 'versionCode must be greater than the published release' using errcode = 'PT409';
  end if;
  update public.landing_apk_releases
    set status = 'publishing', pending_action = 'publish', is_rollback = false, publish_error = null,
        requested_at = now(), claimed_at = null
    where id = p_id returning * into v;
  perform picket_private.landing_release_audit('landing_apk_publish', p_id, jsonb_build_object('version', v.version, 'versionCode', v.version_code, 'sha256', v.sha256));
  return picket_private.landing_release_json(v);
end$$;

-- Admin: restore an earlier published release (its APK is still in the landing downloads folder).
create function public.landing_release_rollback(p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v public.landing_apk_releases;
begin
  perform picket_private.permission_require('release.landing.publish', true);
  select * into v from public.landing_apk_releases where id = p_id for update;
  if not found then raise exception 'Release not found' using errcode = 'P0002'; end if;
  if v.status <> 'superseded' then raise exception 'Only an earlier published release can be restored' using errcode = 'PT409'; end if;
  if exists (select 1 from public.landing_apk_releases where status = 'publishing') then
    raise exception 'Another publish is in progress' using errcode = 'PT409';
  end if;
  update public.landing_apk_releases
    set status = 'publishing', pending_action = 'publish', is_rollback = true, publish_error = null,
        requested_at = now(), claimed_at = null
    where id = p_id returning * into v;
  perform picket_private.landing_release_audit('landing_apk_rollback', p_id, jsonb_build_object('version', v.version, 'versionCode', v.version_code, 'sha256', v.sha256));
  return picket_private.landing_release_json(v);
end$$;

-- Worker (secret key only): claim the oldest pending job; a claim older than 30 minutes is retried.
create function public.landing_release_claim() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v public.landing_apk_releases;
begin
  select * into v from public.landing_apk_releases
    where pending_action is not null and (claimed_at is null or claimed_at < now() - interval '30 minutes')
    order by requested_at, id limit 1 for update skip locked;
  if not found then return null; end if;
  update public.landing_apk_releases set claimed_at = now() where id = v.id;
  return jsonb_build_object('id', v.id, 'action', v.pending_action, 'isRollback', v.is_rollback,
    'storagePath', v.storage_path, 'version', v.version, 'versionCode', v.version_code, 'filename', v.filename,
    'sha256', v.sha256, 'bytes', v.bytes, 'minSdk', v.min_sdk,
    'publishedFilename', (select filename from public.landing_apk_releases where status = 'published'));
end$$;

-- Worker (secret key only): report a verification or publish outcome. Reasons are short and
-- non-sensitive (written by the worker, shown to admins).
create function public.landing_release_report(p_id uuid, p_action text, p_ok boolean, p_result jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v public.landing_apk_releases; v_reason text := left(coalesce(p_result->>'reason', 'Không rõ lý do'), 300);
begin
  select * into v from public.landing_apk_releases where id = p_id for update;
  if not found then raise exception 'Release not found' using errcode = 'P0002'; end if;
  if v.pending_action is distinct from p_action or v.claimed_at is null then
    raise exception 'No matching job' using errcode = 'PT409';
  end if;
  if p_action = 'verify' then
    -- The same APK uploaded twice keeps the first record (filenames are content-addressed).
    if p_ok and exists (select 1 from public.landing_apk_releases
        where id <> p_id and (sha256 = p_result->>'sha256' or filename = p_result->>'filename')) then
      p_ok := false;
      v_reason := 'APK này đã được tải lên trước đó';
    end if;
    if p_ok then
      update public.landing_apk_releases set status = 'verified', pending_action = null, claimed_at = null,
        version = p_result->>'version', version_code = (p_result->>'versionCode')::integer,
        filename = p_result->>'filename', sha256 = p_result->>'sha256', bytes = (p_result->>'bytes')::bigint,
        min_sdk = (p_result->>'minSdk')::integer, verified_at = now(), reject_reason = null
        where id = p_id returning * into v;
    else
      update public.landing_apk_releases set status = 'rejected', pending_action = null, claimed_at = null,
        reject_reason = v_reason where id = p_id returning * into v;
    end if;
  elsif p_action = 'publish' then
    if p_ok then
      update public.landing_apk_releases set status = 'superseded' where status = 'published' and id <> p_id;
      update public.landing_apk_releases set status = 'published', pending_action = null, claimed_at = null,
        published_at = now(), publish_error = null where id = p_id returning * into v;
    elsif coalesce((p_result->>'reject')::boolean, false) then
      update public.landing_apk_releases set status = 'rejected', pending_action = null, claimed_at = null,
        reject_reason = v_reason where id = p_id returning * into v;
    else
      update public.landing_apk_releases set status = case when v.is_rollback then 'superseded' else 'verified' end,
        pending_action = null, claimed_at = null, publish_error = v_reason where id = p_id returning * into v;
    end if;
  else
    raise exception 'Invalid action' using errcode = '22023';
  end if;
  insert into public.admin_audit(actor, action, target, reason, details)
  values (null, 'landing_apk_' || p_action || case when p_ok then '_ok' else '_failed' end, p_id::text, 'Admin worker',
    jsonb_build_object('status', v.status, 'versionCode', v.version_code, 'reason', case when p_ok then null else v_reason end));
  return picket_private.landing_release_json(v);
end$$;

revoke all on function public.landing_release_list(integer, integer), public.landing_release_create(bigint, text),
  public.landing_release_submit(uuid), public.landing_release_publish(uuid), public.landing_release_rollback(uuid),
  public.landing_release_claim(), public.landing_release_report(uuid, text, boolean, jsonb)
  from public, anon, authenticated;
grant execute on function public.landing_release_list(integer, integer), public.landing_release_create(bigint, text),
  public.landing_release_submit(uuid), public.landing_release_publish(uuid), public.landing_release_rollback(uuid)
  to authenticated;
grant execute on function public.landing_release_claim(), public.landing_release_report(uuid, text, boolean, jsonb)
  to service_role;

notify pgrst, 'reload schema';
