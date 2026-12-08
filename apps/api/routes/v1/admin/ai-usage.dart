import 'dart:convert';
import 'package:dart_frog/dart_frog.dart';
import 'package:http/http.dart' as http;
import 'package:picket_api/src/ai_provider_settings.dart';
import 'package:picket_api/src/ai_usage.dart';
import 'package:picket_api/src/authenticated_route.dart';

/// Gemini cost tab. GET `?days=7|30|90` returns the tokens PicKet recorded per
/// day and model, priced with Google's current list (estimate; Google's own
/// billing is the source of truth), and the month against the budget. POST
/// `{budgetUsd, revision, reason}` sets or clears the monthly budget;
/// `{spendCapVnd, revision, reason}` records Google's monthly spend cap.
/// Permission (ai.keys.manage), MFA for POST, revision check and audit are
/// enforced by the database functions.
Future<Response> onRequest(RequestContext context) => handleAuthenticated(
  context,
  methods: {HttpMethod.get, HttpMethod.post},
  maxContentLength: 1024,
  action: (gateway, token, request) async {
    if (request.method == HttpMethod.post) {
      final body = jsonDecode(await readLimitedBody(request, 1024));
      final cap = body is Map && body.containsKey('spendCapVnd');
      final saved = await gateway.paymentRpc(
        token,
        cap ? 'ai_spend_cap_save' : 'ai_budget_save',
        cap
            ? parseAiSpendCapCommand(body).rpcArguments
            : parseAiBudgetCommand(body).rpcArguments,
      );
      return Response.json(body: saved, headers: {'cache-control': 'no-store'});
    }
    final now = DateTime.now();
    final window = aiUsageWindow(request.uri.queryParameters, now);
    // Also the permission check before Google's price page is fetched.
    final raw = await gateway.paymentRpc(token, 'ai_usage_report', {
      'p_from': window.from,
      'p_to': window.to,
    });
    final client = http.Client();
    try {
      final prices = await fetchGeminiPricing(client);
      return Response.json(
        body: buildAiUsageReport(raw, prices, now, days: window.days),
        headers: {'cache-control': 'no-store'},
      );
    } finally {
      client.close();
    }
  },
);
