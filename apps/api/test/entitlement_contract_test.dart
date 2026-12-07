import 'package:picket_api/src/entitlement_contract.dart';
import 'package:test/test.dart';

void main() {
  test('maps server-authoritative entitlement counters', () {
    final result = EntitlementsResource.fromDatabase({
      'tier': 'plus',
      'ocr_fallback_daily_limit': 30,
      'ocr_fallback_used': 4,
      'ocr_fallback_remaining': 26,
    });
    expect(result.toJson(), {
      'tier': 'plus',
      'ocrFallbackDailyLimit': 30,
      'ocrFallbackUsed': 4,
      'ocrFallbackRemaining': 26,
    });
  });

  test('exposes monthly counts when the database supplies the new quota', () {
    final result = EntitlementsResource.fromDatabase({
      'tier': 'pro',
      'ocr_ai_monthly_limit': 100,
      'ocr_ai_used': 4,
      'ocr_ai_remaining': 96,
      'ocr_fallback_daily_limit': 100,
      'ocr_fallback_used': 4,
      'ocr_fallback_remaining': 96,
    });
    expect(result.toJson(), containsPair('ocrAiMonthlyLimit', 100));
    expect(result.toJson(), containsPair('ocrAiUsed', 4));
    expect(result.toJson(), containsPair('ocrAiRemaining', 96));
  });

  test('rejects invalid tier and quota counters', () {
    expect(
      () => EntitlementsResource.fromDatabase({
        'tier': 'admin',
        'ocr_fallback_daily_limit': 3,
        'ocr_fallback_used': 4,
        'ocr_fallback_remaining': -1,
      }),
      throwsA(anything),
    );
  });
}
