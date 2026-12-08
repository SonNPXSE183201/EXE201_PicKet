import 'package:picket_api/src/ai_provider_settings.dart';

/// Vietnam (UTC+7, no daylight saving) calendar date of [instant].
DateTime vietnamDate(DateTime instant) {
  final local = instant.toUtc().add(const Duration(hours: 7));
  return DateTime.utc(local.year, local.month, local.day);
}

String isoDate(DateTime date) =>
    '${date.year.toString().padLeft(4, '0')}-'
    '${date.month.toString().padLeft(2, '0')}-'
    '${date.day.toString().padLeft(2, '0')}';

/// `?days=7|30|90` (default 30): the window ending today in Vietnam time.
({String from, String to, int days}) aiUsageWindow(
  Map<String, String> query,
  DateTime now,
) {
  final days = {'7': 7, '30': 30, '90': 90}[query['days']] ?? 30;
  final to = vietnamDate(now);
  final from = to.subtract(Duration(days: days - 1));
  return (from: isoDate(from), to: isoDate(to), days: days);
}

class AiBudgetCommand {
  const AiBudgetCommand(this.budgetUsd, this.revision, this.reason);
  final double? budgetUsd;
  final int revision;
  final String reason;

  Map<String, Object?> get rpcArguments => {
    'p_budget_usd': budgetUsd,
    'p_revision': revision,
    'p_reason': reason,
  };
}

/// `{budgetUsd: number|null, revision, reason}`; null turns the warning off.
AiBudgetCommand parseAiBudgetCommand(Object? input) {
  if (input is! Map ||
      input.keys.any((k) => !{'budgetUsd', 'revision', 'reason'}.contains(k)) ||
      input['revision'] is! int ||
      input['reason'] is! String) {
    throw const FormatException('Invalid AI budget.');
  }
  final raw = input['budgetUsd'];
  if (raw != null &&
      (raw is! num || raw.isNaN || (raw * 100).round() <= 0 || raw > 100000)) {
    throw const FormatException('Invalid AI budget.');
  }
  final reason = (input['reason'] as String).trim();
  if (reason.length < 5 || reason.length > 500) {
    throw const FormatException('Invalid AI budget.');
  }
  return AiBudgetCommand(
    (raw as num?)?.toDouble(),
    input['revision'] as int,
    reason,
  );
}

class AiSpendCapCommand {
  const AiSpendCapCommand(this.capVnd, this.revision, this.reason);
  final int? capVnd;
  final int revision;
  final String reason;

  Map<String, Object?> get rpcArguments => {
    'p_cap_vnd': capVnd,
    'p_revision': revision,
    'p_reason': reason,
  };
}

/// `{spendCapVnd: integer|null, revision, reason}`: the monthly spend cap set
/// on Google's side (AI Studio › Spend), entered by hand because Google has no
/// API for it. Null clears it.
AiSpendCapCommand parseAiSpendCapCommand(Object? input) {
  if (input is! Map ||
      input.keys.any(
        (k) => !{'spendCapVnd', 'revision', 'reason'}.contains(k),
      ) ||
      input['revision'] is! int ||
      input['reason'] is! String) {
    throw const FormatException('Invalid spend cap.');
  }
  final raw = input['spendCapVnd'];
  if (raw != null && (raw is! int || raw <= 0 || raw > 1000000000)) {
    throw const FormatException('Invalid spend cap.');
  }
  final reason = (input['reason'] as String).trim();
  if (reason.length < 5 || reason.length > 500) {
    throw const FormatException('Invalid spend cap.');
  }
  return AiSpendCapCommand(raw as int?, input['revision'] as int, reason);
}

int _int(Object? value) => value is num ? value.toInt() : 0;

double _round(double value) => (value * 1000000).roundToDouble() / 1000000;

