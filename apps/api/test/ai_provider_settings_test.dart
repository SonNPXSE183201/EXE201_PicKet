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
          {...base, 'model': 'gpt-4o'},
          {...base, 'model': 'gemini-3.5 flash'},
          {...base, 'model': 'models/gemini-3.5-flash-lite'},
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

  test('any Gemini model id is accepted; Google decides on save', () {
    final command = parseAiSettingsCommand({
      'model': 'gemini-4.0-flash-lite-preview-01-2027',
      'revision': 1,
      'reason': 'Newer model',
    });
    expect(command.model, 'gemini-4.0-flash-lite-preview-01-2027');
  });

  group('listGeminiModels', () {
    test('keeps text generation Gemini models, follows pages, sorts', () async {
      final seen = <String>[];
      final models = await listGeminiModels(
        MockClient((request) async {
          seen.add(request.url.toString());
          expect(request.headers['x-goog-api-key'], _key);
          if (request.url.queryParameters['pageToken'] == null) {
            return http.Response(
              jsonEncode({
                'models': [
                  {
                    'name': 'models/gemini-3.5-flash-lite',
                    'displayName': 'Gemini 3.5 Flash-Lite',
                    'supportedGenerationMethods': ['generateContent'],
                  },
                  {
                    'name': 'models/text-embedding-004',
                    'supportedGenerationMethods': ['embedContent'],
                  },
                  {
                    'name': 'models/gemini-3.5-flash-tts',
                    'displayName': 'TTS',
                    'supportedGenerationMethods': ['generateContent'],
                  },
                ],
                'nextPageToken': 'p2',
              }),
              200,
            );
          }
          return http.Response(
            jsonEncode({
              'models': [
                {
                  'name': 'models/gemini-3.1-flash-lite',
                  'displayName': 'Gemini 3.1 Flash-Lite',
                  'supportedGenerationMethods': [
                    'generateContent',
                    'countTokens',
                  ],
                },
                {
                  'name': 'models/gemini-embedding-001',
                  'supportedGenerationMethods': ['embedContent'],
                },
              ],
            }),
            200,
          );
        }),
        _key,
      );
      expect(seen, hasLength(2));
      expect(seen.first, contains('/v1beta/models?pageSize=1000'));
      expect(models.map((m) => m['id']), [
        'gemini-3.5-flash-lite',
        'gemini-3.1-flash-lite',
      ]);
      expect(models.first['displayName'], 'Gemini 3.5 Flash-Lite');
    });

    test('Google refusing the stored key is 503 for the list', () async {
      await expectLater(
        listGeminiModels(
          MockClient((_) async => http.Response('{}', 403)),
          _key,
        ),
        throwsA(
          isA<GatewayException>().having((e) => e.statusCode, 'status', 503),
        ),
      );
    });
  });

  group('parseGeminiPricing', () {
    const page = r'''
*[`gemini-3.5-flash-lite`](/docs/models/gemini-3.5-flash-lite)*
{% tabs %} {% tab title="Standard" %} {% table %}
* Feature
* Free Tier
* Paid Tier, per 1M tokens in USD
---
* Input price
* Free of charge
* $0.30 (text / image / video / audio)
---
* Output price (including thinking tokens)
* Free of charge
* $2.50
---
{% /table %} {% /tab %} {% tab title="Batch" %}
* Input price
* Free of charge
* $0.15
{% /tab %}
*[`gemini-3.8-flash`](/docs/models/gemini-3.8-flash)*
{% tab title="Standard" %}
* Input price
* Not available
* $0.75 through December 31, 2026.
  $1.50 starting January 1, 2027.
---
* Output price
* Not available
* $3.75 through December 31, 2026.
---
*[`gemini-embedding-001`](/docs/models/gemini-embedding-001)*
* Input price
* Free of charge
* $0.15
''';

    test('reads the paid Standard input and output price per 1M tokens', () {
      final prices = parseGeminiPricing(page);
      expect(prices['gemini-3.5-flash-lite']!.input, 0.30);
      expect(prices['gemini-3.5-flash-lite']!.output, 2.50);
      expect(prices['gemini-3.5-flash-lite']!.note, isNull);
      expect(prices['gemini-3.8-flash']!.input, 0.75);
      expect(prices['gemini-3.8-flash']!.note, contains('January 1, 2027'));
      expect(prices.containsKey('gemini-embedding-001'), isFalse);
    });

    test('a versioned model id uses the longest matching priced id', () {
      final prices = parseGeminiPricing(page);
      expect(
        priceForModel(prices, 'gemini-3.5-flash-lite-preview-09-2026')!.input,
        0.30,
      );
      expect(priceForModel(prices, 'gemini-9-ultra'), isNull);
    });
  });

  test('only usable models are offered, cheapest first, with prices', () {
    final rows = availableModelsWithPrices(
      [
        {'id': 'gemini-3.5-flash-lite', 'displayName': 'Gemini 3.5 Flash-Lite'},
        {'id': 'gemini-2.5-flash-lite', 'displayName': 'Gemini 2.5 Flash-Lite'},
        {'id': 'gemini-3.1-flash-lite', 'displayName': 'Gemini 3.1 Flash-Lite'},
        {'id': 'gemini-4-new', 'displayName': 'Gemini 4 New'},
      ],
      {'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-4-new'},
      {
        'gemini-3.5-flash-lite': const GeminiPrice(0.3, 2.5, null),
        'gemini-3.1-flash-lite': const GeminiPrice(0.25, 1.5, null),
        'gemini-2.5-flash-lite': const GeminiPrice(0.1, 0.4, null),
      },
    );
    expect(rows.map((r) => r['id']), [
      'gemini-3.1-flash-lite',
      'gemini-3.5-flash-lite',
      'gemini-4-new',
    ]);
    expect(rows.first['outputPerMillion'], 1.5);
    expect(rows.last.containsKey('inputPerMillion'), isFalse);
  });

  test('history page arguments are clamped like the verification card', () {
    expect(aiSettingsHistoryArguments({}), {
      'p_history_page': 0,
      'p_page_size': 5,
    });
    expect(
      aiSettingsHistoryArguments({'historyPage': '2', 'pageSize': '500'}),
      {'p_history_page': 2, 'p_page_size': 50},
    );
    expect(
      aiSettingsHistoryArguments({'historyPage': '-3', 'pageSize': 'x'}),
      {'p_history_page': 0, 'p_page_size': 5},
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
