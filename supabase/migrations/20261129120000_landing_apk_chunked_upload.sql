-- Landing APK uploads in parts. The Supabase Free plan caps every stored object at 50 MB
-- (project-wide, not adjustable), while release APKs are 63–103 MB. The browser now slices the
-- APK into parts of at most 45 MiB, uploads them as `<storage_path>.part000`, `.part001`, …
-- and the admin worker joins them in order before the unchanged verification.
-- Part size and count are decided here (server side) from the declared size; the declared
-- size stays informational: the worker recomputes size and SHA-256 from the joined file.

alter table public.landing_apk_releases
  add column part_count integer check (part_count between 1 and 4);

-- 45 MiB per object; only raw parts (application/octet-stream) are accepted.
update storage.buckets
  set public = false, file_size_limit = 47185920, allowed_mime_types = array['application/octet-stream']
  where id = 'landing-apk-uploads';

-- Part size in bytes (45 MiB) and the largest total (150 MiB => at most 4 parts).
create or replace function picket_private.landing_apk_part_bytes() returns bigint
language sql immutable set search_path = '' as $$ select 47185920::bigint $$;
revoke all on function picket_private.landing_apk_part_bytes() from public, anon, authenticated;

-- Storage policy helper (same name, used by landing_apk_upload_insert): only the part paths
-- `<storage_path>.partNNN` with NNN < part_count of the caller's own pending release.
-- The whole-file path is no longer accepted.
create or replace function public.landing_apk_upload_allowed(p_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select picket_private.has_permission('release.landing.publish') and exists(
    select 1 from public.landing_apk_releases r
    where p_name ~ '^uploads/[0-9a-f-]{36}\.apk\.part[0-9]{3}$'
      and r.storage_path = substring(p_name from '^(uploads/[0-9a-f-]{36}\.apk)\.part[0-9]{3}$')
      and substring(p_name from '([0-9]{3})$')::integer < r.part_count
      and r.status = 'uploaded' and r.created_by = auth.uid()
      and r.created_at > now() - interval '1 day')
$$;

-- Admin: create the upload record; part count is computed here, never taken from the client.
create or replace function public.landing_release_create(p_bytes bigint, p_notes text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid := gen_random_uuid();
  v public.landing_apk_releases;
  v_part bigint := picket_private.landing_apk_part_bytes();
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
  insert into public.landing_apk_releases(id, declared_bytes, notes, storage_path, created_by, part_count)
  values (v_id, p_bytes, trim(p_notes), 'uploads/' || v_id || '.apk', auth.uid(), ((p_bytes + v_part - 1) / v_part)::integer)
  returning * into v;
  perform picket_private.landing_release_audit('landing_apk_upload', v_id,
    jsonb_build_object('declaredBytes', p_bytes, 'partCount', v.part_count));
  return jsonb_build_object('id', v.id, 'storagePath', v.storage_path, 'bucket', 'landing-apk-uploads',
    'partCount', v.part_count, 'partBytes', v_part);
end$$;

-- Admin: all parts are uploaded (exactly part_count objects, none bigger than a part); queue verification.
create or replace function public.landing_release_submit(p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v public.landing_apk_releases; v_found integer; v_too_big boolean;
begin
  perform picket_private.permission_require('release.landing.publish', true);
  select * into v from public.landing_apk_releases where id = p_id for update;
  if not found or v.created_by is distinct from auth.uid() then raise exception 'Release not found' using errcode = 'P0002'; end if;
  if v.status <> 'uploaded' then raise exception 'Release already submitted' using errcode = 'PT409'; end if;
  if v.part_count is null then raise exception 'Upload not found' using errcode = 'PT409'; end if;
  select count(*), coalesce(bool_or(coalesce((o.metadata->>'size')::bigint, 0) > picket_private.landing_apk_part_bytes()), false)
    into v_found, v_too_big
    from storage.objects o
    where o.bucket_id = 'landing-apk-uploads' and o.name like v.storage_path || '.part%';
  if v_found <> v.part_count or v_too_big or (
      select count(*) from storage.objects o
      where o.bucket_id = 'landing-apk-uploads'
        and o.name in (select v.storage_path || '.part' || lpad(i::text, 3, '0') from generate_series(0, v.part_count - 1) i)
    ) <> v.part_count then
    raise exception 'Upload incomplete' using errcode = 'PT409';
  end if;
  update public.landing_apk_releases
    set status = 'verifying', pending_action = 'verify', requested_at = now(), claimed_at = null
    where id = p_id returning * into v;
  return picket_private.landing_release_json(v);
end$$;

-- Worker: the claim now tells how many parts to join.
create or replace function public.landing_release_claim() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v public.landing_apk_releases;
begin
  select * into v from public.landing_apk_releases
    where pending_action is not null and (claimed_at is null or claimed_at < now() - interval '30 minutes')
    order by requested_at, id limit 1 for update skip locked;
  if not found then return null; end if;
  update public.landing_apk_releases set claimed_at = now() where id = v.id;
  return jsonb_build_object('id', v.id, 'action', v.pending_action, 'isRollback', v.is_rollback,
    'storagePath', v.storage_path, 'partCount', v.part_count, 'partBytes', picket_private.landing_apk_part_bytes(),
    'version', v.version, 'versionCode', v.version_code, 'filename', v.filename,
    'sha256', v.sha256, 'bytes', v.bytes, 'minSdk', v.min_sdk,
    'publishedFilename', (select filename from public.landing_apk_releases where status = 'published'));
end$$;

-- Grants are kept by create or replace; restated for clarity.
revoke all on function public.landing_apk_upload_allowed(text) from public, anon;
grant execute on function public.landing_apk_upload_allowed(text) to authenticated;
revoke all on function public.landing_release_create(bigint, text), public.landing_release_submit(uuid), public.landing_release_claim()
  from public, anon, authenticated;
grant execute on function public.landing_release_create(bigint, text), public.landing_release_submit(uuid) to authenticated;
grant execute on function public.landing_release_claim() to service_role;

-- landing_release_json gains partCount for the admin list.
create or replace function picket_private.landing_release_json(r public.landing_apk_releases) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('id', r.id, 'version', r.version, 'versionCode', r.version_code, 'filename', r.filename,
    'sha256', r.sha256, 'bytes', r.bytes, 'minSdk', r.min_sdk, 'declaredBytes', r.declared_bytes, 'notes', r.notes,
    'partCount', r.part_count,
    'status', r.status, 'pendingAction', r.pending_action, 'isRollback', r.is_rollback,
    'rejectReason', r.reject_reason, 'publishError', r.publish_error,
    'createdBy', (select u.email from auth.users u where u.id = r.created_by),
    'createdAt', r.created_at, 'verifiedAt', r.verified_at, 'publishedAt', r.published_at)
$$;

notify pgrst, 'reload schema';
