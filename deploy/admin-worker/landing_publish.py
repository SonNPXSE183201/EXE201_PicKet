"""Landing APK jobs queued from the admin portal (Cấu hình ứng dụng › Phát hành APK landing).

verify:  join the uploaded 45 MiB parts from the private bucket into one scratch file, run apk_verify and
         report the recomputed metadata (or a short rejection reason).
publish: put the APK (new upload) or the kept old file (rollback) under downloads/, then
         rewrite the four built HTML pages and release.json with temp file + rename; the
         manifest is written last. An existing filename is never overwritten with other bytes,
         and old APKs are kept so a rollback can point back at them.
"""
import datetime as dt
import json
import os
from pathlib import Path
import re
import shutil
import tempfile
import urllib.request

from apk_verify import ApkRejected, DEFAULT_RELEASE_CERT_SHA256, file_sha256, inspect_apk, release_filename

BUCKET = 'landing-apk-uploads'
MAX_APK_BYTES = 150 * 1024 * 1024
# One stored object per 45 MiB part (Supabase Free plan: 50 MB per object).
PART_BYTES = 45 * 1024 * 1024
MAX_PARTS = 4
PAGES = ('index.html', 'privacy.html', 'account-deletion.html', 'terms.html')
FILENAME = re.compile(r'^[a-z0-9][a-z0-9.-]*\.apk$')
STORAGE_PATH = re.compile(r'^uploads/[0-9a-f-]{36}\.apk$')
VIETNAM = dt.timezone(dt.timedelta(hours=7))


class PublishFailed(Exception):
    """Publishing did not happen; landing files are unchanged. `reject` marks the upload unusable."""

    def __init__(self, message, reject=False):
        super().__init__(message)
        self.reject = reject


def landing_dir():
    return Path(os.getenv('LANDING_DIST', '/landing'))


def scratch_dir():
    return Path(os.getenv('LANDING_SCRATCH', '/scratch'))


def release_cert():
    value = os.getenv('LANDING_RELEASE_CERT_SHA256', '').strip().lower() or DEFAULT_RELEASE_CERT_SHA256
    if not re.fullmatch(r'[a-f0-9]{64}', value):
        raise ValueError('Invalid release certificate pin')
    return value


def enabled():
    """Only claim jobs where the landing directory is mounted writable."""
    root = landing_dir()
    return (os.getenv('LANDING_PUBLISH_ENABLED', 'false') == 'true' and (root / 'release.json').is_file()
            and os.access(root, os.W_OK) and os.access(root / 'downloads', os.W_OK))


def read_manifest(root):
    manifest = json.loads((root / 'release.json').read_text(encoding='utf-8'))
    if not isinstance(manifest, dict) or not FILENAME.match(str(manifest.get('filename', ''))) or '..' in manifest['filename']:
        raise PublishFailed('release.json hiện tại không hợp lệ')
    return manifest


# --- Supabase Storage --------------------------------------------------------------------------

def _storage_headers():
    secret = os.environ['SUPABASE_SECRET_KEY']
    headers = {'apikey': secret}
    if not secret.startswith('sb_secret_'):
        headers['authorization'] = f'Bearer {secret}'
    return headers


def _storage_url(suffix):
    base = os.environ['SUPABASE_URL'].rstrip('/')
    if not base.startswith('https://'):
        raise ValueError('HTTPS required')
    return f'{base}/storage/v1/{suffix}'


def part_paths(storage_path, part_count):
    """`<storage_path>.part000` ... in upload order (deterministic, zero-padded)."""
    if not STORAGE_PATH.match(str(storage_path)):
        raise ApkRejected('Đường dẫn tải lên không hợp lệ')
    if not isinstance(part_count, int) or not 1 <= part_count <= MAX_PARTS:
        raise ApkRejected('Số phần tải lên không hợp lệ')
    return [f'{storage_path}.part{index:03d}' for index in range(part_count)]


