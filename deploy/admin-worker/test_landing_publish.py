import datetime as dt
import io
import hashlib
import json
import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import landing_publish
from apk_fixture import build_apk, make_signer

OLD = 'picket-1.4.2-41-20261129-eb677666.apk'
NOW = dt.datetime(2026, 11, 30, 9, tzinfo=landing_publish.VIETNAM)
JOB_ID = '11111111-2222-4333-8444-555555555555'


class FakeStore:
    """In-memory stand-in for the R2 landing bucket (same methods as r2_store.R2Store)."""

    def __init__(self):
        self.objects = {}
        self.puts = []
        self.fail_on = None

    def head(self, key):
        item = self.objects.get(key)
        return None if item is None else {'size': len(item['data']), 'sha256': item['sha256']}

    def get_bytes(self, key, limit=1_000_000):
        item = self.objects.get(key)
        return None if item is None else item['data']

    def iter_chunks(self, key, chunk=4):
        data = self.objects[key]['data']
        for offset in range(0, len(data), chunk):
            yield data[offset:offset + chunk]

    def put(self, key, body, content_type, size, sha256=None):
        if self.fail_on == key:
            raise OSError('network down')
        data = body if isinstance(body, bytes) else body.read()
        assert len(data) == size
        self.objects[key] = {'data': data, 'sha256': sha256, 'type': content_type}
        self.puts.append(key)


class LandingPublishTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.signer = make_signer('rsa')
        cls.apk = build_apk(signer=cls.signer)
        cls.sha = hashlib.sha256(cls.apk).hexdigest()

    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.scratch = Path(directory.name) / 'scratch'
        self.r2 = FakeStore()
        # Seeded with wrangler, so the old APK has no sha256 metadata and must be hashed.
        self.r2.objects['downloads/' + OLD] = {'data': b'old apk', 'sha256': None, 'type': 'application/vnd.android.package-archive'}
        self.manifest = {'version': '1.4.2', 'versionCode': 41, 'publishedAt': '2026-11-29', 'filename': OLD, 'abi': 'arm64-v8a',
                         'minSdk': 24, 'packageName': 'com.picket.mobile', 'bytes': 7, 'sha256': hashlib.sha256(b'old apk').hexdigest(),
                         'minSupportedVersionCode': 30}
        self.write_manifest(self.manifest)
        env = patch.dict(os.environ, {'LANDING_SCRATCH': str(self.scratch), 'LANDING_R2_ACCOUNT_ID': 'a' * 32,
                                      'LANDING_R2_ACCESS_KEY_ID': 'key', 'LANDING_R2_SECRET_ACCESS_KEY': 'secret',
                                      'LANDING_RELEASE_CERT_SHA256': self.signer[2], 'LANDING_PUBLISH_ENABLED': 'true'})
        env.start()
        self.addCleanup(env.stop)
        self.reports = []
        self.deleted = []
        # Fake private bucket: the APK is stored as zero-padded parts like the browser uploads it.
        self.store = {}
        self.part_bytes = len(self.apk) // 3 + 7
        for name, value in (('landing_store', lambda: self.r2), ('_list_parts', self.fake_list), ('_open_part', lambda path: io.BytesIO(self.store[path])),
                            ('delete_upload', lambda path, count: self.deleted.append((path, count)))):
            patcher = patch.object(landing_publish, name, side_effect=value)
            patcher.start()
            self.addCleanup(patcher.stop)
        sizes = patch.object(landing_publish, 'PART_BYTES', self.part_bytes)
        sizes.start()
        self.addCleanup(sizes.stop)
        self.put(self.apk)

    def put(self, data):
        self.store = {f'uploads/{JOB_ID}.apk.part{i:03d}': data[o:o + self.part_bytes]
                      for i, o in enumerate(range(0, len(data), self.part_bytes))}
        self.parts = len(self.store)

    def fake_list(self, storage_path):
        return sorted(k for k in self.store if k.startswith(storage_path + '.part'))

    def rpc(self, name, body):
        self.reports.append((name, body))
        return b'null'

    def write_manifest(self, manifest):
        self.r2.objects['release.json'] = {'data': json.dumps(manifest).encode(), 'sha256': None, 'type': 'application/json'}

    def snapshot(self):
        return {key: item['data'] for key, item in self.r2.objects.items()}

    def verify(self):
        landing_publish.verify_job({'id': JOB_ID, 'action': 'verify', 'storagePath': f'uploads/{JOB_ID}.apk', 'partCount': self.parts}, self.rpc, now=NOW)
        return self.reports[-1][1]

    def publish_job(self, **overrides):
        return {'id': JOB_ID, 'action': 'publish', 'isRollback': False, 'storagePath': f'uploads/{JOB_ID}.apk', 'version': '1.4.3',
                'versionCode': 42, 'filename': f'picket-1.4.3-42-20261130-{self.sha[:8]}.apk', 'sha256': self.sha,
                'bytes': len(self.apk), 'minSdk': 24, 'partCount': self.parts, **overrides}

    def test_verify_reports_recomputed_metadata_and_leaves_no_scratch_file(self):
        report = self.verify()
        self.assertTrue(report['p_ok'])
        self.assertEqual(report['p_result']['filename'], f'picket-1.4.3-42-20261130-{self.sha[:8]}.apk')
        self.assertEqual(report['p_result']['sha256'], self.sha)
        self.assertEqual(report['p_result']['versionCode'], 42)
        self.assertEqual(list(self.scratch.glob('*')), [])
        self.assertEqual(self.deleted, [])

    def test_parts_are_joined_in_order(self):
        self.assertEqual(self.parts, 3)
        target = self.scratch / 'joined.apk'
        self.scratch.mkdir()
        self.assertEqual(landing_publish.download_upload(f'uploads/{JOB_ID}.apk', 3, target), len(self.apk))
        self.assertEqual(target.read_bytes(), self.apk)

    def test_missing_extra_or_ragged_parts_are_rejected(self):
        path = f'uploads/{JOB_ID}.apk'
        target = self.scratch / 'joined.apk'
        self.scratch.mkdir()
        cases = []
        missing = dict(self.store); missing.pop(f'{path}.part001'); cases.append((missing, 3, 'Thiếu hoặc thừa'))
        extra = dict(self.store); extra[f'{path}.part003'] = b'x'; cases.append((extra, 3, 'Thiếu hoặc thừa'))
        ragged = dict(self.store); ragged[f'{path}.part000'] = ragged[f'{path}.part000'][:-1]; cases.append((ragged, 3, 'liền mạch'))
        big = dict(self.store); big[f'{path}.part002'] = b'x' * (self.part_bytes + 1); cases.append((big, 3, '45 MiB'))
        cases.append((self.store, 5, 'Số phần'))
        for store, count, reason in cases:
            self.store = store
            with self.assertRaises(landing_publish.ApkRejected) as caught:
                landing_publish.download_upload(path, count, target)
            self.assertIn(reason, str(caught.exception))
        with patch.object(landing_publish, 'MAX_APK_BYTES', len(self.apk) - 1):
            self.put(self.apk)
            with self.assertRaises(landing_publish.ApkRejected):
                landing_publish.download_upload(path, 3, target)

    def test_rejected_multi_part_upload_reports_a_reason(self):
        self.store.pop(f'uploads/{JOB_ID}.apk.part002')
        report = self.verify()
        self.assertFalse(report['p_ok'])
        self.assertIn('Thiếu hoặc thừa', report['p_result']['reason'])
        self.assertEqual(self.deleted, [(f'uploads/{JOB_ID}.apk', self.parts)])

    def test_verify_rejection_sends_a_short_reason_and_drops_the_upload(self):
        self.put(build_apk(signer=make_signer('ec')))
        report = self.verify()
        self.assertFalse(report['p_ok'])
        self.assertIn('khóa phát hành', report['p_result']['reason'])
        self.assertEqual(self.deleted, [(f'uploads/{JOB_ID}.apk', self.parts)])
        self.manifest['versionCode'] = 42
        self.write_manifest(self.manifest)
        self.put(self.apk)
        self.assertIn('lớn hơn', self.verify()['p_result']['reason'])

    def test_publish_uploads_apk_then_switches_the_manifest_last(self):
        job = self.publish_job()
        self.assertTrue(landing_publish.publish_job(job, self.rpc, now=NOW))
        new = job['filename']
        stored = self.r2.objects['downloads/' + new]
        self.assertEqual(stored['data'], self.apk)
        self.assertEqual(stored['sha256'], self.sha)
        self.assertEqual(stored['type'], 'application/vnd.android.package-archive')
        self.assertEqual(self.r2.objects['downloads/' + new + '.sha256']['data'].decode(), f'{self.sha}  {new}\n')
        self.assertIn('downloads/' + OLD, self.r2.objects, 'old APK kept for rollback')
        self.assertEqual(self.r2.puts[-1], 'release.json')
        manifest = json.loads(self.r2.objects['release.json']['data'])
        self.assertEqual(manifest, {'version': '1.4.3', 'versionCode': 42, 'publishedAt': '2026-11-30', 'filename': new,
                                    'abi': 'arm64-v8a', 'minSdk': 24, 'packageName': 'com.picket.mobile', 'bytes': len(self.apk),
                                    'sha256': self.sha, 'minSupportedVersionCode': 30})
        report = next(body for name, body in self.reports if name == 'landing_release_report')
        self.assertTrue(report['p_ok'])
        # The registry gets the new manifest at once (Landing card refreshes without waiting for the probe).
        self.assertEqual(self.reports[-1], ('release_readback', {'p_source': 'landing_probe', 'p_rows': [manifest]}))
        self.assertEqual(self.deleted, [(job['storagePath'], 3)])
        self.assertEqual(list(self.scratch.glob('*')), [])

    def test_rollback_points_back_at_the_kept_file(self):
        landing_publish.publish_job(self.publish_job(), self.rpc, now=NOW)
        old_job = self.publish_job(isRollback=True, version='1.4.2', versionCode=41, filename=OLD,
                                   sha256=self.manifest['sha256'], bytes=7)
        self.assertTrue(landing_publish.publish_job(old_job, self.rpc, now=NOW))
        manifest = json.loads(self.r2.objects['release.json']['data'])
        self.assertEqual((manifest['filename'], manifest['versionCode']), (OLD, 41))

    def test_rollback_with_missing_or_changed_file_changes_nothing(self):
        before = self.snapshot()
        missing = self.publish_job(isRollback=True, filename='picket-1.0.0-1-20260101-aaaaaaaa.apk')
        self.assertFalse(landing_publish.publish_job(missing, self.rpc, now=NOW))
        self.assertFalse(self.reports[-1][1]['p_result']['reject'])
        changed = self.publish_job(isRollback=True, filename=OLD, version='1.4.2', versionCode=41)
        self.assertFalse(landing_publish.publish_job(changed, self.rpc, now=NOW))
        self.assertTrue(self.reports[-1][1]['p_result']['reject'])
        self.assertEqual(self.snapshot(), before)

    def test_existing_filename_with_other_bytes_is_never_overwritten(self):
        job = self.publish_job()
        self.r2.objects['downloads/' + job['filename']] = {'data': b'something else', 'sha256': None, 'type': 'x'}
        before = self.snapshot()
        self.assertFalse(landing_publish.publish_job(job, self.rpc, now=NOW))
        self.assertTrue(self.reports[-1][1]['p_result']['reject'])
        self.assertEqual(self.snapshot(), before)

    def test_changed_upload_or_lower_version_is_refused(self):
        before = self.snapshot()
        self.put(self.apk + b'x')
        self.assertFalse(landing_publish.publish_job(self.publish_job(), self.rpc, now=NOW))
        self.assertTrue(self.reports[-1][1]['p_result']['reject'])
        self.put(self.apk)
        self.assertFalse(landing_publish.publish_job(self.publish_job(versionCode=41), self.rpc, now=NOW))
        self.assertFalse(self.reports[-1][1]['p_result']['reject'])
        self.assertEqual(self.snapshot(), before)

    def test_failed_manifest_write_leaves_the_live_release_unchanged(self):
        before = self.r2.objects['release.json']['data']
        self.r2.fail_on = 'release.json'
        with self.assertRaises(OSError):
            landing_publish.publish_job(self.publish_job(), self.rpc, now=NOW)
        self.assertEqual(self.r2.objects['release.json']['data'], before)
        self.assertEqual(list(self.scratch.glob('*')), [])

    def test_jobs_are_not_claimed_unless_enabled_and_configured(self):
        calls = []
        with patch.dict(os.environ, {'LANDING_PUBLISH_ENABLED': 'false'}):
            self.assertEqual(landing_publish.run_jobs(lambda *a: calls.append(a)), 0)
        with patch.dict(os.environ, {'LANDING_R2_SECRET_ACCESS_KEY': ''}):
            self.assertEqual(landing_publish.run_jobs(lambda *a: calls.append(a)), 0)
        self.assertEqual(calls, [])
        replies = iter([json.dumps({'id': JOB_ID, 'action': 'verify', 'storagePath': f'uploads/{JOB_ID}.apk', 'partCount': self.parts}).encode(), b'null'])
        handled = landing_publish.run_jobs(lambda name, body: next(replies) if name == 'landing_release_claim' else self.rpc(name, body))
        self.assertEqual(handled, 1)
        self.assertTrue(self.reports[-1][1]['p_ok'])

    def test_storage_paths_are_validated_before_any_request(self):
        patch.stopall()
        with patch.object(landing_publish.urllib.request, 'urlopen') as send:
            with self.assertRaises(landing_publish.ApkRejected):
                landing_publish.download_upload('../../etc/passwd', 1, self.scratch / 'x.apk')
            send.assert_not_called()


class DeletePartsTests(unittest.TestCase):
    def test_every_part_including_unexpected_ones_is_deleted(self):
        from unittest.mock import MagicMock
        path = f'uploads/{JOB_ID}.apk'
        response = MagicMock()
        with patch.dict(os.environ, {'SUPABASE_URL': 'https://p.supabase.co', 'SUPABASE_SECRET_KEY': 'sb_secret_x'}), \
                patch.object(landing_publish, '_list_parts', return_value=[f'{path}.part000', f'{path}.part007']), \
                patch.object(landing_publish.urllib.request, 'urlopen', return_value=response) as send:
            landing_publish.delete_upload(path, 2)
        request = send.call_args.args[0]
        self.assertEqual(request.get_method(), 'DELETE')
        self.assertEqual(request.full_url, 'https://p.supabase.co/storage/v1/object/landing-apk-uploads')
        self.assertEqual(json.loads(request.data)['prefixes'], [f'{path}.part000', f'{path}.part001', f'{path}.part007'])


if __name__ == '__main__':
    unittest.main()
