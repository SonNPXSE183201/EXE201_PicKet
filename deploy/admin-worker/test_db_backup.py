import datetime as dt
import json
import os
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import patch

import db_backup

RECIPIENT = 'age1' + 'q' * 58
NOW = dt.datetime(2026, 12, 7, 20, 0, 5, tzinfo=dt.timezone.utc)
NAME = 'picket-db-20261207T200005Z.dump.age'


class FakeTools:
    """Stands in for pg_dump, pg_restore and age; records argv and environment."""

    def __init__(self, dump_code=0, dump_stderr=b'', listing=b'1; 0 0 TABLE DATA public wallets postgres\n2; 0 0 TABLE DATA auth users x\n'):
        self.calls = []
        self.dump_code, self.dump_stderr, self.listing = dump_code, dump_stderr, listing

    def __call__(self, args, env, capture_output, timeout):
        self.calls.append((args, env))
        tool = args[0]
        if tool == 'pg_dump':
            if self.dump_code == 0:
                Path(args[args.index('--file') + 1]).write_bytes(b'PGDMP plain')
            return subprocess.CompletedProcess(args, self.dump_code, b'', self.dump_stderr)
        if tool == 'pg_restore':
            return subprocess.CompletedProcess(args, 0, self.listing, b'')
        if tool == 'age':
            Path(args[args.index('--output') + 1]).write_bytes(b'age-encrypted:' + Path(args[-1]).read_bytes())
            return subprocess.CompletedProcess(args, 0, b'', b'')
        raise AssertionError(tool)


class FakeStore:
    def __init__(self, fail_put=False):
        self.fail_put, self.puts, self.deleted = fail_put, [], []

    def put(self, key, body, content_type, size, sha256):
        if self.fail_put:
            raise RuntimeError('boom')
        self.puts.append((key, body.read(), size, sha256))

    def delete(self, key):
        self.deleted.append(key)


class BackupTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        root = Path(self.tmp.name)
        self.backups, self.scratch = root / 'backups', root / 'scratch'
        self.backups.mkdir()
        self.scratch.mkdir()
        self.env = patch.dict(os.environ, {
            'DB_BACKUP_DATABASE_URL': 'postgresql://postgres.ref:p%40ss@pooler.example.test:5432/postgres',
            'DB_BACKUP_AGE_RECIPIENT': RECIPIENT, 'DB_BACKUP_DIR': str(self.backups), 'LANDING_SCRATCH': str(self.scratch)})
        self.env.start()

    def tearDown(self):
        self.env.stop()
        self.tmp.cleanup()

    def test_dump_is_checked_encrypted_and_only_the_encrypted_file_is_kept(self):
        tools = FakeTools()
        result = db_backup.perform({'keepLocal': 7, 'offsite': False}, now=NOW, run=tools)
        self.assertEqual(result['filename'], NAME)
        self.assertEqual(result['tables'], 2)
        self.assertEqual(result['offsite'], 'skipped')
        self.assertEqual([p.name for p in self.backups.iterdir()], [NAME])
        self.assertEqual(list(self.scratch.iterdir()), [], 'plain dump removed')
        self.assertTrue((self.backups / NAME).read_bytes().startswith(b'age-encrypted:'))
        dump_args, dump_env = tools.calls[0]
        self.assertNotIn('p@ss', ' '.join(dump_args), 'password stays out of argv')
        self.assertEqual((dump_env['PGPASSWORD'], dump_env['PGUSER'], dump_env['PGSSLMODE']), ('p@ss', 'postgres.ref', 'require'))
        self.assertIn('--schema=auth', dump_args)
        self.assertIn(RECIPIENT, tools.calls[2][0])
        self.assertNotIn('PGPASSWORD', tools.calls[2][1], 'age does not see the DB password')

    def test_offsite_copy_then_prune_older_copies(self):
        store = FakeStore()
        result = db_backup.perform({'keepLocal': 7, 'offsite': True, 'pruneOffsite': ['picket-db-20261101T200000Z.dump.age', '../x']},
                                   now=NOW, run=FakeTools(), store_factory=lambda: store)
        self.assertEqual(result['offsite'], 'ok')
        self.assertEqual(store.puts[0][0], 'db/' + NAME)
        self.assertEqual(store.puts[0][3], result['sha256'])
        self.assertEqual(store.deleted, ['db/picket-db-20261101T200000Z.dump.age'])
        self.assertEqual(result['pruned'], ['picket-db-20261101T200000Z.dump.age'])

    def test_failed_upload_keeps_the_local_copy_and_prunes_nothing_offsite(self):
        store = FakeStore(fail_put=True)
        result = db_backup.perform({'offsite': True, 'pruneOffsite': ['picket-db-20261101T200000Z.dump.age']},
                                   now=NOW, run=FakeTools(), store_factory=lambda: store)
        self.assertEqual((result['offsite'], store.deleted), ('failed', []))
        self.assertTrue((self.backups / NAME).exists())
        missing = db_backup.perform({'offsite': True}, now=NOW + dt.timedelta(seconds=1), run=FakeTools(), store_factory=lambda: None)
        self.assertEqual(missing['offsite'], 'failed')
        self.assertIn('token R2', missing['message'])

    def test_local_copies_beyond_keep_are_removed_oldest_first(self):
        for day in range(1, 5):
            (self.backups / f'picket-db-202612{day:02d}T200000Z.dump.age').write_bytes(b'x')
        (self.backups / 'notes.txt').write_text('kept')
        db_backup.perform({'keepLocal': 2, 'offsite': False}, now=NOW, run=FakeTools())
        self.assertEqual(sorted(p.name for p in self.backups.iterdir()), ['notes.txt', 'picket-db-20261204T200000Z.dump.age', NAME])

    def test_failures_give_safe_messages_and_leave_no_files(self):
        cases = [(b'FATAL: password authentication failed for user "postgres.ref"', 'Sai tài khoản hoặc mật khẩu kết nối DB'),
                 (b'could not translate host name "pooler.example.test"', 'Không kết nối được tới DB'),
                 (b'aborting because of server version mismatch', 'pg_dump cũ hơn phiên bản máy chủ DB')]
        for stderr, message in cases:
            with self.assertRaises(db_backup.BackupError) as raised:
                db_backup.perform({}, now=NOW, run=FakeTools(dump_code=1, dump_stderr=stderr))
            self.assertEqual(str(raised.exception), message)
        with self.assertRaises(db_backup.BackupError):
            db_backup.perform({}, now=NOW, run=FakeTools(listing=b'1; 0 0 SCHEMA - public\n'))
        self.assertEqual(list(self.backups.iterdir()) + list(self.scratch.iterdir()), [])

    def test_missing_configuration_is_reported_before_dumping(self):
        tools = FakeTools()
        with patch.dict(os.environ, {'DB_BACKUP_AGE_RECIPIENT': 'age1short'}):
            with self.assertRaisesRegex(db_backup.BackupError, 'khoá công khai age'):
                db_backup.perform({}, now=NOW, run=tools)
        with patch.dict(os.environ, {'DB_BACKUP_DATABASE_URL': 'mysql://x'}):
            with self.assertRaisesRegex(db_backup.BackupError, 'không hợp lệ'):
                db_backup.perform({}, now=NOW, run=tools)
        self.assertEqual(tools.calls, [])

    def test_every_claimed_run_is_reported(self):
        calls = []

        def rpc(name, body):
            calls.append((name, body))
            return json.dumps({'id': 'run-1', 'offsite': False}).encode() if name == 'backup_claim' else b'{}'

        self.assertTrue(db_backup.run_jobs(rpc, now=NOW, run=FakeTools()))
        self.assertEqual(calls[1][1]['p_ok'], True)
        calls.clear()
        self.assertFalse(db_backup.run_jobs(rpc, now=NOW, run=FakeTools(dump_code=1)))
        self.assertEqual(calls[1][1], {'p_id': 'run-1', 'p_ok': False, 'p_result': {'message': 'pg_dump thất bại'}})
        self.assertIsNone(db_backup.run_jobs(lambda name, body: b'null'))


if __name__ == '__main__':
    unittest.main()
