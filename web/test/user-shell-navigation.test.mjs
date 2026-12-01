import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');

test('user sidebar keeps the grouped routes and most-specific active item', () => {
  const shell = read('src/core/ui/workspace-shell.tsx');
  const config = shell.slice(shell.indexOf('const overviewLink:'), shell.indexOf('const userLinks ='));
  const routes = [...config.matchAll(/\["(\/[^"]+)",\s*"[^"]+",\s*"[^"]+"\]/g)].map((match) => match[1]);
  const expectedRoutes = [
    '/dashboard',
    '/transactions',
    '/accounts',
    '/transactions/transfer',
    '/reconcile',
    '/capture',
    '/receipts',
    '/review-inbox',
    '/bills',
    '/budgets',
    '/planning',
    '/subscriptions',
    '/forecast',
    '/insights',
    '/insights/weekly',
    '/insights/balance',
    '/keepsakes',
    '/notifications',
    '/categories',
    '/transactions/bulk',
    '/sync-conflicts',
    '/learning',
    '/profile',
    '/billing',
    '/security/pin',
    '/data',
    '/help',
  ];

  assert.deepEqual(routes, expectedRoutes);
  for (const route of expectedRoutes) {
    assert.equal(routes.filter((candidate) => candidate === route).length, 1, `${route} appears once`);
  }
  assert.match(shell, /<details[\s\S]*?className="ap-nav-group"[\s\S]*?<summary>/);
  assert.match(shell, /open=\{group\.links\.some\(\(\[href\]\) => href === activeLink\?\.\[0\]\) \|\| undefined\}/);

  // These source checks guard segment matching and the longest matching href ordering.
  assert.match(shell, /pathname === href \|\| \(href !== "\/dashboard" && pathname\.startsWith\(`\$\{href\}\/`\)\)/);
  assert.match(shell, /\.filter\(\(\[href\]\) => matchesUserRoute\(pathname, href\)\)[\s\S]*?\.sort\(\(left, right\) => right\[0\]\.length - left\[0\]\.length\)\[0\]/);

  const activeHref = (pathname) => routes
    .filter((href) => pathname === href || pathname.startsWith(`${href}/`))
    .sort((left, right) => right.length - left.length)[0];
  assert.equal(activeHref('/transactions/transfer'), '/transactions/transfer');
  assert.equal(activeHref('/transactions/123'), '/transactions');
  assert.equal(activeHref('/receipts/abc'), '/receipts');
  assert.equal(activeHref('/billing/return'), '/billing');
  assert.equal(activeHref('/insights'), '/insights');
  assert.equal(activeHref('/insights/weekly'), '/insights/weekly');
  assert.equal(activeHref('/insights/balance'), '/insights/balance');
});
