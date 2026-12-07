import 'dart:convert';

import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:picket_api/src/ai_provider_settings.dart';
import 'package:picket_api/src/api_config.dart';
import 'package:picket_api/src/supabase_gateway.dart';
import 'package:test/test.dart';

const _key = 'AIzaTestKeyValue0123456789abcdefWXYZ';

void main() {
  group('parseAiSettingsCommand', () {
    test('model-only change has no key', () {
      final command = parseAiSettingsCommand({
        'model': 'gemini-3.1-flash-lite',
        'revision': 3,
        'reason': '  Cheaper model  ',
      });
      expect(command.rpcArguments, {
        'p_model': 'gemini-3.1-flash-lite',
        'p_key': null,
        'p_revision': 3,
        'p_reason': 'Cheaper model',
      });
    });

    test('rotation forwards the key unchanged', () {
      final command = parseAiSettingsCommand({
        'model': 'gemini-3.5-flash-lite',
        'key': _key,
        'revision': 1,
        'reason': 'Rotate leaked key',
      });
      expect(command.key, _key);
    });

    test('newer Google keys with dots are accepted', () {
      final command = parseAiSettingsCommand({
        'model': 'gemini-3.1-flash-lite',
        'key': 'AQ.TestDottedKey0123456789abcdef_x-Y.Z9',
        'revision': 1,
        'reason': 'Dotted key format',
      });
      expect(command.key, 'AQ.TestDottedKey0123456789abcdef_x-Y.Z9');
    });

    test(
      'unknown fields, models, malformed keys and short reasons are refused',
      () {
        final base = {
          'model': 'gemini-3.5-flash-lite',
          'revision': 1,
          'reason': 'Rotate key',
        };
        for (final bad in <Map<String, Object?>>[
          {...base, 'provider': 'openai'},
          {...base, 'model': 'gemini-3.8-flash'},
          {...base, 'model': 'gemini-2.5-flash-lite'},
          {...base, 'key': 'short'},
          {...base, 'key': 'AIza key with spaces 0123456789abcdef'},
          {...base, 'key': 42},
          {...base, 'revision': '1'},
          {...base, 'reason': 'no'},
        ]) {
          expect(() => parseAiSettingsCommand(bad), throwsFormatException);
        }
      },
    );
  });

  group('verifyGeminiKey', () {
    Future<void> run(int status, {void Function(http.Request)? inspect}) =>
        verifyGeminiKey(
          MockClient((request) async {
            inspect?.call(request);
            return http.Response('{}', status);
          }),
          _key,
          'gemini-3.1-flash-lite',
        );

    test('generates a tiny reply with the key in a header', () async {
      await run(
        200,
        inspect: (request) {
          expect(request.method, 'POST');
          expect(
            request.url.toString(),
            'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-lite:generateContent',
          );
          expect(request.headers['x-goog-api-key'], _key);
          expect(request.url.query, isEmpty);
          final body = jsonDecode(request.body) as Map<String, dynamic>;
          final config = body['generationConfig'] as Map<String, dynamic>;
          expect(config['maxOutputTokens'], lessThanOrEqualTo(16));
        },
      );
    });

    test('rejected keys and unknown models are 422', () async {
      for (final status in [400, 401, 403, 404]) {
        await expectLater(
          run(status),
          throwsA(
            isA<GatewayException>().having((e) => e.statusCode, 'status', 422),
          ),
        );
      }
    });

    test('Google outages are 503, not a rejected key', () async {
      await expectLater(
        run(500),
        throwsA(
          isA<GatewayException>().having((e) => e.statusCode, 'status', 503),
        ),
      );
    });
  });

  test('the admin gateway allows the AI settings RPCs', () async {
    final called = <String>[];
    final gateway = SupabaseGateway(
      ApiConfig(
        supabaseUrl: Uri.parse('https://project.supabase.co'),
        supabasePublishableKey: 'public-key',
      ),
      client: MockClient((request) async {
        if (request.url.path == '/auth/v1/user') {
          return http.Response(
            '{"id":"11111111-2222-4333-8444-555555555555"}',
            200,
          );
        }
        called.add(request.url.path);
        return http.Response(jsonEncode({'ok': true}), 200);
      }),
    );
    await gateway.paymentRpc('token', 'ai_provider_settings_get', {});
    await gateway.paymentRpc(
      'token',
      'ai_provider_settings_save',
      parseAiSettingsCommand({
        'model': 'gemini-3.1-flash-lite',
        'revision': 1,
        'reason': 'Cheaper model',
      }).rpcArguments,
    );
    expect(called, [
      '/rest/v1/rpc/ai_provider_settings_get',
      '/rest/v1/rpc/ai_provider_settings_save',
    ]);
    gateway.close();
  });
}
