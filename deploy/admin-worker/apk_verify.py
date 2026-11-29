"""Offline checks for an uploaded landing APK.

Everything is recomputed from the file: size, SHA-256, the binary AndroidManifest
(package, versionCode, versionName, minSdk), native ABI folders and the APK Signature
Scheme v2/v3 block. The signature is verified cryptographically over the APK content
(chunked digests), not only read, so a genuine signing block copied onto a modified APK
is rejected. Rejection reasons are short Vietnamese texts that are safe to show admins.
"""
import hashlib
import os
import re
import struct
import zipfile

from cryptography import x509
from cryptography.exceptions import InvalidSignature
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec, padding, rsa

PACKAGE = 'com.picket.mobile'
# SHA-256 of the DER certificate of the Picket release key (apksigner "certificate SHA-256 digest").
DEFAULT_RELEASE_CERT_SHA256 = '07c04346fc367a7ea5c6c08f34704dd3e36e2db0d68bad6d0f722175e4568bce'
MAX_MANIFEST_BYTES = 4 * 1024 * 1024
CHUNK = 1024 * 1024

APK_SIG_BLOCK_MAGIC = b'APK Sig Block 42'
V2_BLOCK_ID = 0x7109871a
V3_BLOCK_ID = 0xf05368c0

# Android framework attribute resource ids (names can be stripped from the string pool).
ATTRIBUTE_IDS = {0x0101021b: 'versionCode', 0x0101021c: 'versionName', 0x0101020c: 'minSdkVersion'}

TYPE_STRING = 0x03
TYPE_INT_DEC = 0x10
TYPE_INT_HEX = 0x11


class ApkRejected(Exception):
    """The upload is not an acceptable Picket release; the message is shown to admins."""


# --- Binary AndroidManifest (AXML) -------------------------------------------------------------

def _u16(data, offset):
    return struct.unpack_from('<H', data, offset)[0]


def _u32(data, offset):
    return struct.unpack_from('<I', data, offset)[0]


def _string_pool(chunk):
    count, flags, strings_start = _u32(chunk, 8), _u32(chunk, 16), _u32(chunk, 20)
    header_size = _u16(chunk, 2)
    utf8 = bool(flags & 0x100)
    result = []
    for index in range(count):
        offset = strings_start + _u32(chunk, header_size + 4 * index)
        if utf8:
            # UTF-16 length, then UTF-8 byte length; each 1 or 2 bytes.
            for _ in range(2):
                length = chunk[offset]
                if length & 0x80:
                    length = ((length & 0x7f) << 8) | chunk[offset + 1]
                    offset += 2
                else:
                    offset += 1
            raw = chunk[offset:offset + length]
            if len(raw) != length:
                raise ValueError('string out of bounds')
            result.append(raw.decode('utf-8'))
        else:
            length = _u16(chunk, offset)
            offset += 2
            if length & 0x8000:
                length = ((length & 0x7fff) << 16) | _u16(chunk, offset)
                offset += 2
            raw = chunk[offset:offset + 2 * length]
            if len(raw) != 2 * length:
                raise ValueError('string out of bounds')
            result.append(raw.decode('utf-16-le'))
    return result


def parse_axml(data):
    """Return {'package','versionCode','versionName','minSdk'} from a compiled AndroidManifest.xml."""
    try:
        if len(data) < 8 or _u16(data, 0) != 0x0003:
            raise ValueError('not AXML')
        position = _u16(data, 2)
        strings, resource_ids, result, manifest_seen = [], [], {}, False
        while position + 8 <= len(data):
            chunk_type, header_size, chunk_size = _u16(data, position), _u16(data, position + 2), _u32(data, position + 4)
            if chunk_size < 8 or position + chunk_size > len(data):
                raise ValueError('bad chunk')
            if chunk_type == 0x0001:
                strings = _string_pool(data[position:position + chunk_size])
            elif chunk_type == 0x0180:
                resource_ids = [_u32(data, offset) for offset in range(position + 8, position + chunk_size, 4)]
            elif chunk_type == 0x0102:
                extension = position + header_size
                name = strings[_u32(data, extension + 4)]
                attribute_start, attribute_size, count = _u16(data, extension + 8), _u16(data, extension + 10), _u16(data, extension + 12)
                attributes = {}
                for index in range(count):
                    item = extension + attribute_start + index * attribute_size
                    name_index, raw_value = _u32(data, item + 4), _u32(data, item + 8)
                    data_type, value = data[item + 15], _u32(data, item + 16)
                    key = ATTRIBUTE_IDS.get(resource_ids[name_index]) if name_index < len(resource_ids) else None
                    key = key or strings[name_index]
                    if data_type == TYPE_STRING:
                        attributes[key] = strings[value]
                    elif data_type == TYPE_INT_DEC:
                        attributes[key] = struct.unpack('<i', struct.pack('<I', value))[0]
                    elif data_type == TYPE_INT_HEX:
                        attributes[key] = value
                    elif raw_value != 0xffffffff:
                        attributes[key] = strings[raw_value]
                    else:
                        attributes[key] = None
                if name == 'manifest' and not manifest_seen:
                    manifest_seen = True
                    result.update(package=attributes.get('package'), versionCode=attributes.get('versionCode'),
                                  versionName=attributes.get('versionName'))
                elif name == 'uses-sdk' and 'minSdk' not in result:
                    result['minSdk'] = attributes.get('minSdkVersion')
            position += chunk_size
        if not manifest_seen:
            raise ValueError('no manifest element')
        return result
    except (IndexError, ValueError, struct.error, UnicodeDecodeError) as error:
        raise ApkRejected('AndroidManifest.xml không đọc được') from error


