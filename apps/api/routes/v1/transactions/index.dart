import 'dart:io';

import 'package:dart_frog/dart_frog.dart';
import 'package:picket_api/src/authenticated_route.dart';
import 'package:picket_api/src/transaction_contract.dart';

/// Matches the PostgREST `max_rows` cap (1000), so one page is never cut short.
const maxTransactionPageSize = 1000;

/// Largest `ids` list one request may ask for.
const maxTransactionIds = 100;

final _uuid = RegExp(
  '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-'
  r'[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$',
);

/// Optional filters for `GET /v1/transactions`. Instants must carry a time
/// zone (`Z` or an offset) so a day boundary is never read in server time.
class TransactionListFilter {
  const TransactionListFilter({
    this.from,
    this.to,
    this.kind,
    this.walletId,
    this.categoryId,
    this.ids,
    this.count = false,
  });

  factory TransactionListFilter.parse(Map<String, String> query) {
    DateTime? instant(String name) {
      final value = query[name];
      if (value == null) return null;
      final parsed = DateTime.tryParse(value);
      if (parsed == null || !RegExp(r'(Z|[+-]\d{2}:\d{2})$').hasMatch(value)) {
        throw FormatException('$name must be an ISO-8601 instant.');
      }
      return parsed.toUtc();
    }

    String? id(String name) {
      final value = query[name];
      if (value != null && !_uuid.hasMatch(value)) {
        throw FormatException('$name must be a UUID.');
      }
      return value;
    }

    final kind = query['kind'];
    if (kind != null &&
        !{'expense', 'income', 'transfer', 'refund'}.contains(kind)) {
      throw const FormatException('Invalid transaction kind.');
    }
    List<String>? ids;
    final rawIds = query['ids'];
    if (rawIds != null) {
      ids = rawIds.split(',');
      if (ids.isEmpty ||
          ids.length > maxTransactionIds ||
          !ids.every(_uuid.hasMatch)) {
        throw const FormatException('ids must be 1-100 UUIDs.');
      }
    }
    final count = query['count'];
    if (count != null && count != 'exact') {
      throw const FormatException('count must be exact.');
    }
    final from = instant('from');
    final to = instant('to');
    if (from != null && to != null && to.isBefore(from)) {
      throw const FormatException('to must not be before from.');
    }
    return TransactionListFilter(
      from: from,
      to: to,
      kind: kind,
      walletId: id('wallet'),
      categoryId: id('category'),
      ids: ids,
      count: count == 'exact',
    );
  }

  final DateTime? from;
  final DateTime? to;
  final String? kind;
  final String? walletId;
  final String? categoryId;
  final List<String>? ids;
  final bool count;
}

Future<Response> onRequest(RequestContext context) => handleAuthenticated(
  context,
  methods: {HttpMethod.get, HttpMethod.post},
  action: (gateway, token, request) async {
    if (request.method == HttpMethod.get) {
      final requestedLimit = int.tryParse(
        request.uri.queryParameters['limit'] ?? '100',
      );
      if (requestedLimit == null ||
          requestedLimit < 1 ||
          requestedLimit > maxTransactionPageSize) {
        throw const FormatException('Limit must be between 1 and 1000.');
      }
      final offset = int.tryParse(request.uri.queryParameters['offset'] ?? '0');
      if (offset == null || offset < 0 || offset > 1000000) {
        throw const FormatException('Offset must be between 0 and 1000000.');
      }
      final filter = TransactionListFilter.parse(request.uri.queryParameters);
      final page = await gateway.queryTransactions(
        token,
        limit: requestedLimit,
        offset: offset,
        from: filter.from,
        to: filter.to,
        kind: filter.kind,
        walletId: filter.walletId,
        categoryId: filter.categoryId,
        ids: filter.ids,
        count: filter.count,
      );
      return Response.json(
        body: {
          'transactions': page.transactions
              .map((transaction) => transaction.toJson())
              .toList(),
          if (page.total != null) 'total': page.total,
        },
      );
    }
    final idempotencyKey = validateIdempotencyKey(
      request.headers['idempotency-key'],
    );
    final input = CreateTransactionRequest.fromJson(await request.json());
    final transaction = await gateway.createTransaction(
      token,
      input,
      idempotencyKey,
    );
    return Response.json(
      statusCode: HttpStatus.created,
      body: {'transaction': transaction.toJson()},
    );
  },
);
