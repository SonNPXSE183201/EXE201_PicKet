import 'dart:convert';
import 'package:dart_frog/dart_frog.dart';
import 'package:http/http.dart' as http;
import 'package:picket_api/src/admin_service.dart';
import 'package:picket_api/src/ai_provider_settings.dart';
import 'package:picket_api/src/api_config.dart';
import 'package:picket_api/src/authenticated_route.dart';
import 'package:picket_api/src/supabase_gateway.dart';

/// Gemini key and model for the AI workers. GET returns metadata only (last
/// four characters, model, paged history) plus the Gemini models the stored
/// key can call right now, with Google's current paid prices. POST rotates the key and/or changes the
/// model; every save first generates a few tokens with the key (new or stored)
/// and the model, so retired models and bad keys are refused before saving.
/// Permission (ai.keys.manage), MFA, revision check and audit are enforced by
/// the database functions. The key is never logged or returned.
Future<Response> onRequest(RequestContext context) => handleAuthenticated(
  context,
  methods: {HttpMethod.get, HttpMethod.post},
  maxContentLength: 2048,
  action: (gateway, token, request) async {
    // Also the permission check before the stored key is read or a submitted
    // key is sent to Google.
    final current = await gateway.paymentRpc(
      token,
      'ai_provider_settings_get',
      aiSettingsHistoryArguments(request.uri.queryParameters),
    );
    final client = http.Client();
    try {
      final admin = AdminService(gateway.config, client: client);
      if (request.method == HttpMethod.get) {
        Object models = const <Object>[];
        String? modelsError;
        try {
          final key = await admin.storedGeminiKey();
          if (key != null) {
            final listed = await listGeminiModels(client, key);
            final results = await Future.wait([
              usableGeminiModels(client, key, listed.map((m) => m['id']!)),
              fetchGeminiPricing(client),
            ]);
            models = availableModelsWithPrices(
              listed,
              results[0] as Set<String>,
              results[1] as Map<String, GeminiPrice>,
            );
          }
        } on GatewayException {
          modelsError = 'unavailable';
        } on ApiConfigException {
          modelsError = 'unavailable';
        }
        return Response.json(
          body: {
            ...current,
            'models': models,
            if (modelsError != null) 'modelsError': modelsError,
          },
          headers: {'cache-control': 'no-store'},
        );
      }
      final command = parseAiSettingsCommand(
        jsonDecode(await readLimitedBody(request, 2048)),
      );
      final key = command.key ?? await admin.storedGeminiKey();
      if (key == null) {
        throw const GatewayException(422, 'A Gemini key is required');
      }
      await verifyGeminiKey(client, key, command.model);
      final saved = await gateway.paymentRpc(
        token,
        'ai_provider_settings_save',
        command.rpcArguments,
      );
      return Response.json(
        body: saved,
        headers: {'cache-control': 'no-store'},
      );
    } finally {
      client.close();
    }
  },
);