def _list_parts(storage_path):
    """Names of every stored object that starts with `<storage_path>.part` (to catch extra parts)."""
    folder, name = storage_path.split('/', 1)
    body = json.dumps({'prefix': folder, 'search': name + '.part', 'limit': 100, 'offset': 0}).encode()
    request = urllib.request.Request(_storage_url(f'object/list/{BUCKET}'), body,
                                     {**_storage_headers(), 'content-type': 'application/json'}, method='POST')
    with urllib.request.urlopen(request, timeout=30) as response:
        items = json.loads(response.read(1_000_000))
    return sorted(f'{folder}/{item["name"]}' for item in items
                  if isinstance(item, dict) and str(item.get('name', '')).startswith(name + '.part'))


def _open_part(path):
    request = urllib.request.Request(_storage_url(f'object/authenticated/{BUCKET}/{path}'), headers=_storage_headers())
    return urllib.request.urlopen(request, timeout=60)


def download_upload(storage_path, part_count, destination):
    """Join the uploaded parts in order into one scratch file, streaming (never in memory).

    The Supabase Free plan caps every object at 50 MB, so the browser uploads 45 MiB parts.
    Missing or extra parts, a part of the wrong size or a total over 150 MiB are rejected.
    """
    expected = part_paths(storage_path, part_count)
    if _list_parts(storage_path) != expected:
        raise ApkRejected('Thiếu hoặc thừa phần tải lên')
    total = 0
    with open(destination, 'wb') as output:
        for index, path in enumerate(expected):
            size = 0
            with _open_part(path) as response:
                while True:
                    chunk = response.read(1024 * 1024)
                    if not chunk:
                        break
                    size += len(chunk)
                    total += len(chunk)
                    if size > PART_BYTES:
                        raise ApkRejected('Một phần tải lên vượt quá 45 MiB')
                    if total > MAX_APK_BYTES:
                        raise ApkRejected('APK vượt quá 150 MB')
                    output.write(chunk)
            last = index == len(expected) - 1
            if size == 0 or (not last and size != PART_BYTES):
                raise ApkRejected('Các phần tải lên không liền mạch')
    return total


def delete_upload(storage_path, part_count):
    """Best effort: remove every part (including unexpected ones); the landing keeps its own copy."""
    try:
        paths = set(_list_parts(storage_path))
        try:
            paths.update(part_paths(storage_path, part_count))
        except ApkRejected:
            pass
        if not paths:
            return
        request = urllib.request.Request(_storage_url(f'object/{BUCKET}'), json.dumps({'prefixes': sorted(paths)}).encode(),
                                         {**_storage_headers(), 'content-type': 'application/json'}, method='DELETE')
        with urllib.request.urlopen(request, timeout=20):
            pass
    except Exception:
        print('Landing upload cleanup unavailable; parts left in private bucket', flush=True)


# --- Landing files -----------------------------------------------------------------------------

def _write_temp(directory, prefix, data):
    handle, name = tempfile.mkstemp(prefix=prefix, suffix='.landing-new', dir=directory)
    try:
        with os.fdopen(handle, 'wb') as stream:
            stream.write(data)
            stream.flush()
            os.fsync(stream.fileno())
        os.chmod(name, 0o644)
    except BaseException:
        Path(name).unlink(missing_ok=True)
        raise
    return Path(name)


