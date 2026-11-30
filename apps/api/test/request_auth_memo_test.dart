import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:picket_api/src/api_config.dart';
import 'package:picket_api/src/supabase_gateway.dart';
import 'package:test/test.dart';

void main() {
  late List<String> authCalls;

  SupabaseGateway gateway({int authStatus = 200}) => SupabaseGateway(
    ApiConfig(
      supabaseUrl: Uri.parse('https://project.supabase.co'),
      supabasePublishableKey: 'public-key',
    ),
    client: MockClient((request) async {
      expect(request.url.path, '/auth/v1/user');
      authCalls.add(request.headers['authorization']!);
      if (authStatus != 200) return http.Response('{}', authStatus);
      final token = request.headers['authorization']!.split(' ').last;
      return http.Response('{"id":"user-$token"}', 200);
    }),
  );

  setUp(() => authCalls = []);

  test('without a request memo every call verifies the token', () async {
    final g = gateway();
    expect(await g.authenticate('a'), 'user-a');
    expect(await g.authenticate('a'), 'user-a');
    expect(authCalls, ['Bearer a', 'Bearer a']);
    g.close();
  });

  test('within one request the same token is verified once, across '
      'gateways', () async {
    await withRequestAuthMemo(() async {
      final middleware = gateway();
      final handler = gateway();
      expect(await middleware.authenticate('a'), 'user-a');
      expect(await handler.authenticate('a'), 'user-a');
      middleware.close();
      handler.close();
    });
    expect(authCalls, ['Bearer a']);
  });

  test('a different token in the same request is verified again', () async {
    await withRequestAuthMemo(() async {
      final g = gateway();
      expect(await g.authenticate('a'), 'user-a');
      expect(await g.authenticate('b'), 'user-b');
      g.close();
    });
    expect(authCalls, ['Bearer a', 'Bearer b']);
  });

  test('the memo does not outlive its request', () async {
    final g = gateway();
    await withRequestAuthMemo(() => g.authenticate('a'));
    await withRequestAuthMemo(() => g.authenticate('a'));
    expect(authCalls, ['Bearer a', 'Bearer a']);
    g.close();
  });

  test('a rejected token is never memoized', () async {
    await withRequestAuthMemo(() async {
      final g = gateway(authStatus: 401);
      await expectLater(g.authenticate('a'), throwsA(isA<GatewayException>()));
      await expectLater(g.authenticate('a'), throwsA(isA<GatewayException>()));
      g.close();
    });
    expect(authCalls, ['Bearer a', 'Bearer a']);
  });

  test('closing a gateway on the shared client keeps it usable', () {
    final config = ApiConfig(
      supabaseUrl: Uri.parse('https://project.supabase.co'),
      supabasePublishableKey: 'public-key',
    );
    SupabaseGateway(config).close();
    // A second gateway must not receive an already-closed client.
    expect(() => SupabaseGateway(config).close(), returnsNormally);
  });
}
