"""Telegram alert for the owner when the real Gemini cost Google Cloud Billing reported for this
month reaches 50%, 80% and then 100% of the VND spend cap entered in the admin portal
(AI & chi phí Gemini › Giới hạn chi phí API).

The cost comes from the service-role RPC telegram_ai_budget_status, which reads ai_google_billing
(filled by billing_budget.py from the Cloud Billing budget's Pub/Sub topic). Google reports it a few
hours late, so this alert is late by the same amount. Each threshold is sent once per billing month
and cap value: raising the cap re-arms it."""
import datetime as dt
import json
import os
from pathlib import Path

import telegram_alerts

VIETNAM = dt.timezone(dt.timedelta(hours=7))
CHECK_SECONDS = 600
THRESHOLDS = (50, 80, 100)


def vnd(amount):
    """`150.000 ₫` like formatVnd in the admin portal (whole đồng, vi-VN grouping)."""
    return f"{round(amount):,}".replace(',', '.') + ' ₫'


def format_alert(level, cost, cap, month_start, reported_at):
    month = dt.date.fromisoformat(month_start)
    percent = cost / cap * 100
    period = f"tháng {month.month}/{month.year}"
    if level >= 100:
        title = f"🚨 <b>Chi phí Gemini đã chạm giới hạn {period}</b>"
    else:
        title = f"{'⚠️' if level >= 80 else '📊'} <b>Chi phí Gemini đã dùng {percent:.0f}% giới hạn {period}</b>"
    lines = [title, f"Google đã tính: <b>{vnd(cost)}</b> / {vnd(cap)} ({percent:.0f}%)"]
    if reported_at:
        moment = dt.datetime.fromisoformat(reported_at.replace('Z', '+00:00')).astimezone(VIETNAM)
        lines.append(f"Số liệu Google gửi lúc: {moment:%H:%M %d/%m/%Y}")
    lines += ['', '<i>Chi phí thật từ Google Cloud Billing, thường chậm vài giờ. '
                  'Giới hạn trong admin chỉ để cảnh báo; Google chặn theo giới hạn đặt trong AI Studio.</i>']
    return '\n'.join(lines)


def _load(path):
    try:
        return json.loads(path.read_text())
    except (FileNotFoundError, ValueError):
        return {}


def _save(path, state):
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_suffix('.tmp')
    temporary.write_text(json.dumps(state))
    os.replace(temporary, path)


def tick(call_rpc, state_path, now=None, env=None, send=telegram_alerts.send_message):
    """Checks every ten minutes; sends the highest newly reached threshold, at most once each."""
    env = os.environ if env is None else env
    if not telegram_alerts.enabled(env):
        return
    state_path = Path(state_path)
    state = _load(state_path)
    moment = now or dt.datetime.now(dt.timezone.utc)
    checked = state.get('checkedAt')
    if checked and (moment - dt.datetime.fromisoformat(checked)).total_seconds() < CHECK_SECONDS:
        return
    status = json.loads(call_rpc('telegram_ai_budget_status', {}))
    state['checkedAt'] = moment.isoformat()
    cap, billing = status.get('capVnd'), status.get('billing')
    if cap is None or float(cap) <= 0 or not billing or billing.get('currency') != 'VND':
        # No cap entered, or Google has not reported this month yet.
        _save(state_path, state)
        return
    cap = float(cap)
    key = f"{billing['intervalStart']}:{cap:.0f}"
    if state.get('key') != key:
        state.update(key=key, sent=[])
    cost = float(billing.get('costAmount') or 0)
    reached = [level for level in THRESHOLDS if cost >= cap * level / 100 and level not in state['sent']]
    if reached:
        send(format_alert(max(reached), cost, cap, billing['intervalStart'], billing.get('reportedAt')), env)
        state['sent'] = sorted(set(state['sent']) | set(reached))
    _save(state_path, state)
