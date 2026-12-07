"""Encrypted database backups, scheduled and configured from the admin portal.

The worker claims a run (backup_claim), dumps the Supabase database with pg_dump (custom format),
checks the archive with pg_restore --list, encrypts it with age to a public key whose private key
the owner keeps off the VPS, stores it in /backups and, when enabled, copies it to a private R2
bucket. Only the encrypted file is kept; the plain dump lives in scratch space for the duration of
the run. Messages reported to the portal are short and never include connection details.
"""
import datetime as dt
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import urllib.parse

from r2_store import BACKUP_KEY, R2Store

FILENAME = re.compile(r'^picket-db-[0-9]{8}T[0-9]{6}Z\.dump\.age$')
AGE_RECIPIENT = re.compile(r'^age1[0-9a-z]{58}$')
SCHEMA = re.compile(r'^[a-z_][a-z0-9_]{0,62}$')
# Application data plus the auth users, storage metadata, migration history and cron jobs it
# depends on. Realtime (transient) and vault (needs the project's own key) are left out.
DEFAULT_SCHEMAS = 'public,picket_private,auth,storage,supabase_migrations,cron'
DUMP_TIMEOUT = 1500


class BackupError(Exception):
    """A failure whose message is safe to show in the admin portal."""


def backup_dir():
    return Path(os.getenv('DB_BACKUP_DIR', '/backups'))


def scratch_dir():
    return Path(os.getenv('LANDING_SCRATCH', '/scratch'))


def connection_env(url):
    """libpq variables from a postgresql:// URL, so the password never appears in argv."""
    parsed = urllib.parse.urlsplit((url or '').strip())
    if parsed.scheme not in ('postgres', 'postgresql') or not parsed.hostname or not parsed.username or not parsed.password:
        raise BackupError('Chuỗi kết nối DB trên VPS không hợp lệ')
    return {'PGHOST': parsed.hostname, 'PGPORT': str(parsed.port or 5432),
            'PGUSER': urllib.parse.unquote(parsed.username), 'PGPASSWORD': urllib.parse.unquote(parsed.password),
            'PGDATABASE': urllib.parse.unquote(parsed.path.lstrip('/')) or 'postgres',
            'PGSSLMODE': 'require', 'PGCONNECT_TIMEOUT': '20', 'PGAPPNAME': 'picket-db-backup'}


def schemas():
    names = [name.strip() for name in os.getenv('DB_BACKUP_SCHEMAS', DEFAULT_SCHEMAS).split(',') if name.strip()]
    if not names or any(not SCHEMA.match(name) for name in names):
        raise BackupError('Danh sách schema sao lưu không hợp lệ')
    return names


def recipient():
    value = os.getenv('DB_BACKUP_AGE_RECIPIENT', '').strip()
    if not AGE_RECIPIENT.match(value):
        raise BackupError('Chưa cấu hình khoá công khai age trên VPS')
    return value


def offsite_store():
    """The backup bucket client, or None when its token is not configured."""
    account, key_id, secret = (os.getenv(name, '').strip() for name in
                               ('LANDING_R2_ACCOUNT_ID', 'DB_BACKUP_R2_ACCESS_KEY_ID', 'DB_BACKUP_R2_SECRET_ACCESS_KEY'))
    if not (account and key_id and secret):
        return None
    return R2Store(account, key_id, secret, os.getenv('DB_BACKUP_R2_BUCKET', 'picket-db-backups').strip(), keys=BACKUP_KEY)


def dump_error(stderr):
    """A short, credential-free reason from pg_dump's error output."""
    text = (stderr or b'').decode('utf-8', 'replace').lower()
    if 'password authentication failed' in text:
        return 'Sai tài khoản hoặc mật khẩu kết nối DB'
    if 'server version mismatch' in text:
        return 'pg_dump cũ hơn phiên bản máy chủ DB'
    if 'permission denied' in text:
        return 'Tài khoản DB không đủ quyền đọc một schema'
    if any(word in text for word in ('could not translate host', 'connection refused', 'timeout expired', 'could not connect', 'network is unreachable')):
        return 'Không kết nối được tới DB'
    return 'pg_dump thất bại'


def sha256_file(path):
    digest = hashlib.sha256()
    with open(path, 'rb') as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b''):
            digest.update(chunk)
    return digest.hexdigest()


