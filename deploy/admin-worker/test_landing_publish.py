import datetime as dt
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


def page(filename):
    return f'<a href="/downloads/{filename}" download>Tải APK</a><footer><a href="/downloads/{filename}">APK</a></footer>'


class LandingPublishTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.signer = make_signer('rsa')
        cls.apk = build_apk(signer=cls.signer)
        cls.sha = hashlib.sha256(cls.apk).hexdigest()

    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.root = Path(directory.name) / 'landing'
        self.scratch = Path(directory.name) / 'scratch'
        (self.root / 'downloads').mkdir(parents=True)
        (self.root / 'downloads' / OLD).write_bytes(b'old apk')
        for name in landing_publish.PAGES:
            (self.root / name).write_text(page(OLD) if name != 'privacy.html' else '<p>no link</p>', encoding='utf-8')
        self.manifest = {'version': '1.4.2', 'versionCode': 41, 'publishedAt': '2026-11-29', 'filename': OLD, 'abi': 'arm64-v8a',
                         'minSdk': 24, 'packageName': 'com.picket.mobile', 'bytes': 7, 'sha256': hashlib.sha256(b'old apk').hexdigest(),
                         'minSupportedVersionCode': 30}
        (self.root / 'release.json').write_text(json.dumps(self.manifest), encoding='utf-8')
        env = patch.dict(os.environ, {'LANDING_DIST': str(self.root), 'LANDING_SCRATCH': str(self.scratch),
                                      'LANDING_RELEASE_CERT_SHA256': self.signer[2], 'LANDING_PUBLISH_ENABLED': 'true'})
        env.start()
        self.addCleanup(env.stop)
        self.reports = []
        self.deleted = []
        for name, side_effect in (('download_upload', self.fake_download), ('delete_upload', self.deleted.append)):
            patcher = patch.object(landing_publish, name, side_effect=side_effect)
            patcher.start()
            self.addCleanup(patcher.stop)
        self.upload = self.apk

    def fake_download(self, storage_path, destination):
        Path(destination).write_bytes(self.upload)
        return len(self.upload)

    def rpc(self, name, body):
        self.reports.append((name, body))
        return b'null'

    def snapshot(self):
        return {p.relative_to(self.root).as_posix(): p.read_bytes() for p in self.root.rglob('*') if p.is_file()}

    def verify(self):
        landing_publish.verify_job({'id': JOB_ID, 'action': 'verify', 'storagePath': f'uploads/{JOB_ID}.apk'}, self.rpc, now=NOW)
        return self.reports[-1][1]

    def publish_job(self, **overrides):
        return {'id': JOB_ID, 'action': 'publish', 'isRollback': False, 'storagePath': f'uploads/{JOB_ID}.apk', 'version': '1.4.3',
                'versionCode': 42, 'filename': f'picket-1.4.3-42-20261130-{self.sha[:8]}.apk', 'sha256': self.sha,
                'bytes': len(self.apk), 'minSdk': 24, **overrides}

    def test_verify_reports_recomputed_metadata_and_leaves_no_scratch_file(self):
        report = self.verify()
        self.assertTrue(report['p_ok'])
        self.assertEqual(report['p_result']['filename'], f'picket-1.4.3-42-20261130-{self.sha[:8]}.apk')
        self.assertEqual(report['p_result']['sha256'], self.sha)
        self.assertEqual(report['p_result']['versionCode'], 42)
        self.assertEqual(list(self.scratch.glob('*')), [])
        self.assertEqual(self.deleted, [])

    def test_verify_rejection_sends_a_short_reason_and_drops_the_upload(self):
        self.upload = build_apk(signer=make_signer('ec'))
        report = self.verify()
        self.assertFalse(report['p_ok'])
        self.assertIn('khóa phát hành', report['p_result']['reason'])
        self.assertEqual(self.deleted, [f'uploads/{JOB_ID}.apk'])
        self.manifest['versionCode'] = 42
        (self.root / 'release.json').write_text(json.dumps(self.manifest), encoding='utf-8')
        self.upload = self.apk
        self.assertIn('lớn hơn', self.verify()['p_result']['reason'])

    def test_publish_copies_apk_and_switches_links_and_manifest(self):
        job = self.publish_job()
        self.assertTrue(landing_publish.publish_job(job, self.rpc, now=NOW))
        new = job['filename']
        self.assertEqual((self.root / 'downloads' / new).read_bytes(), self.apk)
        self.assertEqual((self.root / 'downloads' / (new + '.sha256')).read_text(), f'{self.sha}  {new}\n')
        self.assertTrue((self.root / 'downloads' / OLD).exists(), 'old APK kept for rollback')
        index = (self.root / 'index.html').read_text(encoding='utf-8')
        self.assertNotIn(OLD, index)
        self.assertEqual(index.count('/downloads/' + new), 2)
        manifest = json.loads((self.root / 'release.json').read_text(encoding='utf-8'))
        self.assertEqual(manifest, {'version': '1.4.3', 'versionCode': 42, 'publishedAt': '2026-11-30', 'filename': new,
                                    'abi': 'arm64-v8a', 'minSdk': 24, 'packageName': 'com.picket.mobile', 'bytes': len(self.apk),
                                    'sha256': self.sha, 'minSupportedVersionCode': 30})
        self.assertTrue(self.reports[-1][1]['p_ok'])
        self.assertEqual(self.deleted, [job['storagePath']])
        self.assertEqual([p.name for p in self.root.rglob('*.landing-new')], [])

    def test_rollback_points_back_at_the_kept_file(self):
        landing_publish.publish_job(self.publish_job(), self.rpc, now=NOW)
        old_job = self.publish_job(isRollback=True, version='1.4.2', versionCode=41, filename=OLD,
                                   sha256=self.manifest['sha256'], bytes=7)
        self.assertTrue(landing_publish.publish_job(old_job, self.rpc, now=NOW))
        self.assertIn('/downloads/' + OLD, (self.root / 'index.html').read_text(encoding='utf-8'))
        self.assertEqual(json.loads((self.root / 'release.json').read_text())['versionCode'], 41)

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
        (self.root / 'downloads' / job['filename']).write_bytes(b'something else')
        before = self.snapshot()
        self.assertFalse(landing_publish.publish_job(job, self.rpc, now=NOW))
        self.assertTrue(self.reports[-1][1]['p_result']['reject'])
        self.assertEqual(self.snapshot(), before)

    def test_changed_upload_or_lower_version_is_refused(self):
        before = self.snapshot()
        self.upload = self.apk + b'x'
        self.assertFalse(landing_publish.publish_job(self.publish_job(), self.rpc, now=NOW))
        self.assertTrue(self.reports[-1][1]['p_result']['reject'])
        self.upload = self.apk
        self.assertFalse(landing_publish.publish_job(self.publish_job(versionCode=41), self.rpc, now=NOW))
        self.assertFalse(self.reports[-1][1]['p_result']['reject'])
        self.assertEqual(self.snapshot(), before)

    def test_failed_switch_restores_pages(self):
        before = {name: (self.root / name).read_bytes() for name in (*landing_publish.PAGES, 'release.json')}
        real_replace = os.replace

        def failing(source, target):
            if Path(target).name == 'release.json' and '.restore-' not in str(source):
                raise OSError('disk full')
            return real_replace(source, target)
        with patch.object(landing_publish.os, 'replace', side_effect=failing):
            with self.assertRaises(OSError):
                landing_publish.switch_landing(self.root, self.publish_job(), NOW.date())
        for name, data in before.items():
            self.assertEqual((self.root / name).read_bytes(), data, name)
        self.assertEqual([p.name for p in self.root.rglob('*.landing-new')], [])

    def test_jobs_are_not_claimed_unless_enabled_and_mounted(self):
        calls = []
        with patch.dict(os.environ, {'LANDING_PUBLISH_ENABLED': 'false'}):
            self.assertEqual(landing_publish.run_jobs(lambda *a: calls.append(a)), 0)
        self.assertEqual(calls, [])
        replies = iter([json.dumps({'id': JOB_ID, 'action': 'verify', 'storagePath': f'uploads/{JOB_ID}.apk'}).encode(), b'null'])
        handled = landing_publish.run_jobs(lambda name, body: next(replies) if name == 'landing_release_claim' else self.rpc(name, body))
        self.assertEqual(handled, 1)
        self.assertTrue(self.reports[-1][1]['p_ok'])

    def test_storage_paths_are_validated_before_any_request(self):
        patch.stopall()
        with patch.object(landing_publish.urllib.request, 'urlopen') as send:
            with self.assertRaises(landing_publish.ApkRejected):
                landing_publish.download_upload('../../etc/passwd', self.scratch / 'x.apk')
            send.assert_not_called()


if __name__ == '__main__':
    unittest.main()