/// Turns the ai_usage_report RPC result into the admin view: estimated USD per
/// day and per model from Google's current prices. Tokens of a model without a
/// published price count as tokens but not as cost (`unpricedModels`).
Map<String, Object?> buildAiUsageReport(
  Map<String, dynamic> raw,
  Map<String, GeminiPrice> prices,
  DateTime now, {
  required int days,
}) {
  final unpriced = <String>{};
  double? cost(String model, int input, int output) {
    final price = model.isEmpty ? null : priceForModel(prices, model);
    if (price == null) {
      if (input > 0 || output > 0) unpriced.add(model.isEmpty ? '—' : model);
      return null;
    }
    return input / 1000000 * price.input + output / 1000000 * price.output;
  }

  final from = DateTime.parse(raw['from'] as String);
  final to = DateTime.parse(raw['to'] as String);
  final daily = <String, Map<String, Object?>>{};
  for (var d = from; !d.isAfter(to); d = d.add(const Duration(days: 1))) {
    daily[isoDate(d)] = {
      'day': isoDate(d),
      'scans': 0,
      'failed': 0,
      'inputTokens': 0,
      'outputTokens': 0,
      'costUsd': 0.0,
      'learningRequests': 0,
      'requests': 0,
      'errors': 0,
    };
  }
  final models = <String, Map<String, Object?>>{};
  var scans = 0;
  var failed = 0;
  var input = 0;
  var output = 0;
  var learning = 0;
  var total = 0.0;
  var requests = 0;
  var errors = 0;
  var syncedRequests = 0;
  var scanCost = 0.0;
  // PicKet's receipt scans, then the rows synced from Google's usage page
  // (calls Google billed that never went through PicKet production).
  final rows = [
    for (final row
        in (raw['ocr'] as List? ?? const []).cast<Map<String, dynamic>>())
      (
        row: row,
        scans: _int(row['succeeded']),
        failed: _int(row['failed']),
        requests: _int(row['succeeded']) + _int(row['failed']),
      ),
    for (final row
        in (raw['external'] as List? ?? const []).cast<Map<String, dynamic>>())
      (
        row: row,
        scans: 0,
        failed: _int(row['failed']),
        requests: _int(row['requests']),
      ),
  ];
  for (final entry in rows) {
    final row = entry.row;
    final day = daily[row['day']];
    final model = (row['model'] as String?) ?? '';
    final s = entry.scans;
    final f = entry.failed;
    final r = entry.requests;
    final i = _int(row['inputTokens']);
    final o = _int(row['outputTokens']);
    final c = cost(model, i, o) ?? 0;
    scans += s;
    final picket = row.containsKey('succeeded');
    if (picket) {
      failed += f;
      scanCost += c;
    } else {
      syncedRequests += r;
    }
    requests += r;
    errors += f;
    input += i;
    output += o;
    total += c;
    if (day != null) {
      day['scans'] = (day['scans']! as int) + s;
      if (picket) {
        day['failed'] = (day['failed']! as int) + f;
      }
      day['requests'] = (day['requests']! as int) + r;
      day['errors'] = (day['errors']! as int) + f;
      day['inputTokens'] = (day['inputTokens']! as int) + i;
      day['outputTokens'] = (day['outputTokens']! as int) + o;
      day['costUsd'] = (day['costUsd']! as double) + c;
    }
    if (model.isEmpty) continue;
    final m = models.putIfAbsent(model, () {
      final price = priceForModel(prices, model);
      return {
        'model': model,
        'scans': 0,
        'requests': 0,
        'inputTokens': 0,
        'outputTokens': 0,
        'costUsd': 0.0,
        if (price != null) 'inputPerMillion': price.input,
        if (price != null) 'outputPerMillion': price.output,
      };
    });
    m['scans'] = (m['scans']! as int) + s;
    m['requests'] = (m['requests']! as int) + r;
    m['inputTokens'] = (m['inputTokens']! as int) + i;
    m['outputTokens'] = (m['outputTokens']! as int) + o;
    m['costUsd'] = (m['costUsd']! as double) + c;
  }
  for (final row
      in (raw['learning'] as List? ?? const []).cast<Map<String, dynamic>>()) {
    final r = _int(row['requests']);
    learning += r;
    requests += r;
    final day = daily[row['day']];
    if (day != null) {
      day['learningRequests'] = r;
      day['requests'] = (day['requests']! as int) + r;
    }
  }
  for (final day in daily.values) {
    day['costUsd'] = _round(day['costUsd']! as double);
  }
  for (final m in models.values) {
    m['costUsd'] = _round(m['costUsd']! as double);
  }

  var monthCost = 0.0;
  var monthScans = 0;
  var monthInput = 0;
  var monthOutput = 0;
  var monthRequests = _int(raw['monthLearning']);
  for (final row in [
    ...(raw['month'] as List? ?? const []).cast<Map<String, dynamic>>(),
    ...(raw['monthExternal'] as List? ?? const []).cast<Map<String, dynamic>>(),
  ]) {
    final i = _int(row['inputTokens']);
    final o = _int(row['outputTokens']);
    monthCost += cost((row['model'] as String?) ?? '', i, o) ?? 0;
    monthScans += _int(row['succeeded']);
    monthRequests += row.containsKey('requests')
        ? _int(row['requests'])
        : _int(row['succeeded']) + _int(row['failed']);
    monthInput += i;
    monthOutput += o;
  }
  // Linear projection over the Vietnam month so far.
  final today = vietnamDate(now);
  final daysInMonth = DateTime.utc(today.year, today.month + 1, 0).day;
  final projected = monthCost / today.day * daysInMonth;
  final budget = raw['budgetUsd'] is num
      ? (raw['budgetUsd'] as num).toDouble()
      : null;
  final cap = raw['spendCapVnd'] is num
      ? (raw['spendCapVnd'] as num).toInt()
      : null;
  // Real month-to-date cost from Cloud Billing (budget notifications), if any.
  final billing = raw['googleBilling'] is Map
      ? (raw['googleBilling'] as Map).cast<String, dynamic>()
      : null;
  final billed = billing?['costAmount'] is num
      ? (billing!['costAmount'] as num).toDouble()
      : null;
  final comparable =
      cap != null && billed != null && billing?['currency'] == 'VND';

  return {
    'from': raw['from'],
    'to': raw['to'],
    'days': days,
    'currency': 'USD',
    'pricingUrl': geminiPricingUrl,
    'pricesAvailable': prices.isNotEmpty,
    if (unpriced.isNotEmpty) 'unpricedModels': unpriced.toList()..sort(),
    'budget': {
      'monthlyUsd': budget,
      'usedPercent': budget == null || budget <= 0
          ? null
          : _round(monthCost / budget * 100),
    },
    'spendCap': {
      'capVnd': cap,
      'google': billing == null
          ? null
          : {
              'intervalStart': billing['intervalStart'],
              'costAmount': billed,
              'currency': billing['currency'],
              'reportedAt': billing['reportedAt'],
            },
      'usedPercent': comparable ? _round(billed / cap * 100) : null,
    },
    'month': {
      'start': raw['monthStart'],
      'requests': monthRequests,
      'costUsd': _round(monthCost),
      'projectedUsd': _round(projected),
      'scans': monthScans,
      'inputTokens': monthInput,
      'outputTokens': monthOutput,
      'learningRequests': _int(raw['monthLearning']),
    },
    'period': {
      'costUsd': _round(total),
      'scans': scans,
      'failed': failed,
      'inputTokens': input,
      'outputTokens': output,
      'learningRequests': learning,
      'requests': requests,
      'errors': errors,
      'syncedRequests': syncedRequests,
      'avgCostPerScanUsd': scans == 0 ? null : _round(scanCost / scans),
    },
    'daily': daily.values.toList(),
    'models': models.values.toList()
      ..sort(
        (a, b) => (b['costUsd']! as double).compareTo(a['costUsd']! as double),
      ),
  };
}
