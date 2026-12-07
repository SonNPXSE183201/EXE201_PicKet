import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

import 'package:http/http.dart' as http;
import 'package:picket_api/src/supabase_gateway.dart';

/// Automatic Gemini receipt reading (`POST /v1/ocr/receipt`). The image is
/// read once and never stored; one scan is reserved against the user's
/// monthly allowance before Google is called and given back when the call
/// fails or the image is not a purchase document.

const receiptAiMimeTypes = {'image/jpeg', 'image/png', 'image/webp'};
const receiptAiMinImageBytes = 1000;
const receiptAiMaxImageBytes = 2500000;

/// Longest base64 text of [receiptAiMaxImageBytes] bytes.
const receiptAiMaxBase64Length = (receiptAiMaxImageBytes + 2) ~/ 3 * 4;

/// Base64 text plus the JSON envelope.
const receiptAiMaxBodyBytes = receiptAiMaxBase64Length + 4096;

const _invalidRequest = 'INVALID_OCR_REQUEST';

final _uuid = RegExp(
  '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-'
  r'[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$',
);
final _geminiModel = RegExp(r'^gemini-[a-z0-9.-]+$');

class ReceiptAiRequest {
  const ReceiptAiRequest({
    required this.idempotencyKey,
    required this.mimeType,
    required this.image,
  });

  /// Throws `FormatException('INVALID_OCR_REQUEST')` for anything but the
  /// three fields with a UUID key, an allowed image type and an image of
  /// 1 000..2 500 000 bytes whose signature matches the type.
  factory ReceiptAiRequest.parse(String body) {
    if (body.length > receiptAiMaxBodyBytes) {
      throw const FormatException(_invalidRequest);
    }
    Object? json;
    try {
      json = jsonDecode(body);
    } on FormatException {
      throw const FormatException(_invalidRequest);
    }
    return ReceiptAiRequest.fromJson(json);
  }

  factory ReceiptAiRequest.fromJson(Object? json) {
    if (json is! Map ||
        json.length != 3 ||
        !json.keys.every(
          {'idempotencyKey', 'mimeType', 'imageBase64'}.contains,
        )) {
      throw const FormatException(_invalidRequest);
    }
    final key = json['idempotencyKey'];
    final mime = json['mimeType'];
    final data = json['imageBase64'];
    if (key is! String ||
        !_uuid.hasMatch(key) ||
        mime is! String ||
        !receiptAiMimeTypes.contains(mime) ||
        data is! String ||
        data.length > receiptAiMaxBase64Length) {
      throw const FormatException(_invalidRequest);
    }
    Uint8List image;
    try {
      image = base64.decode(data);
    } on FormatException {
      throw const FormatException(_invalidRequest);
    }
    if (image.length < receiptAiMinImageBytes ||
        image.length > receiptAiMaxImageBytes ||
        !_matchesSignature(mime, image)) {
      throw const FormatException(_invalidRequest);
    }
    return ReceiptAiRequest(
      idempotencyKey: key.toLowerCase(),
      mimeType: mime,
      image: image,
    );
  }

  final String idempotencyKey;
  final String mimeType;
  final Uint8List image;
}

bool _matchesSignature(String mime, Uint8List bytes) {
  bool at(int offset, List<int> expected) {
    for (var i = 0; i < expected.length; i++) {
      if (bytes[offset + i] != expected[i]) return false;
    }
    return true;
  }

  return switch (mime) {
    'image/jpeg' => at(0, const [0xFF, 0xD8, 0xFF]),
    'image/png' => at(0, const [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A]),
    'image/webp' => at(0, ascii.encode('RIFF')) && at(8, ascii.encode('WEBP')),
    _ => false,
  };
}

// ---------------------------------------------------------------------------
// Model output: validated and normalised, never trusted.

class ReceiptAiItem {
  const ReceiptAiItem({
    required this.name,
    required this.quantity,
    required this.unitPrice,
    required this.lineTotal,
  });
  final String name;
  final num? quantity;
  final num? unitPrice;
  final num? lineTotal;

  Map<String, Object?> toJson() => {
    'name': name,
    'quantity': quantity,
    'unitPrice': unitPrice,
    'lineTotal': lineTotal,
  };
}