# --- APK Signature Scheme v2/v3 ----------------------------------------------------------------

def _length_prefixed(data, offset):
    length = _u32(data, offset)
    start = offset + 4
    if start + length > len(data):
        raise ValueError('length out of bounds')
    return data[start:start + length], start + length


def _sequence(data):
    items, offset = [], 0
    while offset < len(data):
        item, offset = _length_prefixed(data, offset)
        items.append(item)
    return items


def _zip_layout(stream, size):
    tail_size = min(size, 65535 + 22)
    stream.seek(size - tail_size)
    tail = stream.read(tail_size)
    index = tail.rfind(b'PK\x05\x06')
    if index < 0 or len(tail) - index < 22:
        raise ApkRejected('Tệp không phải APK hợp lệ')
    eocd_offset = size - tail_size + index
    eocd = tail[index:]
    cd_size, cd_offset = _u32(eocd, 12), _u32(eocd, 16)
    if cd_offset == 0xffffffff or cd_offset + cd_size != eocd_offset:
        raise ApkRejected('Tệp không phải APK hợp lệ')
    return eocd_offset, eocd, cd_offset


def _signing_block(stream, cd_offset):
    if cd_offset < 32:
        raise ApkRejected('APK chưa được ký bằng APK Signature Scheme v2/v3')
    stream.seek(cd_offset - 24)
    footer = stream.read(24)
    if footer[8:] != APK_SIG_BLOCK_MAGIC:
        raise ApkRejected('APK chưa được ký bằng APK Signature Scheme v2/v3')
    block_size = struct.unpack('<Q', footer[:8])[0]
    start = cd_offset - block_size - 8
    if block_size < 24 or block_size > 16 * 1024 * 1024 or start < 0:
        raise ApkRejected('Khối chữ ký APK không hợp lệ')
    stream.seek(start)
    block = stream.read(block_size + 8)
    if struct.unpack('<Q', block[:8])[0] != block_size:
        raise ApkRejected('Khối chữ ký APK không hợp lệ')
    pairs, offset, end = {}, 8, len(block) - 24
    while offset < end:
        if offset + 12 > end:
            raise ApkRejected('Khối chữ ký APK không hợp lệ')
        length = struct.unpack_from('<Q', block, offset)[0]
        if length < 4 or offset + 8 + length > end:
            raise ApkRejected('Khối chữ ký APK không hợp lệ')
        pairs[_u32(block, offset + 8)] = block[offset + 12:offset + 8 + length]
        offset += 8 + length
    return start, pairs


def _sha256(): return hashlib.sha256()
def _sha512(): return hashlib.sha512()


# Signature algorithm id -> (content digest family, verifier).
def _rsa_pss(digest, salt):
    return lambda key, signature, data: key.verify(signature, data, padding.PSS(padding.MGF1(digest()), salt), digest())


def _rsa_pkcs1(digest):
    return lambda key, signature, data: key.verify(signature, data, padding.PKCS1v15(), digest())


def _ecdsa(digest):
    return lambda key, signature, data: key.verify(signature, data, ec.ECDSA(digest()))


