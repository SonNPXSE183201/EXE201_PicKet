import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
test('workspace navigation groups user routes and keeps account menu compact', () => {
  const shell = read('src/core/ui/workspace-shell.tsx');
  const navigation = shell.slice(shell.indexOf('const overviewLink:'), shell.indexOf('const userLinks ='));
  assert.match(navigation, /\/data|\/notifications|\/billing/);
  assert.match(navigation, /\/profile/);
  assert.match(shell, /className="ap-nav-group"/);
  assert.match(shell, /prefetch=\{intent \? true : null\}/);
  assert.match(shell, /Mở menu tài khoản/);
  assert.match(shell, /<UserNotificationMenu/);
  assert.doesNotMatch(shell, /const accountLinks/);
  assert.match(shell, /<Icon name="person" \/>Cài đặt/);
  assert.match(shell, /<Icon name="wallet" \/>Gói sử dụng/);
  assert.match(shell, /<Icon name="help" \/>Quyền riêng tư/);
});
test('login uses a compact variant and short introductory copy', () => {
  const login = read('src/app/login/login-form.tsx');
  assert.match(login, /className="pa-head is-login"/);
  assert.doesNotMatch(login, /Tài khoản\s+quản trị sẽ vào/);
});
test('metadata explicitly uses Picket tab and home-screen icons', () => {
  assert.match(read('src/app/layout.tsx'), /icons:[\s\S]*picket-logo-192.png/);
  const ico = readFileSync(new URL('../src/app/favicon.ico', import.meta.url));
  assert.equal(ico.readUInt16LE(2), 1);
  assert.equal(ico.readUInt16LE(4), 1);
  assert.equal(ico[6], 64);
  assert.equal(ico.readUInt32LE(18), 22);
  assert.equal(ico.subarray(22, 30).toString('hex'), '89504e470d0a1a0a');
});
test('receipt capture has distinct image and review steps', () => {
  assert.match(read('src/app/(finance)/capture/capture-form.tsx'), /capture-workflow/);
  assert.match(read('src/app/(finance)/capture/capture-form.tsx'), /capture-empty/);
});