class ReceiptAiResult {
  const ReceiptAiResult({
    required this.documentType,
    required this.isPurchaseDocument,
    required this.merchant,
    required this.date,
    required this.currency,
    required this.items,
    required this.subtotal,
    required this.discount,
    required this.tax,
    required this.fee,
    required this.total,
    required this.unreadable,
  });

  final String documentType;
  final bool isPurchaseDocument;
  final String? merchant;
  final String? date;
  final String currency;
  final List<ReceiptAiItem> items;
  final num? subtotal;
  final num? discount;
  final num? tax;
  final num? fee;
  final num? total;
  final String? unreadable;

  /// A scan uses the allowance only when it found a purchase to record.
  bool get counts => isPurchaseDocument && (total != null || items.isNotEmpty);

  Map<String, Object?> toJson(String model) => {
    'documentType': documentType,
    'isPurchaseDocument': isPurchaseDocument,
    'merchant': merchant,
    'date': date,
    'currency': currency,
    'items': items.map((item) => item.toJson()).toList(),
    'subtotal': subtotal,
    'discount': discount,
    'tax': tax,
    'fee': fee,
    'total': total,
    'unreadable': unreadable,
    'model': model,
  };
}

class ReceiptAiInvalidResult implements Exception {
  const ReceiptAiInvalidResult();
  @override
  String toString() => 'Invalid receipt reading.';
}

const _documentTypes = {'receipt', 'vat_invoice', 'ecommerce_order', 'other'};
const _maxMoney = 9e12;
const _maxItems = 200;

/// Validates the model JSON. Missing amounts stay null: nothing is computed
/// or filled in, so the client can flag gaps for the user to check.
ReceiptAiResult normaliseReceiptAiResult(Object? json, {DateTime? now}) {
  if (json is! Map) throw const ReceiptAiInvalidResult();
  final type = json['documentType'];
  final purchase = json['isPurchaseDocument'];
  final rawItems = json['items'];
  if (type is! String ||
      !_documentTypes.contains(type) ||
      purchase is! bool ||
      (rawItems != null && rawItems is! List)) {
    throw const ReceiptAiInvalidResult();
  }
  final rawCurrency = json['currency'];
  final currency =
      rawCurrency is String && RegExp(r'^[A-Z]{3}$').hasMatch(rawCurrency)
      ? rawCurrency
      : 'VND';
  num? money(Object? value) => _money(value, currency);

  final items = <ReceiptAiItem>[];
  for (final row in (rawItems as List?) ?? const <Object?>[]) {
    if (items.length >= _maxItems) break;
    if (row is! Map) continue;
    final rawName = row['name'];
    final name = rawName is String ? _clip(rawName.trim(), 200) : '';
    if (name.isEmpty) continue;
    final unitPrice = money(row['unitPrice']);
    final lineTotal = money(row['lineTotal']);
    // Modifier rows such as "- Ít đường" carry no price of their own.
    if ((lineTotal == null || lineTotal == 0) &&
        (unitPrice == null || unitPrice == 0)) {
      continue;
    }
    items.add(
      ReceiptAiItem(
        name: name,
        quantity: _quantity(row['quantity']),
        unitPrice: unitPrice,
        lineTotal: lineTotal,
      ),
    );
  }

  final rawMerchant = json['merchant'];
  final merchant = rawMerchant is String ? rawMerchant.trim() : '';
  final rawUnreadable = json['unreadable'];
  final unreadable = rawUnreadable is String ? rawUnreadable.trim() : '';
  return ReceiptAiResult(
    documentType: type,
    isPurchaseDocument: purchase,
    merchant: merchant.isEmpty || merchant.runes.length > 160 ? null : merchant,
    date: _date(json['date'], now ?? DateTime.now()),
    currency: currency,
    items: items,
    subtotal: money(json['subtotal']),
    discount: money(json['discount']),
    tax: money(json['tax']),
    fee: money(json['fee']),
    total: money(json['total']),
    unreadable: unreadable.isEmpty ? null : _clip(unreadable, 300),
  );
}

String _clip(String value, int maxRunes) => value.runes.length <= maxRunes
    ? value
    : String.fromCharCodes(value.runes.take(maxRunes)).trimRight();

num? _money(Object? value, String currency) {
  if (value is! num || !value.isFinite || value < 0 || value > _maxMoney) {
    return null;
  }
  if (currency == 'VND') return value.round();
  final cents = (value * 100).round();
  return cents % 100 == 0 ? cents ~/ 100 : cents / 100;
}

