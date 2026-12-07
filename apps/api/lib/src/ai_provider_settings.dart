import 'dart:async';
import 'dart:io';

import 'package:http/http.dart' as http;
import 'package:picket_api/src/supabase_gateway.dart';

/// Models admins may pick; mirrors the check in ai_provider_settings_save.
const aiProviderModels = {
  'gemini-2.5-flash-lite',
  'gemini-3.1-flash-lite',
  'gemini-3.5-flash-lite',
};

final _keyPattern = RegExp(r'^[A-Za-z0-9._-]{30,200}$');

class AiSettingsCommand {
  const AiSettingsCommand(this.model, this.key, this.revision, this.reason);
  final String model;
  final String? key;
  final int revision;
  final String reason;

  Map<String, Object?> get rpcArguments => {
    'p_model': model,
    'p_key': key,
    'p_revision': revision,
    'p_reason': reason,
  };
}

/// Validates the admin form. Omit `key` to change the model only.
AiSettingsCommand parseAiSettingsCommand(Object? input) {
  if (input is! Map ||
      input.keys.any(
        (k) => !{'model', 'key', 'revision', 'reason'}.contains(k),
      ) ||
      input['model'] is! String ||
      !aiProviderModels.contains(input['model']) ||
      input['revision'] is! int ||
      input['reason'] is! String) {
    throw const FormatException('Invalid AI provider settings.');
  }
  final rawKey = input['key'];
  if (rawKey != null && (rawKey is! String || !_keyPattern.hasMatch(rawKey))) {
    throw const FormatException('Invalid AI provider settings.');
  }
  final reason = (input['reason'] as String).trim();
  if (reason.length < 5 || reason.length > 500) {
    throw const FormatException('Invalid AI provider settings.');
  }
  return AiSettingsCommand(
    input['model'] as String,
    rawKey as String?,
    input['revision'] as int,
    reason,
  );
}

/// Asks Google whether [key] may use [model] (a metadata read, not billed).
/// Throws [GatewayException] 422 when Google refuses the key or the model.
Future<void> verifyGeminiKey(
  http.Client client,
  String key,
  String model,
) async {
  final http.Response response;
  try {
    response = await client
        .get(
          Uri.https(
            'generativelanguage.googleapis.com',
            '/v1beta/models/$model',
          ),
          headers: {'x-goog-api-key': key},
        )
        .timeout(const Duration(seconds: 10));
  } on TimeoutException {
    throw const GatewayException(
      HttpStatus.serviceUnavailable,
      'Gemini check unavailable',
    );
  } on http.ClientException {
    throw const GatewayException(
      HttpStatus.serviceUnavailable,
      'Gemini check unavailable',
    );
  }
  if (response.statusCode == HttpStatus.ok) return;
  if (response.statusCode == HttpStatus.notFound) {
    throw const GatewayException(422, 'Gemini model unavailable for this key');
  }
  if ({400, 401, 403}.contains(response.statusCode)) {
    throw const GatewayException(422, 'Gemini rejected the key');
  }
  throw const GatewayException(
    HttpStatus.serviceUnavailable,
    'Gemini check unavailable',
  );
}
