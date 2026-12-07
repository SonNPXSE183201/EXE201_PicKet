import datetime as dt
import json
import tempfile
import unittest
from pathlib import Path

import telegram_alerts as tg

VN = dt.timezone(dt.timedelta(hours=7))
ENV = {'TELEGRAM_BOT_TOKEN': '123:test-token', 'TELEGRAM_OWNER_CHAT_ID': '42'}


def row(**overrides):
    base = {'id': 11, 'source': 'payos', 'kind': 'charge', 'status': 'confirmed', 'externalRef': 'ref', 'sku': 'pro_12m',
            'tier': 'pro', 'months': 12, 'currency': 'VND', 'amountOriginal': 990000, 'amountVnd': 990000,
            'isTest': False, 'occurredAt': '2026-12-07T10:42:00+00:00', 'orderCode': 1000123}
    return {**base, **overrides}


class FakeRpc:
    def __init__(self, feed_pages=None, daily=None):
        self.feed_pages = list(feed_pages or [])
        self.daily = daily or {}
        self.calls = []

    def __call__(self, name, body):
        self.calls.append((name, body))
        if name == 'telegram_revenue_feed':
            if body['p_after'] is None:
                return json.dumps({'cursor': 10, 'rows': []}).encode()
            page = self.feed_pages.pop(0) if self.feed_pages else {'cursor': body['p_after'], 'rows': []}
            return json.dumps(page).encode()
        if name == 'telegram_daily_revenue':
            return json.dumps({'day': body['p_day'], **self.daily}).encode()
        raise AssertionError(name)


class FormatTests(unittest.TestCase):
    def test_new_plan_message_names_plan_channel_order_and_vietnam_time(self):
        text = tg.format_row(row())
        self.assertIn('Gói mới · Pro 12 tháng', text)
        self.assertIn('PayOS · đơn 1000123', text)
        self.assertIn('990.000 đ', text)
        self.assertIn('17:42 07/12/2026', text)

    def test_play_estimates_tests_refunds_and_foreign_currency_are_labelled(self):
        play = tg.format_row(row(source='google_play', status='estimated', orderCode=None, months=1, tier='plus', amountVnd=39000))
        self.assertIn('Google Play', play)
        self.assertIn('ước tính', play)
        self.assertIn('Giao dịch thử', tg.format_row(row(isTest=True)))
        refund = tg.format_row(row(kind='refund', amountVnd=-990000, amountOriginal=-990000))
        self.assertIn('Hoàn tiền', refund)
        self.assertIn('990.000 đ', refund)
        self.assertNotIn('-990', refund)
        self.assertIn('1,99 USD', tg.format_row(row(currency='USD', amountOriginal=1.99, amountVnd=None)))

    def test_message_text_is_html_escaped(self):
        self.assertIn('&lt;b&gt;', tg.format_row(row(months=None, sku='<b>x</b>', tier=None)))

    def test_daily_report(self):
        text = tg.format_daily({'day': '2026-12-07', 'netVnd': 39000, 'previousNetVnd': 78000, 'monthNetVnd': 117000,
                                'charges': 3, 'refunds': 1, 'refundVnd': 99000, 'unpriced': 1, 'tests': 2,
                                'tiers': {'plus': 2, 'pro': 1},
                                'sources': {'payos': {'charges': 1, 'netVnd': 0, 'estimated': 0},
                                            'google_play': {'charges': 2, 'netVnd': 39000, 'estimated': 2}}})
        for part in ['Doanh thu 07/12/2026', '39.000 đ', 'hôm trước 78.000 đ', 'Plus 2 · Pro 1', 'Hoàn tiền: 1 · 99.000 đ',
                     'PayOS: 1 gói · 0 đ', 'Google Play: 2 gói · 39.000 đ (2 ước tính)', 'Luỹ kế tháng 12: 117.000 đ',
                     '1 giao dịch chưa quy đổi', '2 giao dịch thử']:
            self.assertIn(part, text)