num? _quantity(Object? value) {
  if (value is! num || !value.isFinite || value <= 0 || value > 100000) {
    return null;
  }
  return value == value.roundToDouble() ? value.round() : value;
}

String? _date(Object? value, DateTime now) {
  if (value is! String) return null;
  final match = RegExp(r'^(\d{4})-(\d{2})-(\d{2})$').firstMatch(value.trim());
  if (match == null) return null;
  final year = int.parse(match.group(1)!);
  final month = int.parse(match.group(2)!);
  final day = int.parse(match.group(3)!);
  final date = DateTime.utc(year, month, day);
  if (date.year != year || date.month != month || date.day != day) return null;
  // Receipts are Vietnamese: "today" is the Vietnam calendar day, plus one.
  final vietnam = now.toUtc().add(const Duration(hours: 7));
  final latest = DateTime.utc(vietnam.year, vietnam.month, vietnam.day + 1);
  if (date.isBefore(DateTime.utc(2000)) || date.isAfter(latest)) return null;
  return match.group(0);
}

// ---------------------------------------------------------------------------
// Gemini.

/// Prompt and schema from the 07/12/2026 benchmark
/// (`.artifacts/ocr-research-20261207/ocrgem.py`): 30/30 totals and 111/112
/// items on the 47-image corpus. Change them only with a new benchmark run.
const receiptAiPrompt = '''
You read Vietnamese purchase documents: paper receipts, supermarket bills, VAT/e-invoices (hoá đơn GTGT, hoá đơn bán hàng), and screenshots of e-commerce orders (Shopee, Lazada, Tiki, Grab, ShopeeFood).
Extract only what is printed. Never invent or compute values that are not printed.
- merchant: the seller/store name from the header (for e-invoices: "Đơn vị bán hàng"/"Tên người bán"; for Shopee: the shop name). Never the buyer, an address, phone, cashier or a product. null if not visible.
- date: purchase/invoice date as YYYY-MM-DD (dd/mm/yy means 20yy). null if not printed.
- items: every purchased product/service row, in order. name exactly as printed (keep brand numbers like 7UP). quantity, unitPrice, lineTotal as printed; use null for a value that is not printed (do not derive it). Free/promotional items only if a 0 price is printed. Never include phone numbers, addresses, invoice codes, cashier, table, totals, subtotal, VAT, shipping, discount, tendered cash or change as items.
- subtotal, discount, tax, fee (shipping/service): printed amounts or null. discount as a positive number.
- total: the final amount the customer pays for this document (Tổng thanh toán / Tổng cộng tiền thanh toán / Thành tiền cuối / Tổng số tiền thanh toán), after discounts, VAT and shipping. Never subtotal, cash tendered (Tiền khách đưa), change (Tiền thừa) or remaining balance (Còn lại phải thu, Còn nợ). null if unreadable.
- currency: ISO code as printed (VND unless another currency is clearly printed).
- All money as integers in the document currency without separators (12.000 -> 12000; 12.000,00 -> 12000).
- documentType: receipt | vat_invoice | ecommerce_order | other. isPurchaseDocument false if the image is not a purchase document.
- unreadable: short reason if parts are too blurry/cut, else null.''';

const _number = {
  'type': ['number', 'null'],
};
const _schemaProperties = <String, Object>{
  'isPurchaseDocument': {'type': 'boolean'},
  'documentType': {
    'type': 'string',
    'enum': ['receipt', 'vat_invoice', 'ecommerce_order', 'other'],
  },
  'merchant': {
    'type': ['string', 'null'],
  },
  'date': {
    'type': ['string', 'null'],
  },
  'currency': {'type': 'string'},
  'items': {
    'type': 'array',
    'items': {
      'type': 'object',
      'properties': {
        'name': {'type': 'string'},
        'quantity': _number,
        'unitPrice': _number,
        'lineTotal': _number,
      },
      'required': ['name', 'quantity', 'unitPrice', 'lineTotal'],
    },
  },
  'subtotal': _number,
  'discount': _number,
  'tax': _number,
  'fee': _number,
  'total': _number,
  'unreadable': {
    'type': ['string', 'null'],
  },
};
final receiptAiSchema = <String, Object>{
  'type': 'object',
  'properties': _schemaProperties,
  'required': _schemaProperties.keys.toList(),
};

