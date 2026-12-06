import assert from 'node:assert/strict';
import test from 'node:test';
import { createHandler } from '../worker/handler.mjs';

const release = {
  version: '1.6.0', versionCode: 43, publishedAt: '2026-12-02',
  filename: 'picket-1.6.0-43-20261202-7b9fb98c.apk', abi: 'arm64-v8a', minSdk: 24,
  packageName: 'com.picket.mobile', bytes: 10, sha256: 'b'.repeat(64),
};
const pages = {
  'index.html': '<a href="{{DOWNLOAD_URL}}" download>Tải {{VERSION}}</a>',
  'privacy.html': '<p>privacy {{VERSION}}</p>',
  'account-deletion.html': '<p>delete</p>',
  'terms.html': '<p>terms</p>',
};

function fakeBucket(objects) {
  const reads = [];
  const make = (key, options) => {
    const bytes = objects[key];
    if (bytes === undefined) return null;
    const data = typeof bytes === 'string' ? new TextEncoder().encode(bytes) : bytes;
    let range;
    let slice = data;
    const header = options?.range?.get?.('range');
    if (header) {
      const [, start, end] = header.match(/bytes=(\d+)-(\d*)/);
      const offset = Number(start);
      const last = end ? Number(end) : data.length - 1;
      range = { offset, length: last - offset + 1 };
      slice = data.slice(offset, last + 1);
    }
    return { size: data.length, httpEtag: '"etag-' + key + '"', range, body: new Blob([slice]).stream(), text: async () => new TextDecoder().decode(data) };
  };
  return {
    reads,
    async get(key, options) { reads.push(key); return make(key, options); },
    async head(key) { const object = make(key); if (object) delete object.body; return object; },
  };
}

function setup(objects = {}, extra = {}) {
  const points = [];
  const env = {
    LANDING: fakeBucket({ 'release.json': JSON.stringify(release), ...objects }),
    ASSETS: { fetch: async () => new Response('body{}', { status: 200, headers: { 'content-type': 'text/css' } }) },
    DOWNLOADS: { writeDataPoint: (point) => points.push(point) },
    ...extra,
  };
  let clock = 0;
  const handler = createHandler({ pages, now: () => clock });
  return { env, points, handler, tick: (ms) => { clock += ms; } };
}

const get = (path, init) => new Request('https://picketfinance.com' + path, init);

test('pages render the release stored in R2 with security headers', async () => {
  const { env, handler } = setup();
  const response = await handler.fetch(get('/'), env, {});
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.match(html, /href="\/downloads\/picket-1\.6\.0-43-20261202-7b9fb98c\.apk"/);
  assert.match(html, /Tải 1\.6\.0/);
  assert.match(response.headers.get('content-security-policy'), /default-src 'none'/);
  assert.equal(response.headers.get('cache-control'), 'no-cache');
  for (const path of ['/index.html', '/privacy.html', '/account-deletion.html', '/terms.html']) {
    assert.equal((await handler.fetch(get(path), env, {})).status, 200, path);
  }
});

test('release.json is cached briefly so a newly published APK appears within the TTL', async () => {
  const { env, handler, tick } = setup();
  await handler.fetch(get('/'), env, {});
  await handler.fetch(get('/privacy.html'), env, {});
  assert.equal(env.LANDING.reads.filter((key) => key === 'release.json').length, 1);
  tick(31_000);
  await handler.fetch(get('/'), env, {});
  assert.equal(env.LANDING.reads.filter((key) => key === 'release.json').length, 2);
});

test('missing or invalid release metadata returns 503 instead of a broken page', async () => {
  const { env, handler } = setup({ 'release.json': '{"version":"x"}' });
  assert.equal((await handler.fetch(get('/'), env, {})).status, 503);
});

