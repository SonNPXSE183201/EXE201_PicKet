import 'dart:convert';
import 'dart:typed_data';

import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:picket_api/src/api_config.dart';
import 'package:picket_api/src/receipt_ai_ocr.dart';
import 'package:picket_api/src/supabase_gateway.dart';
import 'package:test/test.dart';

const _key = '11111111-1111-4111-8111-111111111111';
const _scanId = '22222222-2222-4222-8222-222222222222';
const _secret = 'sb_secret_test_value_long_enough';
final _now = DateTime.utc(2026, 12, 7, 3);

Uint8List _jpeg([int length = 2000]) => Uint8List(length)
  ..[0] = 0xFF
  ..[1] = 0xD8
  ..[2] = 0xFF;

Map<String, Object?> _body({
  String key = _key,
  String mime = 'image/jpeg',
  Uint8List? image,
}) => {
  'idempotencyKey': key,
  'mimeType': mime,
  'imageBase64': base64.encode(image ?? _jpeg()),
};

Map<String, Object?> _modelJson({
  bool purchase = true,
  Object? total = 45000,
  List<Object?>? items,
  Object? currency = 'VND',
}) => {
  'isPurchaseDocument': purchase,
  'documentType': 'receipt',
  'merchant': 'Highlands Coffee',
  'date': '2026-12-06',
  'currency': currency,
  'items':
      items ??
      [
        {
          'name': 'Phin Sữa Đá',
          'quantity': 1,
          'unitPrice': 45000,
          'lineTotal': 45000,
        },
      ],
  'subtotal': null,
  'discount': null,
  'tax': null,
  'fee': null,
  'total': total,
  'unreadable': null,
};

http.Response _gemini(
  Object? modelJson, {
  String finishReason = 'STOP',
  Map<String, Object?>? usage,
}) => http.Response.bytes(
  utf8.encode(
    jsonEncode({
      'candidates': [
        {
          'finishReason': finishReason,
          'content': {
            'parts': [
              {'text': jsonEncode(modelJson)},
            ],
          },
        },
      ],
      'usageMetadata':
          usage ??
          {
            'promptTokenCount': 1200,
            'candidatesTokenCount': 150,
            'thoughtsTokenCount': 20,
          },
    }),
  ),
  200,
  headers: {'content-type': 'application/json'},
);

class _FakeStore implements ReceiptAiScanStore {
  _FakeStore({this.status = 'reserved', this.reserveError, this.runtimeKey});

  final String status;
  final GatewayException? reserveError;
  final String? runtimeKey;
  final finishes = <Map<String, Object?>>[];
  int runtimeCalls = 0;

  @override
  Future<ReceiptAiReservation> reserve(String idempotencyKey) async {
    if (reserveError != null) throw reserveError!;
    return ReceiptAiReservation.fromJson({
      'id': _scanId,
      'status': status,
      'tier': 'plus',
      'limit': 30,
      'used': 4,
      'remaining': 26,
    });
  }

  @override
  Future<ReceiptAiFinish> finish(
    String id, {
    required bool succeeded,
    required bool counts,
    String? model,
    int? inputTokens,
    int? outputTokens,
    String? errorCode,
  }) async {
    finishes.add({
      'id': id,
      'succeeded': succeeded,
      'counts': counts,
      'model': model,
      'inputTokens': inputTokens,
      'outputTokens': outputTokens,
      'errorCode': errorCode,
    });
    final counted = succeeded && counts;
    return ReceiptAiFinish.fromJson({
      'counted': counted,
      'limit': 30,
      'used': counted ? 4 : 3,
      'remaining': counted ? 26 : 27,
    });
  }

  @override
  Future<({String? key, String model})> providerRuntime() async {
    runtimeCalls++;
    return (key: runtimeKey ?? 'stored-test-key', model: 'gemini-test-lite');
  }
}

