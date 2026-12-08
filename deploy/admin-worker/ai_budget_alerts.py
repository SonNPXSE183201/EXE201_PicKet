"""Telegram alert for the owner when the estimated Gemini cost of the current Vietnam month
reaches 50%, 80% and then 100% of the monthly budget set in the admin portal (AI & chi phí Gemini).

The cost is the same estimate as the admin tab: tokens PicKet recorded (service-role RPC
telegram_ai_budget_status) times Google's current paid price list. The price parser mirrors
parseGeminiPricing / priceForModel in apps/api/lib/src/ai_provider_settings.dart; keep them in
step. Each threshold is sent once per month and budget value: raising the budget re-arms it."""
import calendar
import datetime as dt
import html
import json
import os
from pathlib import Path
import re
import time
import urllib.request

import telegram_alerts

VIETNAM = dt.timezone(dt.timedelta(hours=7))
PRICING_URL = 'https://ai.google.dev/gemini-api/docs/pricing'
CHECK_SECONDS = 600
PRICE_CACHE_SECONDS = 6 * 3600
THRESHOLDS = (50, 80, 100)

_PRICED_MODEL = re.compile(r'\*\[`(gemini-[a-z0-9.-]+)`\]\(/docs/models/')
_USD = re.compile(r'\$([0-9]+(?:\.[0-9]+)?)')
_price_cache = {'at': None, 'prices': {}}


def _unescape(page):
    return (page.replace('&quot;', '"').replace('&#39;', "'").replace('&lt;', '<')
            .replace('&gt;', '>').replace('&amp;', '&'))


def _clean(cell):
    cell = re.sub(r'{%[^%]*%}', '', cell).replace('\\', '')
    return re.sub(r'\s+', ' ', cell).strip()


def _paid_cell(section, label):
    """USD amount in the paid-tier cell of a price row (`* label * free * paid ---`)."""
    start = section.find(label)
    if start < 0:
        return None
    row = section[start:start + 500].split('---')[0]
    amount = _USD.search(_clean(row.split('* ')[-1]))
    return float(amount.group(1)) if amount else None


def parse_pricing(page):
    """{model id: (input, output) USD per 1M tokens} from Google's pricing page source."""
    text = _unescape(page)
    heads = list(_PRICED_MODEL.finditer(text))
    prices = {}
    for index, head in enumerate(heads):
        end = heads[index + 1].start() if index + 1 < len(heads) else len(text)
        standard = text[head.end():end].split('{% tab title="Batch"')[0]
        price_in = _paid_cell(standard, 'Input price')
        price_out = _paid_cell(standard, 'Output price')
        if price_in is not None and price_out is not None:
            prices.setdefault(head.group(1), (price_in, price_out))
    return prices


def price_for(prices, model):
    """Exact id, else the longest priced id the model id extends."""
    if model in prices:
        return prices[model]
    matches = [key for key in prices if model.startswith(key + '-')]
    return prices[max(matches, key=len)] if matches else None


def fetch_pricing(opener=urllib.request.urlopen, clock=time.monotonic):
    """Google's prices, cached six hours; the last good list (or {}) when the page fails."""
    at = _price_cache['at']
    if at is not None and clock() - at < PRICE_CACHE_SECONDS:
        return _price_cache['prices']
    request = urllib.request.Request(PRICING_URL + '?hl=en', headers={'User-Agent': 'Mozilla/5.0 (PicKet admin)'})
    try:
        with opener(request, timeout=15) as response:
            prices = parse_pricing(response.read(8_000_000).decode('utf-8', 'replace')) if response.status == 200 else {}
    except Exception:
        prices = {}
    if prices:
        _price_cache.update(at=clock(), prices=prices)
    return _price_cache['prices']


def month_cost(models, prices):
    """(estimated USD, successful scans, models without a price) for this month's rows."""
    cost, scans, unpriced = 0.0, 0, []
    for row in models:
        tokens_in, tokens_out = int(row.get('inputTokens') or 0), int(row.get('outputTokens') or 0)
        scans += int(row.get('succeeded') or 0)
        price = price_for(prices, row.get('model') or '') if row.get('model') else None
        if price is None:
            if tokens_in or tokens_out:
                unpriced.append(row.get('model') or '—')
            continue
        cost += tokens_in / 1_000_000 * price[0] + tokens_out / 1_000_000 * price[1]
    return cost, scans, unpriced


def usd(amount):
    """`$12,35` / `$0,0042` like formatAiUsd in the admin portal (vi-VN, at most 4 decimals)."""
    if 0 < amount < 0.0001:
        return '< $0,0001'
    whole, _, fraction = f"{amount:,.4f}".partition('.')
    fraction = fraction.rstrip('0')
    return '$' + whole.replace(',', '.') + (',' + fraction if fraction else '')


def format_alert(level, cost, budget, projected, scans, month_start, unpriced):
    month = dt.date.fromisoformat(month_start)
    percent = cost / budget * 100
    period = f"tháng {month.month}/{month.year}"
    if level >= 100:
        title = f"🚨 <b>Chi phí Gemini đã vượt ngân sách {period}</b>"
    else:
        title = f"{'⚠️' if level >= 80 else '📊'} <b>Chi phí Gemini đã dùng {percent:.0f}% ngân sách {period}</b>"
    lines = [title,
             f"Đã dùng: <b>{usd(cost)}</b> / {usd(budget)} ({percent:.0f}%)",
             f"Dự kiến cuối tháng: {usd(projected)}",
             f"Lượt quét hoá đơn thành công: {scans}"]
    if unpriced:
        lines.append('Chưa có giá, không tính: ' + html.escape(', '.join(sorted(set(unpriced)))))
    lines += ['', '<i>Ước tính từ token đã ghi × bảng giá Google; ngân sách chỉ cảnh báo, không chặn lệnh gọi. '
                  'Hoá đơn thật xem trong Google Cloud Billing.</i>']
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


def tick(call_rpc, state_path, now=None, env=None, send=telegram_alerts.send_message, pricing=fetch_pricing):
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
    budget = status.get('budgetUsd')
    state['checkedAt'] = moment.isoformat()
    if budget is None or float(budget) <= 0:
        _save(state_path, state)
        return
    budget = float(budget)
    key = f"{status['monthStart']}:{budget:.2f}"
    if state.get('key') != key:
        state.update(key=key, sent=[])
    prices = pricing()
    if not prices:
        # Without prices there is no estimate; try again on the next check.
        _save(state_path, state)
        return
    cost, scans, unpriced = month_cost(status.get('models') or [], prices)
    reached = [level for level in THRESHOLDS if cost >= budget * level / 100 and level not in state['sent']]
    if reached:
        today = moment.astimezone(VIETNAM).date()
        days = calendar.monthrange(today.year, today.month)[1]
        projected = cost / today.day * days
        send(format_alert(max(reached), cost, budget, projected, scans, status['monthStart'], unpriced), env)
        state['sent'] = sorted(set(state['sent']) | set(reached))
    _save(state_path, state)
