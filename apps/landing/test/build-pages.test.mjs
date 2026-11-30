import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const build = fileURLToPath(new URL('../scripts/build.mjs', import.meta.url));
const live = {
  version: '1.4.2', versionCode: 41, publishedAt: '2026-11-29',
  filename: 'picket-1.4.2-41-20261129-eb677666.apk', abi: 'arm64-v8a', minSdk: 24,
  packageName: 'com.picket.mobile', bytes: 102907688, sha256: 'a'.repeat(64), minSupportedVersionCode: 30,
};

test('pages-only build renders the live release without an APK and leaves release.json/downloads alone', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'landing-pages-'));
  try {
    const manifest = path.join(dir, 'release.json');
    writeFileSync(manifest, JSON.stringify(live));
    const out = path.join(dir, 'out');
    const env = { ...process.env, PICKET_LANDING_PAGES_ONLY: '1', PICKET_RELEASE_JSON: manifest, PICKET_LANDING_OUT: out };
    delete env.PICKET_APK;
    execFileSync(process.execPath, [build], { env, stdio: 'pipe' });

    assert.deepEqual(readdirSync(out).sort(), ['account-deletion.html', 'index.html', 'launch-assets', 'privacy.html', 'terms.html']);
    const index = readFileSync(path.join(out, 'index.html'), 'utf8');
    assert.match(index, new RegExp(`/downloads/${live.filename.replaceAll('.', '\\.')}`));
    assert.doesNotMatch(index, /\{\{[A-Za-z0-9_]+\}\}/);
    assert.match(index, /"\/launch-assets\/session-hint\.js\?v=[a-f0-9]{10}"/);
    assert.ok(existsSync(path.join(out, 'launch-assets', 'session-hint.js')));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('full build still requires the signed APK', () => {
  const env = { ...process.env, PICKET_LANDING_OUT: path.join(tmpdir(), 'landing-never-written') };
  delete env.PICKET_APK;
  delete env.PICKET_LANDING_PAGES_ONLY;
  assert.throws(() => execFileSync(process.execPath, [build], { env, stdio: 'pipe' }), /PICKET_APK/);
});
