import 'dart:convert';
import 'package:dart_frog/dart_frog.dart';
import 'package:http/http.dart' as http;
import 'package:picket_api/src/ai_provider_settings.dart';
import 'package:picket_api/src/authenticated_route.dart';

/// Gemini key and model for the AI workers. GET returns metadata only (last
/// four characters, model, history). POST rotates the key and/or changes the
/// model; a new key is checked with Google before it is stored in Vault.
/// Permission (ai.keys.manage), MFA, revision check and audit are enforced by
/// the database functions. The key is never logged or returned.
Future<Response> onRequest(RequestContext context) => handleAuthenticated(
  context,
  methods: {HttpMethod.get, HttpMethod.post},
  maxContentLength: 2048,
  action: (gateway, token, request) async {
    // Also the permission check before a submitted key is sent to Google.
    final current = await gateway.paymentRpc(
      token,
      'ai_provider_settings_get',
      {},
    );
    if (request.method == HttpMethod.get) {
      return Response.json(
        body: current,
        headers: {'cache-control': 'no-store'},
      );
    }
    final command = parseAiSettingsCommand(
      jsonDecode(await readLimitedBody(request, 2048)),
    );
    final key = command.key;
    if (key != null) {
      final client = http.Client();
      try {
        await verifyGeminiKey(client, key, command.model);
      } finally {
        client.close();
      }
    }
    final saved = await gateway.paymentRpc(
      token,
      'ai_provider_settings_save',
      command.rpcArguments,
    );
    return Response.json(body: saved, headers: {'cache-control': 'no-store'});
  },
);
