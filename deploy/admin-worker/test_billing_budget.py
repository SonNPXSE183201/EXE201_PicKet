import base64
import json
import unittest

import billing_budget as bb

SUB = 'projects/picket-510311/subscriptions/gemini-billing-budget-worker'


def message(**data):
    body = {'budgetDisplayName': 'Gemini API', 'costAmount': 3762.0, 'costIntervalStart': '2026-12-01T08:00:00Z',
            'budgetAmount': 150000, 'budgetAmountType': 'SPECIFIED_AMOUNT', 'currencyCode': 'VND', **data}
    return {'data': base64.b64encode(json.dumps(body).encode()).decode()}


class Response:
    def __init__(self, body=None):
        self.body = body or {}

    def raise_for_status(self):
        pass

    def json(self):
        return self.body


class Session:
    def __init__(self, messages):
        self.messages = messages
        self.calls = []

    def post(self, url, json, timeout):
        self.calls.append((url, json))
        if url.endswith(':pull'):
            return Response({'receivedMessages': self.messages})
        return Response()


class BillingBudgetTests(unittest.TestCase):
    def test_off_without_a_valid_subscription(self):
        self.assertEqual(bb.tick(lambda *a: None, env={}), 0)
        self.assertIsNone(bb.subscription({'GCP_BILLING_SUBSCRIPTION': 'gemini-billing'}))
        self.assertEqual(bb.subscription({'GCP_BILLING_SUBSCRIPTION': SUB}), SUB)

    def test_parses_the_budget_notification(self):
        self.assertEqual(bb.parse_notification(message()), ('2026-12-01', 3762.0, 'VND', 150000.0))
        self.assertIsNone(bb.parse_notification({'data': 'not base64 json'}))
        self.assertIsNone(bb.parse_notification(message(costAmount=-1)))

    def test_records_then_acknowledges_every_message(self):
        session = Session([{'ackId': 'a1', 'message': message()},
                           {'ackId': 'a2', 'message': {'data': base64.b64encode(b'{}').decode()}}])
        recorded = []
        count = bb.tick(lambda name, body: recorded.append((name, body)), env={'GCP_BILLING_SUBSCRIPTION': SUB},
                        session_factory=lambda: session)
        self.assertEqual(count, 2)
        self.assertEqual(recorded, [('ai_google_billing_record', {'p_interval_start': '2026-12-01', 'p_cost': 3762.0,
                                                                  'p_currency': 'VND', 'p_budget': 150000.0})])
        self.assertTrue(session.calls[0][0].endswith(f'{SUB}:pull'))
        self.assertEqual(session.calls[1], (f'https://pubsub.googleapis.com/v1/{SUB}:acknowledge', {'ackIds': ['a1', 'a2']}))

    def test_a_failed_record_leaves_messages_unacknowledged(self):
        session = Session([{'ackId': 'a1', 'message': message()}])

        def fail(*_):
            raise OSError('database down')
        with self.assertRaises(OSError):
            bb.tick(fail, env={'GCP_BILLING_SUBSCRIPTION': SUB}, session_factory=lambda: session)
        self.assertEqual(len(session.calls), 1)

    def test_no_messages_means_no_acknowledge_call(self):
        session = Session([])
        self.assertEqual(bb.tick(lambda *a: None, env={'GCP_BILLING_SUBSCRIPTION': SUB}, session_factory=lambda: session), 0)
        self.assertEqual(len(session.calls), 1)


if __name__ == '__main__':
    unittest.main()
