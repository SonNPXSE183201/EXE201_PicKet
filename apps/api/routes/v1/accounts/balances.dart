import 'package:dart_frog/dart_frog.dart';
import 'package:picket_api/src/authenticated_route.dart';

/// Current balance of each live wallet, computed in Postgres.
Future<Response> onRequest(RequestContext context) => handleAuthenticated(
  context,
  methods: {HttpMethod.get},
  action: (gateway, token, request) async => Response.json(
    body: {'balances': await gateway.walletBalances(token)},
  ),
);
