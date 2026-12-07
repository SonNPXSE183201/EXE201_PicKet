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

/// Paid Standard-tier price per 1M tokens in USD, read from Google's pricing
/// page. [note] keeps the wording when the price is tiered or dated.
class GeminiPrice {
  const GeminiPrice(this.input, this.output, this.note);
  final double input;
  final double output;
  final String? note;

  Map<String, Object?> toJson() => {
    'inputPerMillion': input,
    'outputPerMillion': output,
    if (note != null) 'priceNote': note,
  };
}

const geminiPricingUrl = 'https://ai.google.dev/gemini-api/docs/pricing';
final _pricedModel = RegExp(r'\*\[`(gemini-[a-z0-9.-]+)`\]\(/docs/models/');
final _usd = RegExp(r'\$([0-9]+(?:\.[0-9]+)?)');
final _conditional = RegExp('(through|starting|prompts|until|after)');

String _unescape(String html) => html
    .replaceAll('&quot;', '"')
    .replaceAll('&#39;', "'")
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&amp;', '&');

String _clean(String cell) => cell
    .replaceAll(RegExp('{%[^%]*%}'), '')
    .replaceAll(r'\', '')
    .replaceAll(RegExp(r'\s+'), ' ')
    .trim();

/// The paid-tier cell of a price row (`* label * free * paid ---`).
({double amount, String text})? _paidCell(String section, String label) {
  final start = section.indexOf(label);
  if (start < 0) return null;
  final row = section
      .substring(start, (start + 500).clamp(0, section.length))
      .split('---')
      .first;
  final cells = row.split('* ');
  final paid = _clean(cells.last);
  final amount = _usd.firstMatch(paid);
  if (amount == null) return null;
  return (amount: double.parse(amount.group(1)!), text: paid);
}

/// Reads Google's pricing page source (markdoc in the HTML). Models without
/// both an input and an output price (embeddings) are left out.
Map<String, GeminiPrice> parseGeminiPricing(String page) {
  final text = _unescape(page);
  final heads = _pricedModel.allMatches(text).toList();
  final prices = <String, GeminiPrice>{};
  for (var i = 0; i < heads.length; i++) {
    final end = i + 1 < heads.length ? heads[i + 1].start : text.length;
    final standard = text
        .substring(heads[i].end, end)
        .split('{% tab title="Batch"')
        .first;
    final input = _paidCell(standard, 'Input price');
    final output = _paidCell(standard, 'Output price');
    if (input == null || output == null) continue;
    final notes = [
      if (_conditional.hasMatch(input.text)) 'Vào: ${input.text}',
      if (_conditional.hasMatch(output.text)) 'Ra: ${output.text}',
    ];
    prices.putIfAbsent(
      heads[i].group(1)!,
      () => GeminiPrice(
        input.amount,
        output.amount,
        notes.isEmpty ? null : notes.join(' · '),
      ),
    );
  }
  return prices;
}

/// Exact id, else the longest priced id the model id extends
/// (`gemini-3.5-flash-lite-preview-09-2026` → `gemini-3.5-flash-lite`).
GeminiPrice? priceForModel(Map<String, GeminiPrice> prices, String id) {
  final exact = prices[id];
  if (exact != null) return exact;
  String? best;
  for (final key in prices.keys) {
    if (id.startsWith('$key-') && (best == null || key.length > best.length)) {
      best = key;
    }
  }
  return best == null ? null : prices[best];
}

const _cacheFor = Duration(hours: 6);
Map<String, GeminiPrice> _pricing = const {};
DateTime? _pricingAt;

/// Google's current prices, cached for six hours; stale or empty on failure.
Future<Map<String, GeminiPrice>> fetchGeminiPricing(http.Client client) async {
  final at = _pricingAt;
  if (at != null && DateTime.now().difference(at) < _cacheFor) return _pricing;
  try {
    final response = await client
        .get(
          Uri.parse('$geminiPricingUrl?hl=en'),
          headers: {'user-agent': 'Mozilla/5.0 (PicKet admin)'},
        )
        .timeout(const Duration(seconds: 10));
    if (response.statusCode == HttpStatus.ok) {
      final parsed = parseGeminiPricing(response.body);
      if (parsed.isNotEmpty) {
        _pricing = parsed;
        _pricingAt = DateTime.now();
      }
    }
  } on Object {
    // Keep the last prices; the card links to Google's page either way.
  }
  return _pricing;
}

final _usable = <String, ({bool ok, DateTime at})>{};

/// Which of [ids] the key can really generate with (Google lists some retired
/// models). Each model costs a ~6 token call, cached for six hours per key.
Future<Set<String>> usableGeminiModels(
  http.Client client,
  String key,
  Iterable<String> ids,
) async {
  final now = DateTime.now();
  final results = await Future.wait(
    ids.map((id) async {
      final cacheKey = '${key.hashCode}:$id';
      final cached = _usable[cacheKey];
      if (cached != null && now.difference(cached.at) < _cacheFor) {
        return cached.ok ? id : null;
      }
      try {
        await verifyGeminiKey(client, key, id);
        _usable[cacheKey] = (ok: true, at: now);
        return id;
      } on GatewayException catch (error) {
        // 503 (outage, rate limit) is not cached: try again next time.
        if (error.statusCode == 422) _usable[cacheKey] = (ok: false, at: now);
        return null;
      }
    }),
  );
  return results.whereType<String>().toSet();
}

/// Models the key can call, each with its price when Google publishes one,
/// cheapest input price first (unpriced last).
List<Map<String, Object?>> availableModelsWithPrices(
  List<Map<String, String>> listed,
  Set<String> usable,
  Map<String, GeminiPrice> prices,
) {
  final rows = [
    for (final model in listed)
      if (usable.contains(model['id']))
        {...model, ...?priceForModel(prices, model['id']!)?.toJson()},
  ];
  double rank(Map<String, Object?> row) =>
      (row['inputPerMillion'] as double?) ?? double.infinity;
  rows.sort((a, b) {
    final byPrice = rank(a).compareTo(rank(b));
    return byPrice != 0
        ? byPrice
        : (a['id']! as String).compareTo(b['id']! as String);
  });
  return rows;
}
