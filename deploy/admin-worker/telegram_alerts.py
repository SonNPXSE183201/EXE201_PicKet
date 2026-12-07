"""Telegram alerts for the owner: one message per new revenue-ledger row (PayOS, Google Play,
renewals, refunds) and a daily revenue report after 08:00 Vietnam time for the previous day.

Reads the ledger through two service-role RPCs; payment flows are untouched. The cursor lives in
its own state file, so a failed send is retried on the next tick without skipping or repeating a
row. Messages carry no user id or email, only the PayOS order code an admin can look up."""
import datetime as dt
import html
import json
import os
from pathlib import Path
import urllib.request

VIETNAM = dt.timezone(dt.timedelta(hours=7))
REPORT_HOUR = 8
PAGE_SIZE = 20
MAX_PAGES = 5
SOURCES = {'payos': 'PayOS', 'google_play': 'Google Play'}
TIERS = {'plus': 'Plus', 'pro': 'Pro'}


class TelegramError(Exception):
    """Raised without upstream text: urllib errors can contain the bot token in the URL."""


def enabled(env):
    return bool(env.get('TELEGRAM_BOT_TOKEN') and env.get('TELEGRAM_OWNER_CHAT_ID'))


def send_message(text, env, opener=urllib.request.urlopen):
    url = f"https://api.telegram.org/bot{env['TELEGRAM_BOT_TOKEN']}/sendMessage"
    body = {'chat_id': env['TELEGRAM_OWNER_CHAT_ID'], 'text': text, 'parse_mode': 'HTML', 'disable_web_page_preview': True}
    request = urllib.request.Request(url, json.dumps(body).encode(), {'content-type': 'application/json'}, method='POST')
    try:
        with opener(request, timeout=10) as response:
            ok = response.status == 200 and json.loads(response.read(100_000)).get('ok') is True
    except Exception:
        raise TelegramError('Telegram sendMessage failed') from None
    if not ok:
        raise TelegramError('Telegram rejected the message')


def vnd(amount):
    return f"{abs(int(amount)):,}".replace(',', '.') + ' đ'


def _original(amount, currency):
    text = f"{abs(float(amount)):,.2f}".replace(',', ' ').replace('.', ',').replace(' ', '.')
    return f"{text} {currency}"


def _when(value):
    moment = dt.datetime.fromisoformat(str(value).replace('Z', '+00:00')).astimezone(VIETNAM)
    return moment.strftime('%H:%M %d/%m/%Y')


def _plan(row):
    name = TIERS.get(row.get('tier')) or row.get('sku') or 'không rõ gói'
    return f"{name} {row['months']} tháng" if row.get('months') else name


def format_row(row):
    kind = row.get('kind')
    title = {'charge': '💰 Gói mới', 'refund': '↩️ Hoàn tiền', 'chargeback': '⚠️ Bồi hoàn (chargeback)'}.get(kind, '✏️ Điều chỉnh doanh thu')
    channel = SOURCES.get(row.get('source'), row.get('source') or '?')
    if row.get('orderCode'):
        channel += f" · đơn {row['orderCode']}"
    if row.get('amountVnd') is not None:
        amount = vnd(row['amountVnd'])
        if row.get('currency') != 'VND':
            amount += f" ({_original(row['amountOriginal'], row['currency'])})"
    else:
        amount = _original(row.get('amountOriginal') or 0, row.get('currency') or '?') + ' (chưa quy đổi VND)'
    if row.get('status') == 'estimated':
        amount += ' · ước tính theo bảng giá, Google chốt trong báo cáo tháng'
    lines = [f"<b>{html.escape(title)} · {html.escape(_plan(row))}</b>",
             f"Kênh: {html.escape(channel)}",
             f"Số tiền: {html.escape(amount)}",
             f"Lúc: {_when(row['occurredAt'])}"]
    if row.get('isTest'):
        lines.insert(0, '🧪 <i>Giao dịch thử, không tính doanh thu</i>')
    return '\n'.join(lines)


def format_daily(report):
    day = dt.date.fromisoformat(report['day'])
    tiers = report.get('tiers') or {}
    lines = [f"📊 <b>Doanh thu {day:%d/%m/%Y}</b>",
             f"Thực thu: <b>{vnd(report.get('netVnd', 0))}</b> (hôm trước {vnd(report.get('previousNetVnd', 0))})",
             f"Gói mới: {report.get('charges', 0)} (Plus {tiers.get('plus', 0)} · Pro {tiers.get('pro', 0)})"]
    if report.get('refunds'):
        lines.append(f"Hoàn tiền: {report['refunds']} · {vnd(report.get('refundVnd', 0))}")
    lines.append('')
    for code, name in SOURCES.items():
        source = (report.get('sources') or {}).get(code) or {}
        line = f"{name}: {source.get('charges', 0)} gói · {vnd(source.get('netVnd', 0))}"
        if source.get('estimated'):
            line += f" ({source['estimated']} ước tính)"
        lines.append(line)
    lines += ['', f"Luỹ kế tháng {day.month}: {vnd(report.get('monthNetVnd', 0))}"]
    notes = []
    if report.get('unpriced'):
        notes.append(f"{report['unpriced']} giao dịch chưa quy đổi VND")
    if report.get('tests'):
        notes.append(f"{report['tests']} giao dịch thử không tính")
    if notes:
        lines.append(' · '.join(notes))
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


def tick(call_rpc, state_path, now=None, env=None, send=send_message):
    env = os.environ if env is None else env
    if not enabled(env):
        return
    state_path = Path(state_path)
    state = _load(state_path)
    if 'cursor' not in state:
        first = json.loads(call_rpc('telegram_revenue_feed', {'p_after': None, 'p_limit': PAGE_SIZE}))
        state['cursor'] = int(first['cursor'])
        _save(state_path, state)
    else:
        for _ in range(MAX_PAGES):
            page = json.loads(call_rpc('telegram_revenue_feed', {'p_after': state['cursor'], 'p_limit': PAGE_SIZE}))
            for item in page['rows']:
                send(format_row(item), env)
                state['cursor'] = int(item['id'])
                _save(state_path, state)
            if len(page['rows']) < PAGE_SIZE:
                break
    local = (now or dt.datetime.now(dt.timezone.utc)).astimezone(VIETNAM)
    today = local.date().isoformat()
    if local.hour >= REPORT_HOUR and state.get('reportedDay') != today:
        yesterday = (local.date() - dt.timedelta(days=1)).isoformat()
        report = json.loads(call_rpc('telegram_daily_revenue', {'p_day': yesterday}))
        send(format_daily(report), env)
        state['reportedDay'] = today
        _save(state_path, state)