SIGNATURE_ALGORITHMS = {
    0x0101: ('sha256', rsa.RSAPublicKey, _rsa_pss(hashes.SHA256, 32)),
    0x0102: ('sha512', rsa.RSAPublicKey, _rsa_pss(hashes.SHA512, 64)),
    0x0103: ('sha256', rsa.RSAPublicKey, _rsa_pkcs1(hashes.SHA256)),
    0x0104: ('sha512', rsa.RSAPublicKey, _rsa_pkcs1(hashes.SHA512)),
    0x0201: ('sha256', ec.EllipticCurvePublicKey, _ecdsa(hashes.SHA256)),
    0x0202: ('sha512', ec.EllipticCurvePublicKey, _ecdsa(hashes.SHA512)),
}
DIGESTS = {'sha256': _sha256, 'sha512': _sha512}


def content_digests(stream, sig_block_start, cd_offset, eocd_offset, eocd, families):
    """APK v2 chunked digests over: entries, central directory, EOCD (CD offset -> block start)."""
    patched_eocd = eocd[:16] + struct.pack('<I', sig_block_start) + eocd[20:]
    tops = {name: [] for name in families}
    count = 0

    def add(chunk):
        nonlocal count
        count += 1
        prefix = b'\xa5' + struct.pack('<I', len(chunk))
        for name in families:
            digest = DIGESTS[name]()
            digest.update(prefix)
            digest.update(chunk)
            tops[name].append(digest.digest())

    for start, end in ((0, sig_block_start), (cd_offset, eocd_offset)):
        stream.seek(start)
        remaining = end - start
        while remaining > 0:
            chunk = stream.read(min(CHUNK, remaining))
            if not chunk:
                raise ApkRejected('Tệp không phải APK hợp lệ')
            add(chunk)
            remaining -= len(chunk)
    for offset in range(0, len(patched_eocd), CHUNK):
        add(patched_eocd[offset:offset + CHUNK])
    result = {}
    for name in families:
        digest = DIGESTS[name]()
        digest.update(b'\x5a' + struct.pack('<I', count))
        for item in tops[name]:
            digest.update(item)
        result[name] = digest.digest()
    return result


def _parse_signer(signer, v3):
    signed_data, offset = _length_prefixed(signer, 0)
    if v3:
        offset += 8  # minSdk, maxSdk
    signatures, offset = _length_prefixed(signer, offset)
    public_key, _ = _length_prefixed(signer, offset)
    digests_raw, inner = _length_prefixed(signed_data, 0)
    certificates_raw, _ = _length_prefixed(signed_data, inner)
    digests = {}
    for item in _sequence(digests_raw):
        value, _ = _length_prefixed(item, 4)
        digests[_u32(item, 0)] = value
    parsed_signatures = []
    for item in _sequence(signatures):
        value, _ = _length_prefixed(item, 4)
        parsed_signatures.append((_u32(item, 0), value))
    return signed_data, parsed_signatures, public_key, digests, _sequence(certificates_raw)


def signer_certificates(path):
    """Verify the v3 (else v2) signature block and return the SHA-256 of each signer certificate."""
    with open(path, 'rb') as stream:
        stream.seek(0, 2)
        size = stream.tell()
        eocd_offset, eocd, cd_offset = _zip_layout(stream, size)
        start, pairs = _signing_block(stream, cd_offset)
        v3 = V3_BLOCK_ID in pairs
        block = pairs.get(V3_BLOCK_ID) or pairs.get(V2_BLOCK_ID)
        if block is None:
            raise ApkRejected('APK chưa được ký bằng APK Signature Scheme v2/v3')
        try:
            signers_raw, _ = _length_prefixed(block, 0)
            signers = [_parse_signer(item, v3) for item in _sequence(signers_raw)]
        except (IndexError, ValueError, struct.error) as error:
            raise ApkRejected('Khối chữ ký APK không hợp lệ') from error
        if not signers:
            raise ApkRejected('APK không có người ký')
        checks, families = [], set()
        for signed_data, signatures, public_key_der, digests, certificates in signers:
            if not certificates:
                raise ApkRejected('APK không có chứng chỉ ký')
            try:
                public_key = serialization.load_der_public_key(public_key_der)
                certificate = x509.load_der_x509_certificate(certificates[0])
            except ValueError as error:
                raise ApkRejected('Chứng chỉ ký không đọc được') from error
            spki = serialization.Encoding.DER, serialization.PublicFormat.SubjectPublicKeyInfo
            if certificate.public_key().public_bytes(*spki) != public_key.public_bytes(*spki):
                raise ApkRejected('Khóa công khai không khớp chứng chỉ ký')
            verified = []
            for algorithm, signature in signatures:
                spec = SIGNATURE_ALGORITHMS.get(algorithm)
                if spec is None or not isinstance(public_key, spec[1]):
                    continue
                try:
                    spec[2](public_key, signature, signed_data)
                except InvalidSignature as error:
                    raise ApkRejected('Chữ ký APK không hợp lệ') from error
                if algorithm not in digests:
                    raise ApkRejected('Khối chữ ký APK không hợp lệ')
                verified.append((spec[0], digests[algorithm]))
                families.add(spec[0])
            if not verified:
                raise ApkRejected('Thuật toán chữ ký APK không được hỗ trợ')
            checks.append((verified, hashlib.sha256(certificates[0]).hexdigest()))
        computed = content_digests(stream, start, cd_offset, eocd_offset, eocd, sorted(families))
        for verified, _ in checks:
            for family, expected in verified:
                if computed[family] != expected:
                    raise ApkRejected('Nội dung APK không khớp chữ ký (tệp đã bị sửa)')
        return [certificate for _, certificate in checks]


