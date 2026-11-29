import 'dart:convert';

import 'package:dart_frog/dart_frog.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:mocktail/mocktail.dart';
import 'package:picket_api/src/api_config.dart';
import 'package:picket_api/src/shared_read_cache.dart';
import 'package:test/test.dart';

import '../routes/v1/releases/policy.dart' as route;

class _MockRequestContext extends Mock implements RequestContext {}

class _MockRequest extends Mock implements Request {}

ApiConfig _config() => ApiConfig(
  supabaseUrl: Uri.parse('https://project.supabase.co'),
  supabasePublishableKey: 'public-key',
);

void main() {
  late List<String> calls;
  late int status;
  late http.Client upstream;

  setUp(() {
    SharedReadCache.clearAll();
    calls = [];
    status = 200;
    upstream = MockClient((request) async {
      final body = jsonDecode(request.body) as Map<String, dynamic>;
      calls.add(body['p_channel'] as String);
      if (status != 200) return http.Response('{"message":"down"}', status);
      return http.Response(
        jsonEncode({
          'latestVersionCode': 42 + calls.length,
          'minSupportedVersionCode': 40,
        }),
        200,
      );
    });
  });
  tearDown(SharedReadCache.clearAll);

  Future<Response> get(String channel) {
    final request = _MockRequest();
    when(() => request.method).thenReturn(HttpMethod.get);
    when(() => request.uri).thenReturn(
      Uri.parse('http://localhost/v1/releases/policy?channel=$channel'),
    );
    final context = _MockRequestContext();
    when(() => context.request).thenReturn(request);
    return http.runWithClient(
      () => route.releasePolicyResponse(context, loadConfig: _config),
      () => upstream,
    );
  }

  Future<Map<String, dynamic>> json(Response response) async =>
      jsonDecode(await response.body()) as Map<String, dynamic>;

  test('second request within the TTL does not hit Supabase', () async {
    final first = await json(await get('play'));
    final second = await json(await get('play'));
    expect(calls, ['play']);
    expect(second, first);
    expect(first['latestVersionCode'], 43);
  });

  test('channels are cached separately', () async {
    await get('play');
    await get('apk');
    await get('apk');
    expect(calls, ['play', 'apk']);
  });

  test('admin release writes invalidate the cached policy', () async {
    await get('play');
    SharedReadCache.invalidateReleases();
    final fresh = await json(await get('play'));
    expect(calls, ['play', 'play']);
    expect(fresh['latestVersionCode'], 44);
  });

  test('upstream errors are not cached', () async {
    status = 500;
    expect((await get('apk')).statusCode, greaterThanOrEqualTo(500));
    status = 200;
    expect((await get('apk')).statusCode, 200);
    expect(calls, ['apk', 'apk']);
  });
}
