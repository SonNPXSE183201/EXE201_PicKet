// Request handling for the picketfinance.com landing Worker. Kept free of Worker-only imports so
// the Node test runner can exercise it with fake bindings (see test/worker.test.mjs).
//
// Bindings: ASSETS (static launch-assets), LANDING (R2 bucket: release.json + downloads/*),
// DOWNLOADS (optional Analytics Engine dataset counting served APK requests), TELEMETRY_URL and
// WEB_ORIGIN (optional overrides).
import { renderRelease, validateRelease } from '../src/release.mjs';

const PAGE_ROUTES = new Map([
  ['/', 'index.html'], ['/index.html', 'index.html'], ['/privacy.html', 'privacy.html'],
  ['/account-deletion.html', 'account-deletion.html'], ['/terms.html', 'terms.html'],
]);
const DOWNLOAD = /^\/downloads\/([a-z0-9][a-z0-9.-]*\.apk(?:\.sha256)?)$/;
const WEB_ROUTE = /^\/(?:login|register|forgot-password|reset-password|auth\/.*|dashboard(?:\/.*)?|admin(?:\/.*)?)$/;
const BOT = /bot|crawler|spider|headless|uptime|probe/i;
const MAX_EVENT_BYTES = 4096;
const RELEASE_TTL_MS = 30_000;

const SECURITY_HEADERS = {
  'strict-transport-security': 'max-age=31536000; includeSubDomains',
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  'referrer-policy': 'strict-origin-when-cross-origin',
  'content-security-policy': "default-src 'none'; img-src 'self'; style-src 'self'; font-src 'self'; script-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
};

function withSecurity(headers) {
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) headers.set(name, value);
  return headers;
}

function text(status, body, extra = {}) {
  return new Response(body, { status, headers: withSecurity(new Headers({ 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store', ...extra })) });
}

export function createHandler({ pages, now = () => Date.now() }) {
  let cached = null;

  async function loadRelease(env) {
    if (cached && now() - cached.at < RELEASE_TTL_MS) return cached.value;
    const object = await env.LANDING.get('release.json');
    if (!object) throw new Error('release.json missing in R2');
    const raw = await object.text();
    const value = JSON.parse(raw);
    validateRelease(value);
    cached = { at: now(), value, raw };
    return value;
  }

  async function page(request, env, name) {
    const release = await loadRelease(env);
    const html = renderRelease(pages[name], release);
    const headers = withSecurity(new Headers({ 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-cache' }));
    return new Response(request.method === 'HEAD' ? null : html, { status: 200, headers });
  }

  async function manifest(request, env) {
    const object = await env.LANDING.get('release.json');
    if (!object) return text(503, 'Release unavailable');
    const headers = withSecurity(new Headers({ 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-cache', etag: object.httpEtag }));
    return new Response(request.method === 'HEAD' ? null : object.body, { status: 200, headers });
  }

  async function download(request, env, ctx, filename) {
    const key = 'downloads/' + filename;
    const isApk = filename.endsWith('.apk');
    const object = request.method === 'HEAD'
      ? await env.LANDING.head(key)
      : await env.LANDING.get(key, { range: request.headers, onlyIf: request.headers });
    if (!object) return text(404, 'Not found');
    const headers = withSecurity(new Headers());
    headers.set('etag', object.httpEtag);
    headers.set('accept-ranges', 'bytes');
    if (isApk) {
      headers.set('content-type', 'application/vnd.android.package-archive');
      headers.set('content-disposition', 'attachment');
      headers.set('cache-control', 'public, max-age=31536000, immutable');
    } else {
      headers.set('content-type', 'text/plain; charset=utf-8');
      headers.set('cache-control', 'no-cache');
    }
    if (request.method === 'HEAD') {
      headers.set('content-length', String(object.size));
      return new Response(null, { status: 200, headers });
    }
    // onlyIf failed (If-None-Match matched): R2 returns metadata without a body.
    if (!('body' in object) || object.body === null || object.body === undefined) {
      return new Response(null, { status: 304, headers });
    }
    let status = 200;
    if (object.range && request.headers.has('range')) {
      const offset = object.range.offset ?? (object.range.suffix !== undefined ? object.size - object.range.suffix : 0);
      const length = object.range.length ?? (object.size - offset);
      headers.set('content-range', `bytes ${offset}-${offset + length - 1}/${object.size}`);
      headers.set('content-length', String(length));
      status = 206;
    } else {
      headers.set('content-length', String(object.size));
    }
    // Same meaning as the old Caddy log metric: successful GET 200/206 for an APK by a non-bot
    // agent. Requests, not unique people or completed installs.
    if (isApk && env.DOWNLOADS && !BOT.test(request.headers.get('user-agent') ?? '')) {
      try { env.DOWNLOADS.writeDataPoint({ blobs: [filename], doubles: [1], indexes: [filename.slice(0, 96)] }); } catch { /* counting never blocks a download */ }
    }
    return new Response(object.body, { status, headers });
  }

  async function events(request, env) {
    if (request.method !== 'POST') return text(405, 'Method not allowed', { allow: 'POST' });
    const body = await request.arrayBuffer();
    if (body.byteLength === 0 || body.byteLength > MAX_EVENT_BYTES) return text(413, 'Invalid event');
    const target = env.TELEMETRY_URL || 'https://api.picketfinance.com/v1/telemetry';
    const headers = { 'content-type': 'application/json' };
    const client = request.headers.get('cf-connecting-ip');
    if (client) headers['x-forwarded-for'] = client;
    // The API accepts anonymous landing events only from the landing origin (as Caddy passed it).
    const origin = request.headers.get('origin');
    if (origin) headers.origin = origin;
    const upstream = await fetch(target, { method: 'POST', headers, body });
    return new Response(null, { status: upstream.status, headers: withSecurity(new Headers({ 'cache-control': 'no-store' })) });
  }

  return {
    async fetch(request, env, ctx) {
      const url = new URL(request.url);
      const { pathname } = url;
      try {
        if (pathname === '/events') return await events(request, env);
        if (request.method !== 'GET' && request.method !== 'HEAD') return text(405, 'Method not allowed', { allow: 'GET, HEAD' });
        if (WEB_ROUTE.test(pathname)) {
          const origin = env.WEB_ORIGIN || 'https://app.picketfinance.com';
          return new Response(null, { status: 308, headers: withSecurity(new Headers({ location: origin + pathname + url.search })) });
        }
        const pageName = PAGE_ROUTES.get(pathname);
        if (pageName) return await page(request, env, pageName);
        if (pathname === '/release.json') return await manifest(request, env);
        const match = pathname.match(DOWNLOAD);
        if (match) return await download(request, env, ctx, match[1]);
        if (pathname.startsWith('/downloads/')) return text(404, 'Not found');
        const asset = await env.ASSETS.fetch(request);
        const headers = withSecurity(new Headers(asset.headers));
        headers.set('cache-control', 'no-cache');
        return new Response(asset.body, { status: asset.status, headers });
      } catch (error) {
        console.error('landing request failed', pathname, error instanceof Error ? error.message : 'unknown');
        return text(503, 'Tạm thời không phục vụ được trang. Vui lòng thử lại sau.');
      }
    },
  };
}
