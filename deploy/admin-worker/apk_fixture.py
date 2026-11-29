"""Test-only builders for tiny fake APKs (binary manifest + APK Signature Scheme v2). Not shipped."""
import datetime as dt
import hashlib
import io
import struct
import zipfile

from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec, padding, rsa
from cryptography.x509.oid import NameOID

ATTR_IDS = {'versionCode': 0x0101021b, 'versionName': 0x0101021c, 'minSdkVersion': 0x0101020c}


def _pool(strings, utf8):
    data, offsets = b'', []
    for value in strings:
        offsets.append(len(data))
        if utf8:
            raw = value.encode('utf-8')
            assert len(value) < 128 and len(raw) < 128
            data += bytes([len(value), len(raw)]) + raw + b'\0'
        else:
            data += struct.pack('<H', len(value)) + value.encode('utf-16-le') + b'\0\0'
    while len(data) % 4:
        data += b'\0'
    header_size = 28
    strings_start = header_size + 4 * len(strings)
    body = b''.join(struct.pack('<I', o) for o in offsets) + data
    return struct.pack('<HHIIIIII', 0x0001, header_size, header_size + len(body), len(strings), 0,
                       0x100 if utf8 else 0, strings_start, 0) + body


def build_axml(package='com.picket.mobile', version_code=42, version_name='1.4.3', min_sdk=24, utf8=False, strip_names=False):
    """Compiled AndroidManifest.xml with <manifest> and <uses-sdk>. `strip_names` blanks attribute
    names like release builds that keep only resource ids."""
    names = ['versionCode', 'versionName', 'minSdkVersion']
    strings = [('' if strip_names else n) for n in names] + ['package', 'manifest', 'uses-sdk', package, version_name]
    index = {n: i for i, n in enumerate(names)}
    sid = lambda value: strings.index(value)
    resource_map = struct.pack('<HHI', 0x0180, 8, 8 + 4 * 3) + b''.join(struct.pack('<I', ATTR_IDS[n]) for n in names)

    def attribute(name_index, raw, data_type, data):
        return struct.pack('<IIIHBBI', 0xffffffff, name_index, raw, 8, 0, data_type, data)

    def element(name, attributes):
        ext = struct.pack('<IIHHHHHH', 0xffffffff, sid(name), 20, 20, len(attributes), 0, 0, 0)
        body = ext + b''.join(attributes)
        return struct.pack('<HHIII', 0x0102, 16, 16 + len(body), 1, 0xffffffff) + body

    def end(name):
        body = struct.pack('<II', 0xffffffff, sid(name))
        return struct.pack('<HHIII', 0x0103, 16, 16 + len(body), 1, 0xffffffff) + body

    manifest = element('manifest', [
        attribute(index['versionCode'], 0xffffffff, 0x10, version_code),
        attribute(index['versionName'], sid(version_name), 0x03, sid(version_name)),
        attribute(sid('package'), sid(package), 0x03, sid(package)),
    ])
    uses_sdk = element('uses-sdk', [attribute(index['minSdkVersion'], 0xffffffff, 0x10, min_sdk)])
    body = _pool(strings, utf8) + resource_map + manifest + uses_sdk + end('uses-sdk') + end('manifest')
    return struct.pack('<HHI', 0x0003, 8, 8 + len(body)) + body


def make_signer(kind='rsa'):
    key = rsa.generate_private_key(public_exponent=65537, key_size=2048) if kind == 'rsa' else ec.generate_private_key(ec.SECP256R1())
    name = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, 'Picket test')])
    now = dt.datetime(2026, 1, 1, tzinfo=dt.timezone.utc)
    cert = (x509.CertificateBuilder().subject_name(name).issuer_name(name).public_key(key.public_key())
            .serial_number(1).not_valid_before(now).not_valid_after(now + dt.timedelta(days=3650)).sign(key, hashes.SHA256()))
    der = cert.public_bytes(serialization.Encoding.DER)
    return key, der, hashlib.sha256(der).hexdigest()


def _lp(data):
    return struct.pack('<I', len(data)) + data


def _chunked_sha256(sections):
    chunks = [s[i:i + 1048576] for s in sections for i in range(0, len(s), 1048576)]
    top = hashlib.sha256(b'\x5a' + struct.pack('<I', len(chunks)))
    for chunk in chunks:
        top.update(hashlib.sha256(b'\xa5' + struct.pack('<I', len(chunk)) + chunk).digest())
    return top.digest()


def build_apk(manifest=None, libs=('lib/arm64-v8a/libapp.so',), signer=None, include_manifest=True, block_id=0x7109871a):
    """Bytes of a zip APK signed with APK Signature Scheme v2 (or unsigned when signer is None)."""
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, 'w', zipfile.ZIP_STORED) as archive:
        if include_manifest:
            archive.writestr('AndroidManifest.xml', manifest if manifest is not None else build_axml())
        archive.writestr('classes.dex', b'dex\n035\0' + b'x' * 64)
        for lib in libs:
            archive.writestr(lib, b'\x7fELF' + b'\0' * 32)
    content = buffer.getvalue()
    if signer is None:
        return content
    key, cert_der, _ = signer
    eocd_offset = content.rfind(b'PK\x05\x06')
    cd_offset = struct.unpack_from('<I', content, eocd_offset + 16)[0]
    entries, central, eocd = content[:cd_offset], content[cd_offset:eocd_offset], content[eocd_offset:]
    digest = _chunked_sha256([entries, central, eocd])  # block goes at cd_offset, so the field is unchanged
    rsa_key = isinstance(key, rsa.RSAPrivateKey)
    algorithm = 0x0103 if rsa_key else 0x0201
    signed_data = _lp(_lp(struct.pack('<I', algorithm) + _lp(digest))) + _lp(_lp(cert_der)) + _lp(b'')
    signature = key.sign(signed_data, padding.PKCS1v15(), hashes.SHA256()) if rsa_key else key.sign(signed_data, ec.ECDSA(hashes.SHA256()))
    spki = key.public_key().public_bytes(serialization.Encoding.DER, serialization.PublicFormat.SubjectPublicKeyInfo)
    signer_bytes = _lp(signed_data) + _lp(_lp(struct.pack('<I', algorithm) + _lp(signature))) + _lp(spki)
    if block_id == 0xf05368c0:  # v3 adds minSdk/maxSdk after the signed data (and inside it).
        signed_data_v3 = _lp(_lp(struct.pack('<I', algorithm) + _lp(digest))) + _lp(_lp(cert_der)) + struct.pack('<II', 24, 0x7fffffff) + _lp(b'')
        signature = key.sign(signed_data_v3, padding.PKCS1v15(), hashes.SHA256()) if rsa_key else key.sign(signed_data_v3, ec.ECDSA(hashes.SHA256()))
        signer_bytes = _lp(signed_data_v3) + struct.pack('<II', 24, 0x7fffffff) + _lp(_lp(struct.pack('<I', algorithm) + _lp(signature))) + _lp(spki)
    value = _lp(_lp(signer_bytes))
    pairs = struct.pack('<Q', len(value) + 4) + struct.pack('<I', block_id) + value
    size = len(pairs) + 8 + 16
    block = struct.pack('<Q', size) + pairs + struct.pack('<Q', size) + b'APK Sig Block 42'
    patched_eocd = eocd[:16] + struct.pack('<I', cd_offset + len(block)) + eocd[20:]
    return entries + block + central + patched_eocd