def prune_local(directory, keep):
    """Delete the oldest encrypted backups beyond `keep`; names sort by time."""
    files = sorted((p for p in directory.iterdir() if p.is_file() and FILENAME.match(p.name)), key=lambda p: p.name, reverse=True)
    removed = []
    for path in files[keep:]:
        path.unlink(missing_ok=True)
        removed.append(path.name)
    return removed


def perform(job, now=None, run=subprocess.run, store_factory=offsite_store):
    """Run one backup for a claimed job; returns the report body. Raises BackupError."""
    now = now or dt.datetime.now(dt.timezone.utc)
    url = os.getenv('DB_BACKUP_DATABASE_URL', '').strip()
    if not url:
        raise BackupError('Chưa cấu hình chuỗi kết nối DB trên VPS')
    env = {'PATH': os.getenv('PATH', '/usr/bin:/bin'), 'HOME': '/tmp', **connection_env(url)}
    target_recipient = recipient()
    directory = backup_dir()
    if not directory.is_dir() or not os.access(directory, os.W_OK):
        raise BackupError('Thư mục sao lưu trên VPS không ghi được')
    name = now.strftime('picket-db-%Y%m%dT%H%M%SZ.dump.age')
    plain = scratch_dir() / 'db-backup.dump'
    partial = directory / ('.' + name + '.partial')
    final = directory / name
    try:
        args = ['pg_dump', '--format=custom', '--compress=6', '--no-password', '--file', str(plain)]
        args += [f'--schema={name_}' for name_ in schemas()]
        try:
            dumped = run(args, env=env, capture_output=True, timeout=DUMP_TIMEOUT)
        except subprocess.TimeoutExpired:
            raise BackupError('pg_dump chạy quá thời gian cho phép') from None
        if dumped.returncode != 0:
            raise BackupError(dump_error(dumped.stderr))
        listed = run(['pg_restore', '--list', str(plain)], env={'PATH': env['PATH']}, capture_output=True, timeout=120)
        if listed.returncode != 0:
            raise BackupError('Bản dump không đọc lại được bằng pg_restore')
        tables = sum(1 for line in listed.stdout.decode('utf-8', 'replace').splitlines() if ' TABLE DATA ' in line)
        if tables == 0:
            raise BackupError('Bản dump không có dữ liệu bảng nào')
        encrypted = run(['age', '--encrypt', '--recipient', target_recipient, '--output', str(partial), str(plain)],
                        env={'PATH': env['PATH']}, capture_output=True, timeout=600)
        if encrypted.returncode != 0:
            raise BackupError('Mã hoá bản sao lưu thất bại')
        os.replace(partial, final)
    finally:
        plain.unlink(missing_ok=True)
        partial.unlink(missing_ok=True)
    result = {'filename': name, 'bytes': final.stat().st_size, 'sha256': sha256_file(final), 'tables': tables,
              'offsite': 'skipped', 'pruned': [], 'message': ''}
    if job.get('offsite'):
        store = store_factory()
        if store is None:
            result['offsite'] = 'failed'
            result['message'] = 'Đã lưu trên VPS; chưa cấu hình token R2 sao lưu'
        else:
            try:
                with open(final, 'rb') as body:
                    store.put('db/' + name, body, 'application/octet-stream', result['bytes'], result['sha256'])
                result['offsite'] = 'ok'
            except Exception:
                result['offsite'] = 'failed'
                result['message'] = 'Đã lưu trên VPS; tải lên R2 thất bại'
            if result['offsite'] == 'ok':
                for old in job.get('pruneOffsite') or []:
                    if FILENAME.match(str(old)):
                        try:
                            store.delete('db/' + old)
                            result['pruned'].append(old)
                        except Exception:
                            pass  # Kept as offsite=ok; retried on the next run.
    prune_local(directory, max(1, int(job.get('keepLocal') or 7)))
    return result


def run_jobs(call_rpc, **kwargs):
    """Claim and run at most one backup; every claimed run is reported."""
    claim = json.loads(call_rpc('backup_claim', {}) or b'null')
    if not claim:
        return None
    try:
        result = perform(claim, **kwargs)
        ok = True
    except BackupError as error:
        result, ok = {'message': str(error)}, False
    except Exception:
        result, ok = {'message': 'Sao lưu thất bại do lỗi không xác định'}, False
    call_rpc('backup_report', {'p_id': claim['id'], 'p_ok': ok, 'p_result': result})
    return ok
