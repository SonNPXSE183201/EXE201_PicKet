import 'package:picket_api/src/ai_provider_settings.dart';
import 'package:picket_api/src/ai_usage.dart';
import 'package:test/test.dart';

void main() {
  group('aiUsageWindow', () {
    test('ends today in Vietnam time', () {
      // 18:00 UTC on 07/12 is already 08/12 in Vietnam.
      final w = aiUsageWindow({'days': '7'}, DateTime.utc(2026, 12, 7, 18));
      expect(w, (from: '2026-12-02', to: '2026-12-08', days: 7));
    });

    test('unknown windows fall back to 30 days', () {
      final w = aiUsageWindow({'days': '365'}, DateTime.utc(2026, 12, 8, 3));
      expect(w.days, 30);
      expect(w.from, '2026-11-09');
    });
  });

  group('parseAiBudgetCommand', () {
    test('accepts a budget or null', () {
      expect(
        parseAiBudgetCommand({
          'budgetUsd': 5,
          'revision': 2,
          'reason': '  Monthly cap  ',
        }).rpcArguments,
        {'p_budget_usd': 5.0, 'p_revision': 2, 'p_reason': 'Monthly cap'},
      );
      expect(
        parseAiBudgetCommand({
          'budgetUsd': null,
          'revision': 2,
          'reason': 'Turn it off',
        }).budgetUsd,
        isNull,
      );
    });

    test('rejects bad input', () {
      for (final input in [
        {'budgetUsd': -1, 'revision': 1, 'reason': 'Negative'},
        {'budgetUsd': 0, 'revision': 1, 'reason': 'Zero budget'},
        {'budgetUsd': 0.004, 'revision': 1, 'reason': 'Rounds to zero'},
        {'budgetUsd': double.nan, 'revision': 1, 'reason': 'Not a number'},
        {'budgetUsd': 200000, 'revision': 1, 'reason': 'Too large'},
        {'budgetUsd': '5', 'revision': 1, 'reason': 'String budget'},
        {'budgetUsd': 5, 'revision': 1, 'reason': 'no'},
        {'budgetUsd': 5, 'revision': 1, 'reason': 'Extra', 'key': 'x'},
      ]) {
        expect(() => parseAiBudgetCommand(input), throwsFormatException);
      }
    });
  });

  group('buildAiUsageReport', () {
    const prices = {'gemini-3.5-flash-lite': GeminiPrice(0.1, 0.4, null)};
    final raw = <String, dynamic>{
      'from': '2026-12-06',
      'to': '2026-12-08',
      'monthStart': '2026-12-01',
      'budgetUsd': 2,
      'ocr': [
        {
          'day': '2026-12-06',
          'model': 'gemini-3.5-flash-lite',
          'succeeded': 2,
          'failed': 0,
          'inputTokens': 1000000,
          'outputTokens': 500000,
        },
        {
          'day': '2026-12-07',
          'model': 'gemini-9-unknown',
          'succeeded': 1,
          'failed': 1,
          'inputTokens': 1000,
          'outputTokens': 100,
        },
      ],
      'learning': [
        {'day': '2026-12-07', 'requests': 4},
      ],
      'month': [
        {
          'model': 'gemini-3.5-flash-lite',
          'succeeded': 2,
          'inputTokens': 1000000,
          'outputTokens': 500000,
        },
      ],
      'monthLearning': 4,
    };

    test('prices tokens per model and fills empty days', () {
      final r = buildAiUsageReport(
        raw,
        prices,
        DateTime.utc(2026, 12, 8, 3),
        days: 3,
      );
      final daily = r['daily']! as List;
      expect(daily.length, 3);
      expect((daily[0] as Map)['costUsd'], 0.3); // 0.1 + 0.5 × 0.4
      expect((daily[1] as Map)['learningRequests'], 4);
      expect((daily[2] as Map)['scans'], 0);
      final period = r['period']! as Map;
      expect(period['costUsd'], 0.3);
      expect(period['scans'], 3);
      expect(period['failed'], 1);
      expect(period['avgCostPerScanUsd'], 0.1);
      expect(r['unpricedModels'], ['gemini-9-unknown']);
      final month = r['month']! as Map;
      expect(month['costUsd'], 0.3);
      // 0.3 over 8 days of a 31-day month.
      expect(month['projectedUsd'], closeTo(1.1625, 1e-9));
      expect((r['budget']! as Map)['usedPercent'], 15.0);
      final models = r['models']! as List;
      expect((models.first as Map)['model'], 'gemini-3.5-flash-lite');
      expect((models.first as Map)['inputPerMillion'], 0.1);
    });

    test('without prices every token is unpriced', () {
      final r = buildAiUsageReport(
        raw,
        const {},
        DateTime.utc(2026, 12, 8),
        days: 3,
      );
      expect(r['pricesAvailable'], false);
      expect((r['period']! as Map)['costUsd'], 0.0);
      expect((r['budget']! as Map)['usedPercent'], 0.0);
    });
  });
}
