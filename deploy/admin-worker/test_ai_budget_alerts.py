import datetime as dt
import json
import tempfile
import unittest
from pathlib import Path

import ai_budget_alerts as ab

ENV = {'TELEGRAM_BOT_TOKEN': '123:test-token', 'TELEGRAM_OWNER_CHAT_ID': '42'}
UTC = dt.timezone.utc


def status(cost=None, cap=150000, month='2026-12-01', currency='VND'):
    billing = None if cost is None else {'intervalStart': month, 'costAmount': cost, 'currency': currency,
                                         'reportedAt': '2026-12-10T02:30:00+00:00'}
    return {'monthStart': month, 'capVnd': cap, 'billing': billing}


class Rpc:
    def __init__(self, body):
        self.body = body
        self.calls = 0

    def __call__(self, name, payload):
        assert name == 'telegram_ai_budget_status' and payload == {}
        self.calls += 1
        return json.dumps(self.body).encode()


class FormatTests(unittest.TestCase):
    def test_vnd_uses_vietnamese_grouping(self):
        self.assertEqual(ab.vnd(150000), '150.000 ₫')
        self.assertEqual(ab.vnd(3747.66), '3.748 ₫')
        self.assertEqual(ab.vnd(0), '0 ₫')


class TickTests(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        self.path = Path(self.dir.name) / 'ai-budget.json'
        self.sent = []

    def tearDown(self):
        self.dir.cleanup()

    def run_tick(self, body, now, env=ENV):
        rpc = Rpc(body)
        ab.tick(rpc, self.path, now=now, env=env, send=lambda text, _env: self.sent.append(text))
        return rpc

    def test_off_without_bot_cap_or_google_report(self):
        rpc = self.run_tick(status(140000), dt.datetime(2026, 12, 8, tzinfo=UTC), env={})
        self.assertEqual(rpc.calls, 0)
        self.run_tick(status(140000, cap=None), dt.datetime(2026, 12, 8, tzinfo=UTC))
        self.run_tick(status(None), dt.datetime(2026, 12, 8, 1, tzinfo=UTC))
        self.run_tick(status(140000, currency='USD'), dt.datetime(2026, 12, 8, 2, tzinfo=UTC))
        self.assertEqual(self.sent, [])

    def test_50_percent_is_a_lighter_heads_up(self):
        self.run_tick(status(82500), dt.datetime(2026, 12, 10, tzinfo=UTC))
        self.assertEqual(len(self.sent), 1)
        self.assertTrue(self.sent[0].startswith('📊'))
        self.assertIn('55% giới hạn tháng 12/2026', self.sent[0])
        self.assertIn('<b>82.500 ₫</b> / 150.000 ₫', self.sent[0])
        self.assertIn('09:30 10/12/2026', self.sent[0])
        self.assertEqual(json.loads(self.path.read_text())['sent'], [50])

    def test_80_percent_is_sent_once_then_100_percent_once(self):
        now = dt.datetime(2026, 12, 10, 3, tzinfo=UTC)
        self.run_tick(status(127500), now)
        self.assertEqual(len(self.sent), 1)
        self.assertTrue(self.sent[0].startswith('⚠️'))
        self.assertIn('85% giới hạn', self.sent[0])
        self.run_tick(status(130000), now + dt.timedelta(minutes=11))
        self.assertEqual(len(self.sent), 1)
        self.run_tick(status(150000), now + dt.timedelta(minutes=22))
        self.assertEqual(len(self.sent), 2)
        self.assertTrue(self.sent[1].startswith('🚨'))
        self.assertIn('chạm giới hạn', self.sent[1])
        self.run_tick(status(170000), now + dt.timedelta(minutes=33))
        self.assertEqual(len(self.sent), 2)

    def test_jumping_past_100_sends_a_single_message(self):
        self.run_tick(status(200000), dt.datetime(2026, 12, 10, tzinfo=UTC))
        self.assertEqual(len(self.sent), 1)
        self.assertIn('chạm giới hạn', self.sent[0])
        self.assertEqual(json.loads(self.path.read_text())['sent'], [50, 80, 100])

    def test_checks_at_most_every_ten_minutes(self):
        now = dt.datetime(2026, 12, 10, tzinfo=UTC)
        self.run_tick(status(1000), now)
        rpc = self.run_tick(status(1000), now + dt.timedelta(minutes=5))
        self.assertEqual(rpc.calls, 0)

    def test_raising_the_cap_or_a_new_month_rearms_the_alert(self):
        now = dt.datetime(2026, 12, 10, tzinfo=UTC)
        self.run_tick(status(127500), now)
        self.run_tick(status(127500, cap=300000), now + dt.timedelta(minutes=11))
        self.assertEqual(len(self.sent), 1)
        self.run_tick(status(250000, cap=300000), now + dt.timedelta(minutes=22))
        self.assertEqual(len(self.sent), 2)
        self.assertIn('/ 300.000 ₫', self.sent[1])
        self.run_tick(status(127500, month='2027-01-01'), dt.datetime(2027, 1, 5, tzinfo=UTC))
        self.assertEqual(len(self.sent), 3)

    def test_failed_send_is_retried(self):
        now = dt.datetime(2026, 12, 10, tzinfo=UTC)

        def fail(_text, _env):
            raise ab.telegram_alerts.TelegramError('down')
        with self.assertRaises(ab.telegram_alerts.TelegramError):
            ab.tick(Rpc(status(127500)), self.path, now=now, env=ENV, send=fail)
        self.run_tick(status(127500), now + dt.timedelta(minutes=1))
        self.assertEqual(len(self.sent), 1)


if __name__ == '__main__':
    unittest.main()