/// A failed provider call. [code] is a short upper-case token stored with
/// the scan; it never carries upstream text, prompts or keys.
class ReceiptAiProviderException implements Exception {
  const ReceiptAiProviderException(this.code);
  final String code;
  @override
  String toString() => 'Receipt reading provider unavailable.';
}

class ReceiptAiReading {
  const ReceiptAiReading({
    required this.result,
    required this.inputTokens,
    required this.outputTokens,
  });
  final ReceiptAiResult result;
  final int? inputTokens;
  final int? outputTokens;
}

class GeminiReceiptReader {
  GeminiReceiptReader({
    required this.client,
    this.budget = const Duration(seconds: 15),
    this.retryDelay = const Duration(seconds: 1),
    this.minRetryBudget = const Duration(seconds: 6),
    DateTime Function()? now,
  }) : _now = now ?? DateTime.now;

  final http.Client client;
  final Duration budget;
  final Duration retryDelay;
  final Duration minRetryBudget;
  final DateTime Function() _now;

  static const _retryable = {429, 500, 503};
  static const _maxResponseBytes = 262144;

  Future<ReceiptAiReading> read({
    required String apiKey,
    required String model,
    required ReceiptAiRequest request,
  }) async {
    if (apiKey.isEmpty || !_geminiModel.hasMatch(model)) {
      throw const ReceiptAiProviderException('PROVIDER_NOT_CONFIGURED');
    }
    final watch = Stopwatch()..start();
    final body = jsonEncode({
      'contents': [
        {
          'parts': [
            {'text': receiptAiPrompt},
            {
              'inlineData': {
                'mimeType': request.mimeType,
                'data': base64.encode(request.image),
              },
            },
          ],
        },
      ],
      'generationConfig': {
        'temperature': 0,
        'maxOutputTokens': 4096,
        'responseMimeType': 'application/json',
        'responseJsonSchema': receiptAiSchema,
        'mediaResolution': 'MEDIA_RESOLUTION_HIGH',
        'thinkingConfig': {'thinkingLevel': 'minimal'},
      },
    });
    var retried = false;
    while (true) {
      final remaining = budget - watch.elapsed;
      if (remaining <= Duration.zero) {
        throw const ReceiptAiProviderException('PROVIDER_TIMEOUT');
      }
      http.Response response;
      try {
        response = await client
            .post(
              Uri.https(
                'generativelanguage.googleapis.com',
                '/v1beta/models/$model:generateContent',
              ),
              headers: {
                'Content-Type': 'application/json',
                'x-goog-api-key': apiKey,
              },
              body: body,
            )
            .timeout(remaining);
      } on TimeoutException {
        throw const ReceiptAiProviderException('PROVIDER_TIMEOUT');
      } on Object {
        // Transport errors may echo the URL or headers: keep them out.
        throw const ReceiptAiProviderException('PROVIDER_NETWORK');
      }
      if (response.statusCode == 200) {
        return _parse(response);
      }
      if (!retried &&
          _retryable.contains(response.statusCode) &&
          budget - watch.elapsed - retryDelay >= minRetryBudget) {
        retried = true;
        await Future<void>.delayed(retryDelay);
        continue;
      }
      final status = response.statusCode;
      throw ReceiptAiProviderException(
        status >= 100 && status <= 599
            ? 'PROVIDER_HTTP_$status'
            : 'PROVIDER_HTTP',
      );
    }
  }

  ReceiptAiReading _parse(http.Response response) {
    try {
      if (response.bodyBytes.length > _maxResponseBytes) {
        throw const ReceiptAiInvalidResult();
      }
      final decoded = jsonDecode(utf8.decode(response.bodyBytes));
      final candidate = ((decoded as Map)['candidates'] as List).first as Map;
      // A valid JSON fragment is not proof that generation completed.
      if (candidate['finishReason'] != 'STOP') {
        throw const ReceiptAiInvalidResult();
      }
      final parts = (candidate['content'] as Map)['parts'] as List;
      final text = parts
          .whereType<Map<dynamic, dynamic>>()
          .where((part) => part['thought'] != true && part['text'] is String)
          .map((part) => part['text'] as String)
          .join();
      final result = normaliseReceiptAiResult(jsonDecode(text), now: _now());
      final usage = decoded['usageMetadata'];
      int? count(Object? value) => value is int && value >= 0 ? value : null;
      final input = usage is Map ? count(usage['promptTokenCount']) : null;
      final candidates = usage is Map
          ? count(usage['candidatesTokenCount'])
          : null;
      final thoughts = usage is Map ? count(usage['thoughtsTokenCount']) : null;
      return ReceiptAiReading(
        result: result,
        inputTokens: input,
        outputTokens: candidates == null && thoughts == null
            ? null
            : (candidates ?? 0) + (thoughts ?? 0),
      );
    } on Object {
      throw const ReceiptAiProviderException('PROVIDER_INVALID_RESULT');
    }
  }
}

