import assert from 'node:assert/strict';
import test from 'node:test';
import {backupErrorText, backupSettingsSummary, canManageBackups, formatBackupSize, parseBackupRunForm, parseBackupSettingsForm} from '../src/features/admin/backup-settings-form.ts';

const form = (fields) => {
  const data = new FormData();
  for (const [k, v] of Object.entries(fields)) if (v !== undefined) data.append(k, String(v));
  return data;
};
const valid = {enabled: 'on', hour: '3', keepLocal: '7', offsiteEnabled: 'on', keepOffsite: '30', revision: '2', reason: '  Bật sao lưu hằng đêm '};

test('backup settings form becomes the API body', () => {
  assert.deepEqual(parseBackupSettingsForm(form(valid)), {enabled: true, hour: 3, keepLocal: 7, offsiteEnabled: true, keepOffsite: 30, revision: 2, reason: 'Bật sao lưu hằng đêm'});
  const off = parseBackupSettingsForm(form({...valid, enabled: undefined, offsiteEnabled: undefined, hour: '0'}));
  assert.equal(off.enabled, false);
  assert.equal(off.offsiteEnabled, false);
  assert.equal(off.hour, 0);
});

test('out-of-range backup settings are rejected before calling the API', () => {
  for (const [field, value, code] of [['hour', '24', 'hour'], ['hour', '1.5', 'hour'], ['keepLocal', '0', 'keepLocal'], ['keepLocal', '31', 'keepLocal'], ['keepOffsite', '366', 'keepOffsite'], ['revision', 'x', 'revision'], ['reason', 'abc', 'reason']]) {
    assert.throws(() => parseBackupSettingsForm(form({...valid, [field]: value})), new RegExp(code));
  }
  assert.equal(parseBackupRunForm(form({reason: 'Trước khi migrate'})), 'Trước khi migrate');
  assert.throws(() => parseBackupRunForm(form({reason: ' '})), /reason/);
});

test('only backup.manage (or the bootstrap owner) may manage backups', () => {
  assert.equal(canManageBackups('support', ['backup.manage']), true);
  assert.equal(canManageBackups('owner', ['settings.read']), false);
  assert.equal(canManageBackups('owner'), true);
  assert.equal(canManageBackups('support'), false);
});

test('summaries, sizes and error codes read naturally', () => {
  assert.equal(backupSettingsSummary({enabled: true, hour: 3, keepLocal: 7, offsiteEnabled: true, keepOffsite: 30}), 'Tự động lúc 03:00 · Giữ 7 bản trên VPS · R2: giữ 30 bản');
  assert.equal(backupSettingsSummary({enabled: false, keepLocal: 7, offsiteEnabled: false}), 'Tự động: tắt · Giữ 7 bản trên VPS · R2: tắt');
  assert.equal(formatBackupSize(12_900_000).replace(/\s/g, ' '), '12,3 MB');
  assert.equal(formatBackupSize(null), '—');
  assert.equal(backupErrorText(undefined), null);
  assert.match(backupErrorText('busy'), /đang chạy/);
  assert.match(backupErrorText('limit'), /6 lần/);
  assert.match(backupErrorText('1'), /Chưa lưu được/);
});