# --- Whole-file inspection ---------------------------------------------------------------------

VERSION_NAME = re.compile(r'^\d{1,4}\.\d{1,4}\.\d{1,4}$')


def file_sha256(path):
    digest = hashlib.sha256()
    with open(path, 'rb') as stream:
        for chunk in iter(lambda: stream.read(CHUNK), b''):
            digest.update(chunk)
    return digest.hexdigest()


def inspect_apk(path, release_cert_sha256=DEFAULT_RELEASE_CERT_SHA256, published_version_code=None):
    """Return verified metadata or raise ApkRejected. `published_version_code` is the live landing code."""
    try:
        with zipfile.ZipFile(path) as archive:
            try:
                info = archive.getinfo('AndroidManifest.xml')
            except KeyError as error:
                raise ApkRejected('Thiếu AndroidManifest.xml') from error
            if info.file_size > MAX_MANIFEST_BYTES:
                raise ApkRejected('AndroidManifest.xml quá lớn')
            manifest = archive.read(info)
            names = archive.namelist()
    except (zipfile.BadZipFile, zipfile.LargeZipFile, OSError, NotImplementedError, EOFError) as error:
        raise ApkRejected('Tệp không phải APK hợp lệ') from error
    meta = parse_axml(manifest)
    if meta.get('package') != PACKAGE:
        raise ApkRejected(f'Sai mã gói (cần {PACKAGE})')
    code, name, min_sdk = meta.get('versionCode'), meta.get('versionName'), meta.get('minSdk')
    if not isinstance(code, int) or code < 1:
        raise ApkRejected('Không đọc được versionCode')
    if not isinstance(name, str) or not VERSION_NAME.match(name):
        raise ApkRejected('versionName phải có dạng x.y.z')
    if not isinstance(min_sdk, int) or not 24 <= min_sdk <= 36:
        raise ApkRejected('minSdk phải trong khoảng 24–36')
    abis = {item.split('/')[1] for item in names if item.startswith('lib/') and item.count('/') >= 2}
    # The landing advertises ARM64; release builds may still carry a few other-ABI helper libs.
    if 'arm64-v8a' not in abis:
        raise ApkRejected('APK phải có thư viện ARM64 (lib/arm64-v8a)')
    if published_version_code is not None and code <= published_version_code:
        raise ApkRejected(f'versionCode {code} phải lớn hơn bản đang phát hành ({published_version_code})')
    certificates = signer_certificates(path)
    pinned = release_cert_sha256.lower()
    if any(certificate != pinned for certificate in certificates):
        raise ApkRejected('APK không được ký bằng khóa phát hành PicKet')
    return {'packageName': PACKAGE, 'version': name, 'versionCode': code, 'minSdk': min_sdk, 'abi': 'arm64-v8a',
            'bytes': os.path.getsize(path), 'sha256': file_sha256(path), 'certSha256': pinned}


def release_filename(version, version_code, day, sha256):
    """picket-<version>-<code>-<YYYYMMDD>-<sha8>.apk (lowercase, [a-z0-9.-])."""
    name = f'picket-{version}-{version_code}-{day:%Y%m%d}-{sha256[:8]}.apk'
    if not re.fullmatch(r'picket-[0-9.]+-[0-9]+-[0-9]{8}-[a-f0-9]{8}\.apk', name) or '..' in name:
        raise ApkRejected('Tên tệp phát hành không hợp lệ')
    return name
