import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { LANDING_HINT_COOKIE, LANDING_HINT_MAX_AGE, landingHintDomain, syncLandingHint } from '../src/core/auth/landing-session-hint.ts';

function recorder() {
  const writes = [];
  return { writes, set: (options) => writes.push(options) };
}

test('hint is shared with the parent domain only on picketfinance.com hosts', () => {
  assert.equal(landingHintDomain('app.picketfinance.com'), '.picketfinance.com');
  assert.equal(landingHintDomain('APP.picketfinance.com:443'), '.picketfinance.com');
  assert.equal(landingHintDomain('picketfinance.com'), '.picketfinance.com');
  assert.equal(landingHintDomain('localhost:3000'), null);
  assert.equal(landingHintDomain('evilpicketfinance.com'), null);
  assert.equal(landingHintDomain(null), null);
});

test('signing in writes a readable, non-secret hint for 7 days', () => {
  const cookies = recorder();
  syncLandingHint(undefined, true, 'app.picketfinance.com', cookies);
  assert.deepEqual(cookies.writes, [{ name: LANDING_HINT_COOKIE, value: '1', domain: '.picketfinance.com', path: '/', maxAge: LANDING_HINT_MAX_AGE, sameSite: 'lax', secure: true, httpOnly: false }]);
});

test('signed out with a stale hint clears it; unchanged state writes nothing', () => {
  const cleared = recorder();
  syncLandingHint('1', false, 'app.picketfinance.com', cleared);
  assert.equal(cleared.writes.length, 1);
  assert.equal(cleared.writes[0].maxAge, 0);
  assert.equal(cleared.writes[0].value, '');

  for (const [current, signedIn] of [['1', true], [undefined, false]]) {
    const cookies = recorder();
    syncLandingHint(current, signedIn, 'app.picketfinance.com', cookies);
    assert.equal(cookies.writes.length, 0);
  }
  const local = recorder();
  syncLandingHint(undefined, true, 'localhost:3000', local);
  assert.equal(local.writes.length, 0);
});

test('proxy and sign-out keep the hint in sync; accounts without a password are not signed in', () => {
  const proxy = readFileSync(new URL('../src/core/supabase/proxy.ts', import.meta.url), 'utf8');
  assert.match(proxy, /Boolean\(data\?\.claims\) && !passwordSetupRequired\(data\?\.claims\)/);
  assert.match(proxy, /syncLandingHint\(/);
  const actions = readFileSync(new URL('../src/app/dashboard/actions.ts', import.meta.url), 'utf8');
  assert.match(actions, /syncLandingHint\("1", false/);
});

test('landing swaps every "Đăng nhập" link for Dashboard when the hint is set', () => {
  const script = readFileSync(new URL('../../apps/landing/site/launch-assets/session-hint.js', import.meta.url), 'utf8');
  assert.match(script, new RegExp(`${LANDING_HINT_COOKIE}=1`));
  const html = readFileSync(new URL('../../apps/landing/site/index.html', import.meta.url), 'utf8');
  assert.match(html, /<script type="module" src="\/launch-assets\/session-hint\.js"><\/script>/);
  assert.equal((html.match(/data-auth-link/g) ?? []).length, 3);
});
