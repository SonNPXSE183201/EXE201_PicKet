import 'dart:convert';

import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:picket_api/src/api_config.dart';
import 'package:picket_api/src/supabase_gateway.dart';
import 'package:test/test.dart';

String jwt(DateTime exp, {String sub = 'u'}) {
  String part(Object value) =>
      base64Url.encode(utf8.encode(jsonEncode(value))).replaceAll('=', '');
  return '${part({'alg': 'ES256'})}.'
      '${part({'sub': sub, 'exp': exp.millisecondsSinceEpoch ~/ 1000})}.sig';
}

void main() {
  late int authCalls;
  late int authStatus;

  SupabaseGateway gateway() => SupabaseGateway(
    ApiConfig(
      supabaseUrl: Uri.parse('https://project.supabase.co'),
      supabasePublishableKey: 'public-key',
    ),
    client: MockClient((request) async {
      authCalls++;
      if (authStatus != 200) return http.Response('{}', authStatus);
      return http.Response('{"id":"user-1"}', 200);
    }),
  );

  setUp(() {
    authCalls = 0;
    authStatus = 200;
    clearVerifiedTokenCache();
  });

  test('a verified token is reused across requests within the TTL', () async {
    final token = jwt(DateTime.now().add(const Duration(hours: 1)));
    expect(await gateway().authenticate(token), 'user-1');
    expect(await gateway().authenticate(token), 'user-1');
    expect(authCalls, 1);
  });

  test('a rejected token is never cached', () async {
    final token = jwt(DateTime.now().add(const Duration(hours: 1)));
    authStatus = 401;
    await expectLater(
      gateway().authenticate(token),
      throwsA(isA<GatewayException>()),
    );
    await expectLater(
      gateway().authenticate(token),
      throwsA(isA<GatewayException>()),
    );
    expect(authCalls, 2);
  });

  test('a token without exp, or already expired, is not cached', () async {
    expect(await gateway().authenticate('opaque'), 'user-1');
    expect(await gateway().authenticate('opaque'), 'user-1');
    final expired = jwt(DateTime.now().subtract(const Duration(seconds: 5)));
    expect(await gateway().authenticate(expired), 'user-1');
    expect(await gateway().authenticate(expired), 'user-1');
    expect(authCalls, 4);
  });

  test(
    'a token expiring before the TTL is cached only until its exp',
    () async {
      final token = jwt(DateTime.now().add(const Duration(seconds: 2)));
      await gateway().authenticate(token);
      await gateway().authenticate(token);
      expect(authCalls, 1);
      await Future<void>.delayed(const Duration(milliseconds: 2200));
      await gateway().authenticate(token);
      expect(authCalls, 2);
    },
  );

  test('jwtExpiry reads exp and rejects malformed tokens', () {
    final exp = DateTime.utc(2030, 6, 2);
    expect(jwtExpiry(jwt(exp)), exp);
    expect(jwtExpiry('a.b'), isNull);
    expect(jwtExpiry('a.!!!.c'), isNull);
    expect(verifiedTokenTtl, const Duration(seconds: 30));
  });
}
