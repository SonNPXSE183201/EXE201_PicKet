import datetime as dt
import io
import unittest

from r2_store import BACKUP_KEY, R2Error, R2Store, sigv4_authorization


class FakeResponse:
    def __init__(self, status, content=b'', headers=None):
        self.status_code = status
        self.content = content
        self.headers = headers or {}

    def iter_content(self, chunk):
        yield self.content

    def close(self):
        pass

    def __enter__(self):
        return self

    def __exit__(self, *args):
        return False


class FakeSession:
    def __init__(self, *responses):
        self.responses = list(responses)
        self.calls = []

    def request(self, method, url, headers, timeout, **kwargs):
        self.calls.append({'method': method, 'url': url, 'headers': headers, **kwargs})
        return self.responses.pop(0)


NOW = dt.datetime(2026, 12, 7, 1, 2, 3, tzinfo=dt.timezone.utc)


def store(*responses):
    session = FakeSession(*responses)
    return R2Store('0' * 32, 'AKID', 'secret', 'picket-landing', session=session, clock=lambda: NOW), session


class SignatureTests(unittest.TestCase):
    def test_matches_the_aws_sigv4_get_vanilla_vector(self):
        # aws-sig-v4-test-suite/get-vanilla
        headers = {'host': 'example.amazonaws.com', 'x-amz-date': '20150830T123600Z'}
        value = sigv4_authorization('GET', '/', headers, 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
                                    'AKIDEXAMPLE', 'wJalrXUtnFEMI/K7MDENG+bPxRfiCYEXAMPLEKEY',
                                    dt.datetime(2015, 8, 30, 12, 36, tzinfo=dt.timezone.utc), region='us-east-1', service='service')
        self.assertEqual(value, 'AWS4-HMAC-SHA256 Credential=AKIDEXAMPLE/20150830/us-east-1/service/aws4_request, '
                                'SignedHeaders=host;x-amz-date, Signature=5fa00fa31553b73ebf1942676e86291e8372ff2a2260956d9b8aae1d763fbf31')


class StoreTests(unittest.TestCase):
    def test_head_reads_size_and_sha_metadata_and_404_is_none(self):
        r2, session = store(FakeResponse(200, headers={'content-length': '7', 'x-amz-meta-sha256': 'a' * 64}), FakeResponse(404))
        self.assertEqual(r2.head('downloads/a.apk'), {'size': 7, 'sha256': 'a' * 64})
        self.assertIsNone(r2.head('release.json'))
        call = session.calls[0]
        self.assertEqual(call['url'], f'https://{"0" * 32}.r2.cloudflarestorage.com/picket-landing/downloads/a.apk')
        self.assertTrue(call['headers']['authorization'].startswith('AWS4-HMAC-SHA256 Credential=AKID/20261207/auto/s3/aws4_request'))
        self.assertEqual(call['headers']['x-amz-content-sha256'], 'UNSIGNED-PAYLOAD')

    def test_put_signs_type_length_and_sha_metadata(self):
        r2, session = store(FakeResponse(200))
        body = io.BytesIO(b'apk')
        r2.put('downloads/a.apk', body, 'application/vnd.android.package-archive', 3, 'b' * 64)
        headers = session.calls[0]['headers']
        self.assertEqual(headers['content-length'], '3')
        self.assertEqual(headers['x-amz-meta-sha256'], 'b' * 64)
        self.assertIn('content-type;host;x-amz-content-sha256;x-amz-date;x-amz-meta-sha256', headers['authorization'])
        self.assertIs(session.calls[0]['data'], body)

    def test_errors_and_unexpected_keys(self):
        r2, _ = store(FakeResponse(403))
        with self.assertRaises(R2Error):
            r2.get_bytes('release.json')
        with self.assertRaises(ValueError):
            r2.head('../secrets.txt')
        with self.assertRaises(ValueError):
            R2Store('nope', 'a', 'b', 'picket-landing')

    def test_backup_bucket_only_accepts_backup_keys_and_deletes(self):
        session = FakeSession(FakeResponse(204), FakeResponse(404), FakeResponse(403))
        r2 = R2Store('0' * 32, 'AKID', 'secret', 'picket-db-backups', session=session, clock=lambda: NOW, keys=BACKUP_KEY)
        r2.delete('db/picket-db-20261207T200005Z.dump.age')
        r2.delete('db/picket-db-20261207T200005Z.dump.age')
        self.assertEqual(session.calls[0]['method'], 'DELETE')
        self.assertTrue(session.calls[0]['url'].endswith('/picket-db-backups/db/picket-db-20261207T200005Z.dump.age'))
        with self.assertRaises(R2Error):
            r2.delete('db/picket-db-20261207T200005Z.dump.age')
        for key in ['release.json', 'downloads/a.apk', 'db/../release.json']:
            with self.assertRaises(ValueError):
                r2.head(key)


if __name__ == '__main__':
    unittest.main()