class TickTests(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.state = Path(self.directory.name) / 'telegram.json'
        self.sent = []

    def tearDown(self):
        self.directory.cleanup()

    def send(self, text, env):
        self.sent.append(text)

    def run_tick(self, rpc, when, send=None):
        tg.tick(rpc, self.state, now=when, env=ENV, send=send or self.send)
        return json.loads(self.state.read_text())

    def test_disabled_without_token_or_chat(self):
        rpc = FakeRpc()
        tg.tick(rpc, self.state, now=dt.datetime(2026, 12, 7, 9, tzinfo=VN), env={}, send=self.send)
        self.assertEqual(rpc.calls, [])
        self.assertFalse(self.state.exists())

    def test_first_run_starts_at_newest_row_then_sends_new_rows_in_order(self):
        morning = dt.datetime(2026, 12, 7, 7, 0, tzinfo=VN)
        state = self.run_tick(FakeRpc(), morning)
        self.assertEqual(state['cursor'], 10)
        self.assertEqual(self.sent, [])
        rpc = FakeRpc([{'cursor': 12, 'rows': [row(id=11), row(id=12, tier='plus')]}])
        state = self.run_tick(rpc, morning)
        self.assertEqual(state['cursor'], 12)
        self.assertEqual(len(self.sent), 2)
        self.assertIn('Pro', self.sent[0])
        self.assertIn('Plus', self.sent[1])

    def test_failed_send_keeps_the_cursor_on_the_last_delivered_row(self):
        self.state.write_text(json.dumps({'cursor': 10, 'reportedDay': '2026-12-07'}))

        def flaky(text, env):
            if len(self.sent) == 1:
                raise OSError('telegram down')
            self.sent.append(text)
        rpc = FakeRpc([{'cursor': 12, 'rows': [row(id=11), row(id=12)]}])
        with self.assertRaises(OSError):
            self.run_tick(rpc, dt.datetime(2026, 12, 7, 9, tzinfo=VN), send=flaky)
        self.assertEqual(json.loads(self.state.read_text())['cursor'], 11)

    def test_daily_report_once_after_8am_for_the_previous_vietnam_day(self):
        self.state.write_text(json.dumps({'cursor': 10}))
        rpc = FakeRpc(daily={'netVnd': 0, 'previousNetVnd': 0, 'monthNetVnd': 0, 'charges': 0, 'refunds': 0, 'refundVnd': 0,
                             'unpriced': 0, 'tests': 0, 'tiers': {'plus': 0, 'pro': 0}, 'sources': {}})
        self.run_tick(rpc, dt.datetime(2026, 12, 7, 7, 59, tzinfo=VN))
        self.assertFalse(any(name == 'telegram_daily_revenue' for name, _ in rpc.calls))
        state = self.run_tick(rpc, dt.datetime(2026, 12, 7, 1, 5, tzinfo=dt.timezone.utc))  # 08:05 in Vietnam
        self.assertIn(('telegram_daily_revenue', {'p_day': '2026-12-06'}), rpc.calls)
        self.assertEqual(state['reportedDay'], '2026-12-07')
        self.run_tick(rpc, dt.datetime(2026, 12, 7, 20, tzinfo=VN))
        self.assertEqual(sum(name == 'telegram_daily_revenue' for name, _ in rpc.calls), 1)
        self.assertEqual(sum('Doanh thu' in text for text in self.sent), 1)

    def test_send_posts_html_to_the_owner_chat_without_leaking_the_token_on_error(self):
        captured = {}

        class Response:
            status = 200
            def __enter__(self): return self
            def __exit__(self, *args): return False
            def read(self, *args): return b'{"ok":true}'

        def opener(request, timeout):
            captured['url'] = request.full_url
            captured['body'] = json.loads(request.data)
            return Response()
        tg.send_message('<b>x</b>', ENV, opener=opener)
        self.assertEqual(captured['url'], 'https://api.telegram.org/bot123:test-token/sendMessage')
        self.assertEqual(captured['body'], {'chat_id': '42', 'text': '<b>x</b>', 'parse_mode': 'HTML', 'disable_web_page_preview': True})

        def failing(request, timeout):
            raise OSError(f'cannot reach {request.full_url}')
        with self.assertRaises(tg.TelegramError) as error:
            tg.send_message('x', ENV, opener=failing)
        self.assertNotIn('test-token', str(error.exception))


if __name__ == '__main__':
    unittest.main()
