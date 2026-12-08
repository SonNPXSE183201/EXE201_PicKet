import datetime as dt
import json
import tempfile
import unittest
from pathlib import Path

import ai_budget_alerts as ab

ENV = {'TELEGRAM_BOT_TOKEN': '123:test-token', 'TELEGRAM_OWNER_CHAT_ID': '42'}
UTC = dt.timezone.utc
PAGE = '''
*[`gemini-3.5-flash-lite`](/docs/models/gemini-3.5-flash-lite)*
{% tabs %} {% tab title="Standard" %} {% table %}
* Feature
* Free Tier
* Paid Tier, per 1M tokens in USD
---
* Input price
* Free of charge
* $0.30 (text / image / video / audio)
---
* Output price (including thinking tokens)
* Free of charge
* $2.50
---
{% /table %} {% /tab %} {% tab title="Batch" %}
* Input price
* Free of charge
* $0.15
{% /tab %}
*[`gemini-embedding-001`](/docs/models/gemini-embedding-001)*
* Input price
* Free of charge
* $0.15
'''
PRICES = {'gemini-3.5-flash-lite': (0.30, 2.50)}


def status(budget=10, input_tokens=0, output_tokens=0, model='gemini-3.5-flash-lite'):
    return {'monthStart': '2026-12-01', 'budgetUsd': budget,
            'models': [{'model': model, 'succeeded': 5, 'inputTokens': input_tokens, 'outputTokens': output_tokens}]}


class Rpc:
    def __init__(self, body):
        self.body = body
        self.calls = 0

    def __call__(self, name, payload):
        assert name == 'telegram_ai_budget_status' and payload == {}
        self.calls += 1
        return json.dumps(self.body).encode()


class PricingTests(unittest.TestCase):
    def test_reads_paid_standard_prices_and_skips_models_without_output_price(self):
        self.assertEqual(ab.parse_pricing(PAGE), PRICES)

    def test_versioned_model_uses_longest_priced_prefix(self):
        self.assertEqual(ab.price_for(PRICES, 'gemini-3.5-flash-lite-preview-09-2026'), (0.30, 2.50))
        self.assertIsNone(ab.price_for(PRICES, 'gemini-9-ultra'))

    def test_month_cost_matches_admin_estimate_and_lists_unpriced_models(self):
        cost, scans, unpriced = ab.month_cost([
            {'model': 'gemini-3.5-flash-lite', 'succeeded': 3, 'inputTokens': 1_000_000, 'outputTokens': 200_000},
            {'model': 'gemini-9-ultra', 'succeeded': 1, 'inputTokens': 10, 'outputTokens': 5}], PRICES)
        self.assertAlmostEqual(cost, 0.80)
        self.assertEqual((scans, unpriced), (4, ['gemini-9-ultra']))

    def test_usd_uses_vietnamese_separators(self):
        self.assertEqual(ab.usd(1234.5), '$1.234,5')
        self.assertEqual(ab.usd(0.0042), '$0,0042')
        self.assertEqual(ab.usd(8), '$8')