def place_apk(root, source, filename, sha256, size):
    """Copy into downloads/ via temp + rename; an existing name must already hold the same bytes."""
    downloads = root / 'downloads'
    target = downloads / filename
    if target.exists():
        if target.stat().st_size != size or file_sha256(target) != sha256:
            raise PublishFailed('Tên tệp đã tồn tại trên landing với nội dung khác', reject=True)
    else:
        handle, name = tempfile.mkstemp(prefix='.apk-', suffix='.landing-new', dir=downloads)
        temporary = Path(name)
        try:
            with os.fdopen(handle, 'wb') as output, open(source, 'rb') as stream:
                shutil.copyfileobj(stream, output, 1024 * 1024)
                output.flush()
                os.fsync(output.fileno())
            os.chmod(temporary, 0o644)
            if temporary.stat().st_size != size or file_sha256(temporary) != sha256:
                raise PublishFailed('APK sao chép không khớp SHA-256')
            os.replace(temporary, target)
        finally:
            temporary.unlink(missing_ok=True)
    checksum = downloads / (filename + '.sha256')
    expected = f'{sha256}  {filename}\n'.encode()
    if not checksum.exists():
        os.replace(_write_temp(downloads, '.sha-', expected), checksum)
    elif checksum.read_bytes().split()[:1] != [sha256.encode()]:
        raise PublishFailed('Tệp .sha256 trên landing không khớp', reject=True)


def build_manifest(current, release, today):
    manifest = {'version': release['version'], 'versionCode': release['versionCode'], 'publishedAt': today.isoformat(),
                'filename': release['filename'], 'abi': 'arm64-v8a', 'minSdk': release['minSdk'],
                'packageName': 'com.picket.mobile', 'bytes': release['bytes'], 'sha256': release['sha256']}
    minimum = current.get('minSupportedVersionCode')
    if isinstance(minimum, int) and 1 <= minimum <= release['versionCode']:
        manifest['minSupportedVersionCode'] = minimum
    if not (re.fullmatch(r'\d+\.\d+\.\d+', str(manifest['version'])) and isinstance(manifest['versionCode'], int)
            and FILENAME.match(manifest['filename']) and '..' not in manifest['filename']
            and isinstance(manifest['minSdk'], int) and 24 <= manifest['minSdk'] <= 36
            and isinstance(manifest['bytes'], int) and manifest['bytes'] > 0
            and re.fullmatch(r'[a-f0-9]{64}', str(manifest['sha256']))):
        raise PublishFailed('Thông tin phát hành không hợp lệ')
    return manifest


def switch_landing(root, release, today):
    """Point the built pages and release.json at `release['filename']`; all-or-nothing."""
    current = read_manifest(root)
    old_ref, new_ref = '/downloads/' + current['filename'], '/downloads/' + release['filename']
    manifest = build_manifest(current, release, today)
    staged, originals = [], {}
    try:
        for page in PAGES:
            path = root / page
            text = path.read_text(encoding='utf-8')
            if page == 'index.html' and old_ref not in text and new_ref not in text:
                raise PublishFailed('Trang landing không chứa liên kết tải hiện tại')
            originals[page] = text
            staged.append((_write_temp(root, '.' + page + '-', text.replace(old_ref, new_ref).encode('utf-8')), path))
        originals['release.json'] = (root / 'release.json').read_text(encoding='utf-8')
        staged.append((_write_temp(root, '.release-', (json.dumps(manifest, indent=2) + '\n').encode('utf-8')), root / 'release.json'))
        done = []
        try:
            # HTML first, manifest last (same order as deploy-landing.py).
            for temporary, target in staged:
                os.replace(temporary, target)
                done.append(target)
        except Exception:
            for target in done:
                os.replace(_write_temp(root, '.restore-', originals[target.name].encode('utf-8')), target)
            raise
    finally:
        for temporary, _ in staged:
            temporary.unlink(missing_ok=True)
    return manifest


# --- Jobs --------------------------------------------------------------------------------------

def _scratch_file(job_id):
    if not re.fullmatch(r'[0-9a-f-]{36}', str(job_id)):
        raise ValueError('Invalid job id')
    directory = scratch_dir()
    directory.mkdir(parents=True, exist_ok=True)
    return directory / f'{job_id}.apk'


