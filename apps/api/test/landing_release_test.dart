import 'dart:convert';

import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:picket_api/src/api_config.dart';
import 'package:picket_api/src/landing_release_contract.dart';
import 'package:picket_api/src/supabase_gateway.dart';
import 'package:test/test.dart';

const _id = '11111111-2222-4333-8444-555555555555';

void main() {
  group('parseLandingReleaseCommand', () {
    test('create forwards only the declared size and notes', () {
      final command = parseLandingReleaseCommand({
        'action': 'create',
        'bytes': 63297701,
        'notes': 'Sửa lỗi đăng nhập',
      });
      expect(command.function, 'landing_release_create');
      expect(command.arguments, {
        'p_bytes': 63297701,
        'p_notes': 'Sửa lỗi đăng nhập',
      });
    });

    test('client-supplied hashes or versions are refused', () {
      for (final extra in ['sha256', 'versionCode', 'filename']) {
        expect(
          () => parseLandingReleaseCommand({
            'action': 'create',
            'bytes': 10,
            extra: 'x',
          }),
          throwsFormatException,
        );
      }
    });

    test('oversized or empty uploads are refused', () {
      for (final bytes in [0, landingApkMaxBytes + 1, '10']) {
        expect(
          () =>
              parseLandingReleaseCommand({'action': 'create', 'bytes': bytes}),
          throwsFormatException,
        );
      }
      expect(
        () => parseLandingReleaseCommand({
          'action': 'create',
          'bytes': 10,
          'notes': 'x' * 2001,
        }),
        throwsFormatException,
      );
    });

    test('submit, publish and rollback need a UUID', () {
      for (final action in ['submit', 'publish', 'rollback']) {
        final command = parseLandingReleaseCommand({
          'action': action,
          'id': _id,
        });
        expect(command.function, 'landing_release_$action');
        expect(command.arguments, {'p_id': _id});
        expect(
          () => parseLandingReleaseCommand({'action': action, 'id': '../x'}),
          throwsFormatException,
        );
      }
      expect(
        () => parseLandingReleaseCommand({'action': 'delete', 'id': _id}),
        throwsFormatException,
      );
    });
  });

  group('parts', () {
    test('part count stays under the 50 MB object cap', () {
      expect(landingApkPartBytes, lessThan(50 * 1000 * 1000));
      expect(landingPartCount(1), 1);
      expect(landingPartCount(landingApkPartBytes), 1);
      expect(landingPartCount(landingApkPartBytes + 1), 2);
      expect(landingPartCount(102907688), 3);
      expect(landingPartCount(landingApkMaxBytes), 4);
    });

    test('part names are deterministic and zero-padded', () {
      expect(
        landingPartPath('uploads/$_id.apk', 2),
        'uploads/$_id.apk.part002',
      );
    });

    test('database part count must match the declared size', () {
      final ok = {'partCount': 3, 'partBytes': landingApkPartBytes};
      expect(landingCreatedPartCount(ok, 102907688), 3);
      expect(
        () => landingCreatedPartCount(ok, 10),
        throwsFormatException,
      );
      expect(
        () => landingCreatedPartCount({'partCount': 3}, 102907688),
        throwsFormatException,
      );
    });

    test('signed part URL must point at that part', () {
      final base = Uri.parse('https://project.supabase.co');
      final part = landingPartPath('uploads/$_id.apk', 0);
      expect(
        landingSignedUploadUrl(base, part, {
          'url': '/object/upload/sign/landing-apk-uploads/$part?token=a',
        }),
        endsWith('$part?token=a'),
      );
      expect(
        () => landingSignedUploadUrl(base, part, {
          'url':
              '/object/upload/sign/landing-apk-uploads/uploads/$_id.apk'
              '.part001?token=a',
        }),
        throwsFormatException,
      );
    });
  });

  test('signed URL must point at the pending object', () {
    final base = Uri.parse('https://project.supabase.co');
    const path = 'uploads/$_id.apk';
    expect(
      landingSignedUploadUrl(base, path, {
        'url': '/object/upload/sign/landing-apk-uploads/$path?token=abc',
      }),
      'https://project.supabase.co/storage/v1/object/upload/sign/'
      'landing-apk-uploads/$path?token=abc',
    );
    expect(
      () => landingSignedUploadUrl(base, path, {
        'url': '/object/upload/sign/picket-media/$path?token=abc',
      }),
      throwsFormatException,
    );
    expect(
      () => landingUploadPath({'storagePath': '../secret.apk'}),
      throwsFormatException,
    );
  });

  test('gateway signs the upload with the caller token', () async {
    const path = 'uploads/$_id.apk';
    final gateway = SupabaseGateway(
      ApiConfig(
        supabaseUrl: Uri.parse('https://project.supabase.co'),
        supabasePublishableKey: 'public-key',
      ),
      client: MockClient((request) async {
        expect(request.headers['authorization'], 'Bearer caller-token');
        expect(
          request.url.path,
          '/storage/v1/object/upload/sign/landing-apk-uploads/$path',
        );
        expect(request.headers['x-upsert'], 'false');
        return http.Response(
          jsonEncode({
            'url': '/object/upload/sign/landing-apk-uploads/$path?token=t',
          }),
          200,
        );
      }),
    );
    expect(
      await gateway.signLandingUpload('caller-token', path),
      endsWith(
        '/storage/v1/object/upload/sign/landing-apk-uploads/$path'
        '?token=t',
      ),
    );
    gateway.close();
  });

  test('landing release RPCs are allowed through the admin gateway', () async {
    final gateway = SupabaseGateway(
      ApiConfig(
        supabaseUrl: Uri.parse('https://project.supabase.co'),
        supabasePublishableKey: 'public-key',
      ),
      client: MockClient((request) async {
        if (request.url.path == '/auth/v1/user') {
          return http.Response('{"id":"$_id"}', 200);
        }
        expect(request.url.path, '/rest/v1/rpc/landing_release_list');
        expect(jsonDecode(request.body), {'p_page': 1, 'p_page_size': 5});
        return http.Response('{"rows":[],"total":0}', 200);
      }),
    );
    expect(
      await gateway.paymentRpc('token', 'landing_release_list', {
        'p_page': 1,
        'p_page_size': 5,
      }),
      {'rows': <Object?>[], 'total': 0},
    );
    gateway.close();
  });
}
