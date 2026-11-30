import 'dart:convert';

import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:picket_api/src/api_config.dart';
import 'package:picket_api/src/supabase_gateway.dart';
import 'package:test/test.dart';

import '../routes/v1/transactions/index.dart' as route;

const wallet = '11111111-2222-3333-4444-555555555555';

void main() {
  setUp(clearVerifiedTokenCache);

  group('TransactionListFilter.parse', () {
    test('reads every filter', () {
      final filter = route.TransactionListFilter.parse({
        'from': '2026-11-01T00:00:00+07:00',
        'to': '2026-11-30T23:59:59.999+07:00',
        'kind': 'expense',
        'wallet': wallet,
        'category': wallet,
        'ids': '$wallet,$wallet',
        'count': 'exact',
      });
      expect(filter.from, DateTime.utc(2026, 10, 31, 17));
      expect(filter.kind, 'expense');
      expect(filter.walletId, wallet);
      expect(filter.ids, hasLength(2));
      expect(filter.count, isTrue);
    });

    test('rejects unsafe or ambiguous input', () {
      for (final query in <Map<String, String>>[
        {'from': '2026-11-01T00:00:00'}, // no zone: server time is ambiguous
        {'from': 'yesterday'},
        {'kind': 'gift'},
        {'wallet': 'x'},
        {'ids': List.filled(101, wallet).join(',')},
        {'ids': 'a,b'},
        {'count': 'planned'},
        {'from': '2026-11-02T00:00:00Z', 'to': '2026-11-01T00:00:00Z'},
      ]) {
        expect(
          () => route.TransactionListFilter.parse(query),
          throwsFormatException,
          reason: '$query',
        );
      }
    });
  });

  test(
    'filters reach PostgREST and the total comes from Content-Range',
    () async {
      late http.Request seen;
      final gateway = SupabaseGateway(
        ApiConfig(
          supabaseUrl: Uri.parse('https://project.supabase.co'),
          supabasePublishableKey: 'public-key',
        ),
        client: MockClient((request) async {
          if (request.url.path == '/auth/v1/user') {
            return http.Response('{"id":"user-1"}', 200);
          }
          seen = request;
          return http.Response(
            '[]',
            200,
            headers: {'content-range': '0-29/123'},
          );
        }),
      );
      final page = await gateway.queryTransactions(
        'token',
        limit: 30,
        from: DateTime.utc(2026, 10, 31, 17),
        to: DateTime.utc(2026, 11, 30, 17),
        kind: 'expense',
        walletId: wallet,
        count: true,
      );
      expect(page.total, 123);
      final query = seen.url.queryParameters;
      expect(
        query['and'],
        '(occurred_at.gte.2026-10-31T17:00:00.000Z,'
        'occurred_at.lte.2026-11-30T17:00:00.000Z)',
      );
      expect(query['kind'], 'eq.expense');
      expect(query['wallet_id'], 'eq.$wallet');
      expect(query['deleted_at'], 'is.null');
      expect(seen.headers['prefer'], 'count=exact');
    },
  );

  test('wallet balances come from the RPC as integers', () async {
    final gateway = SupabaseGateway(
      ApiConfig(
        supabaseUrl: Uri.parse('https://project.supabase.co'),
        supabasePublishableKey: 'public-key',
      ),
      client: MockClient((request) async {
        if (request.url.path == '/auth/v1/user') {
          return http.Response('{"id":"user-1"}', 200);
        }
        expect(request.url.path, '/rest/v1/rpc/finance_wallet_balances');
        return http.Response(
          jsonEncode([
            {'wallet_id': wallet, 'balance': 1250000},
          ]),
          200,
        );
      }),
    );
    expect(await gateway.walletBalances('token'), {wallet: 1250000});
  });

  test('contentRangeTotal', () {
    expect(contentRangeTotal('0-29/123'), 123);
    expect(contentRangeTotal('*/0'), 0);
    expect(contentRangeTotal('0-29/*'), isNull);
    expect(contentRangeTotal(null), isNull);
  });
}
