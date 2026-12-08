"""Real Gemini API cost from Cloud Billing. A budget in the billing account (scoped to the
PicKet project and the Gemini API) publishes its month-to-date cost to a Pub/Sub topic several
times a day; this pulls the subscription and records the cost (service-role RPC
ai_google_billing_record) for the admin spend-cap card.

Uses the worker's Google credentials (GOOGLE_APPLICATION_CREDENTIALS) with the Pub/Sub scope;
that service account only needs roles/pubsub.subscriber on this one subscription. Off while
GCP_BILLING_SUBSCRIPTION is empty. Messages are acknowledged only after they are recorded."""
import base64
import json
import os
import re

SCOPE = 'https://www.googleapis.com/auth/pubsub'
_SUBSCRIPTION = re.compile(r'^projects/[a-z][a-z0-9-]{4,28}[a-z0-9]/subscriptions/[A-Za-z][\w.~+%-]{2,254}$')


def subscription(env=None):
    env = os.environ if env is None else env
    value = (env.get('GCP_BILLING_SUBSCRIPTION') or '').strip()
    return value if _SUBSCRIPTION.match(value) else None


def parse_notification(message):
    """(interval start date, cost, currency, budget) from one budget notification, or None."""
    try:
        data = json.loads(base64.b64decode(message.get('data') or ''))
        start = str(data['costIntervalStart'])[:10]
        cost = float(data['costAmount'])
        currency = str(data['currencyCode']).upper()
    except (KeyError, TypeError, ValueError):
        return None
    if not re.match(r'^\d{4}-\d{2}-\d{2}$', start) or cost < 0 or not re.match(r'^[A-Z]{3}$', currency):
        return None
    budget = data.get('budgetAmount')
    return start, cost, currency, float(budget) if isinstance(budget, (int, float)) else None


def _session():
    import google.auth
    from google.auth.transport.requests import AuthorizedSession
    credentials, _ = google.auth.default(scopes=[SCOPE])
    return AuthorizedSession(credentials)


def tick(call_rpc, env=None, session_factory=_session):
    name = subscription(env)
    if not name:
        return 0
    session = session_factory()
    base = f'https://pubsub.googleapis.com/v1/{name}'
    response = session.post(f'{base}:pull', json={'maxMessages': 50}, timeout=20)
    response.raise_for_status()
    received = response.json().get('receivedMessages') or []
    done = []
    for item in received:
        parsed = parse_notification(item.get('message') or {})
        if parsed:
            start, cost, currency, budget = parsed
            call_rpc('ai_google_billing_record', {'p_interval_start': start, 'p_cost': cost,
                                                  'p_currency': currency, 'p_budget': budget})
        # Malformed messages are acknowledged too, so they never block the queue.
        done.append(item['ackId'])
    if done:
        session.post(f'{base}:acknowledge', json={'ackIds': done}, timeout=20).raise_for_status()
    return len(done)