// ---------------------------------------------------------------------------
// Scan flow.

class ReceiptAiQuota {
  const ReceiptAiQuota({
    required this.limit,
    required this.used,
    required this.remaining,
  });

  factory ReceiptAiQuota.fromJson(Object? json) {
    final limit = json is Map ? json['limit'] : null;
    final used = json is Map ? json['used'] : null;
    final remaining = json is Map ? json['remaining'] : null;
    if (limit is! int ||
        used is! int ||
        remaining is! int ||
        limit < 0 ||
        used < 0 ||
        remaining < 0) {
      throw const FormatException('Invalid scan quota.');
    }
    return ReceiptAiQuota(limit: limit, used: used, remaining: remaining);
  }

  final int limit;
  final int used;
  final int remaining;

  Map<String, int> toJson() => {
    'limit': limit,
    'used': used,
    'remaining': remaining,
  };
}

class ReceiptAiReservation {
  const ReceiptAiReservation({
    required this.id,
    required this.status,
    required this.quota,
  });

  factory ReceiptAiReservation.fromJson(Object? json) {
    final id = json is Map ? json['id'] : null;
    final status = json is Map ? json['status'] : null;
    if (id is! String ||
        !_uuid.hasMatch(id) ||
        status is! String ||
        !{'reserved', 'succeeded'}.contains(status)) {
      throw const FormatException('Invalid scan reservation.');
    }
    return ReceiptAiReservation(
      id: id,
      status: status,
      quota: ReceiptAiQuota.fromJson(json),
    );
  }

  final String id;
  final String status;
  final ReceiptAiQuota quota;
}

class ReceiptAiFinish {
  const ReceiptAiFinish({required this.counted, required this.quota});

  factory ReceiptAiFinish.fromJson(Object? json) {
    final counted = json is Map ? json['counted'] : null;
    if (counted is! bool) throw const FormatException('Invalid scan result.');
    return ReceiptAiFinish(
      counted: counted,
      quota: ReceiptAiQuota.fromJson(json),
    );
  }

  final bool counted;
  final ReceiptAiQuota quota;
}

/// Database side of a scan. Reservation runs with the user's token; finishing
/// and reading the provider key run with server credentials.
abstract interface class ReceiptAiScanStore {
  Future<ReceiptAiReservation> reserve(String idempotencyKey);

  Future<ReceiptAiFinish> finish(
    String id, {
    required bool succeeded,
    required bool counts,
    String? model,
    int? inputTokens,
    int? outputTokens,
    String? errorCode,
  });

  /// `ai_provider_runtime('gemini')`: key null when none is stored.
  Future<({String? key, String model})> providerRuntime();
}

class GatewayReceiptAiScanStore implements ReceiptAiScanStore {
  GatewayReceiptAiScanStore(this.gateway, this.accessToken);
  final SupabaseGateway gateway;
  final String accessToken;

  @override
  Future<ReceiptAiReservation> reserve(String idempotencyKey) =>
      gateway.reserveReceiptAiScan(accessToken, idempotencyKey);

  @override
  Future<ReceiptAiFinish> finish(
    String id, {
    required bool succeeded,
    required bool counts,
    String? model,
    int? inputTokens,
    int? outputTokens,
    String? errorCode,
  }) => gateway.finishReceiptAiScan(
    id,
    succeeded: succeeded,
    counts: counts,
    model: model,
    inputTokens: inputTokens,
    outputTokens: outputTokens,
    errorCode: errorCode,
  );

  @override
  Future<({String? key, String model})> providerRuntime() =>
      gateway.receiptAiProviderRuntime();
}

