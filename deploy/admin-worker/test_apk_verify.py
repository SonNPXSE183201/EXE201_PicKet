import datetime as dt
import hashlib
import tempfile
import unittest
from pathlib import Path

import apk_verify
from apk_fixture import build_apk, build_axml, make_signer


class AxmlTests(unittest.TestCase):
    def test_reads_package_version_and_min_sdk_from_utf16_and_utf8_pools(self):
        for utf8 in (False, True):
            meta = apk_verify.parse_axml(build_axml(version_code=41, version_name='1.4.2', min_sdk=26, utf8=utf8))
            self.assertEqual(meta, {'package': 'com.picket.mobile', 'versionCode': 41, 'versionName': '1.4.2', 'minSdk': 26})

    def test_attribute_names_resolve_by_resource_id_when_stripped(self):
        meta = apk_verify.parse_axml(build_axml(version_code=7, strip_names=True))
        self.assertEqual(meta['versionCode'], 7)
        self.assertEqual(meta['versionName'], '1.4.3')

    def test_garbage_and_truncated_manifests_are_rejected(self):
        good = build_axml()
        for data in (b'', b'<?xml version="1.0"?><manifest/>', good[:60], good[:8] + b'\xff' * 40):
            with self.assertRaises(apk_verify.ApkRejected):
                apk_verify.parse_axml(data)


class InspectApkTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.signer = make_signer('rsa')
        cls.pin = cls.signer[2]

    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.addCleanup(self.directory.cleanup)

    def write(self, data):
        path = Path(self.directory.name) / 'upload.apk'
        path.write_bytes(data)
        return path

    def reason(self, data, **kwargs):
        with self.assertRaises(apk_verify.ApkRejected) as caught:
            apk_verify.inspect_apk(self.write(data), kwargs.pop('pin', self.pin), **kwargs)
        return str(caught.exception)

    def test_valid_signed_apk_returns_recomputed_metadata(self):
        data = build_apk(signer=self.signer)
        meta = apk_verify.inspect_apk(self.write(data), self.pin, published_version_code=41)
        self.assertEqual(meta['versionCode'], 42)
        self.assertEqual(meta['version'], '1.4.3')
        self.assertEqual(meta['minSdk'], 24)
        self.assertEqual(meta['bytes'], len(data))
        self.assertEqual(meta['sha256'], hashlib.sha256(data).hexdigest())

    def test_v3_and_ecdsa_signatures_are_verified(self):
        apk_verify.inspect_apk(self.write(build_apk(signer=self.signer, block_id=0xf05368c0)), self.pin)
        ec_signer = make_signer('ec')
        apk_verify.inspect_apk(self.write(build_apk(signer=ec_signer)), ec_signer[2])

    def test_other_signing_key_is_rejected(self):
        self.assertIn('khóa phát hành', self.reason(build_apk(signer=make_signer('ec'))))

    def test_copied_signing_block_on_modified_content_is_rejected(self):
        data = bytearray(build_apk(signer=self.signer))
        index = data.find(b'dex\n035\0')
        data[index + 10] ^= 1  # same size, different content
        self.assertIn('không khớp chữ ký', self.reason(bytes(data)))

    def test_unsigned_or_non_zip_files_are_rejected(self):
        self.assertIn('v2/v3', self.reason(build_apk()))
        self.assertIn('không phải APK', self.reason(b'not a zip at all'))

    def test_manifest_rules(self):
        self.assertIn('Thiếu AndroidManifest', self.reason(build_apk(signer=self.signer, include_manifest=False)))
        self.assertIn('Sai mã gói', self.reason(build_apk(build_axml(package='com.example.fake'), signer=self.signer)))
        self.assertIn('x.y.z', self.reason(build_apk(build_axml(version_name='1.4-beta'), signer=self.signer)))
        self.assertIn('minSdk', self.reason(build_apk(build_axml(min_sdk=21), signer=self.signer)))
        self.assertIn('ARM64', self.reason(build_apk(libs=('lib/x86_64/libapp.so',), signer=self.signer)))
        self.assertIn('ARM64', self.reason(build_apk(libs=(), signer=self.signer)))
        apk_verify.inspect_apk(self.write(build_apk(libs=('lib/arm64-v8a/a.so', 'lib/x86_64/b.so'), signer=self.signer)), self.pin)

    def test_version_code_must_increase(self):
        self.assertIn('lớn hơn', self.reason(build_apk(signer=self.signer), published_version_code=42))

    def test_release_filename_pattern(self):
        name = apk_verify.release_filename('1.4.3', 42, dt.date(2026, 11, 29), 'ab12cd34' + '0' * 56)
        self.assertEqual(name, 'picket-1.4.3-42-20261129-ab12cd34.apk')


if __name__ == '__main__':
    unittest.main()