class TickTests(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        self.path = Path(self.dir.name) / 'ai-budget.json'
        self.sent = []

    def tearDown(self):
        self.dir.cleanup()

    def run_tick(self, body, now, prices=PRICES, env=ENV):
        rpc = Rpc(body)
        ab.tick(rpc, self.path, now=now, env=env, send=lambda text, _env: self.sent.append(text), pricing=lambda: prices)
        return rpc

    def test_off_without_bot_or_budget(self):
        rpc = self.run_tick(status(), dt.datetime(2026, 12, 8, tzinfo=UTC), env={})
        self.assertEqual(rpc.calls, 0)
        self.run_tick(status(budget=None, input_tokens=10**9), dt.datetime(2026, 12, 8, tzinfo=UTC))
        self.assertEqual(self.sent, [])

    def test_50_percent_is_a_lighter_heads_up(self):
        # 5.5 USD of 10: 1M input (0.30) + 2.08M output (5.20).
        self.run_tick(status(input_tokens=1_000_000, output_tokens=2_080_000), dt.datetime(2026, 12, 10, tzinfo=UTC))
        self.assertEqual(len(self.sent), 1)
        self.assertTrue(self.sent[0].startswith('📊'))
        self.assertIn('55% ngân sách tháng 12/2026', self.sent[0])
        self.assertEqual(json.loads(self.path.read_text())['sent'], [50])

    def test_80_percent_is_sent_once_then_100_percent_once(self):
        now = dt.datetime(2026, 12, 10, 3, tzinfo=UTC)
        # 8.5 USD of a 10 USD budget: 1M input (0.30) + 3.28M output (8.20).
        self.run_tick(status(input_tokens=1_000_000, output_tokens=3_280_000), now)
        self.assertEqual(len(self.sent), 1)
        self.assertTrue(self.sent[0].startswith('⚠️'))
        self.assertIn('85% ngân sách tháng 12/2026', self.sent[0])
        self.assertIn('$8,5</b> / $10', self.sent[0])
        self.assertIn('Dự kiến cuối tháng: $26,35', self.sent[0])
        # Same level ten minutes later: nothing new.
        self.run_tick(status(input_tokens=1_000_000, output_tokens=3_300_000), now + dt.timedelta(minutes=11))
        self.assertEqual(len(self.sent), 1)
        self.run_tick(status(input_tokens=1_000_000, output_tokens=4_000_000), now + dt.timedelta(minutes=22))
        self.assertEqual(len(self.sent), 2)
        self.assertIn('vượt ngân sách', self.sent[1])
        self.run_tick(status(input_tokens=1_000_000, output_tokens=5_000_000), now + dt.timedelta(minutes=33))
        self.assertEqual(len(self.sent), 2)

    def test_jumping_past_100_sends_a_single_message(self):
        self.run_tick(status(input_tokens=1_000_000, output_tokens=5_000_000), dt.datetime(2026, 12, 10, tzinfo=UTC))
        self.assertEqual(len(self.sent), 1)
        self.assertIn('vượt ngân sách', self.sent[0])
        self.assertEqual(json.loads(self.path.read_text())['sent'], [50, 80, 100])

    def test_checks_at_most_every_ten_minutes(self):
        now = dt.datetime(2026, 12, 10, tzinfo=UTC)
        self.run_tick(status(), now)
        rpc = self.run_tick(status(), now + dt.timedelta(minutes=5))
        self.assertEqual(rpc.calls, 0)

    def test_raising_the_budget_or_a_new_month_rearms_the_alert(self):
        now = dt.datetime(2026, 12, 10, tzinfo=UTC)
        self.run_tick(status(input_tokens=1_000_000, output_tokens=3_280_000), now)
        self.run_tick(status(budget=20, input_tokens=1_000_000, output_tokens=3_280_000), now + dt.timedelta(minutes=11))
        self.assertEqual(len(self.sent), 1)
        self.run_tick(status(budget=20, input_tokens=1_000_000, output_tokens=6_400_000), now + dt.timedelta(minutes=22))
        self.assertEqual(len(self.sent), 2)
        self.assertIn('/ $20', self.sent[1])
        january = {**status(input_tokens=1_000_000, output_tokens=3_280_000), 'monthStart': '2027-01-01'}
        self.run_tick(january, dt.datetime(2027, 1, 5, tzinfo=UTC))
        self.assertEqual(len(self.sent), 3)

    def test_no_prices_means_no_alert_and_a_retry_later(self):
        now = dt.datetime(2026, 12, 10, tzinfo=UTC)
        self.run_tick(status(input_tokens=1_000_000, output_tokens=5_000_000), now, prices={})
        self.assertEqual(self.sent, [])
        self.run_tick(status(input_tokens=1_000_000, output_tokens=5_000_000), now + dt.timedelta(minutes=11))
        self.assertEqual(len(self.sent), 1)

    def test_failed_send_is_retried(self):
        now = dt.datetime(2026, 12, 10, tzinfo=UTC)

        def fail(_text, _env):
            raise ab.telegram_alerts.TelegramError('down')
        with self.assertRaises(ab.telegram_alerts.TelegramError):
            ab.tick(Rpc(status(input_tokens=1_000_000, output_tokens=3_280_000)), self.path, now=now, env=ENV,
                    send=fail, pricing=lambda: PRICES)
        self.run_tick(status(input_tokens=1_000_000, output_tokens=3_280_000), now + dt.timedelta(minutes=1))
        self.assertEqual(len(self.sent), 1)


if __name__ == '__main__':
    unittest.main()