test('APK downloads stream from R2 as attachments, support ranges and count non-bot requests', async () => {
  const apk = new Uint8Array([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  const { env, handler, points } = setup({ ['downloads/' + release.filename]: apk });
  const full = await handler.fetch(get('/downloads/' + release.filename, { headers: { 'user-agent': 'Mozilla/5.0' } }), env, {});
  assert.equal(full.status, 200);
  assert.equal(full.headers.get('content-type'), 'application/vnd.android.package-archive');
  assert.equal(full.headers.get('content-disposition'), 'attachment');
  assert.equal(full.headers.get('cache-control'), 'public, max-age=31536000, immutable');
  assert.deepEqual(new Uint8Array(await full.arrayBuffer()), apk);

  const partial = await handler.fetch(get('/downloads/' + release.filename, { headers: { range: 'bytes=2-5', 'user-agent': 'Mozilla/5.0' } }), env, {});
  assert.equal(partial.status, 206);
  assert.equal(partial.headers.get('content-range'), 'bytes 2-5/10');
  assert.deepEqual(new Uint8Array(await partial.arrayBuffer()), new Uint8Array([2, 3, 4, 5]));

  await handler.fetch(get('/downloads/' + release.filename, { headers: { 'user-agent': 'UptimeRobot/2.0' } }), env, {});
  assert.equal(points.length, 2);
  assert.deepEqual(points[0].blobs, [release.filename]);
});

test('unknown or unsafe download paths are 404 without touching R2 for traversal', async () => {
  const { env, handler } = setup();
  assert.equal((await handler.fetch(get('/downloads/missing.apk'), env, {})).status, 404);
  assert.equal((await handler.fetch(get('/downloads/..%2Frelease.json'), env, {})).status, 404);
  assert.ok(!env.LANDING.reads.includes('downloads/../release.json'));
});

test('HEAD on an APK reports its size without a body or a counted download', async () => {
  const { env, handler, points } = setup({ ['downloads/' + release.filename]: new Uint8Array(10) });
  const response = await handler.fetch(get('/downloads/' + release.filename, { method: 'HEAD' }), env, {});
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('content-length'), '10');
  assert.equal(points.length, 0);
});

test('web routes redirect to the app domain and keep the query', async () => {
  const { env, handler } = setup();
  const response = await handler.fetch(get('/login?next=%2Fdashboard'), env, {});
  assert.equal(response.status, 308);
  assert.equal(response.headers.get('location'), 'https://app.picketfinance.com/login?next=%2Fdashboard');
  assert.equal((await handler.fetch(get('/admin/releases'), env, {})).status, 308);
});

test('/events forwards a small JSON body to the API telemetry endpoint', async (t) => {
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, init) => { calls.push({ url, init }); return new Response(null, { status: 202 }); });
  const { env, handler } = setup({}, { TELEMETRY_URL: 'https://api.example.test/v1/telemetry' });
  const body = JSON.stringify({ event: 'landing_view', channel: 'landing' });
  const response = await handler.fetch(get('/events', { method: 'POST', body, headers: { 'cf-connecting-ip': '203.0.113.9', origin: 'https://picketfinance.com' } }), env, {});
  assert.equal(response.status, 202);
  assert.equal(calls[0].url, 'https://api.example.test/v1/telemetry');
  assert.equal(calls[0].init.headers['x-forwarded-for'], '203.0.113.9');
  assert.equal(calls[0].init.headers.origin, 'https://picketfinance.com', 'the API requires the landing origin');
  assert.equal((await handler.fetch(get('/events', { method: 'POST', body: 'x'.repeat(5000) }), env, {})).status, 413);
  assert.equal((await handler.fetch(get('/events'), env, {})).status, 405);
});

test('static assets get security headers and revalidation', async () => {
  const { env, handler } = setup();
  const response = await handler.fetch(get('/launch-assets/landing-r2.css'), env, {});
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('x-frame-options'), 'DENY');
  assert.equal(response.headers.get('cache-control'), 'no-cache');
});

test('writes are rejected', async () => {
  const { env, handler } = setup();
  assert.equal((await handler.fetch(get('/', { method: 'POST', body: 'x' }), env, {})).status, 405);
});