class ReceiptAiResponse {
  const ReceiptAiResponse(this.statusCode, this.body);
  final int statusCode;
  final Map<String, Object?> body;
}

({String key, String model})? _cachedRuntime;
DateTime? _cachedRuntimeUntil;

/// Clears the in-memory provider key cache (tests, admin key rotation).
void clearReceiptAiRuntimeCache() {
  _cachedRuntime = null;
  _cachedRuntimeUntil = null;
}

class ReceiptAiOcrService {
  ReceiptAiOcrService({
    required this.store,
    required this.reader,
    Map<String, String>? environment,
    DateTime Function()? now,
  }) : _environment = environment ?? Platform.environment,
       _now = now ?? DateTime.now;

  final ReceiptAiScanStore store;
  final GeminiReceiptReader reader;
  final Map<String, String> _environment;
  final DateTime Function() _now;

  static const runtimeCacheTtl = Duration(seconds: 60);

  Future<ReceiptAiResponse> scan(ReceiptAiRequest request) async {
    // Plan and allowance errors surface as GatewayException from the store.
    final reservation = await store.reserve(request.idempotencyKey);
    if (reservation.status != 'reserved') {
      return const ReceiptAiResponse(HttpStatus.conflict, {
        'error': 'OCR_SCAN_FINISHED',
      });
    }
    final runtime = await _runtime();
    if (runtime == null) {
      final quota = await _finishFailed(reservation, 'PROVIDER_NOT_CONFIGURED');
      return ReceiptAiResponse(HttpStatus.serviceUnavailable, {
        'error': 'OCR_PROVIDER_NOT_CONFIGURED',
        'quota': quota.toJson(),
      });
    }
    ReceiptAiReading reading;
    try {
      reading = await reader.read(
        apiKey: runtime.key,
        model: runtime.model,
        request: request,
      );
    } on ReceiptAiProviderException catch (error) {
      final quota = await _finishFailed(reservation, error.code);
      return ReceiptAiResponse(HttpStatus.badGateway, {
        'error': 'OCR_PROVIDER_UNAVAILABLE',
        'quota': quota.toJson(),
      });
    }
    final counts = reading.result.counts;
    var counted = false;
    var quota = reservation.quota;
    try {
      final finished = await store.finish(
        reservation.id,
        succeeded: true,
        counts: counts,
        model: runtime.model,
        inputTokens: reading.inputTokens,
        outputTokens: reading.outputTokens,
      );
      counted = finished.counted;
      quota = finished.quota;
    } on Object {
      // The reading is paid for: return it. An unfinished reservation stops
      // counting after two minutes, so the user is not charged for it.
    }
    return ReceiptAiResponse(HttpStatus.ok, {
      'result': reading.result.toJson(runtime.model),
      'quota': quota.toJson(),
      'counted': counted,
    });
  }

  Future<ReceiptAiQuota> _finishFailed(
    ReceiptAiReservation reservation,
    String code,
  ) async {
    try {
      final finished = await store.finish(
        reservation.id,
        succeeded: false,
        counts: false,
        errorCode: code,
      );
      return finished.quota;
    } on Object {
      return reservation.quota;
    }
  }

  /// Key and model from the admin settings (cached 60 s), else
  /// GEMINI_API_KEY / GEMINI_MODEL from the environment.
  Future<({String key, String model})?> _runtime() async {
    final now = _now();
    final cached = _cachedRuntime;
    final until = _cachedRuntimeUntil;
    if (cached != null && until != null && now.isBefore(until)) return cached;
    String? storedModel;
    try {
      final stored = await store.providerRuntime();
      storedModel = _geminiModel.hasMatch(stored.model) ? stored.model : null;
      final key = stored.key;
      if (key != null && key.isNotEmpty && storedModel != null) {
        final value = (key: key, model: storedModel);
        _cachedRuntime = value;
        _cachedRuntimeUntil = now.add(runtimeCacheTtl);
        return value;
      }
    } on Object {
      // Settings unreachable: fall back to the environment below.
    }
    final envKey = _environment['GEMINI_API_KEY']?.trim() ?? '';
    final envModel = _environment['GEMINI_MODEL']?.trim() ?? '';
    final model = _geminiModel.hasMatch(envModel) ? envModel : storedModel;
    if (envKey.isEmpty || model == null) return null;
    return (key: envKey, model: model);
  }
}