def verify_job(job, call_rpc, now=None):
    path = _scratch_file(job['id'])
    try:
        try:
            download_upload(job['storagePath'], job.get('partCount'), path)
            current = read_manifest(landing_dir())
            meta = inspect_apk(path, release_cert(), current.get('versionCode'))
            day = (now or dt.datetime.now(VIETNAM)).date()
            meta['filename'] = release_filename(meta['version'], meta['versionCode'], day, meta['sha256'])
        except ApkRejected as rejection:
            call_rpc('landing_release_report', {'p_id': job['id'], 'p_action': 'verify', 'p_ok': False, 'p_result': {'reason': str(rejection)}})
            delete_upload(job['storagePath'], job.get('partCount'))
            return False
        call_rpc('landing_release_report', {'p_id': job['id'], 'p_action': 'verify', 'p_ok': True, 'p_result': meta})
        return True
    finally:
        path.unlink(missing_ok=True)


def publish_job(job, call_rpc, now=None):
    root = landing_dir()
    path = _scratch_file(job['id'])
    release = {key: job.get(key) for key in ('version', 'versionCode', 'filename', 'sha256', 'bytes', 'minSdk')}
    try:
        try:
            if not FILENAME.match(str(release['filename'])) or not re.fullmatch(r'[a-f0-9]{64}', str(release['sha256'])):
                raise PublishFailed('Bản phát hành chưa được kiểm tra', reject=True)
            if job.get('isRollback'):
                kept = root / 'downloads' / release['filename']
                if not kept.is_file():
                    raise PublishFailed('Không còn tệp APK cũ trên landing')
                if kept.stat().st_size != release['bytes'] or file_sha256(kept) != release['sha256']:
                    raise PublishFailed('Tệp APK cũ trên landing không khớp SHA-256', reject=True)
            else:
                try:
                    download_upload(job['storagePath'], job.get('partCount'), path)
                except ApkRejected as error:
                    raise PublishFailed(str(error), reject=True) from error
                if path.stat().st_size != release['bytes'] or file_sha256(path) != release['sha256']:
                    raise PublishFailed('APK trong kho lưu trữ đã thay đổi sau khi kiểm tra', reject=True)
                current = read_manifest(root)
                if isinstance(current.get('versionCode'), int) and release['versionCode'] <= current['versionCode']:
                    raise PublishFailed(f'versionCode phải lớn hơn bản đang phát hành ({current["versionCode"]})')
                place_apk(root, path, release['filename'], release['sha256'], release['bytes'])
            manifest = switch_landing(root, release, (now or dt.datetime.now(VIETNAM)).date())
        except PublishFailed as failure:
            call_rpc('landing_release_report', {'p_id': job['id'], 'p_action': 'publish', 'p_ok': False,
                                                'p_result': {'reason': str(failure), 'reject': failure.reject}})
            return False
        call_rpc('landing_release_report', {'p_id': job['id'], 'p_action': 'publish', 'p_ok': True, 'p_result': manifest})
        # Record the new manifest in the release registry right away (same RPC as the landing probe),
        # so the Phiên bản "Landing" card does not wait for the next 5-minute readback. An older
        # manifest (rollback) is reported as a mismatch there and never overwrites the registry.
        try:
            call_rpc('release_readback', {'p_source': 'landing_probe', 'p_rows': [manifest]})
        except Exception:
            print('Landing registry readback unavailable; the next probe will record it', flush=True)
        if not job.get('isRollback'):
            delete_upload(job['storagePath'], job.get('partCount'))
        return True
    finally:
        path.unlink(missing_ok=True)


def run_jobs(call_rpc, limit=3):
    """Claim and run up to `limit` jobs. Transient errors leave the claim to expire and retry."""
    if not enabled():
        return 0
    handled = 0
    for _ in range(limit):
        raw = call_rpc('landing_release_claim', {})
        job = json.loads(raw) if raw and raw.strip() != b'null' else None
        if not isinstance(job, dict):
            break
        if job.get('action') == 'verify':
            verify_job(job, call_rpc)
        elif job.get('action') == 'publish':
            publish_job(job, call_rpc)
        handled += 1
    return handled


def clean_scratch():
    directory = scratch_dir()
    if directory.is_dir():
        for item in directory.glob('*.apk'):
            item.unlink(missing_ok=True)
