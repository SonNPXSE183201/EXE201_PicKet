"""Minimal Cloudflare R2 client (S3 API, AWS Signature V4) for the landing and backup buckets.

Only what the worker needs: HEAD, GET (whole small objects or a byte stream), PUT and DELETE.
Payloads are sent as UNSIGNED-PAYLOAD (supported by R2 over HTTPS), so a 100 MB APK streams
from disk without being read twice. Credentials come from an R2 API token scoped to one bucket.
"""
import datetime as dt
import hashlib
import hmac
import os
import re
import urllib.parse

import requests

KEY = re.compile(r'^(release\.json|downloads/[a-z0-9][a-z0-9.-]*\.apk(\.sha256)?)$')
# Encrypted database backups in their own private bucket.
BACKUP_KEY = re.compile(r'^db/picket-db-[0-9]{8}T[0-9]{6}Z\.dump\.age$')


class R2Error(Exception):
    pass


def _sign(key, message):
    return hmac.new(key, message.encode('utf-8'), hashlib.sha256).digest()


def sigv4_authorization(method, path, headers, payload_hash, access_key_id, secret_access_key, now,
                        region='auto', service='s3'):
    """Authorization header for AWS Signature V4 (no query string). `headers` are lower-case and
    must include host and x-amz-date; every one of them is signed."""
    amz_date, day = now.strftime('%Y%m%dT%H%M%SZ'), now.strftime('%Y%m%d')
    signed = sorted(headers)
    canonical = '\n'.join([method, path, '', *(f'{name}:{headers[name]}' for name in signed), '',
                           ';'.join(signed), payload_hash])
    scope = f'{day}/{region}/{service}/aws4_request'
    to_sign = '\n'.join(['AWS4-HMAC-SHA256', amz_date, scope, hashlib.sha256(canonical.encode()).hexdigest()])
    key = _sign(_sign(_sign(_sign(('AWS4' + secret_access_key).encode(), day), region), service), 'aws4_request')
    signature = hmac.new(key, to_sign.encode(), hashlib.sha256).hexdigest()
    return f'AWS4-HMAC-SHA256 Credential={access_key_id}/{scope}, SignedHeaders={";".join(signed)}, Signature={signature}'


class R2Store:
    def __init__(self, account_id, access_key_id, secret_access_key, bucket, session=None, clock=None, keys=KEY):
        if not re.fullmatch(r'[0-9a-f]{32}', account_id or '') or not access_key_id or not secret_access_key:
            raise ValueError('R2 credentials are incomplete')
        if not re.fullmatch(r'[a-z0-9][a-z0-9-]{1,61}[a-z0-9]', bucket or ''):
            raise ValueError('Invalid R2 bucket name')
        self.host = f'{account_id}.r2.cloudflarestorage.com'
        self.bucket = bucket
        self._access = access_key_id
        self._secret = secret_access_key
        self._session = session or requests.Session()
        self._clock = clock or (lambda: dt.datetime.now(dt.timezone.utc))
        self._keys = keys

    @classmethod
    def from_environment(cls):
        return cls(os.getenv('LANDING_R2_ACCOUNT_ID', '').strip(), os.getenv('LANDING_R2_ACCESS_KEY_ID', '').strip(),
                   os.getenv('LANDING_R2_SECRET_ACCESS_KEY', '').strip(), os.getenv('LANDING_R2_BUCKET', 'picket-landing').strip())

    def _headers(self, method, key, extra):
        if not self._keys.match(key):
            raise ValueError('Unexpected R2 key')
        now = self._clock()
        path = '/' + self.bucket + '/' + urllib.parse.quote(key, safe='/')
        headers = {'host': self.host, 'x-amz-content-sha256': 'UNSIGNED-PAYLOAD', 'x-amz-date': now.strftime('%Y%m%dT%H%M%SZ'),
                   **{name.lower(): str(value).strip() for name, value in extra.items()}}
        headers['authorization'] = sigv4_authorization(method, path, headers, 'UNSIGNED-PAYLOAD', self._access, self._secret, now)
        return f'https://{self.host}{path}', headers

    def _send(self, method, key, extra=None, **kwargs):
        url, headers = self._headers(method, key, extra or {})
        return self._session.request(method, url, headers=headers, timeout=kwargs.pop('timeout', 30), **kwargs)

    def head(self, key):
        """{'size': int, 'sha256': str|None} or None when missing."""
        response = self._send('HEAD', key)
        if response.status_code == 404:
            return None
        if response.status_code != 200:
            raise R2Error(f'HEAD {response.status_code}')
        return {'size': int(response.headers.get('content-length', '0')),
                'sha256': response.headers.get('x-amz-meta-sha256')}

    def get_bytes(self, key, limit=1_000_000):
        response = self._send('GET', key)
        if response.status_code == 404:
            return None
        if response.status_code != 200 or len(response.content) > limit:
            raise R2Error(f'GET {response.status_code}')
        return response.content

    def iter_chunks(self, key, chunk=1024 * 1024):
        response = self._send('GET', key, stream=True, timeout=120)
        if response.status_code != 200:
            response.close()
            raise R2Error(f'GET {response.status_code}')
        with response:
            yield from response.iter_content(chunk)

    def put(self, key, body, content_type, size, sha256=None):
        extra = {'content-type': content_type, 'content-length': size}
        if sha256:
            extra['x-amz-meta-sha256'] = sha256
        response = self._send('PUT', key, extra, data=body, timeout=600)
        if response.status_code != 200:
            raise R2Error(f'PUT {response.status_code}')

    def delete(self, key):
        """Deleting a missing object is not an error (S3 answers 204 either way)."""
        response = self._send('DELETE', key)
        if response.status_code not in (200, 204, 404):
            raise R2Error(f'DELETE {response.status_code}')
