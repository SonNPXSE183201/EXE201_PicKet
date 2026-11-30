import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:picket_api/src/api_config.dart';
import 'package:picket_api/src/supabase_gateway.dart';
import 'package:test/test.dart';

void main() {
  setUp(clearVerifiedTokenCache);

  test('a rate-limited checkout reservation is reported as HTTP 429', () async {
    final gateway = SupabaseGateway(
      ApiConfig(
        supabaseUrl: Uri.parse('https://project.supabase.co'),
        supabasePublishableKey: 'public-key',
      ),
      client: MockClient((request) async {
        if (request.url.path == '/auth/v1/user') {
          return http.Response('{"id":"user-1"}', 200);
        }
        return http.Response(
          '{"code":"P0001","message":"PAYMENT_RATE_LIMITED"}',
          400,
        );
      }),
    );
    await expectLater(
      gateway.paymentRpc('token', 'payment_reserve', {'p_sku': 'x'}),
      throwsA(
        isA<GatewayException>().having((e) => e.statusCode, 'status', 429),
      ),
    );
  });
}