ReceiptAiOcrService _service(
  _FakeStore store,
  http.Client client, {
  Map<String, String> environment = const {},
  Duration budget = const Duration(seconds: 15),
}) => ReceiptAiOcrService(
  store: store,
  reader: GeminiReceiptReader(
    client: client,
    budget: budget,
    retryDelay: Duration.zero,
    now: () => _now,
  ),
  environment: environment,
  now: () => _now,
);

ReceiptAiRequest _request() => ReceiptAiRequest.fromJson(_body());

void main() {
  setUp(clearReceiptAiRuntimeCache);

  group('request validation', () {
    test('accepts the three fields with a matching image', () {
      final request = ReceiptAiRequest.parse(jsonEncode(_body()));
      expect(request.idempotencyKey, _key);
      expect(request.mimeType, 'image/jpeg');
      expect(request.image, hasLength(2000));
    });

    test('accepts png and webp signatures', () {
      final png = Uint8List(2000)
        ..setAll(0, [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]);
      final webp = Uint8List(2000)
        ..setAll(0, ascii.encode('RIFF'))
        ..setAll(8, ascii.encode('WEBP'));
      expect(
        ReceiptAiRequest.fromJson(
          _body(mime: 'image/png', image: png),
        ).mimeType,
        'image/png',
      );
      expect(
        ReceiptAiRequest.fromJson(
          _body(mime: 'image/webp', image: webp),
        ).mimeType,
        'image/webp',
      );
    });

    final invalid = <String, Object?>{
      'not json': null,
      'unknown key': {..._body(), 'storagePath': 'x'},
      'missing key': {..._body()}..remove('mimeType'),
      'bad uuid': _body(key: 'not-a-uuid'),
      'gif mime': _body(mime: 'image/gif'),
      'signature mismatch': _body(mime: 'image/png'),
      'too small': _body(image: _jpeg(999)),
      'too large': _body(image: _jpeg(receiptAiMaxImageBytes + 1)),
      'bad base64': {..._body(), 'imageBase64': '***'},
      'number image': {..._body(), 'imageBase64': 12},
    };
    for (final entry in invalid.entries) {
      test('rejects ${entry.key}', () {
        final text = entry.value == null ? '{oops' : jsonEncode(entry.value);
        expect(
          () => ReceiptAiRequest.parse(text),
          throwsA(
            isA<FormatException>().having(
              (e) => e.message,
              'message',
              'INVALID_OCR_REQUEST',
            ),
          ),
        );
      });
    }

    test('rejects an oversized body before decoding JSON', () {
      expect(
        () => ReceiptAiRequest.parse(' ' * (receiptAiMaxBodyBytes + 1)),
        throwsFormatException,
      );
    });
  });

  group('normalisation', () {
    ReceiptAiResult normalise(Map<String, Object?> json) =>
        normaliseReceiptAiResult(json, now: _now);

    test('keeps a clean reading as printed', () {
      final result = normalise(_modelJson());
      expect(result.merchant, 'Highlands Coffee');
      expect(result.date, '2026-12-06');
      expect(result.total, 45000);
      expect(result.items.single.name, 'Phin Sữa Đá');
    });

    test('keeps shipping and the voucher separate on a Shopee order', () {
      final printed = {
        ..._modelJson(
          items: [
            {
              'name': 'Bộ ly 2 chiếc',
              'quantity': 2,
              'unitPrice': 40000,
              'lineTotal': 80000,
            },
          ],
        ),
        'documentType': 'ecommerce_order',
        'merchant': 'Gốm Mộc Official Store',
        'subtotal': 80000,
        'discount': 12000,
        'fee': 18000,
        'total': 86000,
      };
      final result = normalise(printed);
      expect(result.toJson('gemini-test-lite'), {
        ...printed,
        'model': 'gemini-test-lite',
      });
      expect(result.counts, isTrue);
    });

    test('keeps printed VAT and does not invent a missing invoice total', () {
      final printed = {
        ..._modelJson(
          items: [
            {
              'name': 'Dịch vụ bảo trì',
              'quantity': 2,
              'unitPrice': 150000,
              'lineTotal': 300000,
            },
          ],
        ),
        'documentType': 'vat_invoice',
        'merchant': 'Công ty TNHH An Bình',
        'subtotal': 300000,
        'tax': 24000,
        'total': 324000,
      };
      expect(normalise(printed).toJson('gemini-test-lite'), {
        ...printed,
        'model': 'gemini-test-lite',
      });
      expect(normalise({...printed, 'total': null}).total, isNull);
    });

    test('drops impossible, ancient and future dates', () {
      for (final date in [
        '2026-02-30',
        '1999-12-31',
        '2026-12-09',
        '06/12/2026',
        '2026-13-01',
      ]) {
        expect(normalise({..._modelJson(), 'date': date}).date, isNull);
      }
      // Today in Vietnam plus one day is still accepted.
      expect(
        normalise({..._modelJson(), 'date': '2026-12-08'}).date,
        '2026-12-08',
      );
    });

    test('nulls negative, NaN, huge or non-numeric money', () {
      final result = normalise({
        ..._modelJson(),
        'subtotal': -1,
        'discount': double.nan,
        'tax': 1e13,
        'fee': '5000',
        'total': 45000.4,
      });
      expect(result.subtotal, isNull);
      expect(result.discount, isNull);
      expect(result.tax, isNull);
      expect(result.fee, isNull);
      expect(result.total, 45000);
    });

    test('drops modifier and nameless rows but never fills values', () {
      final result = normalise(
        _modelJson(
          total: null,
          items: [
            {
              'name': 'Trà sữa',
              'quantity': 2,
              'unitPrice': null,
              'lineTotal': 60000,
            },
            {
              'name': '- Ít đường',
              'quantity': 1,
              'unitPrice': 0,
              'lineTotal': null,
            },
            {
              'name': '   ',
              'quantity': 1,
              'unitPrice': 1000,
              'lineTotal': 1000,
            },
            {
              'name': 'Bánh',
              'quantity': -1,
              'unitPrice': 15000,
              'lineTotal': null,
            },
            'not a row',
          ],
        ),
      );
      expect(result.items.map((item) => item.name), ['Trà sữa', 'Bánh']);
      expect(result.items.first.unitPrice, isNull);
      expect(result.items.last.lineTotal, isNull);
      expect(result.items.last.quantity, isNull);
      expect(result.total, isNull);
    });

    test('clips long strings and caps the item count', () {
      final result = normalise({
        ..._modelJson(
          items: List.generate(
            250,
            (i) => {
              'name': 'X' * 300,
              'quantity': 1,
              'unitPrice': 1,
              'lineTotal': 1,
            },
          ),
        ),
        'merchant': 'M' * 161,
        'unreadable': 'U' * 400,
      });
      expect(result.merchant, isNull);
      expect(result.unreadable, hasLength(300));
      expect(result.items, hasLength(200));
      expect(result.items.first.name, hasLength(200));
    });

    test('keeps a foreign currency and its decimals; bad codes become VND', () {
      final usd = normalise({..._modelJson(currency: 'USD'), 'total': 12.345});
      expect(usd.currency, 'USD');
      expect(usd.total, 12.35);
      expect(normalise(_modelJson(currency: 'usd')).currency, 'VND');
      expect(normalise(_modelJson(currency: null)).currency, 'VND');
    });

    test('rejects a reading without the required shape', () {
      for (final json in [
        <String, Object?>{..._modelJson(), 'isPurchaseDocument': 'yes'},
        <String, Object?>{..._modelJson(), 'documentType': 'menu'},
        <String, Object?>{..._modelJson(), 'items': 'none'},
      ]) {
        expect(
          () => normalise(json),
          throwsA(isA<ReceiptAiInvalidResult>()),
        );
      }
      expect(
        () => normaliseReceiptAiResult(const [1], now: _now),
        throwsA(isA<ReceiptAiInvalidResult>()),
      );
    });

    test('counts only purchase documents with a total or an item', () {
      expect(normalise(_modelJson()).counts, isTrue);
      expect(normalise(_modelJson(total: null)).counts, isTrue);
      expect(normalise(_modelJson(items: const [])).counts, isTrue);
      expect(
        normalise(_modelJson(total: null, items: const [])).counts,
        isFalse,
      );
      expect(normalise(_modelJson(purchase: false)).counts, isFalse);
    });
  });

  group('scan flow', () {
    test('reads, counts and finishes with token usage', () async {
      final store = _FakeStore();
      late http.Request sent;
      final response = await _service(
        store,
        MockClient((request) async {
          sent = request;
          return _gemini(_modelJson());
        }),
      ).scan(_request());

      expect(response.statusCode, 200);
      expect(response.body['counted'], isTrue);
      expect(response.body['quota'], {'limit': 30, 'used': 4, 'remaining': 26});
      final result = response.body['result']! as Map<String, Object?>;
      expect(result['model'], 'gemini-test-lite');
      expect(result['total'], 45000);
      expect(store.finishes.single, {
        'id': _scanId,
        'succeeded': true,
        'counts': true,
        'model': 'gemini-test-lite',
        'inputTokens': 1200,
        'outputTokens': 170,
        'errorCode': null,
      });

      expect(
        sent.url.toString(),
        contains('/v1beta/models/gemini-test-lite:generateContent'),
      );
      expect(sent.headers['x-goog-api-key'], 'stored-test-key');
      final body = jsonDecode(sent.body) as Map<String, Object?>;
      final contents = body['contents']! as List<Object?>;
      final content = contents.single! as Map<String, Object?>;
      final parts = (content['parts']! as List<Object?>)
          .cast<Map<String, Object?>>();
      expect(parts.first['text'], receiptAiPrompt);
      expect(parts.last['inlineData'], containsPair('mimeType', 'image/jpeg'));
      expect(body['generationConfig'], {
        'temperature': 0,
        'maxOutputTokens': 4096,
        'responseMimeType': 'application/json',
        'responseJsonSchema': receiptAiSchema,
        'mediaResolution': 'MEDIA_RESOLUTION_HIGH',
        'thinkingConfig': {'thinkingLevel': 'minimal'},
      });
    });

    test('a non-receipt succeeds without using the allowance', () async {
      final store = _FakeStore();
      final response = await _service(
        store,
        MockClient((_) async => _gemini(_modelJson(purchase: false))),
      ).scan(_request());
      expect(response.statusCode, 200);
      expect(response.body['counted'], isFalse);
      expect(store.finishes.single['counts'], isFalse);
      expect(store.finishes.single['succeeded'], isTrue);
    });

    test(
      'provider failure gives the scan back and hides upstream text',
      () async {
        final store = _FakeStore();
        final response = await _service(
          store,
          MockClient(
            (_) async =>
                http.Response('{"error":"leaked upstream detail"}', 400),
          ),
        ).scan(_request());
        expect(response.statusCode, 502);
        expect(response.body, {
          'error': 'OCR_PROVIDER_UNAVAILABLE',
          'quota': {'limit': 30, 'used': 3, 'remaining': 27},
        });
        expect(jsonEncode(response.body), isNot(contains('leaked')));
        expect(jsonEncode(response.body), isNot(contains('stored-test-key')));
        expect(store.finishes.single, containsPair('succeeded', false));
        expect(store.finishes.single, containsPair('counts', false));
        expect(
          store.finishes.single,
          containsPair('errorCode', 'PROVIDER_HTTP_400'),
        );
      },
    );

    test('unparseable, truncated or network failures map to codes', () async {
      final cases = <String, Future<http.Response> Function(http.Request)>{
        'PROVIDER_INVALID_RESULT': (_) async => http.Response('not json', 200),
        'PROVIDER_INVALID_RESULT ': (_) async =>
            _gemini(_modelJson(), finishReason: 'MAX_TOKENS'),
        'PROVIDER_NETWORK': (_) async =>
            throw http.ClientException('socket closed'),
      };
      for (final entry in cases.entries) {
        final store = _FakeStore();
        final response = await _service(
          store,
          MockClient(entry.value),
        ).scan(_request());
        expect(response.statusCode, 502);
        expect(store.finishes.single['errorCode'], entry.key.trim());
      }
    });

    test('times out within the budget', () async {
      final store = _FakeStore();
      final response = await _service(
        store,
        MockClient((_) async {
          await Future<void>.delayed(const Duration(milliseconds: 200));
          return _gemini(_modelJson());
        }),
        budget: const Duration(milliseconds: 50),
      ).scan(_request());
      expect(response.statusCode, 502);
      expect(store.finishes.single['errorCode'], 'PROVIDER_TIMEOUT');
    });

    for (final status in [429, 500, 503]) {
      test('retries once on $status', () async {
        var calls = 0;
        final response = await _service(
          _FakeStore(),
          MockClient((_) async {
            calls++;
            return calls == 1
                ? http.Response('', status)
                : _gemini(_modelJson());
          }),
        ).scan(_request());
        expect(calls, 2);
        expect(response.statusCode, 200);
      });
    }

    test('retries at most once', () async {
      var calls = 0;
      final store = _FakeStore();
      final response = await _service(
        store,
        MockClient((_) async {
          calls++;
          return http.Response('', 503);
        }),
      ).scan(_request());
      expect(calls, 2);
      expect(response.statusCode, 502);
      expect(store.finishes.single['errorCode'], 'PROVIDER_HTTP_503');
    });

    test('does not retry other errors or when under 6 s remain', () async {
      var calls = 0;
      final client = MockClient((_) async {
        calls++;
        return http.Response('', calls == 1 ? 502 : 503);
      });
      await _service(_FakeStore(), client).scan(_request());
      expect(calls, 1);

      calls = 1; // next answer is 503, which is retryable
      await _service(
        _FakeStore(),
        client,
        budget: const Duration(seconds: 5),
      ).scan(_request());
      expect(calls, 2);
    });

    test('a completed scan cannot start a second provider call', () async {
      final store = _FakeStore(status: 'succeeded');
      final response = await _service(
        store,
        MockClient((_) => fail('Duplicate call to Gemini')),
      ).scan(_request());
      expect(response.statusCode, 409);
      expect(response.body['error'], 'OCR_SCAN_FINISHED');
    });

    test('reserve refusals propagate before Google is called', () async {
      var calls = 0;
      final store = _FakeStore(
        reserveError: const GatewayException(429, 'OCR_QUOTA_EXCEEDED'),
      );
      await expectLater(
        _service(
          store,
          MockClient((_) async {
            calls++;
            return _gemini(_modelJson());
          }),
        ).scan(_request()),
        throwsA(isA<GatewayException>()),
      );
      expect(calls, 0);
      expect(store.finishes, isEmpty);
    });

    test('caches the stored key for 60 s', () async {
      final store = _FakeStore();
      final client = MockClient((_) async => _gemini(_modelJson()));
      await _service(store, client).scan(_request());
      await _service(store, client).scan(_request());
      expect(store.runtimeCalls, 1);
    });

    test('falls back to the environment key, else 503', () async {
      final store = _FakeStore(runtimeKey: '');
      late http.Request sent;
      final client = MockClient((request) async {
        sent = request;
        return _gemini(_modelJson());
      });
      final response = await _service(
        store,
        client,
        environment: const {
          'GEMINI_API_KEY': 'env-test-key',
          'GEMINI_MODEL': 'gemini-env-model',
        },
      ).scan(_request());
      expect(response.statusCode, 200);
      expect(sent.headers['x-goog-api-key'], 'env-test-key');
      expect(sent.url.path, contains('gemini-env-model'));

      final missing = _FakeStore(runtimeKey: '');
      final unavailable = await _service(missing, client).scan(_request());
      expect(unavailable.statusCode, 503);
      expect(unavailable.body['error'], 'OCR_PROVIDER_NOT_CONFIGURED');
      expect(missing.finishes.single['errorCode'], 'PROVIDER_NOT_CONFIGURED');
    });
  });

  group('gateway', () {
    SupabaseGateway gateway(
      Future<http.Response> Function(http.Request) handler, {
      String secret = _secret,
    }) => SupabaseGateway(
      ApiConfig(
        supabaseUrl: Uri.parse('https://test.supabase.co'),
        supabasePublishableKey: 'sb_publishable_test',
      ),
      client: MockClient((request) async {
        if (request.url.path == '/auth/v1/user') {
          return http.Response('{"id":"ownerA"}', 200);
        }
        return handler(request);
      }),
      environment: {'SUPABASE_SECRET_KEY': secret},
    );

    test('reserve uses the user token and maps plan errors', () async {
      for (final entry in {
        'OCR_PLAN_REQUIRED': 403,
        'OCR_QUOTA_EXCEEDED': 429,
        'OCR_SCAN_FINISHED': 409,
      }.entries) {
        final subject = gateway((request) async {
          expect(request.url.path, '/rest/v1/rpc/reserve_receipt_ai_scan');
          expect(request.headers['authorization'], 'Bearer token');
          expect(jsonDecode(request.body), {'p_idempotency_key': _key});
          return http.Response(
            jsonEncode({'code': 'P0001', 'message': entry.key}),
            400,
          );
        });
        await expectLater(
          subject.reserveReceiptAiScan('token', _key),
          throwsA(
            isA<GatewayException>()
                .having((e) => e.statusCode, 'status', entry.value)
                .having((e) => e.message, 'message', entry.key),
          ),
        );
        subject.close();
      }
    });

    test('reserve returns the scan and quota', () async {
      final subject = gateway(
        (_) async => http.Response(
          jsonEncode({
            'id': _scanId,
            'status': 'reserved',
            'tier': 'pro',
            'limit': 100,
            'used': 1,
            'remaining': 99,
          }),
          200,
        ),
      );
      final reservation = await subject.reserveReceiptAiScan('token', _key);
      expect(reservation.id, _scanId);
      expect(reservation.quota.remaining, 99);
      subject.close();
    });

    test('finish and runtime use server credentials', () async {
      final subject = gateway((request) async {
        expect(request.headers['apikey'], _secret);
        expect(request.headers.containsKey('authorization'), isFalse);
        if (request.url.path == '/rest/v1/rpc/ai_provider_runtime') {
          expect(jsonDecode(request.body), {'p_provider': 'gemini'});
          return http.Response('{"key":null,"model":"gemini-test"}', 200);
        }
        expect(request.url.path, '/rest/v1/rpc/finish_receipt_ai_scan');
        expect(jsonDecode(request.body), {
          'p_id': _scanId,
          'p_succeeded': false,
          'p_counts': false,
          'p_model': null,
          'p_input_tokens': null,
          'p_output_tokens': null,
          'p_error_code': 'PROVIDER_TIMEOUT',
        });
        return http.Response(
          '{"id":"$_scanId","status":"failed","counted":false,'
          '"limit":30,"used":2,"remaining":28}',
          200,
        );
      });
      final runtime = await subject.receiptAiProviderRuntime();
      expect(runtime.key, isNull);
      expect(runtime.model, 'gemini-test');
      final finished = await subject.finishReceiptAiScan(
        _scanId,
        succeeded: false,
        counts: false,
        errorCode: 'PROVIDER_TIMEOUT',
      );
      expect(finished.counted, isFalse);
      expect(finished.quota.used, 2);
      subject.close();
    });

    test('service calls refuse a publishable key', () async {
      final subject = gateway(
        (_) async => http.Response('{}', 200),
        secret: 'sb_publishable_test',
      );
      await expectLater(
        subject.receiptAiProviderRuntime(),
        throwsA(isA<ApiConfigException>()),
      );
      subject.close();
    });
  });
}
