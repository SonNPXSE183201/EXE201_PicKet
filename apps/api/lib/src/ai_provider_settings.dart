import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:http/http.dart' as http;
import 'package:picket_api/src/supabase_gateway.dart';

/// Any Gemini model id; mirrors the check in ai_provider_settings_save.
/// The list admins pick from comes live from Google ([listGeminiModels]),
/// and every save generates a few tokens first ([verifyGeminiKey]), because
/// Google still lists some retired models (gemini-2.5-flash-lite answers 404).
final aiProviderModelPattern = RegExp(r'^gemini-[a-z0-9][a-z0-9.-]{2,60}$');

/// Model families that cannot answer a text prompt with text.
final _nonTextModel = RegExp(
  '(embedding|tts|image|audio|live|robotics|computer-use|aqa)',
);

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

/// History page arguments for ai_provider_settings_get
/// (`?historyPage=&pageSize=`).
Map<String, Object?> aiSettingsHistoryArguments(Map<String, String> query) => {
  'p_history_page': (int.tryParse(query['historyPage'] ?? '') ?? 0).clamp(
    0,
    100000,
  ),
  'p_page_size': (int.tryParse(query['pageSize'] ?? '') ?? 5).clamp(1, 50),
};

/// Validates the admin form. Omit `key` to change the model only.
AiSettingsCommand parseAiSettingsCommand(Object? input) {
  if (input is! Map ||
      input.keys.any(
        (k) => !{'model', 'key', 'revision', 'reason'}.contains(k),
      ) ||
      input['model'] is! String ||
      !aiProviderModelPattern.hasMatch(input['model'] as String) ||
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

/// Gemini models the key can call for text, as Google lists them now:
/// `[{id, displayName}]`, newest version first. Throws [GatewayException] 503
/// when Google cannot be reached or refuses the stored key.
Future<List<Map<String, String>>> listGeminiModels(
  http.Client client,
  String key,
) async {
  final models = <String, String>{};
  String? pageToken;
  for (var page = 0; page < 10; page++) {
    final http.Response response;
    try {
      response = await client
          .get(
            Uri.https('generativelanguage.googleapis.com', '/v1beta/models', {
              'pageSize': '1000',
              if (pageToken != null) 'pageToken': pageToken,
            }),
            headers: {'x-goog-api-key': key},
          )
          .timeout(const Duration(seconds: 10));
    } on Object {
      throw const GatewayException(
        HttpStatus.serviceUnavailable,
        'Gemini model list unavailable',
      );
    }
    if (response.statusCode != HttpStatus.ok) {
      throw const GatewayException(
        HttpStatus.serviceUnavailable,
        'Gemini model list unavailable',
      );
    }
    final body = jsonDecode(response.body);
    if (body is! Map) break;
    for (final model in (body['models'] as List?) ?? const []) {
      if (model is! Map) continue;
      final name = model['name'];
      final methods = model['supportedGenerationMethods'];
      if (name is! String || !name.startsWith('models/')) continue;
      final id = name.substring('models/'.length);
      if (!aiProviderModelPattern.hasMatch(id) ||
          _nonTextModel.hasMatch(id) ||
          methods is! List ||
          !methods.contains('generateContent')) {
        continue;
      }
      final display = model['displayName'];
      models[id] = display is String && display.isNotEmpty ? display : id;
    }
    final next = body['nextPageToken'];
    if (next is! String || next.isEmpty) break;
    pageToken = next;
  }
  final ids = models.keys.toList()..sort((a, b) => b.compareTo(a));
  return [
    for (final id in ids) {'id': id, 'displayName': models[id]!},
  ];
}

/// Asks Google to generate a few tokens with [key] and [model]. A metadata
/// read is not enough: Google lists retired models but refuses to run them.
/// Costs a fraction of a cent. Throws [GatewayException] 422 when Google
/// refuses the key or the model.
Future<void> verifyGeminiKey(
  http.Client client,
  String key,
  String model,
) async {
  final http.Response response;
  try {
    response = await client
        .post(
          Uri.https(
            'generativelanguage.googleapis.com',
            '/v1beta/models/$model:generateContent',
          ),
          headers: {'x-goog-api-key': key, 'content-type': 'application/json'},
          body: jsonEncode({
            'contents': [
              {
                'parts': [
                  {'text': 'Reply with OK.'},
                ],
              },
            ],
            'generationConfig': {
              'maxOutputTokens': 16,
              'thinkingConfig': {'thinkingLevel': 'minimal'},
            },
          }),
        )
        .timeout(const Duration(seconds: 20));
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
